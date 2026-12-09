import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  GoalHistoryAction,
  GoalStage,
  GoalStatus,
  NotificationEventType,
  PriorityLevel,
  Prisma,
  UserRole,
} from '@prisma/client';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { OwnershipService } from '../../common/services/ownership.service';
import { calculateWeightedGoalProgress } from '../../common/utils/goal-progress.util';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import {
  CreateGoalDto,
  CreateMilestoneDto,
  GoalReviewDecision,
  ReviewGoalDto,
  SubmitGoalForReviewDto,
  UpdateGoalDto,
  UpdateMilestoneDto,
  UpdateStudentGoalProgressDto,
} from './dto/goals.dto';

const MILESTONE_INCLUDE = {
  assignments: {
    where: { archivedAt: null },
    select: {
      id: true,
      title: true,
      description: true,
      priority: true,
      status: true,
      currentDeadlineAt: true,
    },
    orderBy: { currentDeadlineAt: 'asc' },
  },
  attachments: {
    orderBy: { createdAt: 'asc' },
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
} satisfies Prisma.GoalMilestoneInclude;

@Injectable()
export class GoalsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ownershipService: OwnershipService,
    private readonly notificationsService: NotificationsService,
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

  private async recalculateStudentProgress(
    tx: Prisma.TransactionClient,
    studentId: string,
  ): Promise<number> {
    const activeGoals = await tx.goal.findMany({
      where: { studentId, archivedAt: null },
      select: { id: true, weight: true, status: true, archivedAt: true },
    });

    const weightedProgressPercent = calculateWeightedGoalProgress(activeGoals);

    await tx.studentProfile.update({
      where: { id: studentId },
      data: { cachedProgressPercent: weightedProgressPercent },
    });

    return weightedProgressPercent;
  }

  private async findGoalOrThrow(goalId: string) {
    const goal = await this.prisma.goal.findUnique({
      where: { id: goalId },
      include: {
        milestones: {
          where: { archivedAt: null },
          include: MILESTONE_INCLUDE,
          orderBy: { sortOrder: 'asc' },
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
        milestones: {
          where: { archivedAt: null },
          include: MILESTONE_INCLUDE,
          orderBy: { sortOrder: 'asc' },
        },
        confirmedBy: {
          select: { id: true, fullName: true, role: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    const weightedProgressPercent = calculateWeightedGoalProgress(goals);
    return { weightedProgressPercent, goals };
  }

  async findOneGoal(actor: AuthenticatedUser, goalId: string) {
    const goal = await this.findGoalOrThrow(goalId);
    await this.ownershipService.assertCanReadStudent(actor, goal.studentId);
    return goal;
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
    if (allDraftDocIds.length > 0) {
      await this.validateDocumentsForStudent(studentId, allDraftDocIds);
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const student = await tx.studentProfile.findUnique({
        where: { id: studentId },
        select: { id: true, userId: true, archivedAt: true },
      });
      if (!student || student.archivedAt) {
        throw new NotFoundException(`Active student "${studentId}" not found.`);
      }

      const milestoneList = dto.milestones || [];
      const initialDoneCount = milestoneList.filter((m) => Boolean(m.isCompleted)).length;
      const initialDraftProgress =
        milestoneList.length > 0
          ? Math.round((initialDoneCount / milestoneList.length) * 100)
          : 0;

      const goal = await tx.goal.create({
        data: {
          studentId,
          curatorId: actor.curatorProfileId,
          createdById: actor.id,
          title: dto.title.trim(),
          description: dto.description ?? null,
          category: dto.category ?? null,
          stage: dto.stage ?? GoalStage.DISCOVERY,
          priority: dto.priority ?? PriorityLevel.MEDIUM,
          weight: dto.weight,
          targetDate: dto.targetDate ? new Date(dto.targetDate) : null,
          completionCriteria: dto.completionCriteria ?? null,
          notes: dto.notes ?? null,
          status:
            initialDoneCount > 0 ? GoalStatus.IN_PROGRESS : GoalStatus.NOT_STARTED,
          progressPercent: initialDraftProgress,
          planVersion: 1,
          ...(milestoneList.length > 0
            ? {
                milestones: {
                  create: milestoneList.map((m, idx) => {
                    const docIds = Array.from(
                      new Set((m.documentIds || []).filter(Boolean)),
                    );
                    return {
                      title: m.title.trim(),
                      description: m.description?.trim() || null,
                      links: this.normalizeMilestoneLinks(m.links),
                      isCompleted: Boolean(m.isCompleted),
                      completedAt: m.isCompleted ? new Date() : null,
                      dueAt: m.dueAt ? new Date(m.dueAt) : null,
                      sortOrder: m.sortOrder ?? idx,
                      ...(docIds.length > 0
                        ? {
                            attachments: {
                              create: docIds.map((documentId) => ({
                                documentId,
                              })),
                            },
                          }
                        : {}),
                    };
                  }),
                },
              }
            : {}),
        },
        include: {
          milestones: {
            where: { archivedAt: null },
            include: MILESTONE_INCLUDE,
            orderBy: { sortOrder: 'asc' },
          },
        },
      });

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
          curatorId: actor.curatorProfileId,
          category: 'goal',
          actionType: 'GOAL_CREATED',
          actionDescription: `${actor.fullName} created goal "${goal.title}" (${Number(goal.weight)}% weight)`,
          entityType: 'goal',
          entityId: goal.id,
        },
      });

      return { goal, weightedProgressPercent, studentUserId: student.userId };
    });

    await this.notificationsService.dispatch({
      recipientUserId: result.studentUserId,
      senderUserId: actor.id,
      eventType: NotificationEventType.NEW_GOAL,
      title: `New goal assigned: ${result.goal.title}`,
      message: `${actor.fullName} added a new admission goal "${result.goal.title}".`,
      relatedEntityType: 'Goal',
      relatedEntityId: result.goal.id,
      targetHref: '/student/goals',
      adminHref: `/admin/students/${studentId}`,
    });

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
            orderBy: { sortOrder: 'asc' },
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
          curatorId: actor.curatorProfileId,
          category: 'goal',
          actionType: 'GOAL_UPDATED',
          actionDescription: dto.changeReason?.trim()
            ? `${actor.fullName} updated goal "${updated.title}" (plan v${nextVersion}): ${dto.changeReason.trim()}`
            : `${actor.fullName} updated goal "${updated.title}" (plan v${nextVersion})`,
          entityType: 'goal',
          entityId: updated.id,
        },
      });

      return { goal: updated, weightedProgressPercent };
    });

    // TZ §9 #13: Notify student & assigned primary curator(s) about roadmap/plan update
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
          targetHref: '/student?tab=goals',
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

    return result;
  }

  async archiveGoal(actor: AuthenticatedUser, goalId: string) {
    const existing = await this.findGoalOrThrow(goalId);
    await this.ownershipService.assertCanWriteStudent(
      actor,
      existing.studentId,
      false,
    );

    if (existing.archivedAt) {
      throw new ConflictException('Goal is already archived.');
    }

    return this.prisma.$transaction(async (tx) => {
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
          curatorId: actor.curatorProfileId,
          category: 'goal',
          actionType: 'GOAL_ARCHIVED',
          actionDescription: `${actor.fullName} archived goal "${archived.title}"`,
          entityType: 'goal',
          entityId: archived.id,
        },
      });

      return { goal: archived, weightedProgressPercent };
    });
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
      (dto.progressPercent ?? 0) > 0
        ? GoalStatus.IN_PROGRESS
        : existing.status;

    return this.prisma.goal.update({
      where: { id: goalId },
      data: {
        ...(dto.progressPercent !== undefined
          ? { progressPercent: dto.progressPercent }
          : {}),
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
          curatorId: existing.curatorId,
          category: 'goal',
          actionType: 'GOAL_SUBMITTED_FOR_REVIEW',
          actionDescription: `${actor.fullName} submitted goal "${goalRow.title}" for review`,
          entityType: 'goal',
          entityId: goalRow.id,
        },
      });

      return goalRow;
    });

    // Notify assigned Primary Curator(s) that the student submitted the goal for review
    const primaryCurators = await this.prisma.curatorStudentAssignment.findMany({
      where: {
        studentId: existing.studentId,
        isActive: true,
        assignmentRole: 'PRIMARY',
      },
      select: { curator: { select: { userId: true } } },
    });
    if (primaryCurators.length > 0) {
      await Promise.all(
        primaryCurators
          .filter((pc) => pc.curator.userId !== actor.id)
          .map((pc) =>
            this.notificationsService.dispatch({
              recipientUserId: pc.curator.userId,
              senderUserId: actor.id,
              eventType: NotificationEventType.NEW_PLAN_VERSION,
              title: `Goal Ready for Review: ${updated.title}`,
              message: `${actor.fullName} submitted goal "${updated.title}" for your approval.`,
              relatedEntityType: 'goal',
              relatedEntityId: updated.id,
              targetHref: `/curator/goals`,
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
      const claimed = await tx.goal.updateMany({
        where: {
          id: goalId,
          archivedAt: null,
          status: { not: GoalStatus.COMPLETED },
        },
        data: {
          status: isApproved ? GoalStatus.COMPLETED : GoalStatus.IN_PROGRESS,
          progressPercent: isApproved ? 100 : existing.progressPercent,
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
            orderBy: { sortOrder: 'asc' },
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

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId: existing.studentId,
          curatorId: actor.curatorProfileId,
          category: 'goal',
          actionType: isApproved ? 'GOAL_APPROVED' : 'GOAL_REVISION_REQUESTED',
          actionDescription: `${actor.fullName} ${isApproved ? 'approved completion of' : 'requested revision on'} goal "${updated.title}"`,
          entityType: 'goal',
          entityId: updated.id,
        },
      });

      return {
        goal: updated,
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
        targetHref: '/student/goals',
        adminHref: `/admin/students/${existing.studentId}`,
      });
    }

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

    if (existing.archivedAt) {
      throw new BadRequestException('Cannot add milestones to an archived goal.');
    }

    const validDocIds =
      dto.documentIds && dto.documentIds.length > 0
        ? await this.validateDocumentsForStudent(existing.studentId, dto.documentIds)
        : [];
    const normalizedLinks = this.normalizeMilestoneLinks(dto.links);

    return this.prisma.$transaction(async (tx) => {
      const created = await tx.goalMilestone.create({
        data: {
          goalId,
          title: dto.title.trim(),
          description: dto.description?.trim() || null,
          links: normalizedLinks,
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

      if (existing.status !== GoalStatus.COMPLETED) {
        const allActive = await tx.goalMilestone.findMany({
          where: { goalId, archivedAt: null },
          select: { isCompleted: true },
        });
        if (allActive.length > 0) {
          const completedCount = allActive.filter((m) => m.isCompleted).length;
          const draftPercent = Math.round(
            (completedCount / allActive.length) * 100,
          );
          await tx.goal.update({
            where: { id: goalId },
            data: {
              progressPercent: draftPercent,
              ...(existing.status === GoalStatus.NOT_STARTED &&
              completedCount > 0
                ? { status: GoalStatus.IN_PROGRESS }
                : {}),
            },
          });
        }
      }

      return created;
    });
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

    if (actor.role === UserRole.STUDENT) {
      if (
        dto.title !== undefined ||
        dto.description !== undefined ||
        dto.dueAt !== undefined ||
        dto.sortOrder !== undefined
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

    return this.prisma.$transaction(async (tx) => {
      const existingMilestone = await tx.goalMilestone.findFirst({
        where: { id: milestoneId, goalId, archivedAt: null },
      });
      if (!existingMilestone) {
        throw new NotFoundException(`Milestone "${milestoneId}" not found.`);
      }

      if (
        existingGoal.status === GoalStatus.COMPLETED &&
        dto.isCompleted !== undefined &&
        dto.isCompleted !== existingMilestone.isCompleted
      ) {
        throw new ConflictException(
          'Milestones cannot be toggled on an already approved goal.',
        );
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

      const updated = await tx.goalMilestone.update({
        where: { id: milestoneId },
        data: {
          ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
          ...(dto.description !== undefined
            ? { description: dto.description.trim() || null }
            : {}),
          ...(dto.dueAt !== undefined ? { dueAt: new Date(dto.dueAt) } : {}),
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
        },
        include: MILESTONE_INCLUDE,
      });

      // Recompute draft milestone progress percent on goal (never auto-approves goal)
      if (existingGoal.status !== GoalStatus.COMPLETED) {
        const allActive = await tx.goalMilestone.findMany({
          where: { goalId, archivedAt: null },
          select: { isCompleted: true },
        });
        if (allActive.length > 0) {
          const completedCount = allActive.filter((m) => m.isCompleted).length;
          const draftPercent = Math.round(
            (completedCount / allActive.length) * 100,
          );
          await tx.goal.update({
            where: { id: goalId },
            data: {
              progressPercent: draftPercent,
              ...(existingGoal.status === GoalStatus.NOT_STARTED &&
              completedCount > 0
                ? { status: GoalStatus.IN_PROGRESS }
                : {}),
            },
          });
        }
      }

      return updated;
    });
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

    const existing = await this.prisma.goalMilestone.findFirst({
      where: { id: milestoneId, goalId, archivedAt: null },
    });
    if (!existing) {
      throw new NotFoundException(`Milestone "${milestoneId}" not found.`);
    }

    return this.prisma.goalMilestone.update({
      where: { id: milestoneId },
      data: { archivedAt: new Date() },
    });
  }
}
