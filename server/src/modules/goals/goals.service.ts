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
  GoalHistoryAction,
  GoalStage,
  GoalStatus,
  MilestoneReviewAction,
  MilestoneStatus,
  NotificationEventType,
  PriorityLevel,
  Prisma,
  ResourceVisibility,
  UserRole,
} from '@prisma/client';
import { SAFE_USER_SELECT } from '../../common/constants/prisma-selects';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { OwnershipService } from '../../common/services/ownership.service';
import {
  calculateGoalProgressFromMilestones,
  calculateWeightedGoalProgress,
} from '../../common/utils/goal-progress.util';
import { buildPaginatedResponse } from '../../common/utils/pagination.util';
import { PrismaService } from '../../prisma/prisma.service';
import { GoogleCalendarService } from '../google-calendar/google-calendar.service';
import { NotificationsService } from '../notifications/notifications.service';
import {
  AttachMilestoneAssignmentsDto,
  CreateGoalDto,
  CreateMilestoneAssignmentDto,
  CreateMilestoneDto,
  GoalReviewDecision,
  ListGoalsQueryDto,
  MilestoneReviewDecision,
  ReviewGoalDto,
  ReviewMilestoneDto,
  SubmitGoalForReviewDto,
  SubmitMilestoneDto,
  UpdateGoalDto,
  UpdateMilestoneDto,
  UpdateStudentGoalProgressDto,
} from './dto/goals.dto';

const MILESTONE_INCLUDE = {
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
  createdBy: {
    select: { id: true, fullName: true, role: true },
  },
  submittedBy: {
    select: { id: true, fullName: true, role: true },
  },
  reviewedBy: {
    select: { id: true, fullName: true, role: true },
  },
  assignments: {
    where: { archivedAt: null },
    include: {
      category: true,
      assignedBy: { select: SAFE_USER_SELECT },
      responsibleReviewer: { select: SAFE_USER_SELECT },
      curator: { select: { id: true, user: { select: SAFE_USER_SELECT } } },
      mentor: { select: { id: true, user: { select: SAFE_USER_SELECT } } },
      checklistItems: {
        orderBy: { sortOrder: 'asc' },
      },
      submissions: {
        orderBy: { attemptNumber: 'desc' },
        take: 3,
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
      },
      reviews: {
        orderBy: { reviewedAt: 'desc' },
        take: 3,
        include: {
          reviewer: { select: SAFE_USER_SELECT },
        },
      },
    },
    orderBy: [{ sortOrder: 'asc' }, { currentDeadlineAt: 'asc' }],
  },
  attachments: {
    orderBy: { createdAt: 'asc' },
    include: {
      document: {
        select: {
          id: true,
          title: true,
          sourceType: true,
          externalUrl: true,
          originalFileName: true,
          mimeType: true,
          fileSizeBytes: true,
          verificationStatus: true,
        },
      },
    },
  },
  reviews: {
    orderBy: { createdAt: 'desc' },
    include: {
      actor: { select: SAFE_USER_SELECT },
    },
  },
} satisfies Prisma.GoalMilestoneInclude;

type PendingAssignmentNotification = {
  recipientUserId: string;
  title: string;
  assignmentId: string;
  deadlineAt: Date;
};

@Injectable()
export class GoalsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ownershipService: OwnershipService,
    private readonly notificationsService: NotificationsService,
    @Optional() private readonly googleCalendar?: GoogleCalendarService,
  ) {}

  private normalizeMilestoneLinks(
    links?: Array<{ title?: string; url: string }>,
  ): Array<{ title: string; url: string }> {
    if (!Array.isArray(links)) return [];
    return links
      .map((item) => {
        const url = String(item?.url || '').trim();
        if (!/^https?:\/\//i.test(url)) return null;
        const title = String(item?.title || '').trim() || url;
        return { title, url };
      })
      .filter((item): item is { title: string; url: string } => Boolean(item));
  }

  private async validateDocumentsForStudent(
    studentId: string,
    documentIds: string[] = [],
  ) {
    const uniqueIds = Array.from(new Set(documentIds.filter(Boolean)));
    if (uniqueIds.length === 0) return [];
    const docs = await this.prisma.document.findMany({
      where: {
        id: { in: uniqueIds },
        studentId,
        archivedAt: null,
      },
      select: { id: true },
    });
    if (docs.length !== uniqueIds.length) {
      throw new BadRequestException(
        'One or more attached documents do not belong to this student or were archived.',
      );
    }
    return uniqueIds;
  }

  private enrichSequentialLocks<
    T extends {
      id: string;
      status?: MilestoneStatus;
      sortOrder?: number;
      createdAt?: Date | string;
    },
  >(milestones: T[], requireSequential: boolean): Array<T & { isLocked: boolean }> {
    if (!requireSequential) {
      return milestones.map((m) => ({ ...m, isLocked: false }));
    }
    let blocked = false;
    return milestones.map((m) => {
      const isLocked = blocked;
      if (m.status !== MilestoneStatus.APPROVED) {
        blocked = true;
      }
      return { ...m, isLocked };
    });
  }

  private resolveGoalOwnerRole(goal: {
    creatorRole?: UserRole | null;
    mentorId?: string | null;
    curatorId?: string | null;
    createdBy?: { role?: UserRole | null } | null;
  }): UserRole {
    if (goal.creatorRole) return goal.creatorRole;
    if (goal.createdBy?.role) return goal.createdBy.role;
    if (goal.mentorId && !goal.curatorId) return UserRole.MENTOR;
    if (goal.curatorId) return UserRole.CURATOR;
    return UserRole.ADMIN;
  }

  private evaluateGoalManagementAccess(
    actor: AuthenticatedUser,
    goal: {
      creatorRole?: UserRole | null;
      mentorId?: string | null;
      curatorId?: string | null;
      createdById?: string | null;
      createdBy?: { id?: string; role?: UserRole | null } | null;
    },
  ): { allowed: boolean; isAdminOverride: boolean; ownerRole: UserRole; reason?: string } {
    const ownerRole = this.resolveGoalOwnerRole(goal);
    if (actor.role === UserRole.ADMIN) {
      const isAdminOverride =
        ownerRole !== UserRole.ADMIN && goal.createdById !== actor.id;
      return { allowed: true, isAdminOverride, ownerRole };
    }
    if (actor.role === UserRole.STUDENT) {
      return {
        allowed: false,
        isAdminOverride: false,
        ownerRole,
        reason: 'Students cannot manage or approve goals.',
      };
    }
    if (actor.role === UserRole.CURATOR) {
      if (ownerRole === UserRole.MENTOR || Boolean(goal.mentorId)) {
        return {
          allowed: false,
          isAdminOverride: false,
          ownerRole,
          reason:
            'This goal belongs to the student’s Mentor. Curators cannot edit, review, approve, or archive Mentor-owned goals or milestones.',
        };
      }
      return { allowed: true, isAdminOverride: false, ownerRole };
    }
    if (actor.role === UserRole.MENTOR) {
      if (ownerRole === UserRole.CURATOR || Boolean(goal.curatorId)) {
        return {
          allowed: false,
          isAdminOverride: false,
          ownerRole,
          reason:
            'This goal belongs to the student’s Curator. Mentors cannot edit, review, approve, or archive Curator-owned goals or milestones.',
        };
      }
      return { allowed: true, isAdminOverride: false, ownerRole };
    }
    return { allowed: false, isAdminOverride: false, ownerRole, reason: 'Access denied.' };
  }

  private assertCanManageGoal(
    actor: AuthenticatedUser,
    goal: {
      creatorRole?: UserRole | null;
      mentorId?: string | null;
      curatorId?: string | null;
      createdById?: string | null;
      createdBy?: { id?: string; role?: UserRole | null } | null;
    },
  ) {
    const result = this.evaluateGoalManagementAccess(actor, goal);
    if (!result.allowed) {
      throw new ForbiddenException(
        result.reason || 'You do not have permission to manage this goal.',
      );
    }
    return result;
  }

  private enrichGoalResponse<
    G extends {
      requireSequential?: boolean;
      creatorRole?: UserRole | null;
      mentorId?: string | null;
      curatorId?: string | null;
      createdById?: string | null;
      createdBy?: { id?: string; role?: UserRole | null } | null;
      milestones?: Array<{
        id: string;
        status?: MilestoneStatus;
        sortOrder?: number;
        createdAt?: Date | string;
      }>;
    },
  >(goal: G, actor?: AuthenticatedUser): G & { canManage?: boolean; ownerRole?: UserRole } {
    const ownerRole = this.resolveGoalOwnerRole(goal);
    const canManage = actor
      ? this.evaluateGoalManagementAccess(actor, goal).allowed
      : undefined;
    if (!Array.isArray(goal.milestones)) {
      return { ...goal, ownerRole, ...(canManage !== undefined ? { canManage } : {}) };
    }
    return {
      ...goal,
      ownerRole,
      ...(canManage !== undefined ? { canManage } : {}),
      milestones: this.enrichSequentialLocks(
        goal.milestones,
        Boolean(goal.requireSequential),
      ),
    };
  }

  private async recalculateGoalProgressTx(
    tx: Prisma.TransactionClient,
    goalId: string,
    currentGoalStatus?: GoalStatus,
  ): Promise<{ progressPercent: number; status?: GoalStatus }> {
    if (!tx.goalMilestone?.findMany) {
      return { progressPercent: 0 };
    }
    const activeMilestones = await tx.goalMilestone.findMany({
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

    const goalStatus =
      currentGoalStatus ??
      (
        await tx.goal.findUnique({
          where: { id: goalId },
          select: { status: true },
        })
      )?.status ??
      GoalStatus.NOT_STARTED;

    const progressPercent = calculateGoalProgressFromMilestones(
      activeMilestones,
      goalStatus,
    );

    let nextGoalStatus: GoalStatus | undefined;
    if (goalStatus !== GoalStatus.COMPLETED && activeMilestones.length > 0) {
      const allApproved = activeMilestones.every(
        (m) => m.status === MilestoneStatus.APPROVED,
      );
      const anyStarted = activeMilestones.some(
        (m) => m.status && m.status !== MilestoneStatus.NOT_STARTED,
      );
      if (allApproved) {
        nextGoalStatus = GoalStatus.READY_FOR_REVIEW;
      } else if (goalStatus === GoalStatus.NOT_STARTED && anyStarted) {
        nextGoalStatus = GoalStatus.IN_PROGRESS;
      } else if (goalStatus === GoalStatus.READY_FOR_REVIEW && !allApproved) {
        nextGoalStatus = GoalStatus.IN_PROGRESS;
      }
    }

    await tx.goal.update({
      where: { id: goalId },
      data: {
        progressPercent,
        ...(nextGoalStatus ? { status: nextGoalStatus } : {}),
      },
    });

    return { progressPercent, status: nextGoalStatus ?? goalStatus };
  }

  private async recalculateStudentProgress(
    tx: Prisma.TransactionClient,
    studentId: string,
  ): Promise<number> {
    if (!tx.goal?.findMany || !tx.studentProfile?.update) {
      return 0;
    }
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

    const weightedProgressPercent = calculateWeightedGoalProgress(activeGoals);

    await tx.studentProfile.update({
      where: { id: studentId },
      data: { cachedProgressPercent: weightedProgressPercent },
    });

    return weightedProgressPercent;
  }

  private async attachAssignmentsToMilestoneTx(
    tx: Prisma.TransactionClient,
    params: {
      actor: AuthenticatedUser;
      studentId: string;
      studentUserId: string;
      goalId: string;
      milestoneId: string;
      curatorId: string | null;
      defaultDeadline: Date;
      existingAssignmentIds?: string[];
      templateIds?: string[];
      newAssignments?: CreateMilestoneAssignmentDto[];
    },
  ): Promise<PendingAssignmentNotification[]> {
    const {
      actor,
      studentId,
      studentUserId,
      goalId,
      milestoneId,
      curatorId,
      defaultDeadline,
      existingAssignmentIds,
      templateIds,
      newAssignments,
    } = params;

    const notificationsToSend: PendingAssignmentNotification[] = [];

    // Option A1: Link existing student assignments to this milestone without creating duplicates
    const uniqueExistingIds = Array.from(
      new Set((existingAssignmentIds || []).filter(Boolean)),
    );
    if (uniqueExistingIds.length > 0) {
      const existingAssignments = await tx.studentAssignment.findMany({
        where: {
          id: { in: uniqueExistingIds },
          studentId,
          archivedAt: null,
        },
        select: {
          id: true,
          mentorId: true,
          creatorRole: true,
          assignedById: true,
        },
      });
      if (existingAssignments.length !== uniqueExistingIds.length) {
        throw new BadRequestException(
          'One or more selected assignments do not belong to this student or were archived.',
        );
      }
      if (actor.role !== UserRole.ADMIN) {
        for (const item of existingAssignments) {
          await this.assertActorCanMutateAssignment(actor, item.id, item);
        }
      }
      await tx.studentAssignment.updateMany({
        where: { id: { in: uniqueExistingIds }, studentId },
        data: { goalId, milestoneId },
      });
    }

    // Option A2: Instantiate from existing assignment templates (skipping templates already attached to this milestone)
    const uniqueTemplateIds = Array.from(
      new Set((templateIds || []).filter(Boolean)),
    );
    if (uniqueTemplateIds.length > 0) {
      const templates = await tx.assignmentTemplate.findMany({
        where: { id: { in: uniqueTemplateIds }, archivedAt: null },
        include: {
          versions: { orderBy: { versionNumber: 'desc' }, take: 1 },
        },
      });
      if (templates.length !== uniqueTemplateIds.length) {
        throw new NotFoundException(
          'One or more selected assignment templates were not found.',
        );
      }
      for (const tpl of templates) {
        if (
          tpl.visibility === ResourceVisibility.DRAFT &&
          tpl.createdById !== actor.id
        ) {
          throw new ForbiddenException(
            'Draft assignment templates are private to their author.',
          );
        }
      }

      const alreadyAttached = await tx.studentAssignment.findMany({
        where: {
          studentId,
          milestoneId,
          templateId: { in: uniqueTemplateIds },
          archivedAt: null,
        },
        select: { templateId: true },
      });
      const attachedTemplateSet = new Set(
        alreadyAttached.map((a) => a.templateId).filter(Boolean),
      );

      for (const tpl of templates) {
        if (attachedTemplateSet.has(tpl.id)) {
          continue;
        }
        const checklistArray = Array.isArray(tpl.checklist)
          ? tpl.checklist
              .map((item) => String(item || '').trim())
              .filter(Boolean)
          : [];

        const created = await tx.studentAssignment.create({
          data: {
            templateId: tpl.id,
            templateVersionId: tpl.versions[0]?.id ?? null,
            studentId,
            curatorId: actor.role === UserRole.CURATOR ? (actor.curatorProfileId ?? curatorId) : null,
            mentorId: actor.role === UserRole.MENTOR ? (actor.mentorProfileId ?? null) : null,
            assignedById: actor.id,
            creatorRole: actor.role,
            responsibleReviewerId: actor.id,
            goalId,
            milestoneId,
            categoryId: tpl.categoryId,
            title: tpl.title,
            description: tpl.description,
            instructions: tpl.instructions,
            submissionRequirements: tpl.submissionFormat,
            priority: tpl.priority,
            initialDeadlineAt: defaultDeadline,
            currentDeadlineAt: defaultDeadline,
            allowResubmission: true,
            status: AssignmentStatus.ASSIGNED,
            ...(checklistArray.length > 0
              ? {
                  checklistItems: {
                    create: checklistArray.map((title, idx) => ({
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
            goalId,
            createdById: actor.id,
            title: created.title,
            category: 'Assignment',
            initialDueAt: defaultDeadline,
            currentDueAt: defaultDeadline,
            isUrgent: created.priority === PriorityLevel.HIGH,
          },
        });

        await tx.activityLog.create({
          data: {
            actorUserId: actor.id,
            studentId,
            curatorId,
            category: 'assignment',
            actionType: 'ASSIGNMENT_CREATED',
            actionDescription: `${actor.fullName} attached template assignment "${created.title}" to milestone`,
            entityType: 'student_assignment',
            entityId: created.id,
          },
        });

        notificationsToSend.push({
          recipientUserId: studentUserId,
          title: created.title,
          assignmentId: created.id,
          deadlineAt: defaultDeadline,
        });
      }
    }

    // Option B: Create brand-new or template-customized independent assignments
    if (Array.isArray(newAssignments) && newAssignments.length > 0) {
      const catIds = Array.from(
        new Set(newAssignments.map((a) => a.categoryId).filter(Boolean) as string[]),
      );
      if (catIds.length > 0) {
        const cats = await tx.assignmentCategory.findMany({
          where: { id: { in: catIds }, archivedAt: null },
          select: { id: true },
        });
        if (cats.length !== catIds.length) {
          throw new NotFoundException('One or more assignment categories not found.');
        }
      }

      const customTplIds = Array.from(
        new Set(newAssignments.map((a) => a.templateId).filter(Boolean) as string[]),
      );
      const customTplMap = new Map<string, any>();
      if (customTplIds.length > 0) {
        const tpls = await tx.assignmentTemplate.findMany({
          where: { id: { in: customTplIds }, archivedAt: null },
          include: {
            versions: { orderBy: { versionNumber: 'desc' }, take: 1 },
          },
        });
        if (tpls.length !== customTplIds.length) {
          throw new NotFoundException(
            'One or more selected assignment templates were not found.',
          );
        }
        for (const tpl of tpls) {
          if (
            tpl.visibility === ResourceVisibility.DRAFT &&
            tpl.createdById !== actor.id
          ) {
            throw new ForbiddenException(
              'Draft assignment templates are private to their author.',
            );
          }
          customTplMap.set(tpl.id, tpl);
        }
      }

      const baseOrder = tx.studentAssignment.count
        ? await tx.studentAssignment.count({
            where: { milestoneId, archivedAt: null },
          })
        : 0;

      for (let idx = 0; idx < newAssignments.length; idx++) {
        const item = newAssignments[idx];
        const sourceTpl = item.templateId
          ? customTplMap.get(item.templateId)
          : null;
        const tplDeadline =
          sourceTpl && !item.deadlineAt
            ? new Date(
                Date.now() + (sourceTpl.defaultDays || 7) * 24 * 60 * 60 * 1000,
              )
            : null;
        const deadlineDate = item.deadlineAt
          ? new Date(item.deadlineAt)
          : (tplDeadline ?? defaultDeadline);
        const tplChecklist = Array.isArray(sourceTpl?.checklist)
          ? sourceTpl.checklist
              .map((line: unknown) => String(line || '').trim())
              .filter(Boolean)
          : [];
        const checklistArray =
          item.checklist !== undefined
            ? item.checklist
                .map((line) => String(line || '').trim())
                .filter(Boolean)
            : tplChecklist;
        const normalizedLinks = this.normalizeMilestoneLinks(item.externalLinks);

        // Snapshot into independent StudentAssignment row — NEVER modifies AssignmentTemplate
        const created = await tx.studentAssignment.create({
          data: {
            templateId: sourceTpl?.id ?? null,
            templateVersionId: sourceTpl?.versions?.[0]?.id ?? null,
            studentId,
            curatorId: actor.role === UserRole.CURATOR ? (actor.curatorProfileId ?? curatorId) : null,
            mentorId: actor.role === UserRole.MENTOR ? (actor.mentorProfileId ?? null) : null,
            assignedById: actor.id,
            creatorRole: actor.role,
            responsibleReviewerId: actor.id,
            goalId,
            milestoneId,
            categoryId: item.categoryId ?? sourceTpl?.categoryId ?? null,
            title: item.title.trim() || sourceTpl?.title || 'Task',
            description:
              item.description !== undefined
                ? item.description.trim() || null
                : (sourceTpl?.description ?? null),
            instructions:
              item.instructions !== undefined
                ? item.instructions.trim() || null
                : (sourceTpl?.instructions ?? null),
            personalInstruction: item.personalInstruction?.trim() || null,
            submissionRequirements:
              item.submissionRequirements !== undefined
                ? item.submissionRequirements.trim() || null
                : (sourceTpl?.submissionFormat ?? null),
            externalLinks: normalizedLinks,
            priority: item.priority ?? sourceTpl?.priority ?? PriorityLevel.MEDIUM,
            initialDeadlineAt: deadlineDate,
            currentDeadlineAt: deadlineDate,
            sortOrder: item.sortOrder ?? baseOrder + idx,
            allowResubmission: item.allowResubmission ?? true,
            status: AssignmentStatus.ASSIGNED,
            ...(checklistArray.length > 0
              ? {
                  checklistItems: {
                    create: checklistArray.map((title: string, cIdx: number) => ({
                      title,
                      sortOrder: cIdx,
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
            goalId,
            createdById: actor.id,
            title: created.title,
            category: 'Assignment',
            initialDueAt: deadlineDate,
            currentDueAt: deadlineDate,
            isUrgent: created.priority === PriorityLevel.HIGH,
          },
        });

        await tx.activityLog.create({
          data: {
            actorUserId: actor.id,
            studentId,
            curatorId,
            category: 'assignment',
            actionType: 'ASSIGNMENT_CREATED',
            actionDescription: `${actor.fullName} created assignment "${created.title}" inside milestone`,
            entityType: 'student_assignment',
            entityId: created.id,
          },
        });

        notificationsToSend.push({
          recipientUserId: studentUserId,
          title: created.title,
          assignmentId: created.id,
          deadlineAt: deadlineDate,
        });
      }
    }

    return notificationsToSend;
  }

  private async dispatchAssignmentNotifications(
    actor: AuthenticatedUser,
    pending: PendingAssignmentNotification[],
  ) {
    if (pending.length === 0) return;
    await Promise.all(
      pending.map((item) =>
        this.notificationsService.dispatch({
          recipientUserId: item.recipientUserId,
          senderUserId: actor.id,
          eventType: NotificationEventType.NEW_ASSIGNMENT,
          title: `New Assignment: ${item.title}`,
          message: `You have been assigned "${item.title}". Due ${item.deadlineAt.toISOString().slice(0, 10)}.`,
          relatedEntityType: 'student_assignment',
          relatedEntityId: item.assignmentId,
          targetHref: '/student/assignments',
          adminHref: '/admin/assignments',
          dedupeKey: `new-assignment:${item.assignmentId}:${item.recipientUserId}`,
        }),
      ),
    );
  }

  private async findGoalOrThrow(goalId: string) {
    const goal = await this.prisma.goal.findUnique({
      where: { id: goalId },
      include: {
        createdBy: {
          select: { id: true, fullName: true, role: true },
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
        milestones: {
          where: { archivedAt: null },
          include: MILESTONE_INCLUDE,
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
        },
        confirmedBy: {
          select: { id: true, fullName: true, role: true },
        },
      },
    });
    if (!goal) {
      throw new NotFoundException(`Goal "${goalId}" not found.`);
    }
    return goal;
  }

  async findAll(actor: AuthenticatedUser, query: ListGoalsQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const includeArchived =
      actor.role === UserRole.ADMIN ? Boolean(query.includeArchived) : false;

    const where: Prisma.GoalWhereInput = {
      ...(includeArchived ? {} : { archivedAt: null }),
    };

    if (actor.role === UserRole.STUDENT) {
      if (!actor.studentProfileId) {
        return buildPaginatedResponse([], 0, page, limit);
      }
      if (query.studentId && query.studentId !== actor.studentProfileId) {
        throw new ForbiddenException('You can only view your own goals.');
      }
      if (query.curatorId || query.curatorSearch?.trim()) {
        throw new ForbiddenException('Students cannot filter goals by curator.');
      }
      where.studentId = actor.studentProfileId;
    } else if (actor.role === UserRole.CURATOR || actor.role === UserRole.MENTOR) {
      if (actor.role === UserRole.CURATOR && !actor.curatorProfileId) {
        return buildPaginatedResponse([], 0, page, limit);
      }
      if (actor.role === UserRole.MENTOR && !actor.mentorProfileId) {
        return buildPaginatedResponse([], 0, page, limit);
      }
      if (
        actor.role === UserRole.CURATOR &&
        query.curatorId &&
        query.curatorId !== actor.curatorProfileId
      ) {
        throw new ForbiddenException(
          'You cannot query goals belonging to another curator.',
        );
      }
      const assignedIds = await this.ownershipService.getAccessibleStudentIds(
        actor,
        false,
      );
      if (assignedIds.length === 0) {
        return buildPaginatedResponse([], 0, page, limit);
      }
      if (query.studentId) {
        if (!assignedIds.includes(query.studentId)) {
          throw new ForbiddenException(
            'You do not have access to this student’s goals.',
          );
        }
        where.studentId = query.studentId;
      } else {
        where.studentId = { in: assignedIds };
      }
    } else {
      // ADMIN
      if (query.studentId) {
        where.studentId = query.studentId;
      }
      where.student = { archivedAt: null };
      if (query.curatorId) {
        where.AND = [
          ...(Array.isArray(where.AND) ? where.AND : []),
          {
            OR: [
              { curatorId: query.curatorId },
              {
                student: {
                  curatorAssignments: {
                    some: { isActive: true, curatorId: query.curatorId },
                  },
                },
              },
            ],
          },
        ];
      }
      if (query.curatorSearch?.trim()) {
        const cTerm = query.curatorSearch.trim();
        where.AND = [
          ...(Array.isArray(where.AND) ? where.AND : []),
          {
            student: {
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

    if (query.status) {
      where.status = query.status;
    }
    if (query.stage) {
      where.stage = query.stage;
    }
    if (query.search?.trim()) {
      const term = query.search.trim();
      where.AND = [
        ...(Array.isArray(where.AND) ? where.AND : []),
        {
          OR: [
            { title: { contains: term, mode: 'insensitive' } },
            { description: { contains: term, mode: 'insensitive' } },
            {
              student: {
                user: { fullName: { contains: term, mode: 'insensitive' } },
              },
            },
            {
              student: {
                user: { email: { contains: term, mode: 'insensitive' } },
              },
            },
          ],
        },
      ];
    }

    const sortBy = query.sortBy ?? 'updatedAt';
    const sortOrder = query.sortOrder ?? 'desc';
    const orderBy: Prisma.GoalOrderByWithRelationInput[] = [
      { [sortBy]: sortOrder },
      { id: 'asc' },
    ];

    const [total, goals] = await Promise.all([
      this.prisma.goal.count({ where }),
      this.prisma.goal.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy,
        include: {
          student: {
            select: {
              id: true,
              userId: true,
              cachedProgressPercent: true,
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
          mentor: {
            select: {
              id: true,
              user: { select: SAFE_USER_SELECT },
            },
          },
          createdBy: {
            select: { id: true, fullName: true, role: true },
          },
          confirmedBy: {
            select: { id: true, fullName: true, role: true },
          },
          milestones: {
            where: { archivedAt: null },
            include: MILESTONE_INCLUDE,
            orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
          },
        },
      }),
    ]);

    return buildPaginatedResponse(
      goals.map((g) => this.enrichGoalResponse(g, actor)),
      total,
      page,
      limit,
    );
  }

  async findStudentGoalsWithProgress(
    actor: AuthenticatedUser,
    studentId: string,
    includeArchived = false,
  ) {
    await this.ownershipService.assertCanReadStudent(actor, studentId);

    const goals = await this.prisma.goal.findMany({
      where: {
        studentId,
        ...(includeArchived ? {} : { archivedAt: null }),
      },
      include: {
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
        createdBy: {
          select: { id: true, fullName: true, role: true },
        },
        milestones: {
          where: { archivedAt: null },
          include: MILESTONE_INCLUDE,
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
        },
        confirmedBy: {
          select: { id: true, fullName: true, role: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    const weightedProgressPercent = calculateWeightedGoalProgress(goals);
    return {
      weightedProgressPercent,
      goals: goals.map((g) => this.enrichGoalResponse(g, actor)),
    };
  }

  async findOneGoal(actor: AuthenticatedUser, goalId: string) {
    const goal = await this.findGoalOrThrow(goalId);
    await this.ownershipService.assertCanReadStudent(actor, goal.studentId);
    return this.enrichGoalResponse(goal, actor);
  }

  async createGoal(
    actor: AuthenticatedUser,
    studentId: string,
    dto: CreateGoalDto,
  ) {
    await this.ownershipService.assertCanWriteStudent(actor, studentId, false);

    const allDraftDocIds = Array.from(
      new Set(
        (dto.milestones || []).flatMap((m) =>
          Array.isArray(m.documentIds) ? m.documentIds.filter(Boolean) : [],
        ),
      ),
    );
    for (const ms of dto.milestones || []) {
      const hasMsTasks =
        (ms.existingAssignmentIds?.length ?? 0) > 0 ||
        (ms.templateIds?.length ?? 0) > 0 ||
        (ms.newAssignments?.length ?? 0) > 0;
      if (!hasMsTasks) {
        throw new BadRequestException(
          `Milestone "${ms.title}" must contain one or more tasks.`,
        );
      }
    }
    if (allDraftDocIds.length > 0) {
      await this.validateDocumentsForStudent(studentId, allDraftDocIds);
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const student = await tx.studentProfile.findUnique({
        where: { id: studentId },
        select: {
          id: true,
          userId: true,
          archivedAt: true,
          curatorAssignments: {
            where: { isActive: true, assignmentRole: CuratorAssignmentRole.PRIMARY },
            select: { curatorId: true },
            take: 1,
          },
        },
      });
      if (!student || student.archivedAt) {
        throw new NotFoundException(`Active student "${studentId}" not found.`);
      }

      const resolvedCuratorId =
        actor.role === UserRole.CURATOR
          ? (actor.curatorProfileId ?? student.curatorAssignments[0]?.curatorId ?? null)
          : null;
      const resolvedMentorId =
        actor.role === UserRole.MENTOR ? (actor.mentorProfileId ?? null) : null;
      const milestoneList = dto.milestones || [];

      const goal = await tx.goal.create({
        data: {
          studentId,
          curatorId: resolvedCuratorId,
          mentorId: resolvedMentorId,
          createdById: actor.id,
          creatorRole: actor.role,
          title: dto.title.trim(),
          description: dto.description ?? null,
          category: dto.category ?? null,
          stage: dto.stage ?? GoalStage.DISCOVERY,
          priority: dto.priority ?? PriorityLevel.MEDIUM,
          weight: dto.weight,
          targetDate: dto.targetDate ? new Date(dto.targetDate) : null,
          completionCriteria: dto.completionCriteria ?? null,
          notes: dto.notes ?? null,
          requireSequential: Boolean(dto.requireSequential),
          status: GoalStatus.NOT_STARTED,
          progressPercent: 0,
          planVersion: 1,
        },
      });

      const pendingAssignmentNotifs: PendingAssignmentNotification[] = [];
      for (let idx = 0; idx < milestoneList.length; idx++) {
        const m = milestoneList[idx];
        const docIds = Array.from(new Set((m.documentIds || []).filter(Boolean)));
        const createdMs = await tx.goalMilestone.create({
          data: {
            goalId: goal.id,
            curatorId:
              actor.role === UserRole.MENTOR
                ? null
                : (m.curatorId ?? resolvedCuratorId),
            mentorId: resolvedMentorId,
            createdById: actor.id,
            title: m.title.trim(),
            description: m.description?.trim() || null,
            links: this.normalizeMilestoneLinks(m.links),
            status: MilestoneStatus.NOT_STARTED,
            isCompleted: Boolean(m.isCompleted),
            completedAt: m.isCompleted ? new Date() : null,
            dueAt: m.dueAt ? new Date(m.dueAt) : null,
            sortOrder: m.sortOrder ?? idx,
            ...(docIds.length > 0
              ? {
                  attachments: {
                    create: docIds.map((documentId) => ({ documentId })),
                  },
                }
              : {}),
          },
        });

        const defaultDeadline =
          createdMs.dueAt ??
          goal.targetDate ??
          new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

        const notifs = await this.attachAssignmentsToMilestoneTx(tx, {
          actor,
          studentId,
          studentUserId: student.userId,
          goalId: goal.id,
          milestoneId: createdMs.id,
          curatorId: createdMs.curatorId ?? resolvedCuratorId,
          defaultDeadline,
          existingAssignmentIds: m.existingAssignmentIds,
          templateIds: m.templateIds,
          newAssignments: m.newAssignments,
        });
        pendingAssignmentNotifs.push(...notifs);
      }

      await tx.goalHistory.create({
        data: {
          goalId: goal.id,
          planVersion: goal.planVersion,
          changedById: actor.id,
          actionType: GoalHistoryAction.CREATED,
          previousStatus: null,
          newStatus: goal.status,
          previousWeight: null,
          newWeight: goal.weight,
          snapshot: {
            title: goal.title,
            category: goal.category,
            stage: goal.stage,
            priority: goal.priority,
            weight: Number(goal.weight),
            targetDate: goal.targetDate,
            requireSequential: goal.requireSequential,
          },
        },
      });

      const weightedProgressPercent = await this.recalculateStudentProgress(
        tx,
        studentId,
      );

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId,
          curatorId: resolvedCuratorId,
          mentorId: resolvedMentorId,
          category: 'goal',
          actionType: 'GOAL_CREATED',
          actionDescription: `${actor.fullName} (${actor.role}) created goal "${goal.title}" (${Number(goal.weight)}% weight)`,
          entityType: 'goal',
          entityId: goal.id,
        },
      });

      await tx.studentProfile.update({
        where: { id: studentId },
        data: { lastCuratorActivityAt: new Date() },
      });

      const fullGoal = await tx.goal.findUniqueOrThrow({
        where: { id: goal.id },
        include: {
          createdBy: { select: { id: true, fullName: true, role: true } },
          curator: { select: { id: true, user: { select: SAFE_USER_SELECT } } },
          mentor: { select: { id: true, user: { select: SAFE_USER_SELECT } } },
          milestones: {
            where: { archivedAt: null },
            include: MILESTONE_INCLUDE,
            orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
          },
        },
      });

      return {
        goal: this.enrichGoalResponse(fullGoal, actor),
        weightedProgressPercent,
        studentUserId: student.userId,
        pendingAssignmentNotifs,
      };
    });

    await this.notificationsService.dispatch({
      recipientUserId: result.studentUserId,
      senderUserId: actor.id,
      eventType: NotificationEventType.NEW_GOAL,
      title: `New goal assigned: ${result.goal.title}`,
      message: `${actor.fullName} added a new admission goal "${result.goal.title}".`,
      relatedEntityType: 'Goal',
      relatedEntityId: result.goal.id,
      targetHref: '/student/profile?tab=goals',
      adminHref: `/admin/students/${studentId}`,
    });

    await this.dispatchAssignmentNotifications(
      actor,
      result.pendingAssignmentNotifs,
    );

    this.googleCalendar?.triggerNonBlockingSyncForStudent(studentId);

    return {
      goal: result.goal,
      weightedProgressPercent: result.weightedProgressPercent,
    };
  }

  async updateGoal(
    actor: AuthenticatedUser,
    goalId: string,
    dto: UpdateGoalDto,
  ) {
    const existing = await this.findGoalOrThrow(goalId);
    await this.ownershipService.assertCanWriteStudent(
      actor,
      existing.studentId,
      false,
    );
    const goalAccess = this.assertCanManageGoal(actor, existing);

    if (existing.archivedAt) {
      throw new BadRequestException('Cannot edit an archived goal.');
    }

    if (dto.status === GoalStatus.COMPLETED) {
      throw new BadRequestException(
        'Use POST /goals/:goalId/review with decision=APPROVED to approve and complete a goal.',
      );
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const nextVersion = existing.planVersion + 1;

      const updated = await tx.goal.update({
        where: { id: goalId },
        data: {
          ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
          ...(dto.description !== undefined
            ? { description: dto.description }
            : {}),
          ...(dto.category !== undefined ? { category: dto.category } : {}),
          ...(dto.stage !== undefined ? { stage: dto.stage } : {}),
          ...(dto.priority !== undefined ? { priority: dto.priority } : {}),
          ...(dto.weight !== undefined ? { weight: dto.weight } : {}),
          ...(dto.targetDate !== undefined
            ? { targetDate: new Date(dto.targetDate) }
            : {}),
          ...(dto.completionCriteria !== undefined
            ? { completionCriteria: dto.completionCriteria }
            : {}),
          ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
          ...(dto.requireSequential !== undefined
            ? { requireSequential: dto.requireSequential }
            : {}),
          ...(dto.status !== undefined
            ? {
                status: dto.status,
                confirmedById: null,
                confirmedAt: null,
              }
            : {}),
          planVersion: nextVersion,
        },
        include: {
          milestones: {
            where: { archivedAt: null },
            include: MILESTONE_INCLUDE,
            orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
          },
        },
      });

      await tx.goalHistory.create({
        data: {
          goalId: updated.id,
          planVersion: nextVersion,
          changedById: actor.id,
          actionType: GoalHistoryAction.UPDATED,
          previousStatus: existing.status,
          newStatus: updated.status,
          previousWeight: existing.weight,
          newWeight: updated.weight,
          feedback: dto.changeReason?.trim() || null,
          snapshot: {
            title: updated.title,
            category: updated.category,
            stage: updated.stage,
            priority: updated.priority,
            weight: Number(updated.weight),
            targetDate: updated.targetDate,
            changeReason: dto.changeReason?.trim() || null,
          },
        },
      });

      const weightedProgressPercent = await this.recalculateStudentProgress(
        tx,
        existing.studentId,
      );

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId: existing.studentId,
          curatorId: actor.curatorProfileId ?? existing.curatorId ?? null,
          mentorId: actor.mentorProfileId ?? existing.mentorId ?? null,
          category: 'goal',
          actionType: goalAccess.isAdminOverride
            ? 'ADMIN_OVERRIDE_GOAL_UPDATED'
            : 'GOAL_UPDATED',
          actionDescription: dto.changeReason?.trim()
            ? `${actor.fullName} updated goal "${updated.title}" (plan v${nextVersion}): ${dto.changeReason.trim()}`
            : `${actor.fullName} updated goal "${updated.title}" (plan v${nextVersion})`,
          entityType: 'goal',
          entityId: updated.id,
        },
      });

      await tx.studentProfile.update({
        where: { id: existing.studentId },
        data: { lastCuratorActivityAt: new Date() },
      });

      return {
        goal: this.enrichGoalResponse(updated),
        weightedProgressPercent,
      };
    });

    const studentInfo = await this.prisma.studentProfile.findUnique({
      where: { id: existing.studentId },
      select: {
        userId: true,
        user: { select: { fullName: true } },
        curatorAssignments: {
          where: { isActive: true, assignmentRole: 'PRIMARY' },
          select: { curator: { select: { userId: true } } },
        },
      },
    });
    const reasonText = dto.changeReason?.trim()
      ? ` Reason: ${dto.changeReason.trim()}`
      : '';
    const notifPromises: Promise<unknown>[] = [];
    if (studentInfo?.userId && studentInfo.userId !== actor.id) {
      notifPromises.push(
        this.notificationsService.dispatch({
          recipientUserId: studentInfo.userId,
          senderUserId: actor.id,
          eventType: NotificationEventType.NEW_PLAN_VERSION,
          title: `Roadmap Updated: ${result.goal.title}`,
          message: `Your goal "${result.goal.title}" was updated to plan v${result.goal.planVersion}.${reasonText}`,
          relatedEntityType: 'goal',
          relatedEntityId: result.goal.id,
          targetHref: '/student/profile?tab=goals',
          adminHref: `/admin/students/${existing.studentId}`,
          sendEmail: true,
        }),
      );
    }
    for (const ca of studentInfo?.curatorAssignments || []) {
      const curatorUid = ca.curator?.userId;
      if (curatorUid && curatorUid !== actor.id) {
        notifPromises.push(
          this.notificationsService.dispatch({
            recipientUserId: curatorUid,
            senderUserId: actor.id,
            eventType: NotificationEventType.NEW_PLAN_VERSION,
            title: `Student Roadmap Updated: ${studentInfo?.user?.fullName || 'Student'}`,
            message: `${actor.fullName} updated goal "${result.goal.title}" to plan v${result.goal.planVersion}.${reasonText}`,
            relatedEntityType: 'goal',
            relatedEntityId: result.goal.id,
            targetHref: `/curator/students/${existing.studentId}`,
            adminHref: `/admin/students/${existing.studentId}`,
            sendEmail: true,
          }),
        );
      }
    }
    if (notifPromises.length > 0) {
      await Promise.all(notifPromises);
    }

    this.googleCalendar?.triggerNonBlockingSyncForStudent(existing.studentId);

    return result;
  }

  async archiveGoal(actor: AuthenticatedUser, goalId: string) {
    const existing = await this.findGoalOrThrow(goalId);
    await this.ownershipService.assertCanWriteStudent(
      actor,
      existing.studentId,
      false,
    );
    const goalAccess = this.assertCanManageGoal(actor, existing);

    if (existing.archivedAt) {
      throw new ConflictException('Goal is already archived.');
    }

    const archivedResult = await this.prisma.$transaction(async (tx) => {
      const archived = await tx.goal.update({
        where: { id: goalId },
        data: { archivedAt: new Date() },
      });

      await tx.goalHistory.create({
        data: {
          goalId: archived.id,
          planVersion: archived.planVersion,
          changedById: actor.id,
          actionType: GoalHistoryAction.ARCHIVED,
          previousStatus: existing.status,
          newStatus: archived.status,
          previousWeight: existing.weight,
          newWeight: archived.weight,
        },
      });

      const weightedProgressPercent = await this.recalculateStudentProgress(
        tx,
        existing.studentId,
      );

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId: existing.studentId,
          curatorId: actor.curatorProfileId ?? existing.curatorId ?? null,
          mentorId: actor.mentorProfileId ?? existing.mentorId ?? null,
          category: 'goal',
          actionType: goalAccess.isAdminOverride
            ? 'ADMIN_OVERRIDE_GOAL_ARCHIVED'
            : 'GOAL_ARCHIVED',
          actionDescription: `${actor.fullName} archived goal "${archived.title}"`,
          entityType: 'goal',
          entityId: archived.id,
        },
      });

      return { goal: archived, weightedProgressPercent };
    });

    this.googleCalendar?.triggerNonBlockingSyncForStudent(existing.studentId);
    return archivedResult;
  }

  async updateStudentProgress(
    actor: AuthenticatedUser,
    goalId: string,
    dto: UpdateStudentGoalProgressDto,
  ) {
    const existing = await this.findGoalOrThrow(goalId);
    await this.ownershipService.assertCanWriteStudent(
      actor,
      existing.studentId,
      true,
    );

    if (existing.archivedAt) {
      throw new BadRequestException('Cannot update an archived goal.');
    }

    if (existing.status === GoalStatus.COMPLETED) {
      throw new BadRequestException(
        'Completed and approved goals cannot be modified by student progress updates.',
      );
    }

    const nextStatus =
      existing.status === GoalStatus.NOT_STARTED &&
      Boolean(dto.studentProgressNote?.trim())
        ? GoalStatus.IN_PROGRESS
        : existing.status;

    // Progress percentage is NEVER manually increased by students; it comes solely from curator-approved milestones.
    const confirmedProgressPercent = calculateGoalProgressFromMilestones(
      existing.milestones || [],
      existing.status,
    );

    return this.prisma.goal.update({
      where: { id: goalId },
      data: {
        progressPercent: confirmedProgressPercent,
        ...(dto.studentProgressNote !== undefined
          ? { studentProgressNote: dto.studentProgressNote }
          : {}),
        status: nextStatus,
      },
      include: {
        milestones: {
          where: { archivedAt: null },
          orderBy: { sortOrder: 'asc' },
        },
      },
    });
  }

  async submitForReview(
    actor: AuthenticatedUser,
    goalId: string,
    dto: SubmitGoalForReviewDto,
  ) {
    const existing = await this.findGoalOrThrow(goalId);
    await this.ownershipService.assertCanWriteStudent(
      actor,
      existing.studentId,
      true,
    );

    if (existing.archivedAt) {
      throw new BadRequestException('Cannot submit an archived goal.');
    }

    if (existing.status === GoalStatus.COMPLETED) {
      throw new ConflictException('Goal is already completed and approved.');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const goalRow = await tx.goal.update({
        where: { id: goalId },
        data: {
          status: GoalStatus.READY_FOR_REVIEW,
          submittedForReviewAt: new Date(),
          ...(dto.studentProgressNote !== undefined
            ? { studentProgressNote: dto.studentProgressNote }
            : {}),
        },
        include: {
          milestones: {
            where: { archivedAt: null },
            orderBy: { sortOrder: 'asc' },
          },
        },
      });

      await tx.goalHistory.create({
        data: {
          goalId: goalRow.id,
          planVersion: goalRow.planVersion,
          changedById: actor.id,
          actionType: GoalHistoryAction.SUBMITTED_FOR_REVIEW,
          previousStatus: existing.status,
          newStatus: goalRow.status,
          previousWeight: existing.weight,
          newWeight: goalRow.weight,
          feedback: dto.studentProgressNote ?? null,
        },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId: existing.studentId,
          curatorId: existing.curatorId ?? null,
          mentorId: existing.mentorId ?? null,
          category: 'goal',
          actionType: 'GOAL_SUBMITTED_FOR_REVIEW',
          actionDescription: `${actor.fullName} submitted goal "${goalRow.title}" for review`,
          entityType: 'goal',
          entityId: goalRow.id,
        },
      });

      return goalRow;
    });

    const ownerRole = this.resolveGoalOwnerRole(existing);
    const goalRecipients: Array<{ userId: string; targetHref: string }> = [];
    if (ownerRole === UserRole.MENTOR) {
      if (existing.mentor?.user?.id && existing.mentor.user.id !== actor.id) {
        goalRecipients.push({
          userId: existing.mentor.user.id,
          targetHref: `/mentor/students/${existing.studentId}?tab=goals`,
        });
      } else if (existing.createdById && existing.createdById !== actor.id) {
        goalRecipients.push({
          userId: existing.createdById,
          targetHref: `/mentor/students/${existing.studentId}?tab=goals`,
        });
      }
    } else {
      const primaryCurators = await this.prisma.curatorStudentAssignment.findMany({
        where: {
          studentId: existing.studentId,
          isActive: true,
          assignmentRole: 'PRIMARY',
        },
        select: { curator: { select: { userId: true } } },
      });
      for (const pc of primaryCurators) {
        if (pc.curator.userId !== actor.id) {
          goalRecipients.push({
            userId: pc.curator.userId,
            targetHref: `/curator/goals`,
          });
        }
      }
    }

    if (goalRecipients.length > 0) {
      await Promise.all(
        goalRecipients.map((r) =>
          this.notificationsService.dispatch({
            recipientUserId: r.userId,
            senderUserId: actor.id,
            eventType: NotificationEventType.NEW_PLAN_VERSION,
            title: `Goal Ready for Review: ${updated.title}`,
            message: `${actor.fullName} submitted goal "${updated.title}" for your approval.`,
            relatedEntityType: 'goal',
            relatedEntityId: updated.id,
            targetHref: r.targetHref,
            adminHref: `/admin/goals`,
            sendEmail: true,
          }),
        ),
      );
    }

    return updated;
  }

  async reviewGoal(
    actor: AuthenticatedUser,
    goalId: string,
    dto: ReviewGoalDto,
  ) {
    const existing = await this.findGoalOrThrow(goalId);
    await this.ownershipService.assertCanWriteStudent(
      actor,
      existing.studentId,
      false,
    );
    const goalAccess = this.assertCanManageGoal(actor, existing);

    if (existing.archivedAt) {
      throw new BadRequestException('Cannot review an archived goal.');
    }

    if (existing.status === GoalStatus.COMPLETED) {
      throw new ConflictException(
        'This goal has already been approved and completed.',
      );
    }

    const isApproved = dto.decision === GoalReviewDecision.APPROVED;
    const now = new Date();

    const result = await this.prisma.$transaction(async (tx) => {
      const nextProgress = isApproved
        ? 100
        : calculateGoalProgressFromMilestones(
            existing.milestones || [],
            GoalStatus.IN_PROGRESS,
          );

      const claimed = await tx.goal.updateMany({
        where: {
          id: goalId,
          archivedAt: null,
          status: { not: GoalStatus.COMPLETED },
        },
        data: {
          status: isApproved ? GoalStatus.COMPLETED : GoalStatus.IN_PROGRESS,
          progressPercent: nextProgress,
          curatorFeedback: dto.feedback ?? null,
          confirmedById: isApproved ? actor.id : null,
          confirmedAt: isApproved ? now : null,
        },
      });
      if (claimed.count !== 1) {
        throw new ConflictException(
          'This goal has already been approved or is no longer active.',
        );
      }

      const student = await tx.studentProfile.findUnique({
        where: { id: existing.studentId },
        select: { userId: true },
      });
      const updated = await tx.goal.findUniqueOrThrow({
        where: { id: goalId },
        include: {
          milestones: {
            where: { archivedAt: null },
            include: MILESTONE_INCLUDE,
            orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
          },
          confirmedBy: {
            select: { id: true, fullName: true, role: true },
          },
        },
      });

      await tx.goalHistory.create({
        data: {
          goalId: updated.id,
          planVersion: updated.planVersion,
          changedById: actor.id,
          actionType: isApproved
            ? GoalHistoryAction.APPROVED
            : GoalHistoryAction.REVISION_REQUESTED,
          previousStatus: existing.status,
          newStatus: updated.status,
          previousWeight: existing.weight,
          newWeight: updated.weight,
          feedback: dto.feedback ?? null,
        },
      });

      const weightedProgressPercent = await this.recalculateStudentProgress(
        tx,
        existing.studentId,
      );

      const baseGoalReviewAction = isApproved
        ? 'GOAL_APPROVED'
        : 'GOAL_REVISION_REQUESTED';
      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId: existing.studentId,
          curatorId: actor.curatorProfileId ?? existing.curatorId ?? null,
          mentorId: actor.mentorProfileId ?? existing.mentorId ?? null,
          category: 'goal',
          actionType: goalAccess.isAdminOverride
            ? `ADMIN_OVERRIDE_${baseGoalReviewAction}`
            : baseGoalReviewAction,
          actionDescription: `${actor.fullName} ${isApproved ? 'approved completion of' : 'requested revision on'} goal "${updated.title}"`,
          entityType: 'goal',
          entityId: updated.id,
        },
      });

      await tx.studentProfile.update({
        where: { id: existing.studentId },
        data: { lastCuratorActivityAt: new Date() },
      });

      return {
        goal: this.enrichGoalResponse(updated),
        weightedProgressPercent,
        studentUserId: student?.userId ?? null,
      };
    });

    if (result.studentUserId) {
      await this.notificationsService.dispatch({
        recipientUserId: result.studentUserId,
        senderUserId: actor.id,
        eventType: isApproved
          ? NotificationEventType.NEW_PLAN_VERSION
          : NotificationEventType.REVISION_REQUIRED,
        title: isApproved
          ? `Goal approved: ${result.goal.title}`
          : `Goal revision requested: ${result.goal.title}`,
        message: dto.feedback
          ? `${actor.fullName}: ${dto.feedback}`
          : `${actor.fullName} ${isApproved ? 'approved' : 'requested revisions on'} your goal "${result.goal.title}".`,
        relatedEntityType: 'Goal',
        relatedEntityId: result.goal.id,
        targetHref: '/student/profile?tab=goals',
        adminHref: `/admin/students/${existing.studentId}`,
      });
    }

    this.googleCalendar?.triggerNonBlockingSyncForStudent(existing.studentId);

    return {
      goal: result.goal,
      weightedProgressPercent: result.weightedProgressPercent,
    };
  }

  async getGoalHistory(actor: AuthenticatedUser, goalId: string) {
    const existing = await this.findGoalOrThrow(goalId);
    await this.ownershipService.assertCanReadStudent(actor, existing.studentId);

    return this.prisma.goalHistory.findMany({
      where: { goalId },
      include: {
        changedBy: { select: { id: true, fullName: true, role: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  // --- Milestones ---

  async findMilestoneDetail(
    actor: AuthenticatedUser,
    goalId: string,
    milestoneId: string,
  ) {
    const goal = await this.findGoalOrThrow(goalId);
    await this.ownershipService.assertCanReadStudent(actor, goal.studentId);

    const enrichedGoal = this.enrichGoalResponse(goal);
    const milestone = enrichedGoal.milestones.find((m) => m.id === milestoneId);
    if (!milestone) {
      throw new NotFoundException(`Milestone "${milestoneId}" not found.`);
    }

    return {
      goal: {
        id: enrichedGoal.id,
        title: enrichedGoal.title,
        status: enrichedGoal.status,
        progressPercent: enrichedGoal.progressPercent,
        studentId: enrichedGoal.studentId,
        requireSequential: enrichedGoal.requireSequential,
      },
      milestone,
    };
  }

  async addMilestone(
    actor: AuthenticatedUser,
    goalId: string,
    dto: CreateMilestoneDto,
  ) {
    const existing = await this.findGoalOrThrow(goalId);
    await this.ownershipService.assertCanWriteStudent(
      actor,
      existing.studentId,
      false,
    );
    this.assertCanManageGoal(actor, existing);

    if (existing.archivedAt) {
      throw new BadRequestException('Cannot add milestones to an archived goal.');
    }

    const hasTasks =
      (dto.existingAssignmentIds?.length ?? 0) > 0 ||
      (dto.templateIds?.length ?? 0) > 0 ||
      (dto.newAssignments?.length ?? 0) > 0;
    if (!hasTasks) {
      throw new BadRequestException(
        'A milestone must contain one or more tasks. Add a task from a template, pick an existing task, or create a custom task.',
      );
    }

    const validDocIds =
      dto.documentIds && dto.documentIds.length > 0
        ? await this.validateDocumentsForStudent(existing.studentId, dto.documentIds)
        : [];
    const normalizedLinks = this.normalizeMilestoneLinks(dto.links);

    const txResult = await this.prisma.$transaction(async (tx) => {
      const resolvedCuratorId =
        actor.role === UserRole.MENTOR
          ? null
          : (dto.curatorId ?? existing.curatorId ?? actor.curatorProfileId ?? null);
      const resolvedMentorId =
        actor.role === UserRole.MENTOR
          ? (actor.mentorProfileId ?? existing.mentorId ?? null)
          : (existing.mentorId ?? null);

      const created = await tx.goalMilestone.create({
        data: {
          goalId,
          curatorId: resolvedCuratorId,
          mentorId: resolvedMentorId,
          createdById: actor.id,
          title: dto.title.trim(),
          description: dto.description?.trim() || null,
          links: normalizedLinks,
          status: MilestoneStatus.NOT_STARTED,
          isCompleted: Boolean(dto.isCompleted),
          completedAt: dto.isCompleted ? new Date() : null,
          dueAt: dto.dueAt ? new Date(dto.dueAt) : null,
          sortOrder: dto.sortOrder ?? existing.milestones.length,
          ...(validDocIds.length > 0
            ? {
                attachments: {
                  create: validDocIds.map((documentId) => ({ documentId })),
                },
              }
            : {}),
        },
        include: MILESTONE_INCLUDE,
      });

      let pendingAssignmentNotifs: PendingAssignmentNotification[] = [];
      const hasAssignmentAttach =
        (dto.existingAssignmentIds?.length ?? 0) > 0 ||
        (dto.templateIds?.length ?? 0) > 0 ||
        (dto.newAssignments?.length ?? 0) > 0;

      if (hasAssignmentAttach) {
        const student = await tx.studentProfile.findUnique({
          where: { id: existing.studentId },
          select: { userId: true },
        });
        const defaultDeadline =
          created.dueAt ??
          existing.targetDate ??
          new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

        if (student?.userId) {
          pendingAssignmentNotifs = await this.attachAssignmentsToMilestoneTx(
            tx,
            {
              actor,
              studentId: existing.studentId,
              studentUserId: student.userId,
              goalId,
              milestoneId: created.id,
              curatorId: resolvedCuratorId,
              defaultDeadline,
              existingAssignmentIds: dto.existingAssignmentIds,
              templateIds: dto.templateIds,
              newAssignments: dto.newAssignments,
            },
          );
        }
      }

      // Goal progress depends ONLY on APPROVED milestones, never on draft checkbox
      await this.recalculateGoalProgressTx(tx, goalId, existing.status);
      await this.recalculateStudentProgress(tx, existing.studentId);

      const finalMilestone = hasAssignmentAttach && tx.goalMilestone.findUnique
        ? await tx.goalMilestone.findUnique({
            where: { id: created.id },
            include: MILESTONE_INCLUDE,
          })
        : created;

      return {
        milestone: finalMilestone ?? created,
        pendingAssignmentNotifs,
      };
    });

    await this.dispatchAssignmentNotifications(
      actor,
      txResult.pendingAssignmentNotifs,
    );

    this.googleCalendar?.triggerNonBlockingSyncForStudent(existing.studentId);

    return txResult.milestone;
  }

  async updateMilestone(
    actor: AuthenticatedUser,
    goalId: string,
    milestoneId: string,
    dto: UpdateMilestoneDto,
  ) {
    const existingGoal = await this.findGoalOrThrow(goalId);
    await this.ownershipService.assertCanWriteStudent(
      actor,
      existingGoal.studentId,
      true,
    );

    if (actor.role !== UserRole.STUDENT) {
      this.assertCanManageGoal(actor, existingGoal);
    }

    if (actor.role === UserRole.STUDENT) {
      if (
        dto.title !== undefined ||
        dto.description !== undefined ||
        dto.dueAt !== undefined ||
        dto.sortOrder !== undefined ||
        dto.curatorId !== undefined
      ) {
        throw new ForbiddenException(
          'Students can only update completion status, links, and attached documents on milestones.',
        );
      }
    }

    const validDocIds =
      dto.documentIds !== undefined
        ? await this.validateDocumentsForStudent(
            existingGoal.studentId,
            dto.documentIds,
          )
        : null;

    if (actor.role === UserRole.STUDENT) {
      if (
        dto.existingAssignmentIds !== undefined ||
        dto.templateIds !== undefined ||
        dto.newAssignments !== undefined ||
        dto.detachAssignmentIds !== undefined ||
        dto.orderedAssignmentIds !== undefined ||
        dto.assignmentEdits !== undefined
      ) {
        throw new ForbiddenException(
          'Students cannot add, edit, detach, or reorder milestone tasks.',
        );
      }
    }

    const txResult = await this.prisma.$transaction(async (tx) => {
      const existingMilestone = await tx.goalMilestone.findFirst({
        where: { id: milestoneId, goalId, archivedAt: null },
      });
      if (!existingMilestone) {
        throw new NotFoundException(`Milestone "${milestoneId}" not found.`);
      }

      if (
        existingGoal.status === GoalStatus.COMPLETED ||
        existingMilestone.status === MilestoneStatus.APPROVED
      ) {
        if (
          dto.isCompleted !== undefined &&
          dto.isCompleted !== existingMilestone.isCompleted
        ) {
          throw new ConflictException(
            'Milestones cannot be toggled on an already approved milestone or goal.',
          );
        }
        if (actor.role === UserRole.STUDENT) {
          throw new ConflictException(
            'An approved milestone cannot be modified by students.',
          );
        }
      }

      if (actor.role === UserRole.STUDENT) {
        if (
          existingMilestone.status === MilestoneStatus.SUBMITTED ||
          existingMilestone.status === MilestoneStatus.UNDER_REVIEW
        ) {
          throw new ConflictException(
            'This milestone is currently submitted for curator review and cannot be edited.',
          );
        }

        if (existingGoal.requireSequential) {
          const ordered = existingGoal.milestones || [];
          const idx = ordered.findIndex((m) => m.id === milestoneId);
          if (
            idx > 0 &&
            ordered
              .slice(0, idx)
              .some((prev) => prev.status !== MilestoneStatus.APPROVED)
          ) {
            throw new ConflictException(
              'Previous milestones must be approved before working on this milestone.',
            );
          }
        }
      }

      if (validDocIds !== null) {
        await tx.goalMilestoneAttachment.deleteMany({
          where: { milestoneId },
        });
        if (validDocIds.length > 0) {
          await tx.goalMilestoneAttachment.createMany({
            data: validDocIds.map((documentId) => ({
              milestoneId,
              documentId,
            })),
          });
        }
      }

      const pendingAssignmentNotifs: PendingAssignmentNotification[] = [];
      const hasTaskMutations =
        Boolean(dto.detachAssignmentIds?.length) ||
        Boolean(dto.existingAssignmentIds?.length) ||
        Boolean(dto.templateIds?.length) ||
        Boolean(dto.newAssignments?.length) ||
        Boolean(dto.assignmentEdits?.length) ||
        Boolean(dto.orderedAssignmentIds?.length);

      if (actor.role !== UserRole.STUDENT) {
        if (dto.detachAssignmentIds && dto.detachAssignmentIds.length > 0) {
          if (actor.role !== UserRole.ADMIN) {
            for (const aid of dto.detachAssignmentIds) {
              await this.assertActorCanMutateAssignment(actor, aid);
            }
          }
          await tx.studentAssignment.updateMany({
            where: {
              id: { in: dto.detachAssignmentIds },
              studentId: existingGoal.studentId,
              milestoneId,
              archivedAt: null,
              status: { not: AssignmentStatus.APPROVED },
            },
            data: { milestoneId: null },
          });
        }

        if (
          (dto.existingAssignmentIds?.length ?? 0) > 0 ||
          (dto.templateIds?.length ?? 0) > 0 ||
          (dto.newAssignments?.length ?? 0) > 0
        ) {
          const student = await tx.studentProfile.findUniqueOrThrow({
            where: { id: existingGoal.studentId },
            select: { userId: true },
          });
          const defaultDeadline =
            (dto.dueAt ? new Date(dto.dueAt) : existingMilestone.dueAt) ??
            existingGoal.targetDate ??
            new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
          const notifs = await this.attachAssignmentsToMilestoneTx(tx, {
            actor,
            studentId: existingGoal.studentId,
            studentUserId: student.userId,
            goalId,
            milestoneId,
            curatorId:
              dto.curatorId ??
              existingMilestone.curatorId ??
              existingGoal.curatorId ??
              actor.curatorProfileId ??
              null,
            defaultDeadline,
            existingAssignmentIds: dto.existingAssignmentIds,
            templateIds: dto.templateIds,
            newAssignments: dto.newAssignments,
          });
          pendingAssignmentNotifs.push(...notifs);
        }

        if (dto.assignmentEdits && dto.assignmentEdits.length > 0) {
          for (const edit of dto.assignmentEdits) {
            const targetTask = await tx.studentAssignment.findFirst({
              where: {
                id: edit.id,
                studentId: existingGoal.studentId,
                milestoneId,
                archivedAt: null,
              },
              include: { deadlineRecord: true },
            });
            if (!targetTask) {
              throw new NotFoundException(
                `Task "${edit.id}" is not attached to this milestone.`,
              );
            }
            if (actor.role !== UserRole.ADMIN) {
              await this.assertActorCanMutateAssignment(actor, targetTask.id, targetTask);
            }
            const hasContentEdits =
              edit.title !== undefined ||
              edit.description !== undefined ||
              edit.instructions !== undefined ||
              edit.personalInstruction !== undefined ||
              edit.submissionRequirements !== undefined ||
              edit.categoryId !== undefined ||
              edit.priority !== undefined ||
              edit.deadlineAt !== undefined ||
              edit.checklist !== undefined;
            if (targetTask.status === AssignmentStatus.APPROVED && hasContentEdits) {
              throw new ConflictException(
                `Task "${targetTask.title}" is already approved and cannot be modified.`,
              );
            }
            const nextDeadline =
              edit.deadlineAt !== undefined ? new Date(edit.deadlineAt) : null;
            if (edit.checklist !== undefined) {
              const cleaned = edit.checklist
                .map((c) => String(c || '').trim())
                .filter(Boolean);
              await tx.assignmentChecklistItem.deleteMany({
                where: { assignmentId: targetTask.id },
              });
              if (cleaned.length > 0) {
                await tx.assignmentChecklistItem.createMany({
                  data: cleaned.map((title, idx) => ({
                    assignmentId: targetTask.id,
                    title,
                    sortOrder: idx,
                  })),
                });
              }
            }
            await tx.studentAssignment.update({
              where: { id: targetTask.id },
              data: {
                ...(edit.title !== undefined ? { title: edit.title.trim() } : {}),
                ...(edit.description !== undefined
                  ? { description: edit.description.trim() || null }
                  : {}),
                ...(edit.instructions !== undefined
                  ? { instructions: edit.instructions.trim() || null }
                  : {}),
                ...(edit.personalInstruction !== undefined
                  ? { personalInstruction: edit.personalInstruction.trim() || null }
                  : {}),
                ...(edit.submissionRequirements !== undefined
                  ? {
                      submissionRequirements:
                        edit.submissionRequirements.trim() || null,
                    }
                  : {}),
                ...(edit.categoryId !== undefined
                  ? { categoryId: edit.categoryId }
                  : {}),
                ...(edit.priority !== undefined ? { priority: edit.priority } : {}),
                ...(edit.sortOrder !== undefined ? { sortOrder: edit.sortOrder } : {}),
                ...(nextDeadline ? { currentDeadlineAt: nextDeadline } : {}),
              },
            });
            if (nextDeadline && targetTask.deadlineRecord) {
              await tx.deadline.update({
                where: { id: targetTask.deadlineRecord.id },
                data: {
                  currentDueAt: nextDeadline,
                  ...(edit.title ? { title: edit.title.trim() } : {}),
                },
              });
            }
          }
        }

        if (dto.orderedAssignmentIds && dto.orderedAssignmentIds.length > 0) {
          for (let idx = 0; idx < dto.orderedAssignmentIds.length; idx++) {
            if (actor.role !== UserRole.ADMIN) {
              await this.assertActorCanMutateAssignment(
                actor,
                dto.orderedAssignmentIds[idx],
              );
            }
            await tx.studentAssignment.updateMany({
              where: {
                id: dto.orderedAssignmentIds[idx],
                studentId: existingGoal.studentId,
                milestoneId,
                archivedAt: null,
              },
              data: { sortOrder: idx },
            });
          }
        }

        if (
          tx.studentAssignment?.count &&
          (hasTaskMutations || dto.title !== undefined || dto.description !== undefined)
        ) {
          const finalTaskCount = await tx.studentAssignment.count({
            where: { milestoneId, archivedAt: null },
          });
          if (finalTaskCount < 1) {
            throw new BadRequestException(
              'A milestone must contain one or more tasks. Add at least one task before saving.',
            );
          }
        }
      }

      const shouldMoveToInProgress =
        existingMilestone.status === MilestoneStatus.NOT_STARTED &&
        (dto.isCompleted === true ||
          (dto.links !== undefined && dto.links.length > 0) ||
          (validDocIds !== null && validDocIds.length > 0));

      const updated = await tx.goalMilestone.update({
        where: { id: milestoneId },
        data: {
          ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
          ...(dto.description !== undefined
            ? { description: dto.description.trim() || null }
            : {}),
          ...(dto.dueAt !== undefined ? { dueAt: new Date(dto.dueAt) } : {}),
          ...(dto.curatorId !== undefined ? { curatorId: dto.curatorId } : {}),
          ...(dto.sortOrder !== undefined ? { sortOrder: dto.sortOrder } : {}),
          ...(dto.links !== undefined
            ? { links: this.normalizeMilestoneLinks(dto.links) }
            : {}),
          ...(dto.isCompleted !== undefined
            ? {
                isCompleted: dto.isCompleted,
                completedAt: dto.isCompleted ? new Date() : null,
              }
            : {}),
          ...(shouldMoveToInProgress
            ? { status: MilestoneStatus.IN_PROGRESS }
            : {}),
        },
        include: MILESTONE_INCLUDE,
      });

      if (
        actor.role === UserRole.ADMIN ||
        actor.role === UserRole.CURATOR ||
        actor.role === UserRole.MENTOR
      ) {
        await tx.studentProfile.update({
          where: { id: existingGoal.studentId },
          data: { lastCuratorActivityAt: new Date() },
        });
      }

      // Goal progress is NEVER increased by checking isCompleted; only APPROVED milestones/tasks count.
      await this.recalculateGoalProgressTx(tx, goalId, existingGoal.status);
      await this.recalculateStudentProgress(tx, existingGoal.studentId);

      return { updated, pendingAssignmentNotifs };
    });

    await this.dispatchAssignmentNotifications(
      actor,
      txResult.pendingAssignmentNotifs,
    );

    this.googleCalendar?.triggerNonBlockingSyncForStudent(existingGoal.studentId);

    return txResult.updated;
  }

  async submitMilestone(
    actor: AuthenticatedUser,
    goalId: string,
    milestoneId: string,
    dto: SubmitMilestoneDto,
  ) {
    const existingGoal = await this.findGoalOrThrow(goalId);
    await this.ownershipService.assertCanWriteStudent(
      actor,
      existingGoal.studentId,
      true,
    );

    if (existingGoal.archivedAt) {
      throw new BadRequestException('Cannot submit a milestone on an archived goal.');
    }

    if (existingGoal.status === GoalStatus.COMPLETED) {
      throw new ConflictException('This goal has already been approved.');
    }

    const validDocIds =
      dto.documentIds !== undefined
        ? await this.validateDocumentsForStudent(
            existingGoal.studentId,
            dto.documentIds,
          )
        : null;

    const now = new Date();

    const txResult = await this.prisma.$transaction(async (tx) => {
      if (typeof tx.$executeRaw === 'function') {
        await tx.$executeRaw`SELECT id FROM goal_milestones WHERE id = ${milestoneId}::uuid FOR UPDATE`;
      }

      const existingMilestone = await tx.goalMilestone.findFirst({
        where: { id: milestoneId, goalId, archivedAt: null },
      });
      if (!existingMilestone) {
        throw new NotFoundException(`Milestone "${milestoneId}" not found.`);
      }

      if (existingMilestone.status === MilestoneStatus.APPROVED) {
        throw new ConflictException(
          'An already approved milestone cannot be submitted for approval again.',
        );
      }

      if (
        existingMilestone.status === MilestoneStatus.SUBMITTED ||
        existingMilestone.status === MilestoneStatus.UNDER_REVIEW
      ) {
        throw new ConflictException(
          'This milestone has already been submitted for review.',
        );
      }

      if (existingGoal.requireSequential) {
        const ordered = existingGoal.milestones || [];
        const idx = ordered.findIndex((m) => m.id === milestoneId);
        if (
          idx > 0 &&
          ordered
            .slice(0, idx)
            .some((prev) => prev.status !== MilestoneStatus.APPROVED)
        ) {
          throw new ConflictException(
            'Previous milestones must be approved before submitting this milestone.',
          );
        }
      }

      if (validDocIds !== null) {
        await tx.goalMilestoneAttachment.deleteMany({
          where: { milestoneId },
        });
        if (validDocIds.length > 0) {
          await tx.goalMilestoneAttachment.createMany({
            data: validDocIds.map((documentId) => ({
              milestoneId,
              documentId,
            })),
          });
        }
      }

      const nextLinks =
        dto.links !== undefined
          ? this.normalizeMilestoneLinks(dto.links)
          : Array.isArray(existingMilestone.links)
            ? existingMilestone.links
            : [];

      const claimed = await tx.goalMilestone.updateMany({
        where: {
          id: milestoneId,
          goalId,
          archivedAt: null,
          status: {
            notIn: [
              MilestoneStatus.APPROVED,
              MilestoneStatus.SUBMITTED,
              MilestoneStatus.UNDER_REVIEW,
            ],
          },
        },
        data: {
          status: MilestoneStatus.SUBMITTED,
          submittedAt: now,
          submittedById: actor.id,
          ...(dto.submissionNote !== undefined
            ? { submissionNote: dto.submissionNote.trim() || null }
            : {}),
          ...(dto.links !== undefined ? { links: nextLinks } : {}),
        },
      });
      if (claimed.count !== 1) {
        throw new ConflictException(
          'This milestone has already been submitted or approved.',
        );
      }

      await tx.milestoneReview.create({
        data: {
          milestoneId,
          actorId: actor.id,
          action: MilestoneReviewAction.SUBMITTED,
          previousStatus: existingMilestone.status,
          newStatus: MilestoneStatus.SUBMITTED,
          submissionNote:
            dto.submissionNote?.trim() || existingMilestone.submissionNote || null,
          linksSnapshot: nextLinks as Prisma.InputJsonValue,
        },
      });

      if (existingGoal.status === GoalStatus.NOT_STARTED) {
        await tx.goal.update({
          where: { id: goalId },
          data: { status: GoalStatus.IN_PROGRESS },
        });
      }

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId: existingGoal.studentId,
          curatorId: existingMilestone.curatorId ?? existingGoal.curatorId ?? null,
          mentorId: existingMilestone.mentorId ?? existingGoal.mentorId ?? null,
          category: 'goal',
          actionType: 'MILESTONE_SUBMITTED',
          actionDescription: `${actor.fullName} submitted milestone "${existingMilestone.title}" on goal "${existingGoal.title}" for review`,
          entityType: 'goal_milestone',
          entityId: milestoneId,
        },
      });

      const updatedMilestone = await tx.goalMilestone.findUniqueOrThrow({
        where: { id: milestoneId },
        include: MILESTONE_INCLUDE,
      });

      return {
        milestone: updatedMilestone,
        revisionCount: existingMilestone.revisionCount,
      };
    });

    // Notify owning Mentor or Curator with idempotent dedupeKey
    const studentInfo = await this.prisma.studentProfile.findUnique({
      where: { id: existingGoal.studentId },
      select: {
        user: { select: { fullName: true } },
        curatorAssignments: {
          where: { isActive: true, assignmentRole: CuratorAssignmentRole.PRIMARY },
          select: { curator: { select: { userId: true } } },
        },
        mentorAssignments: {
          where: { isActive: true },
          select: { mentor: { select: { userId: true } } },
        },
      },
    });

    const ownerRole = this.resolveGoalOwnerRole(existingGoal);
    const recipients = new Map<string, string>();
    if (ownerRole === UserRole.MENTOR || Boolean(txResult.milestone.mentorId)) {
      const mentorUid =
        txResult.milestone.mentor?.user?.id ??
        existingGoal.mentor?.user?.id ??
        studentInfo?.mentorAssignments?.[0]?.mentor?.userId;
      if (mentorUid && mentorUid !== actor.id) {
        recipients.set(
          mentorUid,
          `/mentor/students/${existingGoal.studentId}?tab=goals`,
        );
      }
    } else {
      if (txResult.milestone.curator?.user?.id && txResult.milestone.curator.user.id !== actor.id) {
        recipients.set(
          txResult.milestone.curator.user.id,
          `/curator/students/${existingGoal.studentId}?tab=goals`,
        );
      }
      for (const ca of studentInfo?.curatorAssignments || []) {
        if (ca.curator?.userId && ca.curator.userId !== actor.id) {
          recipients.set(
            ca.curator.userId,
            `/curator/students/${existingGoal.studentId}?tab=goals`,
          );
        }
      }
    }

    if (recipients.size === 0 && actor.role === UserRole.STUDENT) {
      const admins = await this.prisma.user.findMany({
        where: { role: UserRole.ADMIN, isActive: true, archivedAt: null },
        select: { id: true },
      });
      for (const a of admins) {
        recipients.set(a.id, `/admin/students/${existingGoal.studentId}?tab=goals`);
      }
    }

    const studentLabel = studentInfo?.user?.fullName || actor.fullName;
    await Promise.all(
      Array.from(recipients.entries()).map(([recipientUserId, targetHref]) =>
        this.notificationsService.dispatch({
          recipientUserId,
          senderUserId: actor.id,
          eventType: NotificationEventType.NEW_FEEDBACK,
          title: `Milestone Submitted: ${txResult.milestone.title}`,
          message: `${studentLabel} submitted milestone "${txResult.milestone.title}" (Goal: ${existingGoal.title}) for review.`,
          relatedEntityType: 'goal_milestone',
          relatedEntityId: milestoneId,
          targetHref,
          adminHref: `/admin/students/${existingGoal.studentId}?tab=goals`,
          sendEmail: true,
          dedupeKey: `ms-submit:${milestoneId}:rev-${txResult.revisionCount}:${recipientUserId}`,
        }),
      ),
    );

    return txResult.milestone;
  }

  async reviewMilestone(
    actor: AuthenticatedUser,
    goalId: string,
    milestoneId: string,
    dto: ReviewMilestoneDto,
  ) {
    const existingGoal = await this.findGoalOrThrow(goalId);
    await this.ownershipService.assertCanWriteStudent(
      actor,
      existingGoal.studentId,
      false,
    );
    const msAccess = this.assertCanManageGoal(actor, existingGoal);

    if (existingGoal.archivedAt) {
      throw new BadRequestException('Cannot review a milestone on an archived goal.');
    }

    const trimmedFeedback = dto.feedback?.trim() || '';
    if (
      dto.decision === MilestoneReviewDecision.NEEDS_REVISION &&
      !trimmedFeedback
    ) {
      throw new BadRequestException(
        'Curator feedback is required when requesting milestone revisions.',
      );
    }

    const now = new Date();
    const targetStatusMap: Record<MilestoneReviewDecision, MilestoneStatus> = {
      [MilestoneReviewDecision.UNDER_REVIEW]: MilestoneStatus.UNDER_REVIEW,
      [MilestoneReviewDecision.APPROVED]: MilestoneStatus.APPROVED,
      [MilestoneReviewDecision.NEEDS_REVISION]: MilestoneStatus.NEEDS_REVISION,
    };
    const actionMap: Record<MilestoneReviewDecision, MilestoneReviewAction> = {
      [MilestoneReviewDecision.UNDER_REVIEW]: MilestoneReviewAction.UNDER_REVIEW,
      [MilestoneReviewDecision.APPROVED]: MilestoneReviewAction.APPROVED,
      [MilestoneReviewDecision.NEEDS_REVISION]: MilestoneReviewAction.NEEDS_REVISION,
    };

    const nextStatus = targetStatusMap[dto.decision];
    const reviewAction = actionMap[dto.decision];

    const txResult = await this.prisma.$transaction(async (tx) => {
      if (typeof tx.$executeRaw === 'function') {
        await tx.$executeRaw`SELECT id FROM goal_milestones WHERE id = ${milestoneId}::uuid FOR UPDATE`;
      }

      const existingMilestone = await tx.goalMilestone.findFirst({
        where: { id: milestoneId, goalId, archivedAt: null },
      });
      if (!existingMilestone) {
        throw new NotFoundException(`Milestone "${milestoneId}" not found.`);
      }

      if (existingMilestone.status === MilestoneStatus.APPROVED) {
        throw new ConflictException(
          'This milestone has already been approved and cannot be approved or reviewed again.',
        );
      }

      if (
        existingMilestone.status === MilestoneStatus.NEEDS_REVISION &&
        dto.decision === MilestoneReviewDecision.APPROVED
      ) {
        throw new ConflictException(
          'Student must update and resubmit this milestone before it can be approved.',
        );
      }

      const claimed = await tx.goalMilestone.updateMany({
        where: {
          id: milestoneId,
          goalId,
          archivedAt: null,
          status: { not: MilestoneStatus.APPROVED },
        },
        data: {
          status: nextStatus,
          reviewedById: actor.id,
          reviewedAt: now,
          ...(dto.decision === MilestoneReviewDecision.APPROVED
            ? {
                isCompleted: true,
                completedAt: existingMilestone.completedAt ?? now,
                approvedAt: now,
                curatorFeedback: trimmedFeedback || null,
              }
            : dto.decision === MilestoneReviewDecision.NEEDS_REVISION
              ? {
                  isCompleted: false,
                  completedAt: null,
                  curatorFeedback: trimmedFeedback,
                  revisionCount: { increment: 1 },
                }
              : {
                  ...(trimmedFeedback ? { curatorFeedback: trimmedFeedback } : {}),
                }),
        },
      });
      if (claimed.count !== 1) {
        throw new ConflictException(
          'This milestone has already been approved or is no longer active.',
        );
      }

      await tx.milestoneReview.create({
        data: {
          milestoneId,
          actorId: actor.id,
          action: reviewAction,
          previousStatus: existingMilestone.status,
          newStatus: nextStatus,
          feedback: trimmedFeedback || null,
        },
      });

      const { progressPercent: goalProgressPercent } =
        await this.recalculateGoalProgressTx(tx, goalId, existingGoal.status);
      const weightedProgressPercent = await this.recalculateStudentProgress(
        tx,
        existingGoal.studentId,
      );

      const baseMsAction =
        dto.decision === MilestoneReviewDecision.APPROVED
          ? 'MILESTONE_APPROVED'
          : dto.decision === MilestoneReviewDecision.NEEDS_REVISION
            ? 'MILESTONE_REVISION_REQUESTED'
            : 'MILESTONE_MARKED_UNDER_REVIEW';
      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId: existingGoal.studentId,
          curatorId: actor.curatorProfileId ?? existingGoal.curatorId ?? null,
          mentorId: actor.mentorProfileId ?? existingGoal.mentorId ?? null,
          category: 'goal',
          actionType: msAccess.isAdminOverride
            ? `ADMIN_OVERRIDE_${baseMsAction}`
            : baseMsAction,
          actionDescription: `${actor.fullName} ${
            dto.decision === MilestoneReviewDecision.APPROVED
              ? 'approved'
              : dto.decision === MilestoneReviewDecision.NEEDS_REVISION
                ? 'requested revision on'
                : 'started reviewing'
          } milestone "${existingMilestone.title}"`,
          entityType: 'goal_milestone',
          entityId: milestoneId,
        },
      });

      await tx.studentProfile.update({
        where: { id: existingGoal.studentId },
        data: { lastCuratorActivityAt: new Date() },
      });

      const updatedMilestone = await tx.goalMilestone.findUniqueOrThrow({
        where: { id: milestoneId },
        include: MILESTONE_INCLUDE,
      });

      const student = await tx.studentProfile.findUnique({
        where: { id: existingGoal.studentId },
        select: { userId: true },
      });

      return {
        milestone: updatedMilestone,
        goalProgressPercent,
        weightedProgressPercent,
        studentUserId: student?.userId ?? null,
        nextRevisionCount:
          dto.decision === MilestoneReviewDecision.NEEDS_REVISION
            ? existingMilestone.revisionCount + 1
            : existingMilestone.revisionCount,
      };
    });

    if (
      txResult.studentUserId &&
      txResult.studentUserId !== actor.id &&
      (dto.decision === MilestoneReviewDecision.APPROVED ||
        dto.decision === MilestoneReviewDecision.NEEDS_REVISION)
    ) {
      const isApproved = dto.decision === MilestoneReviewDecision.APPROVED;
      await this.notificationsService.dispatch({
        recipientUserId: txResult.studentUserId,
        senderUserId: actor.id,
        eventType: isApproved
          ? NotificationEventType.SUBMISSION_APPROVED
          : NotificationEventType.REVISION_REQUIRED,
        title: isApproved
          ? `Milestone Approved: ${txResult.milestone.title}`
          : `Milestone Revision Requested: ${txResult.milestone.title}`,
        message: trimmedFeedback
          ? `${actor.fullName}: ${trimmedFeedback}`
          : `${actor.fullName} ${isApproved ? 'approved' : 'requested revisions on'} milestone "${txResult.milestone.title}".`,
        relatedEntityType: 'goal_milestone',
        relatedEntityId: milestoneId,
        targetHref: `/student/profile?tab=goals&goalId=${goalId}&milestoneId=${milestoneId}`,
        adminHref: `/admin/students/${existingGoal.studentId}`,
        sendEmail: true,
        dedupeKey: isApproved
          ? `ms-approve:${milestoneId}:${txResult.studentUserId}`
          : `ms-rev:${milestoneId}:rev-${txResult.nextRevisionCount}:${txResult.studentUserId}`,
      });
    }

    this.googleCalendar?.triggerNonBlockingSyncForStudent(existingGoal.studentId);

    return {
      milestone: txResult.milestone,
      goalProgressPercent: txResult.goalProgressPercent,
      weightedProgressPercent: txResult.weightedProgressPercent,
    };
  }

  async getMilestoneReviews(
    actor: AuthenticatedUser,
    goalId: string,
    milestoneId: string,
  ) {
    const existingGoal = await this.findGoalOrThrow(goalId);
    await this.ownershipService.assertCanReadStudent(actor, existingGoal.studentId);

    const milestone = await this.prisma.goalMilestone.findFirst({
      where: { id: milestoneId, goalId, archivedAt: null },
      select: { id: true },
    });
    if (!milestone) {
      throw new NotFoundException(`Milestone "${milestoneId}" not found.`);
    }

    return this.prisma.milestoneReview.findMany({
      where: { milestoneId },
      include: { actor: { select: SAFE_USER_SELECT } },
      orderBy: { createdAt: 'desc' },
    });
  }

  async attachMilestoneAssignments(
    actor: AuthenticatedUser,
    goalId: string,
    milestoneId: string,
    dto: AttachMilestoneAssignmentsDto,
  ) {
    const existingGoal = await this.findGoalOrThrow(goalId);
    await this.ownershipService.assertCanWriteStudent(
      actor,
      existingGoal.studentId,
      false,
    );
    this.assertCanManageGoal(actor, existingGoal);

    if (
      !(dto.existingAssignmentIds?.length) &&
      !(dto.templateIds?.length) &&
      !(dto.newAssignments?.length)
    ) {
      throw new BadRequestException(
        'Provide existingAssignmentIds, templateIds, or newAssignments.',
      );
    }

    const txResult = await this.prisma.$transaction(async (tx) => {
      const milestone = await tx.goalMilestone.findFirst({
        where: { id: milestoneId, goalId, archivedAt: null },
      });
      if (!milestone) {
        throw new NotFoundException(`Milestone "${milestoneId}" not found.`);
      }

      const student = await tx.studentProfile.findUniqueOrThrow({
        where: { id: existingGoal.studentId },
        select: { userId: true },
      });

      const defaultDeadline =
        milestone.dueAt ??
        existingGoal.targetDate ??
        new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

      const pendingAssignmentNotifs =
        await this.attachAssignmentsToMilestoneTx(tx, {
          actor,
          studentId: existingGoal.studentId,
          studentUserId: student.userId,
          goalId,
          milestoneId,
          curatorId: milestone.curatorId ?? existingGoal.curatorId ?? actor.curatorProfileId,
          defaultDeadline,
          existingAssignmentIds: dto.existingAssignmentIds,
          templateIds: dto.templateIds,
          newAssignments: dto.newAssignments,
        });

      const updatedMilestone = await tx.goalMilestone.findUniqueOrThrow({
        where: { id: milestoneId },
        include: MILESTONE_INCLUDE,
      });

      return { milestone: updatedMilestone, pendingAssignmentNotifs };
    });

    await this.dispatchAssignmentNotifications(
      actor,
      txResult.pendingAssignmentNotifs,
    );

    return txResult.milestone;
  }

  async detachMilestoneAssignment(
    actor: AuthenticatedUser,
    goalId: string,
    milestoneId: string,
    assignmentId: string,
  ) {
    const existingGoal = await this.findGoalOrThrow(goalId);
    await this.ownershipService.assertCanWriteStudent(
      actor,
      existingGoal.studentId,
      false,
    );
    this.assertCanManageGoal(actor, existingGoal);

    const assignment = await this.prisma.studentAssignment.findFirst({
      where: {
        id: assignmentId,
        studentId: existingGoal.studentId,
        milestoneId,
        archivedAt: null,
      },
      select: {
        id: true,
        mentorId: true,
        creatorRole: true,
        assignedById: true,
      },
    });
    if (!assignment) {
      throw new NotFoundException(
        `Assignment "${assignmentId}" is not attached to milestone "${milestoneId}".`,
      );
    }
    if (actor.role !== UserRole.ADMIN) {
      await this.assertActorCanMutateAssignment(actor, assignmentId, assignment);
    }

    const remainingCount = await this.prisma.studentAssignment.count({
      where: {
        milestoneId,
        studentId: existingGoal.studentId,
        archivedAt: null,
      },
    });
    if (remainingCount <= 1) {
      throw new BadRequestException(
        'A milestone must contain at least one task. Add another task before detaching this one.',
      );
    }

    await this.prisma.studentAssignment.update({
      where: { id: assignmentId },
      data: { milestoneId: null },
    });

    return { detached: true, assignmentId, milestoneId };
  }

  private async assertActorCanMutateAssignment(
    actor: AuthenticatedUser,
    assignmentId: string,
    record?: {
      mentorId?: string | null;
      creatorRole?: UserRole | null;
      assignedById?: string | null;
    },
  ): Promise<void> {
    if (actor.role === UserRole.ADMIN) return;
    if (typeof this.ownershipService?.assertCanAccessAssignment === 'function') {
      await this.ownershipService.assertCanAccessAssignment(
        actor,
        assignmentId,
        true,
      );
      return;
    }
    if (record) {
      if (
        actor.role === UserRole.CURATOR &&
        (record.mentorId ||
          record.creatorRole === UserRole.MENTOR ||
          record.creatorRole === UserRole.ADMIN)
      ) {
        throw new ForbiddenException(
          'Curators cannot modify assignments created by mentors or administrators.',
        );
      }
      if (
        actor.role === UserRole.MENTOR &&
        (record.creatorRole === UserRole.CURATOR ||
          record.creatorRole === UserRole.ADMIN ||
          (record.mentorId && record.mentorId !== actor.mentorProfileId))
      ) {
        throw new ForbiddenException(
          'Mentors can only modify their own assignments.',
        );
      }
    }
  }

  async archiveMilestone(
    actor: AuthenticatedUser,
    goalId: string,
    milestoneId: string,
  ) {
    const existingGoal = await this.findGoalOrThrow(goalId);
    await this.ownershipService.assertCanWriteStudent(
      actor,
      existingGoal.studentId,
      false,
    );
    this.assertCanManageGoal(actor, existingGoal);

    const existing = await this.prisma.goalMilestone.findFirst({
      where: { id: milestoneId, goalId, archivedAt: null },
    });
    if (!existing) {
      throw new NotFoundException(`Milestone "${milestoneId}" not found.`);
    }

    const archivedMilestone = await this.prisma.$transaction(async (tx) => {
      const archived = await tx.goalMilestone.update({
        where: { id: milestoneId },
        data: { archivedAt: new Date() },
      });

      await this.recalculateGoalProgressTx(tx, goalId, existingGoal.status);
      await this.recalculateStudentProgress(tx, existingGoal.studentId);

      return archived;
    });

    this.googleCalendar?.triggerNonBlockingSyncForStudent(existingGoal.studentId);
    return archivedMilestone;
  }
}
