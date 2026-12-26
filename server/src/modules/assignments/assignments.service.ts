import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  AssignmentStatus,
  CuratorAssignmentRole,
  MeetingStatus,
  NotificationEventType,
  Prisma,
  PriorityLevel,
  ResourceVisibility,
  ReviewDecision,
  StudentStatus,
  UserRole,
} from '@prisma/client';
import { SAFE_USER_SELECT } from '../../common/constants/prisma-selects';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { OwnershipService } from '../../common/services/ownership.service';
import { StudentWorkTrackerService } from '../../common/services/student-work-tracker.service';
import {
  calculateGoalProgressFromMilestones,
  calculateWeightedGoalProgress,
} from '../../common/utils/goal-progress.util';
import {
  evaluateAssignmentManagementAccess,
  isAssignmentOverdue,
  resolveAssignmentOwnerRole,
} from '../../common/utils/overdue.util';
import { buildPaginatedResponse } from '../../common/utils/pagination.util';
import { PrismaService } from '../../prisma/prisma.service';
import { GoogleCalendarService } from '../google-calendar/google-calendar.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AssignmentTemplatesService } from './assignment-templates.service';
import {
  CreateAssignmentReviewDto,
  CreateReviewCommentDto,
  CreateStudentAssignmentDto,
  DistributeAssignmentDto,
  InlineNewMilestoneDto,
  ListAssignmentsQueryDto,
  ListAssignmentTemplatesQueryDto,
  ReassignAssignmentReviewerDto,
} from './dto/assignments.dto';
import { UpdateStudentAssignmentDto } from './dto/update-student-assignment.dto';

const ASSIGNMENT_LIST_INCLUDE = {
  category: true,
  goal: { select: { id: true, title: true, stage: true, status: true } },
  milestone: { select: { id: true, title: true, goalId: true, status: true, dueAt: true } },
  meeting: {
    select: {
      id: true,
      title: true,
      scheduledStartAt: true,
      status: true,
    },
  },
  template: { select: { id: true, title: true, currentVersion: true } },
  checklistItems: {
    orderBy: { sortOrder: 'asc' as const },
  },
  student: {
    select: {
      id: true,
      userId: true,
      status: true,
      user: { select: SAFE_USER_SELECT },
      curatorAssignments: {
        where: { isActive: true },
        select: {
          id: true,
          curatorId: true,
          assignmentRole: true,
          curator: {
            select: {
              id: true,
              user: { select: { id: true, fullName: true, email: true } },
            },
          },
        },
      },
      mentorAssignments: {
        where: { isActive: true },
        select: {
          id: true,
          mentorId: true,
          mentor: {
            select: {
              id: true,
              user: { select: { id: true, fullName: true, email: true } },
            },
          },
        },
      },
    },
  },
  curator: {
    select: {
      id: true,
      user: { select: SAFE_USER_SELECT },
    },
  },
  mentor: {
    select: {
      id: true,
      user: { select: SAFE_USER_SELECT },
    },
  },
  assignedBy: { select: SAFE_USER_SELECT },
  responsibleReviewer: { select: SAFE_USER_SELECT },
  rejectedBy: { select: SAFE_USER_SELECT },
  submissions: {
    include: {
      attachments: {
        include: {
          document: {
            select: {
              id: true,
              title: true,
              originalFileName: true,
              mimeType: true,
              fileSizeBytes: true,
              verificationStatus: true,
            },
          },
        },
      },
    },
    orderBy: { attemptNumber: 'desc' as const },
  },
  reviews: {
    include: {
      reviewer: { select: SAFE_USER_SELECT },
      submission: { select: { id: true, attemptNumber: true, submittedAt: true } },
    },
    orderBy: { reviewedAt: 'desc' as const },
  },
  reviewComments: {
    where: { archivedAt: null },
    include: { author: { select: SAFE_USER_SELECT } },
    orderBy: { createdAt: 'asc' as const },
  },
} satisfies Prisma.StudentAssignmentInclude;

const ASSIGNMENT_DETAIL_INCLUDE = {
  ...ASSIGNMENT_LIST_INCLUDE,
  templateVersion: {
    select: {
      id: true,
      versionNumber: true,
      title: true,
      priority: true,
      defaultDays: true,
    },
  },
  distributionBatch: {
    select: {
      id: true,
      targetLabel: true,
      deadlineSummary: true,
      assignedAt: true,
    },
  },
  deadlineRecord: true,
  deadlineHistory: {
    include: { changedBy: { select: SAFE_USER_SELECT } },
    orderBy: { changedAt: 'desc' as const },
  },
} satisfies Prisma.StudentAssignmentInclude;

@Injectable()
export class AssignmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ownershipService: OwnershipService,
    private readonly notificationsService: NotificationsService,
    @Optional()
    private readonly templatesService?: AssignmentTemplatesService,
    @Optional()
    private readonly workTracker?: StudentWorkTrackerService,
    @Optional()
    private readonly googleCalendar?: GoogleCalendarService,
  ) {}

  findTemplates(
    actor: AuthenticatedUser,
    query: ListAssignmentTemplatesQueryDto,
  ) {
    const svc =
      this.templatesService ?? new AssignmentTemplatesService(this.prisma);
    return svc.findTemplates(actor, query);
  }

  private buildOwnerRoleWhere(
    role?: string | null,
  ): Prisma.StudentAssignmentWhereInput | null {
    const normalized = role ? role.toUpperCase() : '';
    if (!normalized || normalized === 'ALL') return null;
    if (normalized === UserRole.CURATOR) {
      return {
        OR: [
          { creatorRole: UserRole.CURATOR },
          {
            creatorRole: null,
            assignedBy: { role: UserRole.CURATOR },
          },
          {
            creatorRole: null,
            mentorId: null,
            curatorId: { not: null },
            assignedBy: { role: { notIn: [UserRole.MENTOR, UserRole.ADMIN] } },
          },
        ],
      };
    }
    if (normalized === UserRole.MENTOR) {
      return {
        OR: [
          { creatorRole: UserRole.MENTOR },
          {
            creatorRole: null,
            assignedBy: { role: UserRole.MENTOR },
          },
          {
            creatorRole: null,
            curatorId: null,
            mentorId: { not: null },
          },
        ],
      };
    }
    if (normalized === UserRole.ADMIN) {
      return {
        OR: [
          { creatorRole: UserRole.ADMIN },
          {
            creatorRole: null,
            assignedBy: { role: UserRole.ADMIN },
          },
        ],
      };
    }
    return null;
  }

  private sanitizeAssignmentForActor<T extends Record<string, any>>(
    actor: AuthenticatedUser,
    row: T,
  ): T {
    if (actor.role !== UserRole.CURATOR && actor.role !== UserRole.MENTOR) {
      return row;
    }
    const sanitized: Record<string, any> = { ...row };
    if (sanitized.student && typeof sanitized.student === 'object') {
      const studentCopy: Record<string, any> = { ...sanitized.student };
      if (actor.role === UserRole.CURATOR) {
        studentCopy.mentorAssignments = [];
        if (Array.isArray(studentCopy.curatorAssignments)) {
          studentCopy.curatorAssignments = studentCopy.curatorAssignments.filter(
            (ca: any) =>
              !actor.curatorProfileId || ca.curatorId === actor.curatorProfileId,
          );
        }
      } else if (actor.role === UserRole.MENTOR) {
        studentCopy.curatorAssignments = [];
        if (Array.isArray(studentCopy.mentorAssignments)) {
          studentCopy.mentorAssignments = studentCopy.mentorAssignments.filter(
            (ma: any) =>
              !actor.mentorProfileId || ma.mentorId === actor.mentorProfileId,
          );
        }
      }
      sanitized.student = studentCopy;
    }
    if (actor.role === UserRole.CURATOR) {
      sanitized.mentor = null;
    } else if (actor.role === UserRole.MENTOR) {
      sanitized.curator = null;
    }
    return sanitized as T;
  }

  private enrichAssignmentRow<
    T extends {
      studentId: string;
      curatorId?: string | null;
      mentorId?: string | null;
      assignedById?: string | null;
      creatorRole?: UserRole | null;
      responsibleReviewerId?: string | null;
      status: AssignmentStatus;
      currentDeadlineAt: Date;
      actualSubmittedAt?: Date | null;
      assignedBy?: { id?: string; role?: UserRole | null } | null;
    },
  >(
    actor: AuthenticatedUser,
    row: T,
    curatorRole: CuratorAssignmentRole | null = null,
    isAssignedMentor = false,
  ) {
    const ownerRole = resolveAssignmentOwnerRole(row);
    const accessEval = evaluateAssignmentManagementAccess(actor, row, {
      curatorAssignmentRole: curatorRole,
      isAssignedMentor,
    });
    const overdue = isAssignmentOverdue(
      row.status,
      row.currentDeadlineAt,
      new Date(),
      row.actualSubmittedAt,
    );
    const sanitizedRow = this.sanitizeAssignmentForActor(actor, row);

    return {
      ...sanitizedRow,
      creatorRole: ownerRole,
      ownerRole,
      assignmentRole: curatorRole,
      canManage: accessEval.allowed,
      canReview:
        accessEval.allowed && row.status !== AssignmentStatus.APPROVED,
      isAdminOverrideEligible: accessEval.isAdminOverride,
      isOverdue: overdue,
    };
  }

  private buildEmptySummary(includeByRole = true): {
    total: number;
    assigned: number;
    inProgress: number;
    requiresCheck: number;
    submitted: number;
    underReview: number;
    revisionRequired: number;
    pendingReview: number;
    approved: number;
    notAccepted: number;
    overdue: number;
    dueThisWeek: number;
    missedDeadlines: number;
    byRole?: {
      CURATOR: {
        total: number;
        pending: number;
        inReview: number;
        revisionRequired: number;
        accepted: number;
        notAccepted: number;
        overdue: number;
        missedDeadlines: number;
      };
      MENTOR: {
        total: number;
        pending: number;
        inReview: number;
        revisionRequired: number;
        accepted: number;
        notAccepted: number;
        overdue: number;
        missedDeadlines: number;
      };
      ADMIN: {
        total: number;
        pending: number;
        inReview: number;
        revisionRequired: number;
        accepted: number;
        notAccepted: number;
        overdue: number;
        missedDeadlines: number;
      };
    };
  } {
    const emptyBucket = () => ({
      total: 0,
      pending: 0,
      inReview: 0,
      revisionRequired: 0,
      accepted: 0,
      notAccepted: 0,
      overdue: 0,
      missedDeadlines: 0,
    });
    const base = {
      total: 0,
      assigned: 0,
      inProgress: 0,
      requiresCheck: 0,
      submitted: 0,
      underReview: 0,
      revisionRequired: 0,
      pendingReview: 0,
      approved: 0,
      notAccepted: 0,
      overdue: 0,
      dueThisWeek: 0,
      missedDeadlines: 0,
    };
    if (!includeByRole) {
      return base;
    }
    return {
      ...base,
      byRole: {
        CURATOR: emptyBucket(),
        MENTOR: emptyBucket(),
        ADMIN: emptyBucket(),
      },
    };
  }

  // ===========================================================================
  // ASSIGNMENTS DIRECTORY, DETAIL & CREATION
  // ===========================================================================

  async findAll(
    actor: AuthenticatedUser,
    query: ListAssignmentsQueryDto,
    options?: { personalOnly?: boolean },
  ) {
    const isStaffPersonalScope =
      actor.role === UserRole.CURATOR || actor.role === UserRole.MENTOR;
    const includeArchived =
      actor.role === UserRole.ADMIN && !options?.personalOnly
        ? Boolean(query.includeArchived)
        : false;

    const accessScope =
      await this.ownershipService.getAccessibleStudentAssignmentScope(actor, {
        studentId: query.studentId,
        personalOnly: options?.personalOnly,
      });

    if (accessScope.isEmpty || !accessScope.assignmentWhere) {
      return {
        ...buildPaginatedResponse([], 0, query.page ?? 1, query.limit ?? 20),
        summary: this.buildEmptySummary(!isStaffPersonalScope),
      };
    }

    const curatorRoleMap =
      actor.role === UserRole.CURATOR ? accessScope.curatorRoleMap : null;
    const mentorAssignedSet =
      actor.role === UserRole.MENTOR ? accessScope.mentorAssignedSet : null;

    const baseAnd: Prisma.StudentAssignmentWhereInput[] = [
      accessScope.assignmentWhere,
    ];
    if (!includeArchived) {
      baseAnd.push({ archivedAt: null });
    }

    const now = new Date();
    const weekAheadMs = now.getTime() + 7 * 24 * 60 * 60 * 1000;
    const isOverdueFilter =
      Boolean(query.overdueOnly) || query.status === AssignmentStatus.OVERDUE;
    const andClauses: Prisma.StudentAssignmentWhereInput[] = [...baseAnd];

    // Role filtering applies to ADMIN centralized management and STUDENT role tabs.
    // For CURATOR and MENTOR, strict staff-specific ownership isolation is ALWAYS enforced by accessScope;
    // requesting another role yields an empty set rather than exposing another staff member's workspace.
    const requestedOwnerRole = query.ownerRole ?? query.creatorRole;
    if (requestedOwnerRole) {
      const normalizedRole = requestedOwnerRole.toUpperCase();
      if (
        isStaffPersonalScope &&
        normalizedRole !== 'ALL' &&
        normalizedRole !== actor.role
      ) {
        return {
          ...buildPaginatedResponse([], 0, query.page ?? 1, query.limit ?? 20),
          summary: this.buildEmptySummary(false),
        };
      }
      if (!isStaffPersonalScope) {
        const ownerRoleWhere = this.buildOwnerRoleWhere(requestedOwnerRole);
        if (ownerRoleWhere) {
          andClauses.push(ownerRoleWhere);
        }
      }
    }

    if (actor.role === UserRole.ADMIN && !options?.personalOnly) {
      if (query.curatorId) {
        andClauses.push({
          OR: [
            { curatorId: query.curatorId },
            {
              creatorRole: UserRole.CURATOR,
              assignedBy: { curatorProfile: { id: query.curatorId } },
            },
            {
              responsibleReviewer: { curatorProfile: { id: query.curatorId } },
            },
          ],
        });
      }
      if (query.curatorSearch?.trim()) {
        const cTerm = query.curatorSearch.trim();
        andClauses.push({
          OR: [
            {
              curator: {
                user: {
                  OR: [
                    { fullName: { contains: cTerm, mode: 'insensitive' } },
                    { email: { contains: cTerm, mode: 'insensitive' } },
                  ],
                },
              },
            },
            {
              creatorRole: UserRole.CURATOR,
              assignedBy: {
                OR: [
                  { fullName: { contains: cTerm, mode: 'insensitive' } },
                  { email: { contains: cTerm, mode: 'insensitive' } },
                ],
              },
            },
          ],
        });
      }
      if (query.mentorId) {
        andClauses.push({
          OR: [
            { mentorId: query.mentorId },
            {
              creatorRole: UserRole.MENTOR,
              assignedBy: { mentorProfile: { id: query.mentorId } },
            },
            {
              responsibleReviewer: { mentorProfile: { id: query.mentorId } },
            },
          ],
        });
      }
      if (query.mentorSearch?.trim()) {
        const mTerm = query.mentorSearch.trim();
        andClauses.push({
          OR: [
            {
              mentor: {
                user: {
                  OR: [
                    { fullName: { contains: mTerm, mode: 'insensitive' } },
                    { email: { contains: mTerm, mode: 'insensitive' } },
                  ],
                },
              },
            },
            {
              creatorRole: UserRole.MENTOR,
              assignedBy: {
                OR: [
                  { fullName: { contains: mTerm, mode: 'insensitive' } },
                  { email: { contains: mTerm, mode: 'insensitive' } },
                ],
              },
            },
          ],
        });
      }
    }

    if (query.status && query.status !== AssignmentStatus.OVERDUE) {
      andClauses.push({ status: query.status });
    }
    if (query.meetingId) {
      andClauses.push({ meetingId: query.meetingId });
    }
    if (query.deadlineFrom || query.deadlineTo) {
      const deadlineRange: Prisma.DateTimeFilter = {};
      if (query.deadlineFrom) {
        const rawFrom = query.deadlineFrom.trim();
        const parsedFrom = /^\d{4}-\d{2}-\d{2}$/.test(rawFrom)
          ? new Date(`${rawFrom}T00:00:00.000Z`)
          : new Date(rawFrom);
        if (!Number.isNaN(parsedFrom.getTime())) {
          deadlineRange.gte = parsedFrom;
        }
      }
      if (query.deadlineTo) {
        const rawTo = query.deadlineTo.trim();
        const parsedTo = /^\d{4}-\d{2}-\d{2}$/.test(rawTo)
          ? new Date(`${rawTo}T23:59:59.999Z`)
          : new Date(rawTo);
        if (!Number.isNaN(parsedTo.getTime())) {
          deadlineRange.lte = parsedTo;
        }
      }
      if (deadlineRange.gte || deadlineRange.lte) {
        andClauses.push({ currentDeadlineAt: deadlineRange });
      }
    }
    if (isOverdueFilter) {
      andClauses.push({
        currentDeadlineAt: { lt: now },
        status: {
          in: [
            AssignmentStatus.OVERDUE,
            AssignmentStatus.ASSIGNED,
            AssignmentStatus.IN_PROGRESS,
            AssignmentStatus.REVISION_REQUIRED,
          ],
        },
      });
    }
    if (query.search?.trim()) {
      const term = query.search.trim();
      andClauses.push({
        OR: [
          { title: { contains: term, mode: 'insensitive' } },
          { description: { contains: term, mode: 'insensitive' } },
          { personalInstruction: { contains: term, mode: 'insensitive' } },
          { category: { name: { contains: term, mode: 'insensitive' } } },
          ...(!isStaffPersonalScope
            ? [{ assignedBy: { fullName: { contains: term, mode: 'insensitive' as const } } }]
            : []),
          {
            student: {
              user: { fullName: { contains: term, mode: 'insensitive' } },
            },
          },
        ],
      });
    }

    const filterWhere: Prisma.StudentAssignmentWhereInput = {
      ...(query.priority ? { priority: query.priority } : {}),
      ...(query.categoryId ? { categoryId: query.categoryId } : {}),
      ...(query.goalId ? { goalId: query.goalId } : {}),
      ...(query.milestoneId ? { milestoneId: query.milestoneId } : {}),
      AND: andClauses,
    };

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const sortBy = query.sortBy ?? 'currentDeadlineAt';
    const sortOrder = query.sortOrder ?? 'asc';

    const orderBy: Prisma.StudentAssignmentOrderByWithRelationInput[] = [
      { [sortBy]: sortOrder },
      { id: 'asc' },
    ];

    const summaryBaseWhere: Prisma.StudentAssignmentWhereInput = {
      AND: [accessScope.assignmentWhere, { archivedAt: null }],
    };

    const [rows, total, summaryRows] = await Promise.all([
      this.prisma.studentAssignment.findMany({
        where: filterWhere,
        include: ASSIGNMENT_LIST_INCLUDE,
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.studentAssignment.count({ where: filterWhere }),
      this.prisma.studentAssignment.findMany({
        where: summaryBaseWhere,
        select: {
          status: true,
          currentDeadlineAt: true,
          actualSubmittedAt: true,
          missedDeadlineCount: true,
          creatorRole: true,
          curatorId: true,
          mentorId: true,
          assignedBy: { select: { role: true } },
        },
      }),
    ]);

    const summary = this.buildEmptySummary(true);
    const byRole = summary.byRole!;
    for (const s of summaryRows) {
      const roleKey = resolveAssignmentOwnerRole(s);
      const bucket =
        roleKey === UserRole.CURATOR
          ? byRole.CURATOR
          : roleKey === UserRole.MENTOR
            ? byRole.MENTOR
            : byRole.ADMIN;

      summary.total += 1;
      bucket.total += 1;

      const overdue = isAssignmentOverdue(
        s.status,
        s.currentDeadlineAt,
        now,
        s.actualSubmittedAt,
      );
      if (overdue) {
        summary.overdue += 1;
        bucket.overdue += 1;
      } else if (
        s.status !== AssignmentStatus.APPROVED &&
        s.status !== AssignmentStatus.NOT_ACCEPTED &&
        s.currentDeadlineAt &&
        s.currentDeadlineAt.getTime() >= now.getTime() &&
        s.currentDeadlineAt.getTime() <= weekAheadMs
      ) {
        summary.dueThisWeek += 1;
      }

      const missed = Math.max(
        Number(s.missedDeadlineCount ?? 0),
        overdue ? 1 : 0,
      );
      summary.missedDeadlines += missed;
      bucket.missedDeadlines += missed;

      switch (s.status) {
        case AssignmentStatus.ASSIGNED:
          summary.assigned += 1;
          bucket.pending += 1;
          break;
        case AssignmentStatus.IN_PROGRESS:
          summary.inProgress += 1;
          bucket.pending += 1;
          break;
        case AssignmentStatus.REQUIRES_CHECK:
          summary.requiresCheck += 1;
          summary.pendingReview += 1;
          bucket.inReview += 1;
          break;
        case AssignmentStatus.SUBMITTED:
          summary.submitted += 1;
          summary.pendingReview += 1;
          bucket.inReview += 1;
          break;
        case AssignmentStatus.UNDER_REVIEW:
          summary.underReview += 1;
          summary.pendingReview += 1;
          bucket.inReview += 1;
          break;
        case AssignmentStatus.REVISION_REQUIRED:
          summary.revisionRequired += 1;
          bucket.revisionRequired += 1;
          break;
        case AssignmentStatus.APPROVED:
          summary.approved += 1;
          bucket.accepted += 1;
          break;
        case AssignmentStatus.NOT_ACCEPTED:
          summary.notAccepted += 1;
          bucket.notAccepted += 1;
          break;
        case AssignmentStatus.OVERDUE:
          bucket.pending += 1;
          break;
      }
    }

    const enrichedRows = rows.map((row) =>
      this.enrichAssignmentRow(
        actor,
        row,
        curatorRoleMap ? (curatorRoleMap.get(row.studentId) ?? null) : null,
        mentorAssignedSet ? mentorAssignedSet.has(row.studentId) : false,
      ),
    );

    const finalSummary: ReturnType<AssignmentsService['buildEmptySummary']> =
      isStaffPersonalScope
        ? {
            total: summary.total,
            assigned: summary.assigned,
            inProgress: summary.inProgress,
            requiresCheck: summary.requiresCheck,
            submitted: summary.submitted,
            underReview: summary.underReview,
            revisionRequired: summary.revisionRequired,
            pendingReview: summary.pendingReview,
            approved: summary.approved,
            notAccepted: summary.notAccepted,
            overdue: summary.overdue,
            dueThisWeek: summary.dueThisWeek,
            missedDeadlines: summary.missedDeadlines,
          }
        : summary;

    return {
      ...buildPaginatedResponse(enrichedRows, total, page, limit),
      summary: finalSummary,
    };
  }

  async findByStudent(
    actor: AuthenticatedUser,
    studentId: string,
    query?: ListAssignmentsQueryDto,
  ) {
    await this.ownershipService.assertCanReadStudent(actor, studentId);
    const isStaffPersonalScope =
      actor.role === UserRole.CURATOR || actor.role === UserRole.MENTOR;
    const accessScope = isStaffPersonalScope
      ? await this.ownershipService.getAccessibleStudentAssignmentScope(actor, {
          studentId,
        })
      : null;
    if (accessScope && (accessScope.isEmpty || !accessScope.assignmentWhere)) {
      return [];
    }

    const [assignmentRole, isAssignedMentor] = await Promise.all([
      actor.role === UserRole.CURATOR && actor.curatorProfileId
        ? this.ownershipService.getActiveCuratorAssignmentRole(
            actor.curatorProfileId,
            studentId,
          )
        : Promise.resolve(null),
      actor.role === UserRole.MENTOR && actor.mentorProfileId
        ? this.ownershipService.hasActiveMentorAssignment(
            actor.mentorProfileId,
            studentId,
          )
        : Promise.resolve(false),
    ]);

    const now = new Date();
    const andClauses: Prisma.StudentAssignmentWhereInput[] = [];
    if (accessScope?.assignmentWhere) {
      andClauses.push(accessScope.assignmentWhere);
    }
    const requestedOwnerRole = query?.ownerRole ?? query?.creatorRole;
    if (requestedOwnerRole) {
      const normalizedRole = requestedOwnerRole.toUpperCase();
      if (
        isStaffPersonalScope &&
        normalizedRole !== 'ALL' &&
        normalizedRole !== actor.role
      ) {
        return [];
      }
      if (!isStaffPersonalScope) {
        const ownerRoleWhere = this.buildOwnerRoleWhere(requestedOwnerRole);
        if (ownerRoleWhere) {
          andClauses.push(ownerRoleWhere);
        }
      }
    }
    const isOverdueFilter =
      Boolean(query?.overdueOnly) || query?.status === AssignmentStatus.OVERDUE;
    if (query?.status && query.status !== AssignmentStatus.OVERDUE) {
      andClauses.push({ status: query.status });
    }
    if (query?.deadlineFrom || query?.deadlineTo) {
      const deadlineRange: Prisma.DateTimeFilter = {};
      if (query.deadlineFrom) {
        const rawFrom = query.deadlineFrom.trim();
        const parsedFrom = /^\d{4}-\d{2}-\d{2}$/.test(rawFrom)
          ? new Date(`${rawFrom}T00:00:00.000Z`)
          : new Date(rawFrom);
        if (!Number.isNaN(parsedFrom.getTime())) {
          deadlineRange.gte = parsedFrom;
        }
      }
      if (query.deadlineTo) {
        const rawTo = query.deadlineTo.trim();
        const parsedTo = /^\d{4}-\d{2}-\d{2}$/.test(rawTo)
          ? new Date(`${rawTo}T23:59:59.999Z`)
          : new Date(rawTo);
        if (!Number.isNaN(parsedTo.getTime())) {
          deadlineRange.lte = parsedTo;
        }
      }
      if (deadlineRange.gte || deadlineRange.lte) {
        andClauses.push({ currentDeadlineAt: deadlineRange });
      }
    }
    if (isOverdueFilter) {
      andClauses.push({
        currentDeadlineAt: { lt: now },
        status: {
          in: [
            AssignmentStatus.OVERDUE,
            AssignmentStatus.ASSIGNED,
            AssignmentStatus.IN_PROGRESS,
            AssignmentStatus.REVISION_REQUIRED,
          ],
        },
      });
    }
    if (query?.meetingId) {
      andClauses.push({ meetingId: query.meetingId });
    }
    if (query?.search?.trim()) {
      const term = query.search.trim();
      andClauses.push({
        OR: [
          { title: { contains: term, mode: 'insensitive' } },
          { description: { contains: term, mode: 'insensitive' } },
          { personalInstruction: { contains: term, mode: 'insensitive' } },
          { assignedBy: { fullName: { contains: term, mode: 'insensitive' } } },
        ],
      });
    }

    const rows = await this.prisma.studentAssignment.findMany({
      where: {
        studentId,
        archivedAt: null,
        ...(andClauses.length > 0 ? { AND: andClauses } : {}),
      },
      include: ASSIGNMENT_LIST_INCLUDE,
      orderBy: [{ currentDeadlineAt: 'asc' }, { createdAt: 'desc' }],
    });

    return rows.map((row) =>
      this.enrichAssignmentRow(actor, row, assignmentRole, isAssignedMentor),
    );
  }

  async findById(actor: AuthenticatedUser, assignmentId: string) {
    const access = await this.ownershipService.assertCanAccessAssignment(
      actor,
      assignmentId,
      false,
      { allowArchived: actor.role === UserRole.ADMIN },
    );

    const [assignmentRole, isAssignedMentor] = await Promise.all([
      actor.role === UserRole.CURATOR && actor.curatorProfileId
        ? this.ownershipService.getActiveCuratorAssignmentRole(
            actor.curatorProfileId,
            access.studentId,
          )
        : Promise.resolve(null),
      actor.role === UserRole.MENTOR && actor.mentorProfileId
        ? this.ownershipService.hasActiveMentorAssignment(
            actor.mentorProfileId,
            access.studentId,
          )
        : Promise.resolve(false),
    ]);

    const detail = await this.prisma.studentAssignment.findUniqueOrThrow({
      where: { id: assignmentId },
      include: ASSIGNMENT_DETAIL_INCLUDE,
    });

    return this.enrichAssignmentRow(
      actor,
      detail,
      assignmentRole,
      isAssignedMentor,
    );
  }

  private async syncGoalAndStudentProgressTx(
    tx: Prisma.TransactionClient,
    studentId: string,
    goalId: string | null | undefined,
  ) {
    if (!goalId || !tx.goalMilestone?.findMany || !tx.goal?.findUnique || !tx.goal?.findMany) {
      return;
    }
    const goalMilestones = await tx.goalMilestone.findMany({
      where: { goalId, archivedAt: null },
      select: {
        id: true,
        status: true,
        archivedAt: true,
        assignments: {
          where: { archivedAt: null },
          select: { id: true, status: true, archivedAt: true },
        },
      },
    });
    const goalRecord = await tx.goal.findUnique({
      where: { id: goalId },
      select: { status: true },
    });
    if (goalRecord && tx.goal.update) {
      await tx.goal.update({
        where: { id: goalId },
        data: {
          progressPercent: calculateGoalProgressFromMilestones(
            goalMilestones,
            goalRecord.status,
          ),
        },
      });
    }
    if (tx.studentProfile?.update) {
      const activeGoals = await tx.goal.findMany({
        where: { studentId, archivedAt: null },
        select: {
          id: true,
          weight: true,
          status: true,
          archivedAt: true,
          milestones: {
            where: { archivedAt: null },
            select: {
              id: true,
              status: true,
              archivedAt: true,
              assignments: {
                where: { archivedAt: null },
                select: { id: true, status: true, archivedAt: true },
              },
            },
          },
        },
      });
      await tx.studentProfile.update({
        where: { id: studentId },
        data: { cachedProgressPercent: calculateWeightedGoalProgress(activeGoals) },
      });
    }
  }

  async createForStudent(
    actor: AuthenticatedUser,
    studentId: string,
    dto: CreateStudentAssignmentDto,
  ) {
    await this.ownershipService.assertCanWriteStudent(actor, studentId, false);

    const student = await this.prisma.studentProfile.findUnique({
      where: { id: studentId },
      select: {
        id: true,
        userId: true,
        status: true,
        archivedAt: true,
        curatorAssignments: {
          where: { isActive: true, assignmentRole: CuratorAssignmentRole.PRIMARY },
          select: {
            curatorId: true,
            curator: { select: { userId: true } },
          },
          take: 1,
        },
        mentorAssignments: {
          where: { isActive: true },
          select: {
            mentorId: true,
            mentor: { select: { userId: true } },
          },
          take: 1,
        },
      },
    });
    if (!student || student.archivedAt || student.status === StudentStatus.ARCHIVED) {
      throw new NotFoundException(`Active student "${studentId}" not found.`);
    }

    if (dto.categoryId) {
      await this.ensureCategoryExists(dto.categoryId);
    }
    if (dto.milestoneId && dto.newMilestone) {
      throw new BadRequestException(
        'Specify either an existing milestoneId or newMilestone, not both.',
      );
    }

    let resolvedGoalId = dto.goalId ?? null;
    if (dto.milestoneId) {
      resolvedGoalId = await this.ensureMilestoneBelongsToStudent(
        dto.milestoneId,
        studentId,
        dto.goalId,
      );
    } else if (dto.newMilestone) {
      if (dto.goalId && dto.goalId !== dto.newMilestone.goalId) {
        throw new BadRequestException(
          'newMilestone.goalId must match goalId when both are provided.',
        );
      }
      await this.ensureGoalBelongsToStudent(dto.newMilestone.goalId, studentId);
      resolvedGoalId = dto.newMilestone.goalId;
    } else if (resolvedGoalId) {
      await this.ensureGoalBelongsToStudent(resolvedGoalId, studentId);
    }

    let templateVersionId: string | null = null;
    let templateChecklist: string[] = [];
    let templateTitle: string | null = null;
    let templateDescription: string | null = null;
    let templateInstructions: string | null = null;
    let templateSubmissionFormat: string | null = null;
    let templateCategoryId: string | null = null;
    let templatePriority: PriorityLevel | null = null;
    if (dto.templateId) {
      const tpl = await this.prisma.assignmentTemplate.findUnique({
        where: { id: dto.templateId },
        include: {
          versions: { orderBy: { versionNumber: 'desc' }, take: 1 },
        },
      });
      if (!tpl || tpl.archivedAt) {
        throw new NotFoundException(`Assignment template "${dto.templateId}" not found.`);
      }
      if (
        tpl.visibility === ResourceVisibility.DRAFT &&
        tpl.createdById !== actor.id
      ) {
        throw new ForbiddenException(
          'Draft assignment templates are private to their author.',
        );
      }
      templateVersionId = tpl.versions[0]?.id ?? null;
      templateTitle = tpl.title ?? null;
      templateDescription = tpl.description ?? null;
      templateInstructions = tpl.instructions ?? null;
      templateSubmissionFormat = tpl.submissionFormat ?? null;
      templateCategoryId = tpl.categoryId ?? null;
      templatePriority = tpl.priority ?? null;
      if (Array.isArray(tpl.checklist)) {
        templateChecklist = tpl.checklist
          .map((item) => String(item || '').trim())
          .filter(Boolean);
      }
    }

    const resolvedTitle = dto.title?.trim() || templateTitle?.trim() || '';
    if (!resolvedTitle) {
      throw new BadRequestException(
        'Assignment title is required when not selecting a task from the Task Bank.',
      );
    }

    const checklistItems = (
      dto.checklist !== undefined
        ? dto.checklist.map((item) => String(item || '').trim()).filter(Boolean)
        : templateChecklist
    );
    const normalizedExternalLinks = Array.isArray(dto.externalLinks)
      ? dto.externalLinks
          .map((l) => {
            const url = String(l?.url || '').trim();
            if (!/^https?:\/\//i.test(url)) return null;
            return { title: String(l?.title || '').trim() || url, url };
          })
          .filter((l): l is { title: string; url: string } => Boolean(l))
      : [];

    const deadlineDate = new Date(dto.deadlineAt);
    if (
      actor.role === UserRole.CURATOR &&
      dto.ownerRole &&
      dto.ownerRole !== 'CURATOR'
    ) {
      throw new ForbiddenException(
        'Curators can only create Curator-owned assignments.',
      );
    }
    if (
      actor.role === UserRole.MENTOR &&
      dto.ownerRole &&
      dto.ownerRole !== 'MENTOR'
    ) {
      throw new ForbiddenException(
        'Mentors can only create Mentor-owned assignments.',
      );
    }

    // Strict ownership attribution: NEVER attribute a Mentor-created assignment to the student's Curator!
    let curatorId: string | null = null;
    let mentorId: string | null = null;
    let creatorRole: UserRole = actor.role;
    let responsibleReviewerId: string = actor.id;

    if (actor.role === UserRole.CURATOR) {
      curatorId =
        actor.curatorProfileId ??
        student.curatorAssignments[0]?.curatorId ??
        null;
      creatorRole = UserRole.CURATOR;
      responsibleReviewerId = actor.id;
    } else if (actor.role === UserRole.MENTOR) {
      mentorId = actor.mentorProfileId ?? null;
      creatorRole = UserRole.MENTOR;
      responsibleReviewerId = actor.id;
    }

    // Validate dto.meetingId thoroughly if provided (prevents cross-student / cross-role injection)
    let linkedMeeting: {
      id: string;
      studentId: string;
      curatorId: string | null;
      mentorId: string | null;
      status: MeetingStatus;
      curator: { userId: string } | null;
      mentor: { userId: string } | null;
    } | null = null;
    if (dto.meetingId) {
      linkedMeeting = this.prisma.meeting?.findFirst
        ? await this.prisma.meeting.findFirst({
            where: { id: dto.meetingId, archivedAt: null },
            select: {
              id: true,
              studentId: true,
              curatorId: true,
              mentorId: true,
              status: true,
              curator: { select: { userId: true } },
              mentor: { select: { userId: true } },
            },
          })
        : null;
      if (!linkedMeeting) {
        throw new NotFoundException(`Meeting "${dto.meetingId}" not found.`);
      }
      if (linkedMeeting.studentId !== studentId) {
        throw new BadRequestException(
          'The specified meeting does not belong to this student.',
        );
      }
      if (linkedMeeting.status === MeetingStatus.CANCELLED) {
        throw new ConflictException(
          'Cannot attach homework to a cancelled meeting.',
        );
      }
      if (
        actor.role === UserRole.CURATOR &&
        (!actor.curatorProfileId ||
          linkedMeeting.curatorId !== actor.curatorProfileId)
      ) {
        throw new ForbiddenException(
          'Curators can only attach homework to their own meetings.',
        );
      }
      if (
        actor.role === UserRole.MENTOR &&
        (!actor.mentorProfileId ||
          linkedMeeting.mentorId !== actor.mentorProfileId)
      ) {
        throw new ForbiddenException(
          'Mentors can only attach homework to their own meetings.',
        );
      }
    }

    if (actor.role === UserRole.ADMIN) {
      if (linkedMeeting) {
        if (linkedMeeting.mentorId) {
          mentorId = linkedMeeting.mentorId;
          creatorRole = UserRole.MENTOR;
          responsibleReviewerId = linkedMeeting.mentor?.userId ?? actor.id;
        } else if (linkedMeeting.curatorId) {
          curatorId = linkedMeeting.curatorId;
          creatorRole = UserRole.CURATOR;
          responsibleReviewerId = linkedMeeting.curator?.userId ?? actor.id;
        } else {
          creatorRole = UserRole.ADMIN;
          responsibleReviewerId = actor.id;
        }
      } else if (dto.ownerRole === 'CURATOR') {
        const primaryCurator = student.curatorAssignments[0];
        if (!primaryCurator) {
          throw new BadRequestException(
            'This student does not have an assigned Primary Curator.',
          );
        }
        curatorId = primaryCurator.curatorId;
        creatorRole = UserRole.CURATOR;
        responsibleReviewerId = primaryCurator.curator?.userId ?? actor.id;
      } else if (dto.ownerRole === 'MENTOR') {
        const assignedMentor = student.mentorAssignments?.[0];
        if (!assignedMentor) {
          throw new BadRequestException(
            'This student does not have an assigned Mentor.',
          );
        }
        mentorId = assignedMentor.mentorId;
        creatorRole = UserRole.MENTOR;
        responsibleReviewerId = assignedMentor.mentor?.userId ?? actor.id;
      } else {
        creatorRole = UserRole.ADMIN;
        responsibleReviewerId = actor.id;
      }
    }

    const roleLabel =
      creatorRole === UserRole.MENTOR
        ? 'Mentor'
        : creatorRole === UserRole.CURATOR
          ? 'Curator'
          : 'Admin';

    const createdAssignment = await this.prisma.$transaction(async (tx) => {
      let resolvedMilestoneId = dto.milestoneId ?? null;
      if (dto.newMilestone) {
        const existingMilestoneCount = tx.goalMilestone?.count
          ? await tx.goalMilestone.count({
              where: { goalId: dto.newMilestone.goalId, archivedAt: null },
            })
          : 0;
        const createdMilestone = await tx.goalMilestone.create({
          data: {
            goalId: dto.newMilestone.goalId,
            curatorId: creatorRole === UserRole.MENTOR ? null : curatorId,
            mentorId: creatorRole === UserRole.MENTOR ? mentorId : null,
            createdById: actor.id,
            title: dto.newMilestone.title.trim(),
            description: dto.newMilestone.description?.trim() || null,
            dueAt: dto.newMilestone.dueAt
              ? new Date(dto.newMilestone.dueAt)
              : deadlineDate,
            sortOrder: existingMilestoneCount,
          },
        });
        resolvedMilestoneId = createdMilestone.id;

        await tx.activityLog.create({
          data: {
            actorUserId: actor.id,
            studentId,
            curatorId,
            mentorId,
            category: 'goal',
            actionType: 'MILESTONE_CREATED',
            actionDescription: `${actor.fullName} (${roleLabel}) created milestone "${createdMilestone.title}" while assigning "${resolvedTitle}"`,
            entityType: 'goal_milestone',
            entityId: createdMilestone.id,
          },
        });
      }

      const created = await tx.studentAssignment.create({
        data: {
          templateId: dto.templateId ?? null,
          templateVersionId,
          studentId,
          curatorId,
          mentorId,
          assignedById: actor.id,
          creatorRole,
          responsibleReviewerId,
          goalId: resolvedGoalId,
          milestoneId: resolvedMilestoneId,
          ...(dto.meetingId ? { meetingId: dto.meetingId } : {}),
          categoryId: dto.categoryId ?? templateCategoryId,
          title: resolvedTitle,
          description:
            dto.description !== undefined
              ? dto.description.trim() || null
              : templateDescription,
          instructions:
            dto.instructions !== undefined
              ? dto.instructions.trim() || null
              : templateInstructions,
          personalInstruction: dto.personalInstruction?.trim() || null,
          submissionRequirements:
            dto.submissionRequirements !== undefined
              ? dto.submissionRequirements.trim() || null
              : templateSubmissionFormat,
          externalLinks: normalizedExternalLinks,
          priority: dto.priority ?? templatePriority ?? PriorityLevel.MEDIUM,
          initialDeadlineAt: deadlineDate,
          currentDeadlineAt: deadlineDate,
          allowResubmission: dto.allowResubmission ?? true,
          status: AssignmentStatus.ASSIGNED,
          ...(checklistItems.length > 0
            ? {
                checklistItems: {
                  create: checklistItems.map((title, idx) => ({
                    title,
                    sortOrder: idx,
                  })),
                },
              }
            : {}),
        },
      });

      await tx.deadline.create({
        data: {
          studentId,
          assignmentId: created.id,
          goalId: resolvedGoalId,
          createdById: actor.id,
          title: created.title,
          category: 'Assignment',
          initialDueAt: deadlineDate,
          currentDueAt: deadlineDate,
          isUrgent: created.priority === PriorityLevel.HIGH,
        },
      });

      if (resolvedMilestoneId && resolvedGoalId) {
        await this.syncGoalAndStudentProgressTx(tx, studentId, resolvedGoalId);
      }

      await tx.notification.create({
        data: {
          recipientUserId: student.userId,
          senderUserId: actor.id,
          eventType: NotificationEventType.NEW_ASSIGNMENT,
          title: `New Assignment (${roleLabel}): ${created.title}`,
          message: `${roleLabel} ${actor.fullName} assigned "${created.title}". Due ${deadlineDate.toISOString().slice(0, 10)}.`,
          relatedEntityType: 'student_assignment',
          relatedEntityId: created.id,
          targetHref: '/student/assignments',
          adminHref: '/admin/assignments',
        },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId,
          curatorId,
          mentorId,
          category: 'assignment',
          actionType: 'ASSIGNMENT_CREATED',
          actionDescription: `${actor.fullName} (${roleLabel}) assigned "${created.title}"`,
          entityType: 'student_assignment',
          entityId: created.id,
        },
      });

      await tx.studentProfile.update({
        where: { id: studentId },
        data: { lastCuratorActivityAt: new Date() },
      });

      return tx.studentAssignment.findUniqueOrThrow({
        where: { id: created.id },
        include: ASSIGNMENT_DETAIL_INCLUDE,
      });
    });

    this.googleCalendar?.triggerNonBlockingSyncForStudent(studentId);
    return createdAssignment;
  }

  // ===========================================================================
  // BULK DISTRIBUTION (MODES A / B / C), PREVIEW & BATCH HISTORY
  // ===========================================================================

  private async resolveDistributionPlan(
    actor: AuthenticatedUser,
    dto: DistributeAssignmentDto,
  ) {
    let template:
      | (Prisma.AssignmentTemplateGetPayload<{
          include: { versions: true };
        }>)
      | null = null;

    if (dto.templateId) {
      template = await this.prisma.assignmentTemplate.findUnique({
        where: { id: dto.templateId },
        include: { versions: { orderBy: { versionNumber: 'desc' }, take: 1 } },
      });
      if (!template || template.archivedAt) {
        throw new NotFoundException(
          `Assignment template "${dto.templateId}" not found.`,
        );
      }
      if (
        template.visibility === ResourceVisibility.DRAFT &&
        template.createdById !== actor.id
      ) {
        throw new ForbiddenException(
          'Draft assignment templates are private to their author.',
        );
      }
    }

    const resolvedTitle = dto.title?.trim() || template?.title;
    if (!resolvedTitle) {
      throw new BadRequestException(
        'Either "title" or a valid "templateId" must be provided.',
      );
    }

    const resolvedDescription =
      dto.description !== undefined
        ? dto.description.trim() || null
        : (template?.instructions ?? template?.description ?? null);
    const resolvedCategoryId = dto.categoryId ?? template?.categoryId ?? null;
    const resolvedPriority =
      dto.priority ?? template?.priority ?? PriorityLevel.MEDIUM;

    if (resolvedCategoryId) {
      await this.ensureCategoryExists(resolvedCategoryId);
    }

    const excludeSet = new Set(dto.excludeStudentIds ?? []);
    const targetMap = new Map<
      string,
      {
        deadlineAt?: string;
        personalInstruction?: string;
        priority?: PriorityLevel;
        goalId?: string;
        milestoneId?: string;
        newMilestone?: InlineNewMilestoneDto;
      }
    >();

    // Determine Curator PRIMARY / Mentor scope when actor is CURATOR or MENTOR
    let curatorPrimaryIds: string[] | null = null;
    if (actor.role === UserRole.CURATOR) {
      if (!actor.curatorProfileId) {
        throw new ForbiddenException('Curator profile is not linked.');
      }
      curatorPrimaryIds = await this.ownershipService.getAssignedStudentIds(
        actor.curatorProfileId,
        true,
      );
    } else if (actor.role === UserRole.MENTOR) {
      if (!actor.mentorProfileId) {
        throw new ForbiddenException('Mentor profile is not linked.');
      }
      curatorPrimaryIds = await this.ownershipService.getMentorAssignedStudentIds(
        actor.mentorProfileId,
      );
    }

    // MODE A: Assign to Everyone within permitted scope
    if (dto.mode === 'ALL') {
      const eligible = await this.prisma.studentProfile.findMany({
        where: {
          archivedAt: null,
          status: StudentStatus.ACTIVE,
          ...(curatorPrimaryIds ? { id: { in: curatorPrimaryIds } } : {}),
        },
        select: { id: true },
      });
      for (const s of eligible) {
        targetMap.set(s.id, {});
      }
    }

    // MODE B: Assign to One or More Groups / Subgroups (deduplicated per student)
    const allGroupIds = Array.from(
      new Set([
        ...(dto.groupId ? [dto.groupId] : []),
        ...(dto.groupIds ?? []),
        ...(dto.subgroupId ? [dto.subgroupId] : []),
        ...(dto.subgroupIds ?? []),
      ]),
    );
    if (allGroupIds.length > 0) {
      const memberships = await this.prisma.studentGroupMembership.findMany({
        where: {
          groupId: { in: allGroupIds },
          leftAt: null,
          student: {
            archivedAt: null,
            status: StudentStatus.ACTIVE,
            ...(curatorPrimaryIds ? { id: { in: curatorPrimaryIds } } : {}),
          },
        },
        select: { studentId: true },
      });
      for (const m of memberships) {
        if (!targetMap.has(m.studentId)) targetMap.set(m.studentId, {});
      }
    }

    // MODE C: Individual students / per-student overrides
    if (dto.studentIds) {
      for (const id of dto.studentIds) {
        if (!targetMap.has(id)) targetMap.set(id, {});
      }
    }
    if (dto.targets) {
      for (const t of dto.targets) {
        targetMap.set(t.studentId, {
          deadlineAt: t.deadlineAt,
          personalInstruction: t.personalInstruction,
          priority: t.priority,
          goalId: t.goalId,
          milestoneId: t.milestoneId,
          newMilestone: t.newMilestone,
        });
      }
    }

    // Apply explicit exclusions
    const excludedStudents: Array<{ studentId: string; reason: string }> = [];
    for (const excludedId of excludeSet) {
      if (targetMap.has(excludedId)) {
        targetMap.delete(excludedId);
        excludedStudents.push({
          studentId: excludedId,
          reason: 'Excluded manually by distributor',
        });
      }
    }

    const candidateIds = Array.from(targetMap.keys());
    if (candidateIds.length === 0) {
      throw new BadRequestException(
        'No eligible active students selected for distribution.',
      );
    }

    // Enforce RBAC for EVERY target student
    if (actor.role === UserRole.CURATOR) {
      if (!actor.curatorProfileId) {
        throw new ForbiddenException('Curator profile is not linked.');
      }
      const roleMap = await this.ownershipService.getAssignedStudentRoleMap(
        actor.curatorProfileId,
      );
      for (const studentId of candidateIds) {
        if (roleMap.get(studentId) !== CuratorAssignmentRole.PRIMARY) {
          throw new ForbiddenException(
            'Curators can only distribute assignments to actively assigned PRIMARY students.',
          );
        }
      }
    } else if (actor.role === UserRole.MENTOR) {
      if (!actor.mentorProfileId) {
        throw new ForbiddenException('Mentor profile is not linked.');
      }
      const allowedSet = new Set(
        await this.ownershipService.getMentorAssignedStudentIds(
          actor.mentorProfileId,
        ),
      );
      for (const studentId of candidateIds) {
        if (!allowedSet.has(studentId)) {
          throw new ForbiddenException(
            'Mentors can only distribute assignments to their actively assigned students.',
          );
        }
      }
    } else if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException(
        'Only Admin, active Primary Curators, and assigned Mentors can distribute assignments.',
      );
    }

    const students = await this.prisma.studentProfile.findMany({
      where: {
        id: { in: candidateIds },
        archivedAt: null,
        status: StudentStatus.ACTIVE,
      },
      select: {
        id: true,
        userId: true,
        user: { select: { fullName: true, email: true } },
        curatorAssignments: {
          where: { isActive: true, assignmentRole: CuratorAssignmentRole.PRIMARY },
          select: {
            curatorId: true,
            curator: { select: { userId: true } },
          },
          take: 1,
        },
        mentorAssignments: {
          where: { isActive: true },
          select: {
            mentorId: true,
            mentor: { select: { userId: true } },
          },
          take: 1,
        },
      },
    });

    if (students.length !== candidateIds.length) {
      throw new BadRequestException(
        'One or more target students do not exist or are archived.',
      );
    }

    if (
      actor.role === UserRole.CURATOR &&
      dto.ownerRole &&
      dto.ownerRole !== 'CURATOR'
    ) {
      throw new ForbiddenException(
        'Curators can only distribute Curator-owned assignments.',
      );
    }
    if (
      actor.role === UserRole.MENTOR &&
      dto.ownerRole &&
      dto.ownerRole !== 'MENTOR'
    ) {
      throw new ForbiddenException(
        'Mentors can only distribute Mentor-owned assignments.',
      );
    }

    const effectiveDuplicateRole =
      actor.role === UserRole.ADMIN && dto.ownerRole
        ? dto.ownerRole
        : actor.role;

    // Detect potential duplicate active assignments scoped to the same creator role
    // so a Mentor's assignment is never silently skipped because a Curator created a task with the same title.
    const sameOwnerWhere = this.buildOwnerRoleWhere(effectiveDuplicateRole);
    const existingDuplicates = await this.prisma.studentAssignment.findMany({
      where: {
        studentId: { in: candidateIds },
        archivedAt: null,
        AND: [
          ...(sameOwnerWhere ? [sameOwnerWhere] : []),
          ...(template
            ? [
                {
                  OR: [
                    { templateId: template.id },
                    { title: { equals: resolvedTitle, mode: 'insensitive' as const } },
                  ],
                },
              ]
            : [{ title: { equals: resolvedTitle, mode: 'insensitive' as const } }]),
        ],
      },
      select: {
        id: true,
        studentId: true,
        status: true,
        title: true,
      },
    });

    const dupByStudent = new Map(existingDuplicates.map((d) => [d.studentId, d]));
    const studentById = new Map(students.map((s) => [s.id, s]));

    const duplicates = existingDuplicates.map((d) => ({
      studentId: d.studentId,
      studentName: studentById.get(d.studentId)?.user.fullName || '',
      existingAssignmentId: d.id,
      existingStatus: d.status,
      title: d.title,
    }));

    const skipDuplicates = dto.skipDuplicates !== false;
    const finalTargetIds = skipDuplicates
      ? candidateIds.filter((id) => !dupByStudent.has(id))
      : candidateIds;

    const defaultDays = template?.defaultDays ?? 7;
    const fallbackDeadline = dto.defaultDeadlineAt
      ? new Date(dto.defaultDeadlineAt)
      : new Date(Date.now() + defaultDays * 24 * 60 * 60 * 1000);

    const deadlinesList = finalTargetIds.map((id) => {
      const override = targetMap.get(id)?.deadlineAt;
      return (override ? new Date(override) : fallbackDeadline)
        .toISOString()
        .slice(0, 10);
    });
    const uniqueDeadlines = Array.from(new Set(deadlinesList));
    const deadlineSummary =
      uniqueDeadlines.length === 0
        ? fallbackDeadline.toISOString().slice(0, 10)
        : uniqueDeadlines.length === 1
          ? uniqueDeadlines[0]
          : `${uniqueDeadlines.length} custom deadlines`;

    const customInstructionsCount = finalTargetIds.filter((id) =>
      Boolean(targetMap.get(id)?.personalInstruction?.trim()),
    ).length;

    const targetLabel =
      dto.targetLabel?.trim() ||
      (dto.mode === 'ALL'
        ? `All eligible students (${finalTargetIds.length})`
        : finalTargetIds.length === 1
          ? studentById.get(finalTargetIds[0])?.user.fullName || '1 student'
          : `${finalTargetIds.length} students`);

    return {
      template,
      resolvedTitle,
      resolvedDescription,
      resolvedCategoryId,
      resolvedPriority,
      fallbackDeadline,
      deadlineSummary,
      targetLabel,
      targetMap,
      studentById,
      candidateIds,
      finalTargetIds,
      duplicates,
      excludedStudents,
      customInstructionsCount,
      skipDuplicates,
    };
  }

  async previewDistribution(
    actor: AuthenticatedUser,
    dto: DistributeAssignmentDto,
  ) {
    const plan = await this.resolveDistributionPlan(actor, dto);
    return {
      title: plan.resolvedTitle,
      totalCandidateStudents: plan.candidateIds.length,
      totalRecipients: plan.candidateIds.length,
      willCreateCount: plan.finalTargetIds.length,
      duplicateCount: plan.duplicates.length,
      deadlineSummary: plan.deadlineSummary,
      customInstructionsCount: plan.customInstructionsCount,
      duplicates: plan.duplicates,
      excludedStudents: plan.excludedStudents,
      recipients: plan.finalTargetIds.map((id) => {
        const s = plan.studentById.get(id)!;
        const ov = plan.targetMap.get(id);
        return {
          studentId: id,
          fullName: s.user.fullName,
          studentName: s.user.fullName,
          email: s.user.email,
          deadlineAt: (ov?.deadlineAt
            ? new Date(ov.deadlineAt)
            : plan.fallbackDeadline
          )
            .toISOString()
            .slice(0, 10),
          hasCustomInstruction: Boolean(ov?.personalInstruction?.trim()),
          hasCustomOverride: Boolean(
            ov?.deadlineAt || ov?.personalInstruction?.trim() || ov?.priority,
          ),
          priority: ov?.priority ?? plan.resolvedPriority,
        };
      }),
    };
  }

  async distributeAssignment(
    actor: AuthenticatedUser,
    dto: DistributeAssignmentDto,
  ) {
    const plan = await this.resolveDistributionPlan(actor, dto);
    const {
      template,
      resolvedTitle,
      resolvedDescription,
      resolvedCategoryId,
      resolvedPriority,
      fallbackDeadline,
      deadlineSummary,
      targetLabel,
      targetMap,
      studentById,
      finalTargetIds,
      duplicates,
    } = plan;

    if (finalTargetIds.length === 0) {
      throw new ConflictException(
        'All selected students already have an active assignment for this task. Uncheck "Skip duplicates" to assign again.',
      );
    }

    // Validate any specified milestones, newMilestones & goals belong to the respective student
    if (dto.milestoneId && dto.newMilestone) {
      throw new BadRequestException(
        'Specify either an existing milestoneId or newMilestone, not both.',
      );
    }

    const resolvedTargetLinks = new Map<
      string,
      {
        goalId: string | null;
        milestoneId: string | null;
        newMilestone: InlineNewMilestoneDto | null;
      }
    >();

    for (const studentId of finalTargetIds) {
      const perTarget = targetMap.get(studentId);
      const effectiveMilestoneId =
        perTarget?.milestoneId ??
        (finalTargetIds.length === 1 ? dto.milestoneId : undefined);
      const effectiveNewMilestone =
        perTarget?.newMilestone ??
        (finalTargetIds.length === 1 ? dto.newMilestone : undefined);
      let effectiveGoalId =
        perTarget?.goalId ??
        (finalTargetIds.length === 1 ? dto.goalId : undefined) ??
        null;

      if (effectiveMilestoneId && effectiveNewMilestone) {
        throw new BadRequestException(
          'Specify either an existing milestoneId or newMilestone per student, not both.',
        );
      }

      if (effectiveMilestoneId) {
        effectiveGoalId = await this.ensureMilestoneBelongsToStudent(
          effectiveMilestoneId,
          studentId,
          effectiveGoalId ?? undefined,
        );
      } else if (effectiveNewMilestone) {
        if (effectiveGoalId && effectiveGoalId !== effectiveNewMilestone.goalId) {
          throw new BadRequestException(
            'newMilestone.goalId must match goalId when both are provided.',
          );
        }
        effectiveGoalId = effectiveNewMilestone.goalId;
      }

      resolvedTargetLinks.set(studentId, {
        goalId: effectiveGoalId,
        milestoneId: effectiveMilestoneId ?? null,
        newMilestone: effectiveNewMilestone ?? null,
      });
    }

    const goalsToVerify = new Set<string>();
    const goalStudentCheck = new Map<string, string>();
    for (const [studentId, link] of resolvedTargetLinks.entries()) {
      if (link.goalId && !link.milestoneId) {
        goalsToVerify.add(link.goalId);
        goalStudentCheck.set(link.goalId, studentId);
      }
    }
    if (goalsToVerify.size > 0) {
      const foundGoals = await this.prisma.goal.findMany({
        where: { id: { in: Array.from(goalsToVerify) }, archivedAt: null },
        select: { id: true, studentId: true },
      });
      const goalOwnerMap = new Map(foundGoals.map((g) => [g.id, g.studentId]));
      for (const [goalId, expectedStudentId] of goalStudentCheck.entries()) {
        if (goalOwnerMap.get(goalId) !== expectedStudentId) {
          throw new BadRequestException(
            `Goal "${goalId}" does not belong to target student or is archived.`,
          );
        }
      }
    }

    const normalizedExternalLinks = Array.isArray(dto.externalLinks)
      ? dto.externalLinks
          .map((l) => {
            const url = String(l?.url || '').trim();
            if (!/^https?:\/\//i.test(url)) return null;
            return { title: String(l?.title || '').trim() || url, url };
          })
          .filter((l): l is { title: string; url: string } => Boolean(l))
      : [];

    const templateVersionId = template?.versions[0]?.id ?? null;

    const distributedResult = await this.prisma.$transaction(async (tx) => {
      const singleLink =
        finalTargetIds.length === 1
          ? resolvedTargetLinks.get(finalTargetIds[0])
          : null;
      const batch = await tx.assignmentDistributionBatch.create({
        data: {
          templateId: template?.id ?? null,
          templateVersionId,
          assignedById: actor.id,
          goalId: singleLink?.goalId ?? null,
          targetLabel,
          deadlineSummary,
        },
      });

      const createdIds: string[] = [];
      const notificationsToCreate: Prisma.NotificationCreateManyInput[] = [];
      const activityLogsToCreate: Prisma.ActivityLogCreateManyInput[] = [];
      const goalsToRecalculate: Array<{ studentId: string; goalId: string }> = [];

      for (const studentId of finalTargetIds) {
        const student = studentById.get(studentId)!;
        const override = targetMap.get(studentId) ?? {};
        const link = resolvedTargetLinks.get(studentId) ?? {
          goalId: null,
          milestoneId: null,
          newMilestone: null,
        };
        const dueAt = override.deadlineAt
          ? new Date(override.deadlineAt)
          : fallbackDeadline;
        const instruction =
          override.personalInstruction?.trim() ||
          dto.personalInstruction?.trim() ||
          null;
        const itemPriority = override.priority ?? resolvedPriority;
        let curatorId: string | null = null;
        let mentorId: string | null = null;
        let itemCreatorRole: UserRole = actor.role;
        let itemReviewerId: string = actor.id;

        if (actor.role === UserRole.CURATOR) {
          curatorId =
            actor.curatorProfileId ??
            student.curatorAssignments[0]?.curatorId ??
            null;
          itemCreatorRole = UserRole.CURATOR;
          itemReviewerId = actor.id;
        } else if (actor.role === UserRole.MENTOR) {
          mentorId = actor.mentorProfileId ?? null;
          itemCreatorRole = UserRole.MENTOR;
          itemReviewerId = actor.id;
        } else if (actor.role === UserRole.ADMIN) {
          if (dto.ownerRole === 'CURATOR') {
            const pc = student.curatorAssignments[0];
            if (pc) {
              curatorId = pc.curatorId;
              itemCreatorRole = UserRole.CURATOR;
              itemReviewerId = pc.curator?.userId ?? actor.id;
            }
          } else if (dto.ownerRole === 'MENTOR') {
            const am = student.mentorAssignments?.[0];
            if (am) {
              mentorId = am.mentorId;
              itemCreatorRole = UserRole.MENTOR;
              itemReviewerId = am.mentor?.userId ?? actor.id;
            }
          }
        }

        const roleLabel =
          itemCreatorRole === UserRole.MENTOR
            ? 'Mentor'
            : itemCreatorRole === UserRole.CURATOR
              ? 'Curator'
              : 'Admin';

        let linkedMilestoneId = link.milestoneId;
        const linkedGoalId = link.goalId;

        if (link.newMilestone) {
          const existingCount = tx.goalMilestone?.count
            ? await tx.goalMilestone.count({
                where: { goalId: link.newMilestone.goalId, archivedAt: null },
              })
            : 0;
          const createdMilestone = await tx.goalMilestone.create({
            data: {
              goalId: link.newMilestone.goalId,
              curatorId: itemCreatorRole === UserRole.MENTOR ? null : curatorId,
              mentorId: itemCreatorRole === UserRole.MENTOR ? mentorId : null,
              createdById: actor.id,
              title: link.newMilestone.title.trim(),
              description: link.newMilestone.description?.trim() || null,
              dueAt: link.newMilestone.dueAt
                ? new Date(link.newMilestone.dueAt)
                : dueAt,
              sortOrder: existingCount,
            },
          });
          linkedMilestoneId = createdMilestone.id;
          activityLogsToCreate.push({
            actorUserId: actor.id,
            studentId,
            curatorId,
            mentorId,
            category: 'goal',
            actionType: 'MILESTONE_CREATED',
            actionDescription: `${actor.fullName} (${roleLabel}) created milestone "${createdMilestone.title}" while assigning "${resolvedTitle}"`,
            entityType: 'goal_milestone',
            entityId: createdMilestone.id,
          });
        }

        const templateChecklist = Array.isArray(template?.checklist)
          ? template.checklist
              .map((item) => String(item || '').trim())
              .filter(Boolean)
          : [];
        const checklistItems =
          dto.checklist !== undefined
            ? dto.checklist.map((item) => String(item || '').trim()).filter(Boolean)
            : templateChecklist;

        const created = await tx.studentAssignment.create({
          data: {
            templateId: template?.id ?? null,
            templateVersionId,
            distributionBatchId: batch.id,
            studentId,
            curatorId,
            mentorId,
            assignedById: actor.id,
            creatorRole: itemCreatorRole,
            responsibleReviewerId: itemReviewerId,
            goalId: linkedGoalId,
            milestoneId: linkedMilestoneId,
            categoryId: resolvedCategoryId,
            title: resolvedTitle,
            description: resolvedDescription,
            instructions:
              dto.instructions !== undefined
                ? dto.instructions.trim() || null
                : template?.instructions || null,
            personalInstruction: instruction,
            submissionRequirements:
              dto.submissionRequirements !== undefined
                ? dto.submissionRequirements.trim() || null
                : template?.submissionFormat || null,
            externalLinks: normalizedExternalLinks,
            priority: itemPriority,
            initialDeadlineAt: dueAt,
            currentDeadlineAt: dueAt,
            allowResubmission: dto.allowResubmission ?? true,
            status: AssignmentStatus.ASSIGNED,
            ...(checklistItems.length > 0
              ? {
                  checklistItems: {
                    create: checklistItems.map((title, idx) => ({
                      title,
                      sortOrder: idx,
                    })),
                  },
                }
              : {}),
          },
        });

        createdIds.push(created.id);

        if (linkedMilestoneId && linkedGoalId) {
          goalsToRecalculate.push({ studentId, goalId: linkedGoalId });
        }

        await tx.deadline.create({
          data: {
            studentId,
            assignmentId: created.id,
            goalId: linkedGoalId,
            createdById: actor.id,
            title: created.title,
            category: 'Assignment',
            initialDueAt: dueAt,
            currentDueAt: dueAt,
            isUrgent: itemPriority === PriorityLevel.HIGH,
          },
        });

        notificationsToCreate.push({
          recipientUserId: student.userId,
          senderUserId: actor.id,
          eventType: NotificationEventType.NEW_ASSIGNMENT,
          title: `New Assignment (${roleLabel}): ${created.title}`,
          message: `${roleLabel} ${actor.fullName} assigned "${created.title}". Due ${dueAt.toISOString().slice(0, 10)}.`,
          relatedEntityType: 'student_assignment',
          relatedEntityId: created.id,
          targetHref: '/student/assignments',
          adminHref: '/admin/assignments',
        });

        activityLogsToCreate.push({
          actorUserId: actor.id,
          studentId,
          curatorId,
          mentorId,
          category: 'assignment',
          actionType: 'ASSIGNMENT_DISTRIBUTED',
          actionDescription: `${actor.fullName} (${roleLabel}) distributed "${created.title}" to ${student.user.fullName}`,
          entityType: 'student_assignment',
          entityId: created.id,
          metadata: { batchId: batch.id, creatorRole: actor.role },
        });
      }

      if (notificationsToCreate.length > 0) {
        await tx.notification.createMany({ data: notificationsToCreate });
      }
      if (activityLogsToCreate.length > 0) {
        await tx.activityLog.createMany({ data: activityLogsToCreate });
      }
      if (finalTargetIds.length > 0) {
        await tx.studentProfile.updateMany({
          where: { id: { in: finalTargetIds } },
          data: { lastCuratorActivityAt: new Date() },
        });
      }

      for (const pair of goalsToRecalculate) {
        await this.syncGoalAndStudentProgressTx(tx, pair.studentId, pair.goalId);
      }

      const assignments = await tx.studentAssignment.findMany({
        where: { id: { in: createdIds } },
        include: ASSIGNMENT_LIST_INCLUDE,
        orderBy: { createdAt: 'asc' },
      });

      const fullBatch = await tx.assignmentDistributionBatch.findUniqueOrThrow({
        where: { id: batch.id },
        include: {
          template: { select: { id: true, title: true } },
          assignedBy: { select: SAFE_USER_SELECT },
          goal: { select: { id: true, title: true } },
        },
      });

      return {
        batch: fullBatch,
        assignedCount: assignments.length,
        skippedDuplicatesCount: plan.skipDuplicates ? duplicates.length : 0,
        duplicates,
        assignments,
      };
    });

    const distributedStudentIds = Array.from(
      new Set(
        distributedResult.assignments
          .map((a) => a.studentId)
          .filter((id): id is string => Boolean(id)),
      ),
    );
    for (const sid of distributedStudentIds) {
      this.googleCalendar?.triggerNonBlockingSyncForStudent(sid);
    }
    return distributedResult;
  }

  async findDistributions(
    actor: AuthenticatedUser,
    page = 1,
    limit = 20,
  ) {
    let where: Prisma.AssignmentDistributionBatchWhereInput = {};

    let curatorAssignedSet: Set<string> | null = null;
    if (actor.role === UserRole.CURATOR || actor.role === UserRole.MENTOR) {
      if (actor.role === UserRole.CURATOR && !actor.curatorProfileId) {
        return buildPaginatedResponse([], 0, page, limit);
      }
      if (actor.role === UserRole.MENTOR && !actor.mentorProfileId) {
        return buildPaginatedResponse([], 0, page, limit);
      }
      const assignedIds = await this.ownershipService.getAccessibleStudentIds(
        actor,
        false,
      );
      curatorAssignedSet = new Set(assignedIds);
      // Strict staff isolation: curators and mentors only see distribution batches they created
      where = {
        assignedById: actor.id,
      };
    }

    const [rows, total] = await Promise.all([
      this.prisma.assignmentDistributionBatch.findMany({
        where,
        include: {
          template: { select: { id: true, title: true } },
          assignedBy: { select: SAFE_USER_SELECT },
          goal: { select: { id: true, title: true } },
          assignments: {
            ...(curatorAssignedSet
              ? { where: { studentId: { in: Array.from(curatorAssignedSet) } } }
              : {}),
            select: {
              id: true,
              title: true,
              studentId: true,
              currentDeadlineAt: true,
              status: true,
              student: { select: { user: { select: { fullName: true } } } },
            },
          },
        },
        orderBy: { assignedAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.assignmentDistributionBatch.count({ where }),
    ]);

    return buildPaginatedResponse(rows, total, page, limit);
  }

  // ===========================================================================
  // UPDATE, START, ARCHIVE, RESTORE, HISTORY
  // ===========================================================================

  async updateAssignment(
    actor: AuthenticatedUser,
    assignmentId: string,
    dto: UpdateStudentAssignmentDto,
  ) {
    const existingAccess = await this.ownershipService.assertCanAccessAssignment(
      actor,
      assignmentId,
      true,
    );

    const current = await this.prisma.studentAssignment.findUniqueOrThrow({
      where: { id: existingAccess.id },
      include: {
        student: { select: { userId: true } },
        deadlineRecord: true,
      },
    });

    if (dto.categoryId) {
      await this.ensureCategoryExists(dto.categoryId);
    }
    let resolvedGoalId = dto.goalId;
    if (dto.milestoneId) {
      resolvedGoalId = await this.ensureMilestoneBelongsToStudent(
        dto.milestoneId,
        current.studentId,
        dto.goalId ?? current.goalId ?? undefined,
      );
    } else if (dto.goalId) {
      await this.ensureGoalBelongsToStudent(dto.goalId, current.studentId);
    }

    const nextDeadline =
      dto.currentDeadlineAt !== undefined
        ? new Date(dto.currentDeadlineAt)
        : null;
    const deadlineChanged =
      nextDeadline !== null &&
      nextDeadline.getTime() !== current.currentDeadlineAt.getTime();

    if (
      current.status === AssignmentStatus.APPROVED &&
      (dto.title !== undefined ||
        dto.description !== undefined ||
        dto.instructions !== undefined ||
        dto.personalInstruction !== undefined ||
        dto.submissionRequirements !== undefined ||
        dto.externalLinks !== undefined ||
        dto.checklist !== undefined ||
        dto.categoryId !== undefined ||
        dto.priority !== undefined ||
        dto.currentDeadlineAt !== undefined ||
        dto.status !== undefined)
    ) {
      throw new ConflictException(
        'Approved assignments are locked and cannot be edited without following workflow rules.',
      );
    }

    const normalizedExternalLinks =
      dto.externalLinks !== undefined
        ? dto.externalLinks
            .map((l) => {
              const url = String(l?.url || '').trim();
              if (!/^https?:\/\//i.test(url)) return null;
              return { title: String(l?.title || '').trim() || url, url };
            })
            .filter((l): l is { title: string; url: string } => Boolean(l))
        : undefined;

    const updatedAssignment = await this.prisma.$transaction(async (tx) => {
      if (dto.checklist !== undefined) {
        const cleaned = dto.checklist
          .map((item) => String(item || '').trim())
          .filter(Boolean);
        await tx.assignmentChecklistItem.deleteMany({
          where: { assignmentId: current.id },
        });
        if (cleaned.length > 0) {
          await tx.assignmentChecklistItem.createMany({
            data: cleaned.map((title, idx) => ({
              assignmentId: current.id,
              title,
              sortOrder: idx,
            })),
          });
        }
      }

      const updated = await tx.studentAssignment.update({
        where: { id: current.id },
        data: {
          ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
          ...(dto.description !== undefined
            ? { description: dto.description.trim() || null }
            : {}),
          ...(dto.instructions !== undefined
            ? { instructions: dto.instructions.trim() || null }
            : {}),
          ...(dto.personalInstruction !== undefined
            ? { personalInstruction: dto.personalInstruction.trim() || null }
            : {}),
          ...(dto.submissionRequirements !== undefined
            ? {
                submissionRequirements:
                  dto.submissionRequirements.trim() || null,
              }
            : {}),
          ...(normalizedExternalLinks !== undefined
            ? { externalLinks: normalizedExternalLinks }
            : {}),
          ...(dto.categoryId !== undefined ? { categoryId: dto.categoryId } : {}),
          ...(resolvedGoalId !== undefined ? { goalId: resolvedGoalId } : {}),
          ...(dto.milestoneId !== undefined ? { milestoneId: dto.milestoneId } : {}),
          ...(dto.priority !== undefined ? { priority: dto.priority } : {}),
          ...(dto.status !== undefined ? { status: dto.status } : {}),
          ...(dto.sortOrder !== undefined ? { sortOrder: dto.sortOrder } : {}),
          ...(dto.allowResubmission !== undefined
            ? { allowResubmission: dto.allowResubmission }
            : {}),
          ...(deadlineChanged && nextDeadline
            ? {
                currentDeadlineAt: nextDeadline,
                rescheduleCount: { increment: 1 },
                ...(dto.status === undefined &&
                current.status === AssignmentStatus.OVERDUE &&
                nextDeadline.getTime() > Date.now()
                  ? { status: AssignmentStatus.IN_PROGRESS }
                  : {}),
              }
            : {}),
        },
        include: ASSIGNMENT_DETAIL_INCLUDE,
      });

      if (deadlineChanged && nextDeadline) {
        const reason =
          dto.rescheduleReason?.trim() || 'Assignment deadline updated';

        if (current.deadlineRecord) {
          await tx.deadline.update({
            where: { id: current.deadlineRecord.id },
            data: {
              currentDueAt: nextDeadline,
              rescheduleCount: { increment: 1 },
              notes: reason,
              title: updated.title,
            },
          });
        }

        await tx.deadlineHistory.create({
          data: {
            deadlineId: current.deadlineRecord?.id ?? null,
            assignmentId: current.id,
            previousDueAt: current.currentDeadlineAt,
            newDueAt: nextDeadline,
            reason,
            changedById: actor.id,
          },
        });

        await tx.notification.create({
          data: {
            recipientUserId: current.student.userId,
            senderUserId: actor.id,
            eventType: NotificationEventType.DEADLINE_CHANGED,
            title: `Deadline Updated: ${updated.title}`,
            message: `Deadline changed to ${nextDeadline.toISOString().slice(0, 10)}. ${reason}`,
            relatedEntityType: 'student_assignment',
            relatedEntityId: updated.id,
            targetHref: '/student/assignments',
            adminHref: '/admin/assignments',
          },
        });
      }

      if (
        (resolvedGoalId !== undefined && resolvedGoalId !== current.goalId) ||
        (dto.milestoneId !== undefined && dto.milestoneId !== current.milestoneId)
      ) {
        if (current.deadlineRecord && resolvedGoalId !== undefined) {
          await tx.deadline.update({
            where: { id: current.deadlineRecord.id },
            data: { goalId: resolvedGoalId },
          });
        }
        if (current.goalId) {
          await this.syncGoalAndStudentProgressTx(
            tx,
            current.studentId,
            current.goalId,
          );
        }
        if (updated.goalId && updated.goalId !== current.goalId) {
          await this.syncGoalAndStudentProgressTx(
            tx,
            current.studentId,
            updated.goalId,
          );
        }
      }

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId: current.studentId,
          curatorId: current.curatorId ?? (actor.role === UserRole.CURATOR ? actor.curatorProfileId : null),
          mentorId: current.mentorId ?? (actor.role === UserRole.MENTOR ? actor.mentorProfileId : null),
          category: 'assignment',
          actionType: existingAccess.isAdminOverride
            ? deadlineChanged
              ? 'ADMIN_OVERRIDE_ASSIGNMENT_DEADLINE_RESCHEDULED'
              : 'ADMIN_OVERRIDE_ASSIGNMENT_UPDATED'
            : deadlineChanged
              ? 'ASSIGNMENT_DEADLINE_RESCHEDULED'
              : 'ASSIGNMENT_UPDATED',
          actionDescription: existingAccess.isAdminOverride
            ? `${actor.fullName} (Admin Override) updated ${existingAccess.creatorRole}-owned assignment "${updated.title}"${dto.overrideReason?.trim() ? `: ${dto.overrideReason.trim()}` : ''}`
            : `${actor.fullName} updated assignment "${updated.title}"`,
          entityType: 'student_assignment',
          entityId: updated.id,
          ...(existingAccess.isAdminOverride
            ? {
                metadata: {
                  isAdminOverride: true,
                  overrideReason: dto.overrideReason?.trim() || null,
                  originalOwnerId: existingAccess.assignedById,
                  originalOwnerRole: existingAccess.creatorRole,
                  responsibleReviewerId: existingAccess.responsibleReviewerId,
                },
              }
            : {}),
        },
      });

      return tx.studentAssignment.findUniqueOrThrow({
        where: { id: current.id },
        include: ASSIGNMENT_DETAIL_INCLUDE,
      });
    });

    this.googleCalendar?.triggerNonBlockingSyncForStudent(
      updatedAssignment.studentId,
    );
    return updatedAssignment;
  }

  async reassignReviewer(
    actor: AuthenticatedUser,
    assignmentId: string,
    dto: ReassignAssignmentReviewerDto,
  ) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException(
        'Only Admin can explicitly reassign the responsible reviewer of an assignment.',
      );
    }

    const existing = await this.prisma.studentAssignment.findUnique({
      where: { id: assignmentId },
      include: {
        assignedBy: { select: { id: true, fullName: true, role: true } },
        responsibleReviewer: { select: { id: true, fullName: true, role: true } },
      },
    });
    if (!existing) {
      throw new NotFoundException(`Assignment "${assignmentId}" not found.`);
    }

    const targetUser = await this.prisma.user.findUnique({
      where: { id: dto.responsibleReviewerId },
      select: {
        id: true,
        fullName: true,
        role: true,
        isActive: true,
        archivedAt: true,
        curatorProfile: { select: { id: true } },
        mentorProfile: { select: { id: true } },
      },
    });
    if (!targetUser || !targetUser.isActive || targetUser.archivedAt) {
      throw new NotFoundException(
        `Active reviewer user "${dto.responsibleReviewerId}" not found.`,
      );
    }
    if (targetUser.role === UserRole.STUDENT) {
      throw new BadRequestException(
        'A student cannot be assigned as the responsible reviewer.',
      );
    }

    const reason = dto.reason.trim();
    const updated = await this.prisma.$transaction(async (tx) => {
      // Preserve original assignedById & creatorRole — only update responsibleReviewerId
      const saved = await tx.studentAssignment.update({
        where: { id: assignmentId },
        data: { responsibleReviewerId: targetUser.id },
        include: ASSIGNMENT_DETAIL_INCLUDE,
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId: existing.studentId,
          curatorId: existing.curatorId,
          mentorId: existing.mentorId,
          category: 'assignment',
          actionType: 'ASSIGNMENT_REVIEWER_REASSIGNED',
          actionDescription: `${actor.fullName} (Admin) reassigned reviewer for "${existing.title}" to ${targetUser.fullName} (${targetUser.role}): ${reason}`,
          entityType: 'student_assignment',
          entityId: existing.id,
          metadata: {
            isAdminOverride: true,
            reason,
            originalCreatorId: existing.assignedById,
            originalCreatorRole: resolveAssignmentOwnerRole(existing),
            previousResponsibleReviewerId: existing.responsibleReviewerId,
            newResponsibleReviewerId: targetUser.id,
            newResponsibleReviewerRole: targetUser.role,
          },
        },
      });

      return saved;
    });

    return this.enrichAssignmentRow(actor, updated, null, false);
  }

  async startAssignment(actor: AuthenticatedUser, assignmentId: string) {
    const access = await this.ownershipService.assertCanAccessAssignment(
      actor,
      assignmentId,
      true,
      { allowStudentSelf: true },
    );

    const current = await this.prisma.studentAssignment.findUniqueOrThrow({
      where: { id: access.id },
    });

    if (current.status === AssignmentStatus.APPROVED) {
      throw new ConflictException('Approved assignment cannot be restarted.');
    }

    if (current.status !== AssignmentStatus.ASSIGNED) {
      return this.findById(actor, current.id);
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.studentAssignment.update({
        where: { id: current.id },
        data: { status: AssignmentStatus.IN_PROGRESS },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId: current.studentId,
          curatorId: current.curatorId ?? actor.curatorProfileId,
          category: 'assignment',
          actionType: 'ASSIGNMENT_STARTED',
          actionDescription: `${actor.fullName} started assignment "${current.title}"`,
          entityType: 'student_assignment',
          entityId: current.id,
        },
      });

      return tx.studentAssignment.findUniqueOrThrow({
        where: { id: current.id },
        include: ASSIGNMENT_DETAIL_INCLUDE,
      });
    });
  }

  async toggleChecklistItem(
    actor: AuthenticatedUser,
    assignmentId: string,
    itemId: string,
    isCompleted: boolean,
  ) {
    const access = await this.ownershipService.assertCanAccessAssignment(
      actor,
      assignmentId,
      true,
      { allowStudentSelf: true },
    );

    const current = await this.prisma.studentAssignment.findUniqueOrThrow({
      where: { id: access.id },
      select: { id: true, status: true, studentId: true, curatorId: true },
    });

    if (current.status === AssignmentStatus.APPROVED) {
      throw new ConflictException(
        'Checklist items cannot be changed on an already approved assignment.',
      );
    }

    const item = await this.prisma.assignmentChecklistItem.findFirst({
      where: { id: itemId, assignmentId: current.id },
    });
    if (!item) {
      throw new NotFoundException(`Checklist item "${itemId}" not found.`);
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.assignmentChecklistItem.update({
        where: { id: item.id },
        data: {
          isCompleted,
          completedAt: isCompleted ? new Date() : null,
        },
      });

      // Checking a checklist item moves ASSIGNED -> IN_PROGRESS, never auto-approves assignment or milestone
      if (isCompleted && current.status === AssignmentStatus.ASSIGNED) {
        await tx.studentAssignment.update({
          where: { id: current.id },
          data: { status: AssignmentStatus.IN_PROGRESS },
        });
      }

      return tx.studentAssignment.findUniqueOrThrow({
        where: { id: current.id },
        include: ASSIGNMENT_DETAIL_INCLUDE,
      });
    });
  }

  async archiveAssignment(actor: AuthenticatedUser, assignmentId: string) {
    const access = await this.ownershipService.assertCanAccessAssignment(
      actor,
      assignmentId,
      true,
    );

    if (access.archivedAt) {
      throw new ConflictException('Assignment is already archived.');
    }

    const archivedAssignment = await this.prisma.$transaction(async (tx) => {
      const archived = await tx.studentAssignment.update({
        where: { id: access.id },
        data: { archivedAt: new Date() },
        include: ASSIGNMENT_LIST_INCLUDE,
      });

      await tx.deadline.updateMany({
        where: { assignmentId: access.id, archivedAt: null },
        data: { archivedAt: new Date() },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId: archived.studentId,
          curatorId: archived.curatorId ?? actor.curatorProfileId,
          category: 'assignment',
          actionType: 'ASSIGNMENT_ARCHIVED',
          actionDescription: `${actor.fullName} archived assignment "${archived.title}"`,
          entityType: 'student_assignment',
          entityId: archived.id,
        },
      });

      return archived;
    });

    this.googleCalendar?.triggerNonBlockingSyncForStudent(
      archivedAssignment.studentId,
    );
    return archivedAssignment;
  }

  async restoreAssignment(actor: AuthenticatedUser, assignmentId: string) {
    const access = await this.ownershipService.assertCanAccessAssignment(
      actor,
      assignmentId,
      true,
      { allowArchived: true },
    );

    const restoredAssignment = await this.prisma.$transaction(async (tx) => {
      const restored = await tx.studentAssignment.update({
        where: { id: access.id },
        data: { archivedAt: null },
        include: ASSIGNMENT_LIST_INCLUDE,
      });

      await tx.deadline.updateMany({
        where: { assignmentId: access.id },
        data: { archivedAt: null },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId: restored.studentId,
          curatorId: restored.curatorId ?? actor.curatorProfileId,
          category: 'assignment',
          actionType: 'ASSIGNMENT_RESTORED',
          actionDescription: `${actor.fullName} restored assignment "${restored.title}"`,
          entityType: 'student_assignment',
          entityId: restored.id,
        },
      });

      return restored;
    });

    this.googleCalendar?.triggerNonBlockingSyncForStudent(
      restoredAssignment.studentId,
    );
    return restoredAssignment;
  }

  async getAssignmentHistory(actor: AuthenticatedUser, assignmentId: string) {
    await this.ownershipService.assertCanAccessAssignment(
      actor,
      assignmentId,
      false,
      { allowArchived: actor.role === UserRole.ADMIN },
    );

    const [logs, deadlineHistory, submissions, reviews] = await Promise.all([
      this.prisma.activityLog.findMany({
        where: { entityType: 'student_assignment', entityId: assignmentId },
        include: { actor: { select: SAFE_USER_SELECT } },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.deadlineHistory.findMany({
        where: { assignmentId },
        include: { changedBy: { select: SAFE_USER_SELECT } },
        orderBy: { changedAt: 'desc' },
      }),
      this.prisma.assignmentSubmission.findMany({
        where: { assignmentId },
        select: {
          id: true,
          attemptNumber: true,
          submittedAt: true,
          isLate: true,
          daysLate: true,
        },
        orderBy: { attemptNumber: 'desc' },
      }),
      this.prisma.assignmentReview.findMany({
        where: { assignmentId },
        include: {
          reviewer: { select: SAFE_USER_SELECT },
          submission: { select: { id: true, attemptNumber: true } },
        },
        orderBy: { reviewedAt: 'desc' },
      }),
    ]);

    return {
      assignmentId,
      activityLogs: logs,
      deadlineHistory,
      submissions,
      reviews,
    };
  }

  // ===========================================================================
  // REVIEWS & COMMENTS
  // ===========================================================================

  async findReviews(actor: AuthenticatedUser, assignmentId: string) {
    await this.ownershipService.assertCanAccessAssignment(
      actor,
      assignmentId,
      false,
      { allowArchived: actor.role === UserRole.ADMIN },
    );

    return this.prisma.assignmentReview.findMany({
      where: { assignmentId },
      include: {
        reviewer: { select: SAFE_USER_SELECT },
        submission: {
          select: {
            id: true,
            attemptNumber: true,
            submittedAt: true,
            isLate: true,
            daysLate: true,
          },
        },
        comments: {
          where: { archivedAt: null },
          include: { author: { select: SAFE_USER_SELECT } },
          orderBy: { createdAt: 'asc' },
        },
      },
      orderBy: { reviewedAt: 'desc' },
    });
  }

  async createReview(
    actor: AuthenticatedUser,
    assignmentId: string,
    dto: CreateAssignmentReviewDto,
  ) {
    const access = await this.ownershipService.assertCanAccessAssignment(
      actor,
      assignmentId,
      true,
    );

    const assignment = await this.prisma.studentAssignment.findUniqueOrThrow({
      where: { id: access.id },
      include: {
        student: { select: { userId: true } },
        submissions: { orderBy: { attemptNumber: 'desc' }, take: 1 },
      },
    });

    if (assignment.status === AssignmentStatus.APPROVED) {
      throw new ConflictException(
        'This assignment has already been approved and cannot be reviewed again.',
      );
    }

    let submissionId = dto.submissionId ?? null;
    if (submissionId) {
      const sub = await this.prisma.assignmentSubmission.findFirst({
        where: { id: submissionId, assignmentId: assignment.id },
        select: { id: true },
      });
      if (!sub) {
        throw new BadRequestException(
          `Submission "${submissionId}" does not belong to assignment "${assignmentId}".`,
        );
      }
    } else {
      submissionId = assignment.submissions[0]?.id ?? null;
    }

    const nextStatusMap: Record<ReviewDecision, AssignmentStatus> = {
      [ReviewDecision.UNDER_REVIEW]: AssignmentStatus.UNDER_REVIEW,
      [ReviewDecision.APPROVED]: AssignmentStatus.APPROVED,
      [ReviewDecision.REVISION_REQUIRED]: AssignmentStatus.REVISION_REQUIRED,
      [ReviewDecision.NOT_ACCEPTED]: AssignmentStatus.NOT_ACCEPTED,
    };
    const nextStatus = nextStatusMap[dto.decision];

    const notifEventMap: Record<ReviewDecision, NotificationEventType> = {
      [ReviewDecision.UNDER_REVIEW]: NotificationEventType.NEW_FEEDBACK,
      [ReviewDecision.APPROVED]: NotificationEventType.SUBMISSION_APPROVED,
      [ReviewDecision.REVISION_REQUIRED]: NotificationEventType.REVISION_REQUIRED,
      [ReviewDecision.NOT_ACCEPTED]: NotificationEventType.NEW_FEEDBACK,
    };

    const now = new Date();
    const trimmedFeedback = dto.feedback?.trim() || null;
    const resolvedRejectionReason =
      dto.decision === ReviewDecision.NOT_ACCEPTED
        ? (dto.rejectionReason?.trim() || trimmedFeedback || '')
        : null;

    if (
      dto.decision === ReviewDecision.NOT_ACCEPTED &&
      !resolvedRejectionReason
    ) {
      throw new BadRequestException(
        'A rejection reason is required when marking an assignment as Not Accepted.',
      );
    }

    const isAdminOverride = access.isAdminOverride;
    const overrideReason = isAdminOverride
      ? dto.overrideReason?.trim() ||
        `Administrative override by ${actor.fullName}`
      : null;
    const reviewerRoleLabel =
      actor.role === UserRole.MENTOR
        ? 'Mentor'
        : actor.role === UserRole.CURATOR
          ? 'Curator'
          : 'Admin';

    const result = await this.prisma.$transaction(async (tx) => {
      // Atomic conditional claim prevents concurrent duplicate approvals/reviews
      const claimed = await tx.studentAssignment.updateMany({
        where: {
          id: assignment.id,
          archivedAt: null,
          status: { not: AssignmentStatus.APPROVED },
        },
        data: {
          status: nextStatus,
          ...(dto.decision === ReviewDecision.REVISION_REQUIRED
            ? { revisionCount: { increment: 1 } }
            : {}),
          ...(dto.decision === ReviewDecision.NOT_ACCEPTED
            ? {
                rejectedAt: now,
                rejectedById: actor.id,
                rejectionReason: resolvedRejectionReason,
              }
            : {
                rejectedAt: null,
                rejectedById: null,
                rejectionReason: null,
              }),
        },
      });
      if (claimed.count !== 1) {
        throw new ConflictException(
          'This assignment has already been approved or is no longer active.',
        );
      }

      const review = await tx.assignmentReview.create({
        data: {
          assignmentId: assignment.id,
          submissionId,
          reviewerId: actor.id,
          decision: dto.decision,
          feedback: trimmedFeedback ?? resolvedRejectionReason,
          rejectionReason: resolvedRejectionReason,
          isAdminOverride,
          overrideReason,
          reviewedAt: now,
        },
        include: {
          reviewer: { select: SAFE_USER_SELECT },
          submission: { select: { id: true, attemptNumber: true, submittedAt: true } },
        },
      });

      if (dto.decision === ReviewDecision.APPROVED) {
        // TZ §6.2: Use actualSubmittedAt (when available) so on-time submission approved late is never counted late
        const completedTimestamp = assignment.actualSubmittedAt ?? now;
        await tx.deadline.updateMany({
          where: { assignmentId: assignment.id, archivedAt: null },
          data: { isCompleted: true, actualCompletedAt: completedTimestamp },
        });
      } else if (
        dto.decision === ReviewDecision.REVISION_REQUIRED ||
        dto.decision === ReviewDecision.NOT_ACCEPTED
      ) {
        await tx.deadline.updateMany({
          where: { assignmentId: assignment.id, archivedAt: null },
          data: { isCompleted: false, actualCompletedAt: null },
        });
      }

      const updatedAssignment = await tx.studentAssignment.findUniqueOrThrow({
        where: { id: assignment.id },
        include: ASSIGNMENT_DETAIL_INCLUDE,
      });

      const baseActionType =
        dto.decision === ReviewDecision.APPROVED
          ? 'ASSIGNMENT_APPROVED'
          : dto.decision === ReviewDecision.REVISION_REQUIRED
            ? 'ASSIGNMENT_REVISION_REQUESTED'
            : dto.decision === ReviewDecision.NOT_ACCEPTED
              ? 'ASSIGNMENT_NOT_ACCEPTED'
              : 'ASSIGNMENT_MARKED_UNDER_REVIEW';

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId: assignment.studentId,
          curatorId: assignment.curatorId ?? (actor.role === UserRole.CURATOR ? actor.curatorProfileId : null),
          mentorId: assignment.mentorId ?? (actor.role === UserRole.MENTOR ? actor.mentorProfileId : null),
          category: 'assignment',
          actionType: isAdminOverride
            ? `ADMIN_OVERRIDE_${baseActionType}`
            : baseActionType,
          actionDescription: isAdminOverride
            ? `${actor.fullName} (Admin Override) reviewed ${access.creatorRole}-owned assignment "${assignment.title}" (${dto.decision})${resolvedRejectionReason ? ` — Reason: ${resolvedRejectionReason}` : ''}`
            : `${actor.fullName} (${reviewerRoleLabel}) reviewed "${assignment.title}" (${dto.decision})${resolvedRejectionReason ? ` — Reason: ${resolvedRejectionReason}` : ''}`,
          entityType: 'student_assignment',
          entityId: assignment.id,
          metadata: {
            reviewId: review.id,
            decision: dto.decision,
            reviewerRole: actor.role,
            rejectionReason: resolvedRejectionReason,
            isAdminOverride,
            overrideReason,
            originalOwnerId: access.assignedById,
            originalOwnerRole: access.creatorRole,
          },
        },
      });

      await tx.studentProfile.update({
        where: { id: assignment.studentId },
        data: { lastCuratorActivityAt: new Date() },
      });

      if (updatedAssignment.goalId && tx.goalMilestone?.findMany && tx.goal?.findMany) {
        const goalMilestones = await tx.goalMilestone.findMany({
          where: { goalId: updatedAssignment.goalId, archivedAt: null },
          select: {
            id: true,
            status: true,
            archivedAt: true,
            assignments: {
              where: { archivedAt: null },
              select: { id: true, status: true, archivedAt: true },
            },
          },
        });
        const goalRecord = await tx.goal.findUnique({
          where: { id: updatedAssignment.goalId },
          select: { status: true },
        });
        if (goalRecord) {
          await tx.goal.update({
            where: { id: updatedAssignment.goalId },
            data: {
              progressPercent: calculateGoalProgressFromMilestones(
                goalMilestones,
                goalRecord.status,
              ),
            },
          });
        }
        const activeGoals = await tx.goal.findMany({
          where: { studentId: assignment.studentId, archivedAt: null },
          select: {
            id: true,
            weight: true,
            status: true,
            archivedAt: true,
            milestones: {
              where: { archivedAt: null },
              select: {
                id: true,
                status: true,
                archivedAt: true,
                assignments: {
                  where: { archivedAt: null },
                  select: { id: true, status: true, archivedAt: true },
                },
              },
            },
          },
        });
        await tx.studentProfile.update({
          where: { id: assignment.studentId },
          data: { cachedProgressPercent: calculateWeightedGoalProgress(activeGoals) },
        });
      }

      return {
        review,
        assignment: updatedAssignment,
      };
    });

    await this.notificationsService.dispatch({
      recipientUserId: assignment.student.userId,
      senderUserId: actor.id,
      eventType: notifEventMap[dto.decision],
      title:
        dto.decision === ReviewDecision.APPROVED
          ? `Accepted (${reviewerRoleLabel}): ${assignment.title}`
          : dto.decision === ReviewDecision.REVISION_REQUIRED
            ? `Revision Requested (${reviewerRoleLabel}): ${assignment.title}`
            : dto.decision === ReviewDecision.NOT_ACCEPTED
              ? `Not Accepted (${reviewerRoleLabel}): ${assignment.title}`
              : `Under Review (${reviewerRoleLabel}): ${assignment.title}`,
      message:
        dto.decision === ReviewDecision.NOT_ACCEPTED
          ? `${reviewerRoleLabel} ${actor.fullName} marked "${assignment.title}" as Not Accepted. Reason: ${resolvedRejectionReason}`
          : trimmedFeedback ||
            `${reviewerRoleLabel} ${actor.fullName} updated "${assignment.title}" status to ${nextStatus}.`,
      relatedEntityType: 'student_assignment',
      relatedEntityId: assignment.id,
      targetHref: '/student/assignments',
      adminHref: '/admin/assignments',
      sendEmail: true,
    });

    this.googleCalendar?.triggerNonBlockingSyncForStudent(
      assignment.studentId,
    );

    return result;
  }

  async findComments(actor: AuthenticatedUser, assignmentId: string) {
    await this.ownershipService.assertCanAccessAssignment(
      actor,
      assignmentId,
      false,
      { allowArchived: actor.role === UserRole.ADMIN },
    );

    return this.prisma.reviewComment.findMany({
      where: { assignmentId, archivedAt: null },
      include: { author: { select: SAFE_USER_SELECT } },
      orderBy: { createdAt: 'asc' },
    });
  }

  async createComment(
    actor: AuthenticatedUser,
    assignmentId: string,
    dto: CreateReviewCommentDto,
  ) {
    // ADMIN, active PRIMARY CURATOR, and self STUDENT only (SECONDARY CURATOR -> 403)
    const access = await this.ownershipService.assertCanAccessAssignment(
      actor,
      assignmentId,
      true,
      { allowStudentSelf: true },
    );

    if (dto.reviewId) {
      const review = await this.prisma.assignmentReview.findFirst({
        where: { id: dto.reviewId, assignmentId: access.id },
        select: { id: true },
      });
      if (!review) {
        throw new BadRequestException(
          `Review "${dto.reviewId}" does not belong to assignment "${assignmentId}".`,
        );
      }
    }

    const comment = await this.prisma.$transaction(async (tx) => {
      const created = await tx.reviewComment.create({
        data: {
          assignmentId: access.id,
          reviewId: dto.reviewId ?? null,
          authorId: actor.id,
          body: dto.body.trim(),
        },
        include: { author: { select: SAFE_USER_SELECT } },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId: access.studentId,
          curatorId: access.curatorId ?? actor.curatorProfileId,
          category: 'assignment',
          actionType: 'ASSIGNMENT_COMMENT_ADDED',
          actionDescription: `${actor.fullName} commented on an assignment`,
          entityType: 'student_assignment',
          entityId: access.id,
          metadata: { commentId: created.id },
        },
      });

      if (
        actor.role === UserRole.ADMIN ||
        actor.role === UserRole.CURATOR ||
        actor.role === UserRole.MENTOR
      ) {
        await tx.studentProfile.update({
          where: { id: access.studentId },
          data: { lastCuratorActivityAt: new Date() },
        });
      }

      return created;
    });

    // Notify student when staff comments; notify responsible reviewer (Mentor/Curator/Admin) when student comments
    const assignInfo = await this.prisma.studentAssignment.findUnique({
      where: { id: access.id },
      select: {
        title: true,
        creatorRole: true,
        assignedById: true,
        responsibleReviewerId: true,
        assignedBy: { select: { id: true, role: true } },
        responsibleReviewer: { select: { id: true, role: true } },
        mentor: { select: { userId: true } },
        curator: { select: { userId: true } },
        student: {
          select: {
            userId: true,
            curatorAssignments: {
              where: { isActive: true, assignmentRole: CuratorAssignmentRole.PRIMARY },
              select: { curator: { select: { userId: true } } },
            },
          },
        },
      },
    });
    const preview =
      comment.body.length > 140 ? `${comment.body.slice(0, 137)}...` : comment.body;
    if (assignInfo) {
      if (actor.role !== UserRole.STUDENT) {
        if (assignInfo.student.userId !== actor.id) {
          await this.notificationsService.dispatch({
            recipientUserId: assignInfo.student.userId,
            senderUserId: actor.id,
            eventType: NotificationEventType.NEW_FEEDBACK,
            title: `New Comment on "${assignInfo.title}"`,
            message: `${actor.fullName}: ${preview}`,
            relatedEntityType: 'student_assignment',
            relatedEntityId: access.id,
            targetHref: '/student/assignments',
            adminHref: '/admin/assignments',
            sendEmail: true,
          });
        }
      } else {
        const ownerRole = resolveAssignmentOwnerRole(assignInfo);
        const targetUserId =
          assignInfo.responsibleReviewerId ??
          assignInfo.assignedById ??
          (ownerRole === UserRole.MENTOR
            ? assignInfo.mentor?.userId
            : assignInfo.curator?.userId) ??
          assignInfo.student.curatorAssignments[0]?.curator?.userId;
        const targetRole =
          assignInfo.responsibleReviewer?.role ??
          assignInfo.assignedBy?.role ??
          ownerRole;
        const targetHref =
          targetRole === UserRole.MENTOR
            ? '/mentor/assignments'
            : targetRole === UserRole.ADMIN
              ? '/admin/assignments'
              : '/curator/assignments';

        if (targetUserId && targetUserId !== actor.id) {
          await this.notificationsService.dispatch({
            recipientUserId: targetUserId,
            senderUserId: actor.id,
            eventType: NotificationEventType.NEW_FEEDBACK,
            title: `Student Comment on "${assignInfo.title}"`,
            message: `${actor.fullName}: ${preview}`,
            relatedEntityType: 'student_assignment',
            relatedEntityId: access.id,
            targetHref,
            adminHref: '/admin/assignments',
          });
        }
      }
    }

    return comment;
  }

  async archiveComment(
    actor: AuthenticatedUser,
    assignmentId: string,
    commentId: string,
  ) {
    await this.ownershipService.assertCanAccessAssignment(
      actor,
      assignmentId,
      true,
      { allowStudentSelf: true },
    );

    const existing = await this.prisma.reviewComment.findFirst({
      where: { id: commentId, assignmentId, archivedAt: null },
    });
    if (!existing) {
      throw new NotFoundException(`Comment "${commentId}" not found.`);
    }

    if (actor.role !== UserRole.ADMIN && existing.authorId !== actor.id) {
      throw new ForbiddenException(
        'Only the comment author or Admin can delete this comment.',
      );
    }

    return this.prisma.reviewComment.update({
      where: { id: commentId },
      data: { archivedAt: new Date() },
    });
  }

  // ===========================================================================
  // INTERNAL VALIDATION HELPERS
  // ===========================================================================

  private async ensureCategoryExists(categoryId: string): Promise<void> {
    const cat = await this.prisma.assignmentCategory.findFirst({
      where: { id: categoryId, archivedAt: null },
      select: { id: true },
    });
    if (!cat) {
      throw new BadRequestException(
        `Assignment category "${categoryId}" not found or archived.`,
      );
    }
  }

  private async ensureGoalBelongsToStudent(
    goalId: string,
    studentId: string,
  ): Promise<void> {
    const goal = await this.prisma.goal.findFirst({
      where: { id: goalId, studentId, archivedAt: null },
      select: { id: true },
    });
    if (!goal) {
      throw new BadRequestException(
        `Goal "${goalId}" does not belong to student "${studentId}" or is archived.`,
      );
    }
  }

  private async ensureMilestoneBelongsToStudent(
    milestoneId: string,
    studentId: string,
    expectedGoalId?: string,
  ): Promise<string> {
    const milestone = await this.prisma.goalMilestone.findFirst({
      where: {
        id: milestoneId,
        archivedAt: null,
        goal: { studentId, archivedAt: null },
      },
      select: { id: true, goalId: true },
    });
    if (!milestone) {
      throw new BadRequestException(
        `Milestone "${milestoneId}" does not belong to student "${studentId}" or is archived.`,
      );
    }
    if (expectedGoalId && milestone.goalId !== expectedGoalId) {
      throw new BadRequestException(
        `Milestone "${milestoneId}" does not belong to goal "${expectedGoalId}".`,
      );
    }
    return milestone.goalId;
  }
}
