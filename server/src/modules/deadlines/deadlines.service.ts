import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  AssignmentStatus,
  CuratorAssignmentRole,
  NotificationEventType,
  Prisma,
  StudentStatus,
  UserRole,
} from '@prisma/client';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { OwnershipService } from '../../common/services/ownership.service';
import { computeDaysLateUtc } from '../../common/utils/date-time.util';
import {
  NON_OVERDUE_ASSIGNMENT_STATUSES,
  resolveAssignmentOwnerRole,
} from '../../common/utils/overdue.util';
import { buildPaginatedResponse } from '../../common/utils/pagination.util';
import { PrismaService } from '../../prisma/prisma.service';
import { GoogleCalendarService } from '../google-calendar/google-calendar.service';
import { NotificationsService } from '../notifications/notifications.service';
import {
  CreateDeadlineDto,
  ListDeadlinesQueryDto,
  RescheduleDeadlineDto,
  UpdateDeadlineDto,
} from './dto/deadlines.dto';

const SAFE_USER = {
  id: true,
  fullName: true,
  email: true,
  role: true,
} as const;

const DEADLINE_INCLUDE = {
  student: {
    select: {
      id: true,
      userId: true,
      user: { select: SAFE_USER },
    },
  },
  assignment: {
    select: {
      id: true,
      title: true,
      status: true,
      creatorRole: true,
      curatorId: true,
      mentorId: true,
      assignedBy: { select: SAFE_USER },
      curator: { select: { id: true, user: { select: SAFE_USER } } },
      mentor: { select: { id: true, user: { select: SAFE_USER } } },
    },
  },
  goal: { select: { id: true, title: true } },
  application: {
    select: {
      id: true,
      university: { select: { id: true, name: true } },
    },
  },
  createdBy: { select: SAFE_USER },
  history: {
    include: { changedBy: { select: SAFE_USER } },
    orderBy: { changedAt: 'desc' as const },
  },
} satisfies Prisma.DeadlineInclude;

@Injectable()
export class DeadlinesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ownershipService: OwnershipService,
    private readonly notificationsService: NotificationsService,
    @Optional() private readonly googleCalendar?: GoogleCalendarService,
  ) {}

  private enrichDeadline<
    T extends {
      currentDueAt: Date;
      isCompleted: boolean;
      actualCompletedAt: Date | null;
      studentId: string;
    },
  >(dl: T, assignmentRole: CuratorAssignmentRole | null = null) {
    const now = new Date();
    const reference = dl.actualCompletedAt ?? now;
    const daysLate = dl.isCompleted
      ? dl.actualCompletedAt
        ? computeDaysLateUtc(dl.currentDueAt, dl.actualCompletedAt)
        : 0
      : computeDaysLateUtc(dl.currentDueAt, reference);
    const assignmentMeta = (
      dl as {
        assignment?: {
          status?: string;
          creatorRole?: UserRole | null;
          curatorId?: string | null;
          mentorId?: string | null;
          assignedBy?: { fullName?: string | null; role?: UserRole | null } | null;
          curator?: { id: string; user?: { fullName?: string | null } | null } | null;
          mentor?: { id: string; user?: { fullName?: string | null } | null } | null;
        } | null;
        createdBy?: { fullName?: string | null; role?: UserRole | null } | null;
      }
    ).assignment;
    const createdByMeta = (
      dl as {
        createdBy?: { fullName?: string | null; role?: UserRole | null } | null;
      }
    ).createdBy;
    const assignmentStatus = assignmentMeta?.status;
    const ownerRole: UserRole = assignmentMeta
      ? resolveAssignmentOwnerRole(assignmentMeta)
      : (createdByMeta?.role ?? UserRole.ADMIN);
    const ownerName =
      assignmentMeta?.assignedBy?.fullName ??
      (ownerRole === UserRole.MENTOR
        ? assignmentMeta?.mentor?.user?.fullName
        : ownerRole === UserRole.CURATOR
          ? assignmentMeta?.curator?.user?.fullName
          : null) ??
      createdByMeta?.fullName ??
      null;
    const isSubmittedAwaitingReview =
      assignmentStatus === 'REQUIRES_CHECK' ||
      assignmentStatus === 'SUBMITTED' ||
      assignmentStatus === 'UNDER_REVIEW' ||
      assignmentStatus === 'APPROVED' ||
      assignmentStatus === 'NOT_ACCEPTED';
    return {
      ...dl,
      ownerRole,
      ownerName,
      curatorId: assignmentMeta?.curatorId ?? null,
      mentorId: assignmentMeta?.mentorId ?? null,
      isOverdue:
        !dl.isCompleted &&
        !isSubmittedAwaitingReview &&
        dl.currentDueAt.getTime() < now.getTime(),
      daysLate,
      assignmentRole,
    };
  }

  async findAll(actor: AuthenticatedUser, query: ListDeadlinesQueryDto) {
    let curatorRoleMap: Map<string, CuratorAssignmentRole> | null = null;
    const scopeWhere: Prisma.DeadlineWhereInput = { archivedAt: null };

    if (actor.role === UserRole.STUDENT) {
      if (!actor.studentProfileId) {
        return {
          ...buildPaginatedResponse([], 0, query.page ?? 1, query.limit ?? 20),
          summary: { total: 0, overdue: 0, upcoming7d: 0, completed: 0 },
        };
      }
      scopeWhere.studentId = actor.studentProfileId;
    } else if (actor.role === UserRole.CURATOR) {
      if (!actor.curatorProfileId) {
        return {
          ...buildPaginatedResponse([], 0, query.page ?? 1, query.limit ?? 20),
          summary: { total: 0, overdue: 0, upcoming7d: 0, completed: 0 },
        };
      }
      curatorRoleMap = await this.ownershipService.getAssignedStudentRoleMap(
        actor.curatorProfileId,
      );
      const assignedIds = Array.from(curatorRoleMap.keys());
      if (assignedIds.length === 0) {
        return {
          ...buildPaginatedResponse([], 0, query.page ?? 1, query.limit ?? 20),
          summary: { total: 0, overdue: 0, upcoming7d: 0, completed: 0 },
        };
      }
      if (query.studentId) {
        if (!curatorRoleMap.has(query.studentId)) {
          throw new ForbiddenException(
            'You do not have permission to view deadlines for this student.',
          );
        }
        scopeWhere.studentId = query.studentId;
      } else {
        scopeWhere.studentId = { in: assignedIds };
      }
    } else if (actor.role === UserRole.MENTOR) {
      if (!actor.mentorProfileId) {
        return {
          ...buildPaginatedResponse([], 0, query.page ?? 1, query.limit ?? 20),
          summary: { total: 0, overdue: 0, upcoming7d: 0, completed: 0 },
        };
      }
      const assignedIds = await this.ownershipService.getMentorAssignedStudentIds(
        actor.mentorProfileId,
      );
      if (assignedIds.length === 0) {
        return {
          ...buildPaginatedResponse([], 0, query.page ?? 1, query.limit ?? 20),
          summary: { total: 0, overdue: 0, upcoming7d: 0, completed: 0 },
        };
      }
      if (query.studentId) {
        if (!assignedIds.includes(query.studentId)) {
          throw new ForbiddenException(
            'You do not have permission to view deadlines for this student.',
          );
        }
        scopeWhere.studentId = query.studentId;
      } else {
        scopeWhere.studentId = { in: assignedIds };
      }
    } else if (query.studentId) {
      scopeWhere.studentId = query.studentId;
    }

    const now = new Date();
    const startOfToday = new Date(now);
    startOfToday.setHours(0, 0, 0, 0);
    const endOfToday = new Date(now);
    endOfToday.setHours(23, 59, 59, 999);
    const in7Days = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

    const andClauses: Prisma.DeadlineWhereInput[] = [];
    if (query.ownerRole === 'MENTOR') {
      andClauses.push({
        OR: [
          { assignment: { creatorRole: UserRole.MENTOR } },
          { assignment: { mentorId: { not: null } } },
          { assignmentId: null, createdBy: { role: UserRole.MENTOR } },
        ],
      });
    } else if (query.ownerRole === 'CURATOR') {
      andClauses.push({
        OR: [
          { assignment: { creatorRole: UserRole.CURATOR } },
          { assignment: { curatorId: { not: null }, mentorId: null } },
          { assignmentId: null, createdBy: { role: UserRole.CURATOR } },
        ],
      });
    } else if (query.ownerRole === 'ADMIN') {
      andClauses.push({
        OR: [
          { assignment: { creatorRole: UserRole.ADMIN } },
          { assignmentId: null, createdBy: { role: UserRole.ADMIN } },
        ],
      });
    }
    if (query.mentorId) {
      andClauses.push({
        OR: [
          { assignment: { mentorId: query.mentorId } },
          {
            assignmentId: null,
            createdBy: { mentorProfile: { id: query.mentorId } },
          },
        ],
      });
    }
    if (query.curatorId) {
      andClauses.push({
        OR: [
          { assignment: { curatorId: query.curatorId } },
          {
            assignmentId: null,
            createdBy: { curatorProfile: { id: query.curatorId } },
          },
        ],
      });
    }

    const notSubmittedAssignmentClause: Prisma.DeadlineWhereInput = {
      OR: [
        { assignmentId: null },
        {
          assignment: {
            status: { notIn: [...NON_OVERDUE_ASSIGNMENT_STATUSES] },
          },
        },
      ],
    };

    const filterWhere: Prisma.DeadlineWhereInput = {
      ...scopeWhere,
      ...(andClauses.length > 0 || query.overdueOnly
        ? {
            AND: [
              ...andClauses,
              ...(query.overdueOnly ? [notSubmittedAssignmentClause] : []),
            ],
          }
        : {}),
      ...(query.category
        ? { category: { equals: query.category, mode: 'insensitive' } }
        : {}),
      ...(query.completed !== undefined ? { isCompleted: query.completed } : {}),
      ...(query.urgentOnly ? { isUrgent: true } : {}),
      ...(query.overdueOnly
        ? { isCompleted: false, currentDueAt: { lt: now } }
        : {}),
      ...(query.upcomingOnly
        ? { isCompleted: false, currentDueAt: { gte: now } }
        : {}),
      ...(query.todayOnly
        ? {
            isCompleted: false,
            currentDueAt: { gte: startOfToday, lte: endOfToday },
          }
        : {}),
      ...(query.from || query.to
        ? {
            currentDueAt: {
              ...(query.from ? { gte: new Date(query.from) } : {}),
              ...(query.to ? { lte: new Date(query.to) } : {}),
            },
          }
        : {}),
      ...(query.search?.trim()
        ? {
            OR: [
              { title: { contains: query.search.trim(), mode: 'insensitive' } },
              { category: { contains: query.search.trim(), mode: 'insensitive' } },
              {
                student: {
                  user: {
                    fullName: {
                      contains: query.search.trim(),
                      mode: 'insensitive',
                    },
                  },
                },
              },
            ],
          }
        : {}),
    };

    const page = query.page ?? 1;
    const limit = query.limit ?? 50;

    const [
      rows,
      total,
      totalScoped,
      overdueCount,
      upcomingCount,
      upcoming7dCount,
      todayCount,
      completedCount,
    ] = await Promise.all([
      this.prisma.deadline.findMany({
        where: filterWhere,
        include: DEADLINE_INCLUDE,
        orderBy: [{ isCompleted: 'asc' }, { currentDueAt: 'asc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.deadline.count({ where: filterWhere }),
      this.prisma.deadline.count({ where: scopeWhere }),
      this.prisma.deadline.count({
        where: {
          ...scopeWhere,
          isCompleted: false,
          currentDueAt: { lt: now },
          AND: [notSubmittedAssignmentClause],
        },
      }),
      this.prisma.deadline.count({
        where: { ...scopeWhere, isCompleted: false, currentDueAt: { gte: now } },
      }),
      this.prisma.deadline.count({
        where: {
          ...scopeWhere,
          isCompleted: false,
          currentDueAt: { gte: now, lte: in7Days },
        },
      }),
      this.prisma.deadline.count({
        where: {
          ...scopeWhere,
          isCompleted: false,
          currentDueAt: { gte: startOfToday, lte: endOfToday },
        },
      }),
      this.prisma.deadline.count({
        where: { ...scopeWhere, isCompleted: true },
      }),
    ]);

    const enriched = rows.map((r) =>
      this.enrichDeadline(
        r,
        curatorRoleMap ? (curatorRoleMap.get(r.studentId) ?? null) : null,
      ),
    );

    return {
      ...buildPaginatedResponse(enriched, total, page, limit),
      summary: {
        total: totalScoped,
        overdue: overdueCount,
        upcoming: upcomingCount,
        upcoming7d: upcoming7dCount,
        today: todayCount,
        completed: completedCount,
      },
    };
  }

  async findByStudent(actor: AuthenticatedUser, studentId: string) {
    await this.ownershipService.assertCanReadStudent(actor, studentId);
    const assignmentRole =
      actor.role === UserRole.CURATOR && actor.curatorProfileId
        ? await this.ownershipService.getActiveCuratorAssignmentRole(
            actor.curatorProfileId,
            studentId,
          )
        : null;

    const rows = await this.prisma.deadline.findMany({
      where: { studentId, archivedAt: null },
      include: DEADLINE_INCLUDE,
      orderBy: { currentDueAt: 'asc' },
    });

    return rows.map((r) => this.enrichDeadline(r, assignmentRole));
  }

  async findById(actor: AuthenticatedUser, deadlineId: string) {
    const dl = await this.prisma.deadline.findUnique({
      where: { id: deadlineId },
      include: DEADLINE_INCLUDE,
    });
    if (!dl || (dl.archivedAt && actor.role !== UserRole.ADMIN)) {
      throw new NotFoundException(`Deadline "${deadlineId}" not found.`);
    }
    await this.ownershipService.assertCanReadStudent(actor, dl.studentId);
    const assignmentRole =
      actor.role === UserRole.CURATOR && actor.curatorProfileId
        ? await this.ownershipService.getActiveCuratorAssignmentRole(
            actor.curatorProfileId,
            dl.studentId,
          )
        : null;
    return this.enrichDeadline(dl, assignmentRole);
  }

  async create(actor: AuthenticatedUser, dto: CreateDeadlineDto) {
    await this.ownershipService.assertCanWriteStudent(actor, dto.studentId, false);
    const student = await this.prisma.studentProfile.findFirst({
      where: {
        id: dto.studentId,
        archivedAt: null,
        status: StudentStatus.ACTIVE,
      },
      select: { id: true, userId: true },
    });
    if (!student) {
      throw new NotFoundException(`Active student "${dto.studentId}" not found.`);
    }

    if (dto.goalId) {
      const goal = await this.prisma.goal.findFirst({
        where: { id: dto.goalId, studentId: dto.studentId, archivedAt: null },
        select: { id: true },
      });
      if (!goal) {
        throw new BadRequestException(
          `Goal "${dto.goalId}" does not belong to student "${dto.studentId}".`,
        );
      }
    }
    if (dto.applicationId) {
      const app = await this.prisma.universityApplication.findFirst({
        where: { id: dto.applicationId, studentId: dto.studentId, archivedAt: null },
        select: { id: true },
      });
      if (!app) {
        throw new BadRequestException(
          `Application "${dto.applicationId}" does not belong to student "${dto.studentId}".`,
        );
      }
    }

    const dueAt = new Date(dto.dueAt);

    const created = await this.prisma.$transaction(async (tx) => {
      const dl = await tx.deadline.create({
        data: {
          studentId: dto.studentId,
          createdById: actor.id,
          title: dto.title.trim(),
          category: dto.category.trim(),
          initialDueAt: dueAt,
          currentDueAt: dueAt,
          isUrgent: Boolean(dto.isUrgent),
          notes: dto.notes?.trim() || null,
          goalId: dto.goalId ?? null,
          applicationId: dto.applicationId ?? null,
        },
        include: DEADLINE_INCLUDE,
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId: dto.studentId,
          curatorId: actor.curatorProfileId ?? null,
          mentorId: actor.mentorProfileId ?? null,
          category: 'deadline',
          actionType: 'DEADLINE_CREATED',
          actionDescription: `${actor.fullName} set deadline "${dl.title}" (${dueAt.toISOString().slice(0, 10)})`,
          entityType: 'deadline',
          entityId: dl.id,
        },
      });

      return dl;
    });

    const roleLabel =
      actor.role === UserRole.MENTOR
        ? 'Mentor'
        : actor.role === UserRole.CURATOR
          ? 'Curator'
          : 'Admin';

    await this.notificationsService.dispatch({
      recipientUserId: student.userId,
      senderUserId: actor.id,
      eventType: NotificationEventType.DEADLINE_REMINDER,
      title: `New Deadline (${roleLabel}): ${created.title}`,
      message: `${roleLabel} ${actor.fullName} set deadline "${created.title}" for ${dueAt.toISOString().slice(0, 10)}.`,
      relatedEntityType: 'deadline',
      relatedEntityId: created.id,
      targetHref: '/student/deadlines',
      adminHref: '/admin/deadlines',
      sendEmail: true,
    });

    this.googleCalendar?.triggerNonBlockingSyncForStudent(dto.studentId);

    return this.enrichDeadline(created);
  }

  async update(
    actor: AuthenticatedUser,
    deadlineId: string,
    dto: UpdateDeadlineDto,
  ) {
    const existing = await this.prisma.deadline.findUnique({
      where: { id: deadlineId },
    });
    if (!existing || existing.archivedAt) {
      throw new NotFoundException(`Deadline "${deadlineId}" not found.`);
    }
    if (existing.assignmentId) {
      await this.ownershipService.assertCanAccessAssignment(
        actor,
        existing.assignmentId,
        true,
      );
    } else {
      await this.ownershipService.assertCanWriteStudent(
        actor,
        existing.studentId,
        false,
      );
    }

    const now = new Date();
    const updated = await this.prisma.$transaction(async (tx) => {
      const dl = await tx.deadline.update({
        where: { id: deadlineId },
        data: {
          ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
          ...(dto.category !== undefined ? { category: dto.category.trim() } : {}),
          ...(dto.isUrgent !== undefined ? { isUrgent: dto.isUrgent } : {}),
          ...(dto.notes !== undefined ? { notes: dto.notes.trim() || null } : {}),
          ...(dto.isCompleted !== undefined
            ? {
                isCompleted: dto.isCompleted,
                actualCompletedAt: dto.isCompleted ? now : null,
              }
            : {}),
        },
        include: DEADLINE_INCLUDE,
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId: existing.studentId,
          curatorId: actor.curatorProfileId ?? null,
          mentorId: actor.mentorProfileId ?? null,
          category: 'deadline',
          actionType: 'DEADLINE_UPDATED',
          actionDescription: `${actor.fullName} updated deadline "${dl.title}"`,
          entityType: 'deadline',
          entityId: dl.id,
        },
      });

      return dl;
    });

    this.googleCalendar?.triggerNonBlockingSyncForStudent(existing.studentId);

    return this.enrichDeadline(updated);
  }

  async reschedule(
    actor: AuthenticatedUser,
    deadlineId: string,
    dto: RescheduleDeadlineDto,
  ) {
    const existing = await this.prisma.deadline.findUnique({
      where: { id: deadlineId },
      include: {
        student: { select: { userId: true } },
        assignment: { select: { status: true } },
      },
    });
    if (!existing || existing.archivedAt) {
      throw new NotFoundException(`Deadline "${deadlineId}" not found.`);
    }
    // Students CANNOT modify curator-set deadlines (allowStudentSelf = false)
    if (existing.assignmentId) {
      await this.ownershipService.assertCanAccessAssignment(
        actor,
        existing.assignmentId,
        true,
      );
    } else {
      await this.ownershipService.assertCanWriteStudent(
        actor,
        existing.studentId,
        false,
      );
    }

    const newDueAt = new Date(dto.newDueAt);
    const reason = dto.reason.trim();
    const linkedSubmitted = Boolean(
      existing.assignment?.status &&
        NON_OVERDUE_ASSIGNMENT_STATUSES.includes(
          existing.assignment.status as AssignmentStatus,
        ),
    );
    const wasOverdue =
      !existing.isCompleted &&
      !linkedSubmitted &&
      existing.currentDueAt.getTime() < Date.now();

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.deadlineHistory.create({
        data: {
          deadlineId: existing.id,
          assignmentId: existing.assignmentId,
          previousDueAt: existing.currentDueAt,
          newDueAt,
          reason,
          changedById: actor.id,
        },
      });

      await tx.deadline.update({
        where: { id: deadlineId },
        data: {
          currentDueAt: newDueAt,
          rescheduleCount: { increment: 1 },
          historicalOverdue: existing.historicalOverdue || wasOverdue,
          notes: reason,
        },
      });

      if (existing.assignmentId) {
        const linkedAssign = await tx.studentAssignment.findUnique({
          where: { id: existing.assignmentId },
          select: { status: true },
        });
        await tx.studentAssignment.update({
          where: { id: existing.assignmentId },
          data: {
            currentDeadlineAt: newDueAt,
            rescheduleCount: { increment: 1 },
            ...(linkedAssign?.status === 'OVERDUE' &&
            newDueAt.getTime() > Date.now()
              ? { status: 'IN_PROGRESS' }
              : {}),
          },
        });
      }

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId: existing.studentId,
          curatorId: actor.curatorProfileId ?? null,
          mentorId: actor.mentorProfileId ?? null,
          category: 'deadline',
          actionType: 'DEADLINE_RESCHEDULED',
          actionDescription: `${actor.fullName} rescheduled "${existing.title}" to ${newDueAt.toISOString().slice(0, 10)}: ${reason}`,
          entityType: 'deadline',
          entityId: existing.id,
        },
      });

      return tx.deadline.findUniqueOrThrow({
        where: { id: deadlineId },
        include: DEADLINE_INCLUDE,
      });
    });

    await this.notificationsService.dispatch({
      recipientUserId: existing.student.userId,
      senderUserId: actor.id,
      eventType: NotificationEventType.DEADLINE_CHANGED,
      title: `Deadline Rescheduled: ${updated.title}`,
      message: `New due date: ${newDueAt.toISOString().slice(0, 10)}. Reason: ${reason}`,
      relatedEntityType: 'deadline',
      relatedEntityId: updated.id,
      targetHref: updated.assignmentId
        ? '/student/assignments'
        : '/student/deadlines',
      adminHref: '/admin/deadlines',
      sendEmail: true,
    });

    this.googleCalendar?.triggerNonBlockingSyncForStudent(existing.studentId);

    return this.enrichDeadline(updated);
  }

  async archive(actor: AuthenticatedUser, deadlineId: string) {
    const existing = await this.prisma.deadline.findUnique({
      where: { id: deadlineId },
      include: {
        student: { select: { userId: true } },
        assignment: { select: { status: true } },
      },
    });
    if (!existing || existing.archivedAt) {
      throw new NotFoundException(`Deadline "${deadlineId}" not found.`);
    }
    if (existing.assignmentId) {
      await this.ownershipService.assertCanAccessAssignment(
        actor,
        existing.assignmentId,
        true,
      );
    } else {
      await this.ownershipService.assertCanWriteStudent(
        actor,
        existing.studentId,
        false,
      );
    }

    const archived = await this.prisma.deadline.update({
      where: { id: deadlineId },
      data: { archivedAt: new Date() },
    });
    this.googleCalendar?.triggerNonBlockingSyncForStudent(existing.studentId);
    return archived;
  }

  async deletePermanent(actor: AuthenticatedUser, deadlineId: string) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException(
        'Only Admin can permanently delete deadlines.',
      );
    }
    const existing = await this.prisma.deadline.findUnique({
      where: { id: deadlineId },
    });
    if (!existing) {
      throw new NotFoundException(`Deadline "${deadlineId}" not found.`);
    }
    if (!existing.archivedAt) {
      throw new BadRequestException(
        'Only archived deadlines can be permanently deleted.',
      );
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.deadlineHistory.deleteMany({ where: { deadlineId } });
      await tx.deadline.delete({ where: { id: deadlineId } });
    });

    this.googleCalendar?.triggerNonBlockingSyncForStudent(existing.studentId);

    return { deleted: true, id: deadlineId };
  }
}
