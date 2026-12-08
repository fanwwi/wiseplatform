import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AssignmentStatus,
  CuratorAssignmentRole,
  CuratorStatus,
  DigestFrequency,
  NotificationEventType,
  NotificationRecipientScope,
  Prisma,
  StudentStatus,
  UserRole,
} from '@prisma/client';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { OwnershipService } from '../../common/services/ownership.service';
import { buildPaginatedResponse } from '../../common/utils/pagination.util';
import { MailService } from '../../mail/mail.service';
import { PrismaService } from '../../prisma/prisma.service';
import { BackgroundEventService } from '../../redis/background-event.service';
import { WISE_QUEUES } from '../../redis/redis.constants';
import {
  CreateBroadcastDto,
  ListNotificationsQueryDto,
  UpdateNotificationPreferencesDto,
} from './dto/notifications.dto';

export interface DispatchNotificationParams {
  recipientUserId: string;
  senderUserId?: string | null;
  broadcastId?: string | null;
  eventType: NotificationEventType;
  title: string;
  message: string;
  relatedEntityType?: string;
  relatedEntityId?: string;
  targetHref?: string;
  adminHref?: string;
  sendEmail?: boolean;
  dedupeKey?: string;
}

@Injectable()
export class NotificationsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(NotificationsService.name);
  private startupTimer: NodeJS.Timeout | null = null;
  private reminderTimer: NodeJS.Timeout | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly mailService: MailService,
    private readonly configService: ConfigService,
    private readonly backgroundEventService: BackgroundEventService,
    private readonly ownershipService: OwnershipService,
  ) {}

  onModuleInit(): void {
    const nodeEnv = this.configService.get<string>('NODE_ENV', 'development');
    if (nodeEnv === 'test') return;
    // Run an initial idempotent scan shortly after boot, then every 15 minutes
    const runSafe = () => {
      void this.runDeadlineReminders().catch((err) => {
        this.logger.warn(
          `Scheduled deadline reminder tick failed: ${err instanceof Error ? err.message : String(err)}`,
        );
      });
    };
    this.startupTimer = setTimeout(runSafe, 15 * 1000);
    this.startupTimer.unref();
    this.reminderTimer = setInterval(runSafe, 15 * 60 * 1000);
    this.reminderTimer.unref();
  }

  onModuleDestroy(): void {
    if (this.startupTimer) {
      clearTimeout(this.startupTimer);
      this.startupTimer = null;
    }
    if (this.reminderTimer) {
      clearInterval(this.reminderTimer);
      this.reminderTimer = null;
    }
  }

  private isEventEnabledInPreferences(
    eventType: NotificationEventType,
    prefs: {
      newSubmissions: boolean;
      overdueAlerts: boolean;
      deadlineReminders: boolean;
      goalReviewRequests: boolean;
      assignmentUpdates: boolean;
      feedbackAlerts: boolean;
    } | null,
  ): boolean {
    if (!prefs) return true;
    switch (eventType) {
      case NotificationEventType.DEADLINE_REMINDER:
      case NotificationEventType.DEADLINE_CHANGED:
        return prefs.deadlineReminders;
      case NotificationEventType.OVERDUE:
        return prefs.overdueAlerts;
      case NotificationEventType.NEW_ASSIGNMENT:
        return prefs.assignmentUpdates;
      case NotificationEventType.NEW_FEEDBACK:
      case NotificationEventType.SUBMISSION_APPROVED:
      case NotificationEventType.REVISION_REQUIRED:
        return prefs.feedbackAlerts;
      case NotificationEventType.NEW_GOAL:
      case NotificationEventType.NEW_PLAN_VERSION:
        return prefs.goalReviewRequests;
      default:
        return true;
    }
  }

  /**
   * Centralized notification dispatch honoring NotificationPreference, optional idempotency,
   * and non-blocking email delivery (email failure never rolls back business mutations).
   */
  async dispatch(params: DispatchNotificationParams) {
    const execute = async () => {
      const recipient = await this.prisma.user.findUnique({
        where: { id: params.recipientUserId },
        select: {
          id: true,
          email: true,
          fullName: true,
          isActive: true,
          archivedAt: true,
          notificationPreference: true,
        },
      });
      if (!recipient || recipient.archivedAt) return null;

      const prefs = recipient.notificationPreference;
      // Explicit staff broadcasts (announcements) and individual curator/admin notes are always delivered in-app
      const isMandatoryDelivery =
        Boolean(params.broadcastId) ||
        params.relatedEntityType === 'CuratorNote' ||
        params.relatedEntityType === 'goal';
      const eventAllowed = isMandatoryDelivery
        ? true
        : this.isEventEnabledInPreferences(params.eventType, prefs);
      if (!eventAllowed) return null;

      const inAppEnabled = isMandatoryDelivery
        ? true
        : prefs
          ? prefs.inAppEnabled
          : true;
      const shouldEmail =
        Boolean(params.sendEmail) && (prefs ? prefs.emailEnabled : true);

      let emailStatus: string = 'SKIPPED';
      if (shouldEmail) {
        const frontendOrigin = this.configService.get<string>(
          'FRONTEND_ORIGIN',
          'http://localhost:3000',
        );
        const baseOrigin = frontendOrigin.split(',')[0].trim().replace(/\/$/, '');
        const targetUrl = params.targetHref
          ? `${baseOrigin}${params.targetHref}`
          : undefined;

        emailStatus = await this.deliverEmailWithRetry({
          to: recipient.email,
          recipientName: recipient.fullName,
          title: params.title,
          message: params.message,
          targetUrl,
          eventType: params.eventType,
        });
      }

      if (!inAppEnabled) {
        return { skippedInApp: true, emailStatus };
      }

      return this.prisma.notification.create({
        data: {
          recipientUserId: recipient.id,
          senderUserId: params.senderUserId ?? null,
          broadcastId: params.broadcastId ?? null,
          eventType: params.eventType,
          title: params.title,
          message: params.message,
          relatedEntityType: params.relatedEntityType ?? null,
          relatedEntityId: params.relatedEntityId ?? null,
          targetHref: params.targetHref ?? null,
          adminHref: params.adminHref ?? null,
          emailStatus,
        },
      });
    };

    if (params.dedupeKey) {
      const res = await this.backgroundEventService.runOnce(
        {
          idempotencyKey: params.dedupeKey,
          queueName: WISE_QUEUES.NOTIFICATIONS,
          jobName: params.eventType,
          payload: {
            recipientUserId: params.recipientUserId,
            relatedEntityId: params.relatedEntityId,
          },
        },
        execute,
      );
      return res.skipped ? null : res.result;
    }

    return execute();
  }

  private async deliverEmailWithRetry(payload: {
    to: string;
    recipientName: string;
    title: string;
    message: string;
    targetUrl?: string;
    eventType?: string;
  }): Promise<string> {
    const providerName = this.mailService.getProviderName();
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        await this.mailService.sendNotificationEmail(payload);
        return providerName === 'smtp'
          ? 'SENT'
          : providerName === 'console'
            ? 'CONSOLE'
            : 'MEMORY';
      } catch (err) {
        if (attempt === 2) {
          this.logger.warn(
            `Email delivery failed after retry for ${payload.to}: ${err instanceof Error ? err.message : String(err)}`,
          );
          return 'FAILED';
        }
      }
    }
    return 'FAILED';
  }

  // ===========================================================================
  // NOTIFICATION CENTER
  // ===========================================================================

  async findForUser(userId: string, query: ListNotificationsQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const where: Prisma.NotificationWhereInput = {
      recipientUserId: userId,
      archivedAt: null,
      ...(query.unreadOnly === true
        ? { isRead: false }
        : query.isRead !== undefined
          ? { isRead: query.isRead }
          : {}),
      ...(query.eventType ? { eventType: query.eventType } : {}),
    };

    const [rows, total, unreadCount] = await Promise.all([
      this.prisma.notification.findMany({
        where,
        include: {
          sender: { select: { id: true, fullName: true, role: true } },
        },
        orderBy: [{ sentAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.notification.count({ where }),
      this.prisma.notification.count({
        where: { recipientUserId: userId, archivedAt: null, isRead: false },
      }),
    ]);

    return {
      ...buildPaginatedResponse(rows, total, page, limit),
      unreadCount,
      mailProvider: this.mailService.getProviderName(),
    };
  }

  async getUnreadCount(userId: string) {
    const unreadCount = await this.prisma.notification.count({
      where: { recipientUserId: userId, archivedAt: null, isRead: false },
    });
    return { unreadCount };
  }

  async markAsRead(userId: string, notificationId: string) {
    const existing = await this.prisma.notification.findUnique({
      where: { id: notificationId },
    });
    if (!existing || existing.archivedAt) {
      throw new NotFoundException(`Notification "${notificationId}" not found.`);
    }
    if (existing.recipientUserId !== userId) {
      throw new ForbiddenException(
        'You cannot modify another user’s notification.',
      );
    }

    return this.prisma.notification.update({
      where: { id: notificationId },
      data: { isRead: true, readAt: existing.readAt ?? new Date() },
    });
  }

  async markAllAsRead(userId: string) {
    const now = new Date();
    const res = await this.prisma.notification.updateMany({
      where: { recipientUserId: userId, archivedAt: null, isRead: false },
      data: { isRead: true, readAt: now },
    });
    return { updatedCount: res.count };
  }

  async archiveNotification(userId: string, notificationId: string) {
    const existing = await this.prisma.notification.findUnique({
      where: { id: notificationId },
    });
    if (!existing || existing.archivedAt) {
      throw new NotFoundException(`Notification "${notificationId}" not found.`);
    }
    if (existing.recipientUserId !== userId) {
      throw new ForbiddenException(
        'You cannot archive another user’s notification.',
      );
    }

    return this.prisma.notification.update({
      where: { id: notificationId },
      data: { archivedAt: new Date() },
    });
  }

  // ===========================================================================
  // USER PREFERENCES
  // ===========================================================================

  async getPreferences(userId: string) {
    return this.prisma.notificationPreference.upsert({
      where: { userId },
      update: {},
      create: {
        userId,
        newSubmissions: true,
        overdueAlerts: true,
        deadlineReminders: true,
        goalReviewRequests: true,
        assignmentUpdates: true,
        feedbackAlerts: true,
        digestFrequency: DigestFrequency.DAILY,
        emailEnabled: true,
        inAppEnabled: true,
      },
    });
  }

  async updatePreferences(
    userId: string,
    dto: UpdateNotificationPreferencesDto,
  ) {
    await this.getPreferences(userId);
    return this.prisma.notificationPreference.update({
      where: { userId },
      data: {
        ...(dto.newSubmissions !== undefined
          ? { newSubmissions: dto.newSubmissions }
          : {}),
        ...(dto.overdueAlerts !== undefined
          ? { overdueAlerts: dto.overdueAlerts }
          : {}),
        ...(dto.deadlineReminders !== undefined
          ? { deadlineReminders: dto.deadlineReminders }
          : {}),
        ...(dto.goalReviewRequests !== undefined
          ? { goalReviewRequests: dto.goalReviewRequests }
          : {}),
        ...(dto.assignmentUpdates !== undefined
          ? { assignmentUpdates: dto.assignmentUpdates }
          : {}),
        ...(dto.feedbackAlerts !== undefined
          ? { feedbackAlerts: dto.feedbackAlerts }
          : {}),
        ...(dto.digestFrequency !== undefined
          ? { digestFrequency: dto.digestFrequency }
          : {}),
        ...(dto.emailEnabled !== undefined
          ? { emailEnabled: dto.emailEnabled }
          : {}),
        ...(dto.inAppEnabled !== undefined
          ? { inAppEnabled: dto.inAppEnabled }
          : {}),
      },
    });
  }

  // ===========================================================================
  // BROADCASTS (ADMIN & SCOPED PRIMARY CURATOR)
  // ===========================================================================

  async createBroadcast(actor: AuthenticatedUser, dto: CreateBroadcastDto) {
    const isAdmin = actor.role === UserRole.ADMIN;
    if (!isAdmin && actor.role !== UserRole.CURATOR) {
      throw new ForbiddenException(
        'Only Admin and Curators can send notification broadcasts.',
      );
    }

    if (!isAdmin) {
      if (!actor.curatorProfileId) {
        throw new ForbiddenException('Curator profile is not linked.');
      }
      const primaryCount = await this.prisma.curatorStudentAssignment.count({
        where: {
          curatorId: actor.curatorProfileId,
          assignmentRole: CuratorAssignmentRole.PRIMARY,
          isActive: true,
          student: { archivedAt: null },
        },
      });
      if (primaryCount === 0) {
        throw new ForbiddenException(
          'Only Admin or active Primary Curators can send notification broadcasts.',
        );
      }
    }

    let recipientUserIds: string[] = [];

    if (dto.recipientScope === NotificationRecipientScope.ALL_CURATORS) {
      if (!isAdmin) {
        throw new ForbiddenException('Only Admin can broadcast to all curators.');
      }
      const curators = await this.prisma.curatorProfile.findMany({
        where: { archivedAt: null, status: { not: CuratorStatus.INACTIVE } },
        select: { userId: true },
      });
      recipientUserIds = curators.map((c) => c.userId);
    } else if (dto.recipientScope === NotificationRecipientScope.INDIVIDUAL_STUDENT) {
      if (!dto.targetStudentId) {
        throw new BadRequestException(
          'targetStudentId is required for INDIVIDUAL_STUDENT scope.',
        );
      }
      await this.ownershipService.assertCanWriteStudent(
        actor,
        dto.targetStudentId,
        false,
      );
      const stu = await this.prisma.studentProfile.findFirst({
        where: {
          id: dto.targetStudentId,
          archivedAt: null,
          status: StudentStatus.ACTIVE,
        },
        select: { userId: true },
      });
      if (!stu) {
        throw new NotFoundException('Active target student not found.');
      }
      recipientUserIds = [stu.userId];
    } else if (dto.recipientScope === NotificationRecipientScope.GROUP) {
      if (!dto.targetGroupId) {
        throw new BadRequestException(
          'targetGroupId is required for GROUP scope.',
        );
      }
      let primaryStudentIds: string[] | null = null;
      if (!isAdmin) {
        if (!actor.curatorProfileId) {
          throw new ForbiddenException('Curator profile is not linked.');
        }
        primaryStudentIds = await this.ownershipService.getAssignedStudentIds(
          actor.curatorProfileId,
          true,
        );
      }
      const memberships = await this.prisma.studentGroupMembership.findMany({
        where: {
          groupId: dto.targetGroupId,
          leftAt: null,
          student: {
            archivedAt: null,
            status: StudentStatus.ACTIVE,
            ...(primaryStudentIds ? { id: { in: primaryStudentIds } } : {}),
          },
        },
        select: { student: { select: { userId: true } } },
      });
      recipientUserIds = memberships.map((m) => m.student.userId);
    } else {
      // ALL_STUDENTS (Admin: all active students; Curator: own PRIMARY students)
      let primaryStudentIds: string[] | null = null;
      if (!isAdmin) {
        if (!actor.curatorProfileId) {
          throw new ForbiddenException('Curator profile is not linked.');
        }
        primaryStudentIds = await this.ownershipService.getAssignedStudentIds(
          actor.curatorProfileId,
          true,
        );
      }
      const students = await this.prisma.studentProfile.findMany({
        where: {
          archivedAt: null,
          status: StudentStatus.ACTIVE,
          ...(primaryStudentIds ? { id: { in: primaryStudentIds } } : {}),
        },
        select: { userId: true },
      });
      recipientUserIds = students.map((s) => s.userId);
    }

    const uniqueUserIds = Array.from(new Set(recipientUserIds));
    if (uniqueUserIds.length === 0) {
      throw new BadRequestException(
        'No eligible active recipients matched the selected broadcast scope.',
      );
    }
    const eventType = dto.eventType ?? NotificationEventType.NEW_FEEDBACK;

    const broadcast = await this.prisma.notificationBroadcast.create({
      data: {
        senderUserId: actor.id,
        eventType,
        title: dto.title.trim(),
        message: dto.message.trim(),
        recipientScope: dto.recipientScope,
        targetGroupId: dto.targetGroupId ?? null,
        targetStudentId: dto.targetStudentId ?? null,
        totalRecipients: uniqueUserIds.length,
      },
    });

    const defaultTargetHref =
      dto.recipientScope === NotificationRecipientScope.ALL_CURATORS
        ? '/curator/notifications'
        : '/student/notifications';

    for (const uid of uniqueUserIds) {
      await this.dispatch({
        recipientUserId: uid,
        senderUserId: actor.id,
        broadcastId: broadcast.id,
        eventType,
        title: broadcast.title,
        message: broadcast.message,
        targetHref: dto.targetHref ?? defaultTargetHref,
        adminHref: '/admin/notifications',
        sendEmail: true,
      });
    }

    await this.prisma.activityLog.create({
      data: {
        actorUserId: actor.id,
        curatorId: actor.curatorProfileId,
        category: 'notification',
        actionType: 'NOTIFICATION_BROADCAST_SENT',
        actionDescription: `${actor.fullName} sent broadcast "${broadcast.title}" to ${uniqueUserIds.length} recipient(s)`,
        entityType: 'notification_broadcast',
        entityId: broadcast.id,
      },
    });

    return broadcast;
  }

  async listBroadcasts(actor: AuthenticatedUser, page = 1, limit = 20) {
    const where: Prisma.NotificationBroadcastWhereInput = {
      archivedAt: null,
      ...(actor.role === UserRole.ADMIN ? {} : { senderUserId: actor.id }),
    };

    const [rows, total] = await Promise.all([
      this.prisma.notificationBroadcast.findMany({
        where,
        include: {
          sender: { select: { id: true, fullName: true, role: true } },
          targetGroup: { select: { id: true, name: true } },
          targetStudent: {
            select: { id: true, user: { select: { fullName: true } } },
          },
          _count: {
            select: {
              notifications: { where: { isRead: true } },
            },
          },
        },
        orderBy: { sentAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.notificationBroadcast.count({ where }),
    ]);

    return buildPaginatedResponse(
      rows.map((r) => ({
        ...r,
        readCount: r._count.notifications,
      })),
      total,
      page,
      limit,
    );
  }

  // ===========================================================================
  // IDEMPOTENT DEADLINE REMINDERS (3-DAY, 24-HOUR & OVERDUE ESCALATION)
  // ===========================================================================

  async runDeadlineReminders() {
    // PostgreSQL transaction/session advisory lock prevents multi-instance races across replicas
    const lockKey = 88421001;
    let lockAcquired = false;
    try {
      const rows = await this.prisma.$queryRaw<Array<{ acquired: boolean }>>`
        SELECT pg_try_advisory_lock(${lockKey}) AS acquired
      `;
      lockAcquired = Boolean(rows?.[0]?.acquired);
    } catch {
      // Fallback if underlying driver/mock doesn't support pg_try_advisory_lock
      lockAcquired = true;
    }

    if (!lockAcquired) {
      return {
        skippedByLock: true,
        sent3Day: 0,
        sent24Hour: 0,
        sentOverdue: 0,
      };
    }

    try {
      return await this.runDeadlineRemindersLocked();
    } finally {
      await this.prisma
        .$queryRaw`SELECT pg_advisory_unlock(${lockKey})`
        .catch(() => undefined);
    }
  }

  private async runDeadlineRemindersLocked() {
    const settings = await this.prisma.systemSetting.findUnique({
      where: { id: 'default' },
    });
    if (settings && !settings.autoDeadlineReminders) {
      return {
        skippedBySettings: true,
        sent3Day: 0,
        sent24Hour: 0,
        sentOverdue: 0,
      };
    }

    const now = new Date();
    const reminderDays = Math.min(
      30,
      Math.max(1, settings?.deadlineReminderDaysBefore ?? 3),
    );
    const reminderHorizonMs = reminderDays * 24 * 60 * 60 * 1000;
    const hours24Ms = 24 * 60 * 60 * 1000;
    const horizon = new Date(now.getTime() + reminderHorizonMs);
    const shouldAutoEscalateIssue = settings?.escalateOverdueTasks ?? true;

    const deadlines = await this.prisma.deadline.findMany({
      where: {
        archivedAt: null,
        isCompleted: false,
        currentDueAt: { lte: horizon },
        student: { archivedAt: null, status: StudentStatus.ACTIVE },
      },
      include: {
        student: {
          select: {
            id: true,
            userId: true,
            user: { select: { fullName: true } },
            curatorAssignments: {
              where: {
                isActive: true,
                assignmentRole: CuratorAssignmentRole.PRIMARY,
              },
              select: {
                curatorId: true,
                curator: { select: { userId: true } },
              },
            },
          },
        },
        assignment: { select: { id: true, status: true } },
      },
    });

    let sent3Day = 0;
    let sent24Hour = 0;
    let sentOverdue = 0;

    for (const dl of deadlines) {
      // TZ §6.2: If student already submitted on time and work is awaiting review or approved,
      // never falsely flag as overdue or fire reminders!
      if (
        dl.assignment &&
        (dl.assignment.status === AssignmentStatus.SUBMITTED ||
          dl.assignment.status === AssignmentStatus.UNDER_REVIEW ||
          dl.assignment.status === AssignmentStatus.APPROVED)
      ) {
        continue;
      }

      const diffMs = dl.currentDueAt.getTime() - now.getTime();
      const dueDateKey = dl.currentDueAt.toISOString().slice(0, 10);

      if (diffMs <= 0) {
        // Missed deadline -> mark historicalOverdue + escalate assignment + notify student & Primary Curator
        if (!dl.historicalOverdue) {
          await this.prisma.deadline.update({
            where: { id: dl.id },
            data: { historicalOverdue: true },
          });
        }
        if (
          dl.assignment &&
          (dl.assignment.status === AssignmentStatus.ASSIGNED ||
            dl.assignment.status === AssignmentStatus.IN_PROGRESS ||
            dl.assignment.status === AssignmentStatus.REVISION_REQUIRED)
        ) {
          await this.prisma.studentAssignment.update({
            where: { id: dl.assignment.id },
            data: { status: AssignmentStatus.OVERDUE },
          });
        }

        // Auto-create deduplicated OVERDUE_ESCALATION StudentIssue if enabled in SystemSetting
        if (shouldAutoEscalateIssue) {
          await this.backgroundEventService.runOnce(
            {
              idempotencyKey: `escalation:deadline:${dl.id}:${dueDateKey}`,
              queueName: WISE_QUEUES.OVERDUE_ESCALATION,
              jobName: 'OVERDUE_ESCALATION',
              payload: { deadlineId: dl.id, studentId: dl.studentId },
            },
            async () => {
              const existingIssue = await this.prisma.studentIssue.findFirst({
                where: {
                  studentId: dl.studentId,
                  category: 'OVERDUE_ESCALATION',
                  archivedAt: null,
                  status: { in: ['OPEN', 'IN_PROGRESS'] },
                  ...(dl.assignmentId
                    ? { relatedAssignmentId: dl.assignmentId }
                    : { relatedDeadlineId: dl.id }),
                },
                select: { id: true },
              });
              if (!existingIssue) {
                const reporterUserId =
                  dl.student.curatorAssignments[0]?.curator?.userId ??
                  (
                    await this.prisma.user.findFirst({
                      where: { role: UserRole.ADMIN, isActive: true },
                      select: { id: true },
                    })
                  )?.id;
                if (reporterUserId) {
                  await this.prisma.studentIssue.create({
                    data: {
                      studentId: dl.studentId,
                      reportedById: reporterUserId,
                      category: 'OVERDUE_ESCALATION',
                      severity: 'HIGH',
                      status: 'OPEN',
                      title: `Missed deadline: ${dl.title}`.slice(0, 200),
                      description: `Automatically recorded after deadline (${dueDateKey}) passed without submission.`,
                      relatedAssignmentId: dl.assignmentId ?? null,
                      relatedDeadlineId: dl.id,
                    },
                  });
                }
              }
            },
          );
        }

        const studentNotif = await this.dispatch({
          recipientUserId: dl.student.userId,
          eventType: NotificationEventType.OVERDUE,
          title: `Overdue Deadline: ${dl.title}`,
          message: `The deadline "${dl.title}" (${dueDateKey}) has passed. Please complete or contact your curator.`,
          relatedEntityType: 'deadline',
          relatedEntityId: dl.id,
          targetHref: dl.assignmentId
            ? '/student/assignments'
            : '/student/deadlines',
          adminHref: '/admin/deadlines',
          sendEmail: true,
          dedupeKey: `deadline:${dl.id}:overdue:student:${dueDateKey}`,
        });
        if (studentNotif) sentOverdue += 1;

        for (const ca of dl.student.curatorAssignments) {
          await this.dispatch({
            recipientUserId: ca.curator.userId,
            eventType: NotificationEventType.OVERDUE,
            title: `Student Missed Deadline: ${dl.student.user.fullName}`,
            message: `${dl.student.user.fullName} missed "${dl.title}" (due ${dueDateKey}).`,
            relatedEntityType: 'deadline',
            relatedEntityId: dl.id,
            targetHref: '/curator/deadlines',
            adminHref: '/admin/deadlines',
            sendEmail: true,
            dedupeKey: `deadline:${dl.id}:overdue:curator:${ca.curatorId}:${dueDateKey}`,
          });
        }
      } else if (diffMs <= hours24Ms) {
        const notif = await this.dispatch({
          recipientUserId: dl.student.userId,
          eventType: NotificationEventType.DEADLINE_REMINDER,
          title: `Deadline in 24 Hours: ${dl.title}`,
          message: `Reminder: "${dl.title}" is due within 24 hours (${dueDateKey}).`,
          relatedEntityType: 'deadline',
          relatedEntityId: dl.id,
          targetHref: dl.assignmentId
            ? '/student/assignments'
            : '/student/deadlines',
          adminHref: '/admin/deadlines',
          sendEmail: true,
          dedupeKey: `deadline:${dl.id}:24h:${dueDateKey}`,
        });
        if (notif) sent24Hour += 1;
      } else {
        const notif = await this.dispatch({
          recipientUserId: dl.student.userId,
          eventType: NotificationEventType.DEADLINE_REMINDER,
          title: `Upcoming Deadline (3 Days): ${dl.title}`,
          message: `Reminder: "${dl.title}" is due on ${dueDateKey}.`,
          relatedEntityType: 'deadline',
          relatedEntityId: dl.id,
          targetHref: dl.assignmentId
            ? '/student/assignments'
            : '/student/deadlines',
          adminHref: '/admin/deadlines',
          sendEmail: true,
          dedupeKey: `deadline:${dl.id}:3d:${dueDateKey}`,
        });
        if (notif) sent3Day += 1;
      }
    }

    return {
      skippedBySettings: false,
      checkedDeadlines: deadlines.length,
      sent3Day,
      sent24Hour,
      sentOverdue,
    };
  }
}
