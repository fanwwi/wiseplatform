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
} from './dto/assignments.dto';
import { UpdateStudentAssignmentDto } from './dto/update-student-assignment.dto';

const ASSIGNMENT_LIST_INCLUDE = {
  category: true,
  goal: { select: { id: true, title: true, stage: true, status: true } },
  milestone: { select: { id: true, title: true, goalId: true, status: true, dueAt: true } },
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
    },
  },
  curator: {
    select: {
      id: true,
      user: { select: SAFE_USER_SELECT },
    },
  },
  assignedBy: { select: SAFE_USER_SELECT },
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

  // ===========================================================================
  // ASSIGNMENTS DIRECTORY, DETAIL & CREATION
  // ===========================================================================

  async findAll(actor: AuthenticatedUser, query: ListAssignmentsQueryDto) {
    const includeArchived =
      actor.role === UserRole.ADMIN ? Boolean(query.includeArchived) : false;

    let curatorRoleMap: Map<string, CuratorAssignmentRole> | null = null;
    const scopeWhere: Prisma.StudentAssignmentWhereInput = {};

    if (actor.role === UserRole.STUDENT) {
      if (!actor.studentProfileId) {
        return {
          ...buildPaginatedResponse([], 0, query.page ?? 1, query.limit ?? 20),
          summary: {
            total: 0,
            assigned: 0,
            inProgress: 0,
            pendingReview: 0,
            approved: 0,
            overdue: 0,
          },
        };
      }
      scopeWhere.studentId = actor.studentProfileId;
    } else if (actor.role === UserRole.CURATOR) {
      if (!actor.curatorProfileId) {
        return {
          ...buildPaginatedResponse([], 0, query.page ?? 1, query.limit ?? 20),
          summary: {
            total: 0,
            assigned: 0,
            inProgress: 0,
            pendingReview: 0,
            approved: 0,
            overdue: 0,
          },
        };
      }
      curatorRoleMap = await this.ownershipService.getAssignedStudentRoleMap(
        actor.curatorProfileId,
      );
      const assignedIds = Array.from(curatorRoleMap.keys());
      if (assignedIds.length === 0) {
        return {
          ...buildPaginatedResponse([], 0, query.page ?? 1, query.limit ?? 20),
          summary: {
            total: 0,
            assigned: 0,
            inProgress: 0,
            pendingReview: 0,
            approved: 0,
            overdue: 0,
          },
        };
      }
      if (query.studentId) {
        if (!curatorRoleMap.has(query.studentId)) {
          throw new ForbiddenException(
            'You do not have permission to access assignments for this student.',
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
          summary: {
            total: 0,
            assigned: 0,
            inProgress: 0,
            pendingReview: 0,
            approved: 0,
            overdue: 0,
          },
        };
      }
      const assignedIds = await this.ownershipService.getMentorAssignedStudentIds(
        actor.mentorProfileId,
      );
      if (assignedIds.length === 0) {
        return {
          ...buildPaginatedResponse([], 0, query.page ?? 1, query.limit ?? 20),
          summary: {
            total: 0,
            assigned: 0,
            inProgress: 0,
            pendingReview: 0,
            approved: 0,
            overdue: 0,
          },
        };
      }
      if (query.studentId) {
        if (!assignedIds.includes(query.studentId)) {
          throw new ForbiddenException(
            'You do not have permission to access assignments for this student.',
          );
        }
        scopeWhere.studentId = query.studentId;
      } else {
        scopeWhere.studentId = { in: assignedIds };
      }
    } else if (query.studentId) {
      scopeWhere.studentId = query.studentId;
    }

    if (actor.role === UserRole.ADMIN) {
      if (query.curatorId) {
        scopeWhere.student = {
          ...(scopeWhere.student as Prisma.StudentProfileWhereInput | undefined),
          curatorAssignments: {
            some: {
              isActive: true,
              curatorId: query.curatorId,
            },
          },
        };
      }
      if (query.curatorSearch?.trim()) {
        const cTerm = query.curatorSearch.trim();
        const existingStudentWhere =
          (scopeWhere.student as Prisma.StudentProfileWhereInput | undefined) || {};
        scopeWhere.AND = [
          ...(Array.isArray(scopeWhere.AND) ? scopeWhere.AND : []),
          {
            student: {
              ...existingStudentWhere,
              curatorAssignments: {
                some: {
                  isActive: true,
                  curator: {
                    user: {
                      OR: [
                        { fullName: { contains: cTerm, mode: 'insensitive' } },
                        { email: { contains: cTerm, mode: 'insensitive' } },
                      ],
                    },
                  },
                },
              },
            },
          },
        ];
      }
    }

    const baseWhere: Prisma.StudentAssignmentWhereInput = {
      ...scopeWhere,
      ...(includeArchived ? {} : { archivedAt: null }),
    };

    const now = new Date();
    const isOverdueFilter =
      Boolean(query.overdueOnly) || query.status === AssignmentStatus.OVERDUE;
    const andClauses: Prisma.StudentAssignmentWhereInput[] = [];

    if (query.status && query.status !== AssignmentStatus.OVERDUE) {
      andClauses.push({ status: query.status });
    }
    if (isOverdueFilter) {
      andClauses.push({
        OR: [
          { status: AssignmentStatus.OVERDUE },
          {
            currentDeadlineAt: { lt: now },
            status: {
              in: [
                AssignmentStatus.ASSIGNED,
                AssignmentStatus.IN_PROGRESS,
                AssignmentStatus.REVISION_REQUIRED,
              ],
            },
          },
        ],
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
          {
            student: {
              user: { fullName: { contains: term, mode: 'insensitive' } },
            },
          },
        ],
      });
    }

    const filterWhere: Prisma.StudentAssignmentWhereInput = {
      ...baseWhere,
      ...(query.priority ? { priority: query.priority } : {}),
      ...(query.categoryId ? { categoryId: query.categoryId } : {}),
      ...(query.goalId ? { goalId: query.goalId } : {}),
      ...(query.milestoneId ? { milestoneId: query.milestoneId } : {}),
      ...(andClauses.length > 0 ? { AND: andClauses } : {}),
    };

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const sortBy = query.sortBy ?? 'currentDeadlineAt';
    const sortOrder = query.sortOrder ?? 'asc';

    const orderBy: Prisma.StudentAssignmentOrderByWithRelationInput[] = [
      { [sortBy]: sortOrder },
      { id: 'asc' },
    ];

    const [rows, total, statusGroups, overdueActiveCount] = await Promise.all([
      this.prisma.studentAssignment.findMany({
        where: filterWhere,
        include: ASSIGNMENT_LIST_INCLUDE,
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.studentAssignment.count({ where: filterWhere }),
      this.prisma.studentAssignment.groupBy({
        by: ['status'],
        where: { ...scopeWhere, archivedAt: null },
        _count: { _all: true },
      }),
      this.prisma.studentAssignment.count({
        where: {
          ...scopeWhere,
          archivedAt: null,
          OR: [
            { status: AssignmentStatus.OVERDUE },
            {
              currentDeadlineAt: { lt: now },
              status: {
                in: [
                  AssignmentStatus.ASSIGNED,
                  AssignmentStatus.IN_PROGRESS,
                  AssignmentStatus.REVISION_REQUIRED,
                ],
              },
            },
          ],
        },
      }),
    ]);

    const statusCountMap = new Map<AssignmentStatus, number>();
    let activeTotal = 0;
    for (const grp of statusGroups) {
      statusCountMap.set(grp.status, grp._count._all);
      activeTotal += grp._count._all;
    }

    const enrichedRows = rows.map((row) => ({
      ...row,
      assignmentRole: curatorRoleMap
        ? (curatorRoleMap.get(row.studentId) ?? null)
        : null,
    }));

    return {
      ...buildPaginatedResponse(enrichedRows, total, page, limit),
      summary: {
        total: activeTotal,
        assigned: statusCountMap.get(AssignmentStatus.ASSIGNED) ?? 0,
        inProgress: statusCountMap.get(AssignmentStatus.IN_PROGRESS) ?? 0,
        requiresCheck: statusCountMap.get(AssignmentStatus.REQUIRES_CHECK) ?? 0,
        submitted: statusCountMap.get(AssignmentStatus.SUBMITTED) ?? 0,
        underReview: statusCountMap.get(AssignmentStatus.UNDER_REVIEW) ?? 0,
        revisionRequired:
          statusCountMap.get(AssignmentStatus.REVISION_REQUIRED) ?? 0,
        pendingReview:
          (statusCountMap.get(AssignmentStatus.REQUIRES_CHECK) ?? 0) +
          (statusCountMap.get(AssignmentStatus.SUBMITTED) ?? 0) +
          (statusCountMap.get(AssignmentStatus.UNDER_REVIEW) ?? 0),
        approved: statusCountMap.get(AssignmentStatus.APPROVED) ?? 0,
        overdue: overdueActiveCount,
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

    const rows = await this.prisma.studentAssignment.findMany({
      where: { studentId, archivedAt: null },
      include: ASSIGNMENT_LIST_INCLUDE,
      orderBy: [{ currentDeadlineAt: 'asc' }, { createdAt: 'desc' }],
    });

    return rows.map((row) => ({
      ...row,
      assignmentRole,
    }));
  }

  async findById(actor: AuthenticatedUser, assignmentId: string) {
    const access = await this.ownershipService.assertCanAccessAssignment(
      actor,
      assignmentId,
      false,
      { allowArchived: actor.role === UserRole.ADMIN },
    );

    const assignmentRole =
      actor.role === UserRole.CURATOR && actor.curatorProfileId
        ? await this.ownershipService.getActiveCuratorAssignmentRole(
            actor.curatorProfileId,
            access.studentId,
          )
        : null;

    const detail = await this.prisma.studentAssignment.findUniqueOrThrow({
      where: { id: assignmentId },
      include: ASSIGNMENT_DETAIL_INCLUDE,
    });

    return {
      ...detail,
      assignmentRole,
    };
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
          select: { curatorId: true },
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
    const curatorId =
      student.curatorAssignments[0]?.curatorId ?? actor.curatorProfileId ?? null;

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
            curatorId,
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
            category: 'goal',
            actionType: 'MILESTONE_CREATED',
            actionDescription: `${actor.fullName} created milestone "${createdMilestone.title}" while assigning "${resolvedTitle}"`,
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
          assignedById: actor.id,
          goalId: resolvedGoalId,
          milestoneId: resolvedMilestoneId,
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
          title: `New Assignment: ${created.title}`,
          message: `You have been assigned "${created.title}". Due ${deadlineDate.toISOString().slice(0, 10)}.`,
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
          category: 'assignment',
          actionType: 'ASSIGNMENT_CREATED',
          actionDescription: `${actor.fullName} assigned "${created.title}"`,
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

    this.googleCalendar?.triggerNonBlockingSyncForUsers([student.userId]);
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
          select: { curatorId: true },
          take: 1,
        },
      },
    });

    if (students.length !== candidateIds.length) {
      throw new BadRequestException(
        'One or more target students do not exist or are archived.',
      );
    }

    // Detect potential duplicate active assignments
    const existingDuplicates = await this.prisma.studentAssignment.findMany({
      where: {
        studentId: { in: candidateIds },
        archivedAt: null,
        ...(template
          ? {
              OR: [
                { templateId: template.id },
                { title: { equals: resolvedTitle, mode: 'insensitive' } },
              ],
            }
          : { title: { equals: resolvedTitle, mode: 'insensitive' } }),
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
        const curatorId =
          student.curatorAssignments[0]?.curatorId ??
          actor.curatorProfileId ??
          null;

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
              curatorId,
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
            category: 'goal',
            actionType: 'MILESTONE_CREATED',
            actionDescription: `${actor.fullName} created milestone "${createdMilestone.title}" while assigning "${resolvedTitle}"`,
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
            assignedById: actor.id,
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
          title: `New Assignment: ${created.title}`,
          message: `You have been assigned "${created.title}". Due ${dueAt.toISOString().slice(0, 10)}.`,
          relatedEntityType: 'student_assignment',
          relatedEntityId: created.id,
          targetHref: '/student/assignments',
          adminHref: '/admin/assignments',
        });

        activityLogsToCreate.push({
          actorUserId: actor.id,
          studentId,
          curatorId,
          category: 'assignment',
          actionType: 'ASSIGNMENT_DISTRIBUTED',
          actionDescription: `${actor.fullName} distributed "${created.title}" to ${student.user.fullName}`,
          entityType: 'student_assignment',
          entityId: created.id,
          metadata: { batchId: batch.id },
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

    const distributedUserIds = distributedResult.assignments
      .map((a) => a.student?.userId)
      .filter((id): id is string => Boolean(id));
    this.googleCalendar?.triggerNonBlockingSyncForUsers(distributedUserIds);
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
      where = {
        OR: [
          { assignedById: actor.id },
          { assignments: { some: { studentId: { in: assignedIds } } } },
        ],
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
          curatorId: current.curatorId ?? actor.curatorProfileId,
          category: 'assignment',
          actionType: deadlineChanged
            ? 'ASSIGNMENT_DEADLINE_RESCHEDULED'
            : 'ASSIGNMENT_UPDATED',
          actionDescription: `${actor.fullName} updated assignment "${updated.title}"`,
          entityType: 'student_assignment',
          entityId: updated.id,
        },
      });

      return tx.studentAssignment.findUniqueOrThrow({
        where: { id: current.id },
        include: ASSIGNMENT_DETAIL_INCLUDE,
      });
    });

    this.googleCalendar?.triggerNonBlockingSyncForUsers([
      updatedAssignment.student?.userId,
    ]);
    return updatedAssignment;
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

    this.googleCalendar?.triggerNonBlockingSyncForUsers([
      archivedAssignment.student?.userId,
    ]);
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

    this.googleCalendar?.triggerNonBlockingSyncForUsers([
      restoredAssignment.student?.userId,
    ]);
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
    };
    const nextStatus = nextStatusMap[dto.decision];

    const notifEventMap: Record<ReviewDecision, NotificationEventType> = {
      [ReviewDecision.UNDER_REVIEW]: NotificationEventType.NEW_FEEDBACK,
      [ReviewDecision.APPROVED]: NotificationEventType.SUBMISSION_APPROVED,
      [ReviewDecision.REVISION_REQUIRED]: NotificationEventType.REVISION_REQUIRED,
    };

    const now = new Date();
    const trimmedFeedback = dto.feedback?.trim() || null;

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
          feedback: trimmedFeedback,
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
      } else if (dto.decision === ReviewDecision.REVISION_REQUIRED) {
        await tx.deadline.updateMany({
          where: { assignmentId: assignment.id, archivedAt: null },
          data: { isCompleted: false, actualCompletedAt: null },
        });
      }

      const updatedAssignment = await tx.studentAssignment.findUniqueOrThrow({
        where: { id: assignment.id },
        include: ASSIGNMENT_DETAIL_INCLUDE,
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId: assignment.studentId,
          curatorId: assignment.curatorId ?? actor.curatorProfileId,
          category: 'assignment',
          actionType:
            dto.decision === ReviewDecision.APPROVED
              ? 'ASSIGNMENT_APPROVED'
              : dto.decision === ReviewDecision.REVISION_REQUIRED
                ? 'ASSIGNMENT_REVISION_REQUESTED'
                : 'ASSIGNMENT_MARKED_UNDER_REVIEW',
          actionDescription: `${actor.fullName} reviewed "${assignment.title}" (${dto.decision})`,
          entityType: 'student_assignment',
          entityId: assignment.id,
          metadata: { reviewId: review.id, decision: dto.decision },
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
          ? `Approved: ${assignment.title}`
          : dto.decision === ReviewDecision.REVISION_REQUIRED
            ? `Revision Requested: ${assignment.title}`
            : `Under Review: ${assignment.title}`,
      message:
        trimmedFeedback ||
        `Your assignment "${assignment.title}" status is now ${nextStatus}.`,
      relatedEntityType: 'student_assignment',
      relatedEntityId: assignment.id,
      targetHref: '/student/assignments',
      adminHref: '/admin/assignments',
      sendEmail: true,
    });

    this.googleCalendar?.triggerNonBlockingSyncForUsers([
      assignment.student.userId,
    ]);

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

    // TZ §9 #5: Notify student when staff comments; notify Primary Curator when student comments
    const assignInfo = await this.prisma.studentAssignment.findUnique({
      where: { id: access.id },
      select: {
        title: true,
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
        await Promise.all(
          assignInfo.student.curatorAssignments
            .filter((ca) => ca.curator.userId !== actor.id)
            .map((ca) =>
              this.notificationsService.dispatch({
                recipientUserId: ca.curator.userId,
                senderUserId: actor.id,
                eventType: NotificationEventType.NEW_FEEDBACK,
                title: `Student Comment on "${assignInfo.title}"`,
                message: `${actor.fullName}: ${preview}`,
                relatedEntityType: 'student_assignment',
                relatedEntityId: access.id,
                targetHref: '/curator/assignments',
                adminHref: '/admin/assignments',
              }),
            ),
        );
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
