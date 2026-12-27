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
  MeetingStatus,
  MentorStatus,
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
  SendStaffReminderDto,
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
      void this.runStudentInactivityReminders().catch((err) => {
        this.logger.warn(
          `Scheduled student inactivity reminder tick failed: ${err instanceof Error ? err.message : String(err)}`,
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
      case NotificationEventType.MEETING_REMINDER:
        return prefs.deadlineReminders;
      case NotificationEventType.MEETING_BOOKED:
      case NotificationEventType.MEETING_UPDATED:
      case NotificationEventType.MEETING_CANCELLED:
      case NotificationEventType.MEETING_NOTES_PUBLISHED:
      case NotificationEventType.MEETING_FOLLOWUP_CREATED:
        return prefs.feedbackAlerts;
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
      case NotificationEventType.STUDENT_INACTIVITY_REMINDER:
        return prefs.overdueAlerts;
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
      // Explicit staff broadcasts (announcements), manual admin reminders, and individual curator/admin notes are always delivered in-app
      const isMandatoryDelivery =
        Boolean(params.broadcastId) ||
        params.relatedEntityType === 'CuratorNote' ||
        params.relatedEntityType === 'StaffReminder' ||
        params.relatedEntityType === 'goal' ||
        (Boolean(params.senderUserId) &&
          params.eventType === NotificationEventType.STUDENT_INACTIVITY_REMINDER);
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
    if (!isAdmin && actor.role !== UserRole.CURATOR && actor.role !== UserRole.MENTOR) {
      throw new ForbiddenException(
        'Only Admin, Curators, and Mentors can send notification broadcasts.',
      );
    }

    if (!isAdmin) {
      await this.ownershipService.assertHasActivePrimaryStudents(
        actor,
        'Only Admin, active Primary Curators, or assigned Mentors can send notification broadcasts.',
      );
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
    } else if (dto.recipientScope === NotificationRecipientScope.ALL_MENTORS) {
      if (!isAdmin) {
        throw new ForbiddenException('Only Admin can broadcast to all mentors.');
      }
      const mentors = await this.prisma.mentorProfile.findMany({
        where: { archivedAt: null, status: { not: MentorStatus.INACTIVE } },
        select: { userId: true },
      });
      recipientUserIds = mentors.map((m) => m.userId);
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
        if (actor.role === UserRole.CURATOR && !actor.curatorProfileId) {
          throw new ForbiddenException('Curator profile is not linked.');
        }
        if (actor.role === UserRole.MENTOR && !actor.mentorProfileId) {
          throw new ForbiddenException('Mentor profile is not linked.');
        }
        primaryStudentIds = await this.ownershipService.getAccessibleStudentIds(
          actor,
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
        if (actor.role === UserRole.CURATOR && !actor.curatorProfileId) {
          throw new ForbiddenException('Curator profile is not linked.');
        }
        if (actor.role === UserRole.MENTOR && !actor.mentorProfileId) {
          throw new ForbiddenException('Mentor profile is not linked.');
        }
        primaryStudentIds = await this.ownershipService.getAccessibleStudentIds(
          actor,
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
        : dto.recipientScope === NotificationRecipientScope.ALL_MENTORS
          ? '/mentor/notifications'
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
  // DIRECT ADMIN REMINDERS TO SELECTED CURATORS & MENTORS
  // ===========================================================================

  async sendStaffReminder(
    actor: AuthenticatedUser,
    dto: SendStaffReminderDto,
  ) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException(
        'Only Admin can send direct reminders to curators and mentors.',
      );
    }

    const curatorIds = Array.isArray(dto.curatorIds)
      ? Array.from(new Set(dto.curatorIds.filter(Boolean)))
      : [];
    const mentorIds = Array.isArray(dto.mentorIds)
      ? Array.from(new Set(dto.mentorIds.filter(Boolean)))
      : [];

    if (curatorIds.length === 0 && mentorIds.length === 0) {
      throw new BadRequestException(
        'Please select at least one curator or mentor to remind.',
      );
    }

    const [curators, mentors] = await Promise.all([
      curatorIds.length > 0
        ? this.prisma.curatorProfile.findMany({
            where: {
              id: { in: curatorIds },
              archivedAt: null,
              status: { not: CuratorStatus.INACTIVE },
            },
            select: { id: true, userId: true },
          })
        : Promise.resolve([]),
      mentorIds.length > 0
        ? this.prisma.mentorProfile.findMany({
            where: {
              id: { in: mentorIds },
              archivedAt: null,
              status: { not: MentorStatus.INACTIVE },
            },
            select: { id: true, userId: true },
          })
        : Promise.resolve([]),
    ]);

    const targets: Array<{ userId: string; role: 'CURATOR' | 'MENTOR' }> = [];
    const seenUsers = new Set<string>();

    for (const c of curators) {
      if (!seenUsers.has(c.userId)) {
        seenUsers.add(c.userId);
        targets.push({ userId: c.userId, role: 'CURATOR' });
      }
    }
    for (const m of mentors) {
      if (!seenUsers.has(m.userId)) {
        seenUsers.add(m.userId);
        targets.push({ userId: m.userId, role: 'MENTOR' });
      }
    }

    if (targets.length === 0) {
      throw new BadRequestException(
        'No active curators or mentors matched your selection.',
      );
    }

    const cleanTitle = dto.title.trim();
    const cleanMessage = dto.message.trim();
    const relatedEntityType = dto.studentId ? 'StudentProfile' : 'StaffReminder';
    const relatedEntityId = dto.studentId ?? undefined;

    let deliveredCount = 0;
    for (const target of targets) {
      const targetHref = dto.studentId
        ? target.role === 'MENTOR'
          ? `/mentor/students/${dto.studentId}`
          : `/curator/students/${dto.studentId}`
        : target.role === 'MENTOR'
          ? '/mentor/notifications'
          : '/curator/notifications';

      const res = await this.dispatch({
        recipientUserId: target.userId,
        senderUserId: actor.id,
        eventType: NotificationEventType.STUDENT_INACTIVITY_REMINDER,
        title: cleanTitle,
        message: cleanMessage,
        relatedEntityType,
        relatedEntityId,
        targetHref,
        adminHref: dto.studentId
          ? `/admin/students/${dto.studentId}`
          : '/admin/notifications',
        sendEmail: true,
      });
      if (res) deliveredCount += 1;
    }

    await this.prisma.activityLog.create({
      data: {
        actorUserId: actor.id,
        studentId: dto.studentId ?? null,
        category: 'notification',
        actionType: 'STAFF_REMINDER_SENT',
        actionDescription: `${actor.fullName} sent reminder "${cleanTitle}" to ${targets.length} staff member(s) (curators: ${curators.length}, mentors: ${mentors.length})`,
        entityType: relatedEntityType,
        entityId: dto.studentId ?? actor.id,
      },
    });

    return {
      deliveredCount: deliveredCount || targets.length,
      curatorCount: curators.length,
      mentorCount: mentors.length,
    };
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
        sent3Hour: 0,
        sentOverdue: 0,
        sentMeetingReminders: 0,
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
        sent3Hour: 0,
        sentOverdue: 0,
        sentMeetingReminders: 0,
      };
    }

    const now = new Date();
    const reminderDays = Math.min(
      30,
      Math.max(1, settings?.deadlineReminderDaysBefore ?? 3),
    );
    const reminderHorizonMs = reminderDays * 24 * 60 * 60 * 1000;
    const hours24Ms = 24 * 60 * 60 * 1000;
    const hours3Ms = 3 * 60 * 60 * 1000;
    const horizon = new Date(now.getTime() + reminderHorizonMs);
    const shouldAutoEscalateIssue = settings?.escalateOverdueTasks ?? true;

    const formatTz = (date: Date, tz?: string | null): string => {
      try {
        return new Intl.DateTimeFormat('en-US', {
          timeZone: tz || 'UTC',
          year: 'numeric',
          month: 'short',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        }).format(date);
      } catch {
        return date.toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
      }
    };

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
            user: { select: { fullName: true, timezone: true } },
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
        assignment: {
          select: {
            id: true,
            status: true,
            actualSubmittedAt: true,
            creatorRole: true,
            assignedById: true,
            responsibleReviewerId: true,
            lastMissedDeadlineAt: true,
            assignedBy: { select: { id: true, role: true } },
            responsibleReviewer: { select: { id: true, role: true } },
            mentor: { select: { id: true, userId: true } },
            curator: { select: { id: true, userId: true } },
          },
        },
      },
    });

    let sent3Day = 0;
    let sent24Hour = 0;
    let sent3Hour = 0;
    let sentOverdue = 0;

    for (const dl of deadlines) {
      // TZ §6.2: If student already submitted on time and work is awaiting review, approved,
      // or returned for revision after an on-time first submission, never falsely flag as overdue!
      const submittedBeforeDue = Boolean(
        dl.assignment?.actualSubmittedAt &&
          dl.assignment.actualSubmittedAt.getTime() <= dl.currentDueAt.getTime(),
      );
      if (
        dl.assignment &&
        (dl.assignment.status === AssignmentStatus.REQUIRES_CHECK ||
          dl.assignment.status === AssignmentStatus.SUBMITTED ||
          dl.assignment.status === AssignmentStatus.UNDER_REVIEW ||
          dl.assignment.status === AssignmentStatus.APPROVED ||
          dl.assignment.status === AssignmentStatus.NOT_ACCEPTED ||
          (dl.assignment.status === AssignmentStatus.REVISION_REQUIRED &&
            submittedBeforeDue))
      ) {
        continue;
      }

      const diffMs = dl.currentDueAt.getTime() - now.getTime();
      const dueDateKey = dl.currentDueAt.toISOString().slice(0, 10);
      const dueStampKey = dl.currentDueAt.toISOString();
      const eventLabel = dl.assignmentId ? 'Task Deadline' : 'General Deadline';
      const studentTzFormatted = formatTz(dl.currentDueAt, dl.student.user?.timezone);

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
            dl.assignment.status === AssignmentStatus.REVISION_REQUIRED ||
            dl.assignment.status === AssignmentStatus.OVERDUE)
        ) {
          const alreadyCountedForThisDeadline =
            Boolean(dl.assignment.lastMissedDeadlineAt) &&
            dl.assignment.lastMissedDeadlineAt!.getTime() >=
              dl.currentDueAt.getTime();
          // Atomic conditional update prevents racing with a concurrent on-time student submission
          const escalated = await this.prisma.studentAssignment.updateMany({
            where: {
              id: dl.assignment.id,
              actualSubmittedAt: null,
              status: {
                in: [
                  AssignmentStatus.ASSIGNED,
                  AssignmentStatus.IN_PROGRESS,
                  AssignmentStatus.REVISION_REQUIRED,
                  AssignmentStatus.OVERDUE,
                ],
              },
            },
            data: {
              status: AssignmentStatus.OVERDUE,
              ...(!alreadyCountedForThisDeadline
                ? {
                    missedDeadlineCount: { increment: 1 },
                    lastMissedDeadlineAt: now,
                  }
                : {}),
            },
          });
          if (escalated.count === 0) {
            // Assignment was concurrently submitted before escalation executed — skip overdue alert
            continue;
          }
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

        const ownerReviewerId =
          dl.assignment?.responsibleReviewerId ??
          dl.assignment?.assignedById ??
          dl.assignment?.mentor?.userId ??
          dl.assignment?.curator?.userId ??
          null;
        const ownerReviewerRole =
          dl.assignment?.responsibleReviewer?.role ??
          dl.assignment?.assignedBy?.role ??
          dl.assignment?.creatorRole ??
          null;

        if (dl.assignment && ownerReviewerId) {
          const staffHref =
            ownerReviewerRole === UserRole.MENTOR
              ? '/mentor/deadlines'
              : ownerReviewerRole === UserRole.ADMIN
                ? '/admin/deadlines'
                : '/curator/deadlines';
          await this.dispatch({
            recipientUserId: ownerReviewerId,
            eventType: NotificationEventType.OVERDUE,
            title: `Student Missed Deadline: ${dl.student.user.fullName}`,
            message: `${dl.student.user.fullName} missed "${dl.title}" (due ${dueDateKey}).`,
            relatedEntityType: 'deadline',
            relatedEntityId: dl.id,
            targetHref: staffHref,
            adminHref: '/admin/deadlines',
            sendEmail: true,
            dedupeKey: `deadline:${dl.id}:overdue:reviewer:${ownerReviewerId}:${dueDateKey}`,
          });
        } else {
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
        }
      } else if (diffMs <= hours3Ms) {
        const notif = await this.dispatch({
          recipientUserId: dl.student.userId,
          eventType: NotificationEventType.DEADLINE_REMINDER,
          title: `3 Hours Left (${eventLabel}): ${dl.title}`,
          message: `${eventLabel} "${dl.title}" is due in less than 3 hours (${studentTzFormatted}).`,
          relatedEntityType: 'deadline',
          relatedEntityId: dl.id,
          targetHref: dl.assignmentId
            ? '/student/assignments'
            : '/student/deadlines',
          adminHref: '/admin/deadlines',
          sendEmail: true,
          dedupeKey: `deadline:${dl.id}:3h:${dueStampKey}`,
        });
        if (notif) sent3Hour += 1;
      } else if (diffMs <= hours24Ms) {
        const notif = await this.dispatch({
          recipientUserId: dl.student.userId,
          eventType: NotificationEventType.DEADLINE_REMINDER,
          title: `1 Day Left (${eventLabel}): ${dl.title}`,
          message: `Reminder: ${eventLabel} "${dl.title}" is due within 24 hours (${studentTzFormatted}).`,
          relatedEntityType: 'deadline',
          relatedEntityId: dl.id,
          targetHref: dl.assignmentId
            ? '/student/assignments'
            : '/student/deadlines',
          adminHref: '/admin/deadlines',
          sendEmail: true,
          dedupeKey: `deadline:${dl.id}:24h:${dueStampKey}`,
        });
        if (notif) sent24Hour += 1;
      } else {
        const notif = await this.dispatch({
          recipientUserId: dl.student.userId,
          eventType: NotificationEventType.DEADLINE_REMINDER,
          title: `3 Days Left (${eventLabel}): ${dl.title}`,
          message: `Reminder: ${eventLabel} "${dl.title}" is due in ~3 days (${studentTzFormatted}).`,
          relatedEntityType: 'deadline',
          relatedEntityId: dl.id,
          targetHref: dl.assignmentId
            ? '/student/assignments'
            : '/student/deadlines',
          adminHref: '/admin/deadlines',
          sendEmail: true,
          dedupeKey: `deadline:${dl.id}:3d:${dueStampKey}`,
        });
        if (notif) sent3Day += 1;
      }
    }

    // Also run automatic 3d / 1d / 3h reminders for active scheduled/rescheduled Meetings
    const meetingsHorizon = new Date(now.getTime() + 3 * hours24Ms);
    const upcomingMeetings = this.prisma.meeting?.findMany
      ? await this.prisma.meeting.findMany({
          where: {
            archivedAt: null,
            status: { in: [MeetingStatus.SCHEDULED, MeetingStatus.RESCHEDULED] },
            scheduledStartAt: { gt: now, lte: meetingsHorizon },
          },
          include: {
            student: {
              select: {
                userId: true,
                user: { select: { fullName: true, timezone: true } },
              },
            },
            curator: {
              select: {
                userId: true,
                user: { select: { fullName: true, timezone: true } },
              },
            },
            mentor: {
              select: {
                userId: true,
                user: { select: { fullName: true, timezone: true } },
              },
            },
          },
        })
      : [];

    let sentMeetingReminders = 0;
    for (const mtg of upcomingMeetings) {
      const diffMs = mtg.scheduledStartAt.getTime() - now.getTime();
      const interval =
        diffMs <= hours3Ms ? '3h' : diffMs <= hours24Ms ? '24h' : '3d';
      const remainingLabel =
        interval === '3h'
          ? 'in less than 3 hours'
          : interval === '24h'
            ? 'in 1 day'
            : 'in 3 days';
      const startStamp = mtg.scheduledStartAt.toISOString();

      const participants: Array<{ userId: string; tz?: string | null; href: string }> = [
        {
          userId: mtg.student.userId,
          tz: mtg.student.user?.timezone,
          href: '/student/meetings',
        },
      ];
      if (mtg.curator) {
        participants.push({
          userId: mtg.curator.userId,
          tz: mtg.curator.user?.timezone,
          href: '/curator/meetings',
        });
      }
      if (mtg.mentor) {
        participants.push({
          userId: mtg.mentor.userId,
          tz: mtg.mentor.user?.timezone,
          href: '/mentor/meetings',
        });
      }

      for (const p of participants) {
        const res = await this.dispatch({
          recipientUserId: p.userId,
          eventType: NotificationEventType.MEETING_REMINDER,
          title: `Upcoming Meeting (${interval === '3h' ? '3 Hours' : interval === '24h' ? '1 Day' : '3 Days'}): ${mtg.title}`,
          message: `Meeting "${mtg.title}" starts ${remainingLabel} (${formatTz(mtg.scheduledStartAt, p.tz)}).`,
          relatedEntityType: 'meeting',
          relatedEntityId: mtg.id,
          targetHref: p.href,
          adminHref: '/admin/meetings',
          sendEmail: true,
          dedupeKey: `meeting:${mtg.id}:${interval}:${startStamp}:${p.userId}`,
        });
        if (res) sentMeetingReminders += 1;
      }
    }

    return {
      skippedBySettings: false,
      checkedDeadlines: deadlines.length,
      checkedMeetings: upcomingMeetings.length,
      sent3Day,
      sent24Hour,
      sent3Hour,
      sentOverdue,
      sentMeetingReminders,
    };
  }

  // ===========================================================================
  // STUDENT INACTIVITY REMINDERS FOR CURATORS & ADMINS (>2 DAYS WITHOUT WORK)
  // ===========================================================================

  async runStudentInactivityReminders() {
    const lockKey = 88421002;
    let lockAcquired = false;
    try {
      const rows = await this.prisma.$queryRaw<Array<{ acquired: boolean }>>`
        SELECT pg_try_advisory_lock(${lockKey}) AS acquired
      `;
      lockAcquired = Boolean(rows?.[0]?.acquired);
    } catch {
      lockAcquired = true;
    }

    if (!lockAcquired) {
      return {
        skippedByLock: true,
        checkedAssignments: 0,
        sentReminders: 0,
        sentAdminReminders: 0,
      };
    }

    try {
      return await this.runStudentInactivityRemindersLocked();
    } finally {
      await this.prisma
        .$queryRaw`SELECT pg_advisory_unlock(${lockKey})`
        .catch(() => undefined);
    }
  }

  private async runStudentInactivityRemindersLocked() {
    const thresholdDays = Math.max(
      1,
      Number(this.configService.get<number>('INACTIVITY_REMINDER_DAYS', 2)) || 2,
    );
    const cooldownHours = Math.max(
      12,
      Number(
        this.configService.get<number>('INACTIVITY_REMINDER_COOLDOWN_HOURS', 72),
      ) || 72,
    );
    const thresholdMs = thresholdDays * 24 * 60 * 60 * 1000;
    const cooldownMs = cooldownHours * 60 * 60 * 1000;
    const now = new Date();
    const nowMs = now.getTime();

    const activeAssignments = await this.prisma.curatorStudentAssignment.findMany({
      where: {
        isActive: true,
        assignmentRole: CuratorAssignmentRole.PRIMARY,
        student: {
          archivedAt: null,
          status: StudentStatus.ACTIVE,
        },
        curator: {
          archivedAt: null,
          status: CuratorStatus.ACTIVE,
          user: { isActive: true, archivedAt: null },
        },
      },
      include: {
        student: {
          select: {
            id: true,
            lastCuratorActivityAt: true,
            user: { select: { fullName: true } },
          },
        },
        curator: {
          select: {
            id: true,
            userId: true,
            user: { select: { fullName: true } },
          },
        },
      },
    });

    const activeAdmins = this.prisma.user?.findMany
      ? await this.prisma.user.findMany({
          where: {
            role: UserRole.ADMIN,
            isActive: true,
            archivedAt: null,
          },
          select: { id: true },
        })
      : [];

    let sentReminders = 0;
    let sentAdminReminders = 0;

    for (const assignment of activeAssignments) {
      const lastWorkMs = Math.max(
        assignment.assignedAt.getTime(),
        assignment.student.lastCuratorActivityAt?.getTime() ?? 0,
      );
      const inactiveMs = nowMs - lastWorkMs;

      if (inactiveMs <= thresholdMs) {
        continue;
      }

      if (
        assignment.lastInactivityReminderAt &&
        assignment.lastInactivityReminderAt.getTime() > lastWorkMs &&
        nowMs - assignment.lastInactivityReminderAt.getTime() < cooldownMs
      ) {
        continue;
      }

      const inactiveDays = Math.max(
        thresholdDays,
        Math.floor(inactiveMs / (24 * 60 * 60 * 1000)),
      );
      const baselineKey = new Date(lastWorkMs).toISOString().slice(0, 10);
      const bucket = Math.floor(inactiveMs / cooldownMs);
      const dedupeKey = `inactivity:${assignment.id}:${baselineKey}:${bucket}`;
      const curatorName = assignment.curator.user?.fullName || 'Primary Curator';

      const dispatched = await this.dispatch({
        recipientUserId: assignment.curator.userId,
        eventType: NotificationEventType.STUDENT_INACTIVITY_REMINDER,
        title: `Student Inactivity Reminder: ${assignment.student.user.fullName}`,
        message: `No meaningful curator workflow activity has been recorded for ${assignment.student.user.fullName} in ${inactiveDays} day(s). Please check in, review submissions, or update their plan.`,
        relatedEntityType: 'StudentProfile',
        relatedEntityId: assignment.student.id,
        targetHref: `/curator/students/${assignment.student.id}`,
        adminHref: `/admin/students/${assignment.student.id}`,
        sendEmail: true,
        dedupeKey,
      });

      const remindQuery = new URLSearchParams({
        remind: '1',
        curatorId: assignment.curator.id,
        studentId: assignment.student.id,
        studentName: assignment.student.user.fullName,
        inactiveDays: String(inactiveDays),
      }).toString();

      let adminDispatchedAny = false;
      for (const admin of activeAdmins) {
        if (admin.id === assignment.curator.userId) continue;
        const adminNotif = await this.dispatch({
          recipientUserId: admin.id,
          eventType: NotificationEventType.STUDENT_INACTIVITY_REMINDER,
          title: `No Activity (>2d): ${assignment.student.user.fullName}`,
          message: `No work has been recorded for ${assignment.student.user.fullName} in ${inactiveDays} day(s). Curator: ${curatorName}. Click "Remind" to send a reminder to the curator.`,
          relatedEntityType: 'StudentProfile',
          relatedEntityId: assignment.student.id,
          targetHref: `/admin/students/${assignment.student.id}`,
          adminHref: `/admin/notifications?${remindQuery}`,
          sendEmail: false,
          dedupeKey: `inactivity-admin:${assignment.id}:${baselineKey}:${bucket}:${admin.id}`,
        });
        if (adminNotif) {
          sentAdminReminders += 1;
          adminDispatchedAny = true;
        }
      }

      if (dispatched || adminDispatchedAny) {
        if (dispatched) sentReminders += 1;
        await this.prisma.curatorStudentAssignment.update({
          where: { id: assignment.id },
          data: { lastInactivityReminderAt: now },
        });
      }
    }

    return {
      skippedByLock: false,
      checkedAssignments: activeAssignments.length,
      sentReminders,
      sentAdminReminders,
    };
  }
}
