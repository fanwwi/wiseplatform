import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  AdmissionCycleStatus,
  ApplicationStatus,
  AssignmentStatus,
  CuratorAssignmentRole,
  CuratorStatus,
  GoalStatus,
  LessonProgressStatus,
  MeetingStatus,
  MilestoneStatus,
  Prisma,
  StudentStatus,
  UserRole,
} from '@prisma/client';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { OwnershipService } from '../../common/services/ownership.service';
import {
  isAssignmentOverdue,
  resolveAssignmentOwnerRole,
} from '../../common/utils/overdue.util';
import { WisePdfBuilder } from '../../common/utils/pdf-builder.util';
import { PrismaService } from '../../prisma/prisma.service';
import { PresenceService } from '../presence/presence.service';
import {
  ModuleAccessRuleSource,
  buildStudentMembershipContext,
  evaluateModuleAccessForStudent,
} from '../learning/learning-access.util';
import { StatisticsQueryDto } from './dto/statistics.dto';

function parseDateWindow(query: StatisticsQueryDto) {
  const fromDate = query.from ? new Date(query.from) : null;
  const toDate = query.to ? new Date(query.to) : null;
  if (fromDate && Number.isNaN(fromDate.getTime())) {
    throw new BadRequestException('Invalid "from" date.');
  }
  if (toDate && Number.isNaN(toDate.getTime())) {
    throw new BadRequestException('Invalid "to" date.');
  }
  if (fromDate && toDate && toDate < fromDate) {
    throw new BadRequestException('"to" date must be after "from" date.');
  }
  const createdRange: Prisma.DateTimeFilter | undefined =
    fromDate || toDate
      ? {
          ...(fromDate ? { gte: fromDate } : {}),
          ...(toDate ? { lte: toDate } : {}),
        }
      : undefined;

  return { fromDate, toDate, createdRange };
}

function mapStatusCounts<T extends string>(
  rows: Array<{ status: T; _count: { _all: number } }>,
): Record<string, number> {
  const result: Record<string, number> = {};
  for (const r of rows) {
    result[r.status] = r._count._all;
  }
  return result;
}

@Injectable()
export class StatisticsService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly presenceService?: PresenceService,
    @Optional() private readonly ownershipService?: OwnershipService,
  ) {}

  async getStatistics(actor: AuthenticatedUser, query: StatisticsQueryDto) {
    if (query.studentId && query.curatorId) {
      throw new BadRequestException(
        'Provide either studentId or curatorId, not both.',
      );
    }

    const window = parseDateWindow(query);
    const periodLabel =
      window.fromDate || window.toDate
        ? `${window.fromDate ? window.fromDate.toISOString().slice(0, 10) : '...'} to ${window.toDate ? window.toDate.toISOString().slice(0, 10) : '...'}`
        : 'All recorded activity';

    if (actor.role === UserRole.STUDENT) {
      if (!actor.studentProfileId) {
        throw new ForbiddenException('Student profile is not linked.');
      }
      if (
        query.curatorId ||
        (query.studentId && query.studentId !== actor.studentProfileId)
      ) {
        throw new ForbiddenException(
          'Students can only access their own statistics.',
        );
      }
      const data = await this.buildStudentStats(
        actor.studentProfileId,
        window.createdRange,
      );
      return {
        role: UserRole.STUDENT,
        scope: 'STUDENT' as const,
        subjectId: actor.studentProfileId,
        subjectName: data.profile?.fullName || actor.fullName,
        generatedAt: new Date().toISOString(),
        periodLabel,
        student: data,
      };
    }

    if (actor.role === UserRole.CURATOR) {
      if (!actor.curatorProfileId) {
        throw new ForbiddenException('Curator profile is not linked.');
      }
      if (query.curatorId && query.curatorId !== actor.curatorProfileId) {
        throw new ForbiddenException(
          'Curators can only view their own workload statistics.',
        );
      }
      if (query.studentId) {
        if (this.ownershipService) {
          await this.ownershipService.assertCanReadStudent(actor, query.studentId);
        } else {
          const link = await this.prisma.curatorStudentAssignment?.findFirst?.({
            where: {
              curatorId: actor.curatorProfileId,
              studentId: query.studentId,
              isActive: true,
            },
            select: { id: true },
          });
          if (!link) {
            throw new ForbiddenException(
              'You are not authorized to view statistics for this student.',
            );
          }
        }
        const data = await this.buildStudentStats(
          query.studentId,
          window.createdRange,
        );
        return {
          role: UserRole.CURATOR,
          scope: 'STUDENT' as const,
          subjectId: query.studentId,
          subjectName: data.profile?.fullName || 'Student',
          generatedAt: new Date().toISOString(),
          periodLabel,
          student: data,
        };
      }

      const data = await this.buildCuratorStats(
        actor.curatorProfileId,
        window.createdRange,
      );
      return {
        role: UserRole.CURATOR,
        scope: 'CURATOR' as const,
        subjectId: actor.curatorProfileId,
        subjectName: data.profile?.fullName || actor.fullName,
        generatedAt: new Date().toISOString(),
        periodLabel,
        curator: data,
      };
    }

    if (actor.role === UserRole.MENTOR) {
      if (!actor.mentorProfileId) {
        throw new ForbiddenException('Mentor profile is not linked.');
      }
      if (query.curatorId || (query.mentorId && query.mentorId !== actor.mentorProfileId)) {
        throw new ForbiddenException(
          'Mentors can only view their own workload statistics.',
        );
      }
      if (query.studentId) {
        if (this.ownershipService) {
          await this.ownershipService.assertCanReadStudent(actor, query.studentId);
        } else {
          const link = await this.prisma.mentorStudentAssignment?.findFirst?.({
            where: {
              mentorId: actor.mentorProfileId,
              studentId: query.studentId,
              isActive: true,
            },
            select: { id: true },
          });
          if (!link) {
            throw new ForbiddenException(
              'You are not authorized to view statistics for this student.',
            );
          }
        }
        const data = await this.buildStudentStats(
          query.studentId,
          window.createdRange,
        );
        return {
          role: UserRole.MENTOR,
          scope: 'STUDENT' as const,
          subjectId: query.studentId,
          subjectName: data.profile?.fullName || 'Student',
          generatedAt: new Date().toISOString(),
          periodLabel,
          student: data,
        };
      }

      const data = await this.buildMentorStats(
        actor.mentorProfileId,
        window.createdRange,
      );
      return {
        role: UserRole.MENTOR,
        scope: 'MENTOR' as const,
        subjectId: actor.mentorProfileId,
        subjectName: data.profile?.fullName || actor.fullName,
        generatedAt: new Date().toISOString(),
        periodLabel,
        mentor: data,
        curator: data,
      };
    }

    // ADMIN
    if (query.studentId) {
      if (this.prisma.studentProfile?.findUnique) {
        const exists = await this.prisma.studentProfile.findUnique({
          where: { id: query.studentId },
          select: { id: true },
        });
        if (!exists) {
          throw new NotFoundException(`Student "${query.studentId}" not found.`);
        }
      }
      const data = await this.buildStudentStats(
        query.studentId,
        window.createdRange,
      );
      return {
        role: UserRole.ADMIN,
        scope: 'STUDENT' as const,
        subjectId: query.studentId,
        subjectName: data.profile?.fullName || 'Student',
        generatedAt: new Date().toISOString(),
        periodLabel,
        student: data,
      };
    }

    if (query.curatorId) {
      if (this.prisma.curatorProfile?.findUnique) {
        const exists = await this.prisma.curatorProfile.findUnique({
          where: { id: query.curatorId },
          select: { id: true },
        });
        if (!exists) {
          throw new NotFoundException(`Curator "${query.curatorId}" not found.`);
        }
      }
      const data = await this.buildCuratorStats(
        query.curatorId,
        window.createdRange,
      );
      return {
        role: UserRole.ADMIN,
        scope: 'CURATOR' as const,
        subjectId: query.curatorId,
        subjectName: data.profile?.fullName || 'Curator',
        generatedAt: new Date().toISOString(),
        periodLabel,
        curator: data,
      };
    }

    if (query.mentorId) {
      if (this.prisma.mentorProfile?.findUnique) {
        const exists = await this.prisma.mentorProfile.findUnique({
          where: { id: query.mentorId },
          select: { id: true },
        });
        if (!exists) {
          throw new NotFoundException(`Mentor "${query.mentorId}" not found.`);
        }
      }
      const data = await this.buildMentorStats(
        query.mentorId,
        window.createdRange,
      );
      return {
        role: UserRole.ADMIN,
        scope: 'MENTOR' as const,
        subjectId: query.mentorId,
        subjectName: data.profile?.fullName || 'Mentor',
        generatedAt: new Date().toISOString(),
        periodLabel,
        mentor: data,
        curator: data,
      };
    }

    const data = await this.buildAdminStats(
      window.createdRange,
      query.admissionCycleId,
    );
    return {
      role: UserRole.ADMIN,
      scope: 'PLATFORM' as const,
      subjectName: 'Platform Overview',
      generatedAt: new Date().toISOString(),
      periodLabel,
      admin: data,
    };
  }

  private async getAccessibleLearningModuleIds(
    studentId: string,
  ): Promise<string[] | null> {
    if (
      !this.prisma.learningModule?.findMany ||
      !this.prisma.studentGroupMembership?.findMany
    ) {
      return null;
    }
    const [modules, memberships] = await Promise.all([
      this.prisma.learningModule.findMany({
        where: { archivedAt: null, isActive: true },
        select: {
          id: true,
          accessMode: true,
          groupAccess: {
            select: {
              groupId: true,
              group: { select: { id: true, parentGroupId: true, archivedAt: true } },
            },
          },
          studentAccess: { select: { studentId: true, accessType: true } },
        },
      }),
      this.prisma.studentGroupMembership.findMany({
        where: { studentId, leftAt: null, group: { archivedAt: null } },
        select: {
          groupId: true,
          leftAt: true,
          group: {
            select: {
              archivedAt: true,
              parentGroupId: true,
              parentGroup: { select: { archivedAt: true } },
            },
          },
        },
      }),
    ]);

    const ctx = buildStudentMembershipContext(studentId, memberships);
    return modules
      .filter(
        (m) =>
          evaluateModuleAccessForStudent(
            ctx,
            m as unknown as ModuleAccessRuleSource,
          ).hasAccess,
      )
      .map((m) => m.id);
  }

  private async buildStudentStats(
    studentId: string,
    createdRange?: Prisma.DateTimeFilter,
  ) {
    const now = new Date();
    const dateFilter = createdRange ? { createdAt: createdRange } : {};
    const meetingDateFilter = createdRange ? { scheduledStartAt: createdRange } : {};
    const accessibleModuleIds = await this.getAccessibleLearningModuleIds(studentId);
    const accessibleModuleWhere =
      accessibleModuleIds !== null
        ? { id: { in: accessibleModuleIds }, archivedAt: null, isActive: true }
        : { archivedAt: null, isActive: true };

    const [
      assignmentGroups,
      overdueAssignments,
      goals,
      milestoneGroups,
      meetingGroups,
      upcomingMeetings,
      totalDeadlines,
      completedDeadlines,
      overdueDeadlines,
      applicationGroups,
      completedLessons,
      activeLessonsCount,
      passedQuizzes,
      studentProfile,
      testScores,
      quizAgg,
      detailedAssignments,
    ] = await Promise.all([
      this.prisma.studentAssignment.groupBy({
        by: ['status'],
        where: { studentId, archivedAt: null, ...dateFilter },
        _count: { _all: true },
      }),
      this.prisma.studentAssignment.count({
        where: {
          studentId,
          archivedAt: null,
          ...dateFilter,
          currentDeadlineAt: { lt: now },
          status: {
            in: [
              AssignmentStatus.ASSIGNED,
              AssignmentStatus.IN_PROGRESS,
              AssignmentStatus.REVISION_REQUIRED,
              AssignmentStatus.OVERDUE,
            ],
          },
        },
      }),
      this.prisma.goal.findMany({
        where: { studentId, archivedAt: null, ...dateFilter },
        select: { status: true, progressPercent: true },
      }),
      this.prisma.goalMilestone.groupBy({
        by: ['status'],
        where: {
          archivedAt: null,
          goal: { studentId, archivedAt: null, ...dateFilter },
        },
        _count: { _all: true },
      }),
      this.prisma.meeting.groupBy({
        by: ['status'],
        where: { studentId, archivedAt: null, ...meetingDateFilter },
        _count: { _all: true },
      }),
      this.prisma.meeting.count({
        where: {
          studentId,
          archivedAt: null,
          status: { in: [MeetingStatus.SCHEDULED, MeetingStatus.RESCHEDULED] },
          scheduledStartAt: { gte: now },
        },
      }),
      this.prisma.deadline.count({
        where: { studentId, archivedAt: null, ...dateFilter },
      }),
      this.prisma.deadline.count({
        where: { studentId, archivedAt: null, isCompleted: true, ...dateFilter },
      }),
      this.prisma.deadline.count({
        where: {
          studentId,
          archivedAt: null,
          isCompleted: false,
          currentDueAt: { lt: now },
          ...dateFilter,
        },
      }),
      this.prisma.universityApplication.groupBy({
        by: ['status'],
        where: { studentId, archivedAt: null, ...dateFilter },
        _count: { _all: true },
      }),
      this.prisma.videoLessonProgress.count({
        where: {
          studentId,
          status: LessonProgressStatus.COMPLETED,
          ...(accessibleModuleIds !== null
            ? {
                lesson: {
                  archivedAt: null,
                  isActive: true,
                  stage: { archivedAt: null, module: accessibleModuleWhere },
                },
              }
            : {}),
        },
      }),
      this.prisma.videoLesson.count({
        where: {
          archivedAt: null,
          isActive: true,
          stage: { archivedAt: null, module: accessibleModuleWhere },
        },
      }),
      this.prisma.videoLessonProgress.count({
        where: {
          studentId,
          passedQuizAt: { not: null },
          ...(accessibleModuleIds !== null
            ? {
                lesson: {
                  archivedAt: null,
                  isActive: true,
                  stage: { archivedAt: null, module: accessibleModuleWhere },
                },
              }
            : {}),
        },
      }),
      this.prisma.studentProfile?.findUnique
        ? this.prisma.studentProfile.findUnique({
            where: { id: studentId },
            select: {
              id: true,
              status: true,
              targetCountry: true,
              major: true,
              citizenships: true,
              programStartDate: true,
              programEndDate: true,
              cachedProgressPercent: true,
              user: { select: { fullName: true, email: true, lastSeenAt: true } },
              admissionCycle: { select: { id: true, name: true, status: true } },
              academicProfile: { select: { gpa: true, gradingScale: true } },
              curatorAssignments: {
                where: { isActive: true, assignmentRole: CuratorAssignmentRole.PRIMARY },
                take: 1,
                select: {
                  curator: {
                    select: {
                      id: true,
                      user: { select: { fullName: true, email: true } },
                    },
                  },
                },
              },
              mentorAssignments: {
                where: { isActive: true },
                take: 1,
                select: {
                  mentor: {
                    select: {
                      id: true,
                      user: { select: { fullName: true, email: true } },
                    },
                  },
                },
              },
            },
          })
        : Promise.resolve(null),
      this.prisma.testScore?.findMany
        ? this.prisma.testScore.findMany({
            where: { studentId, archivedAt: null },
            orderBy: { testDate: 'desc' },
            take: 10,
            select: {
              id: true,
              testType: true,
              name: true,
              score: true,
              maxScore: true,
              testDate: true,
              isVerified: true,
            },
          })
        : Promise.resolve([]),
      this.prisma.quizAttempt?.aggregate
        ? this.prisma.quizAttempt.aggregate({
            where: { studentId },
            _avg: { scorePercent: true },
            _count: { _all: true },
          })
        : Promise.resolve({ _avg: { scorePercent: null }, _count: { _all: 0 } }),
      this.prisma.studentAssignment?.findMany
        ? this.prisma.studentAssignment.findMany({
            where: { studentId, archivedAt: null, ...dateFilter },
            orderBy: [{ currentDeadlineAt: 'asc' }, { createdAt: 'desc' }],
            select: {
              id: true,
              title: true,
              status: true,
              creatorRole: true,
              curatorId: true,
              mentorId: true,
              assignedById: true,
              responsibleReviewerId: true,
              currentDeadlineAt: true,
              actualSubmittedAt: true,
              revisionCount: true,
              missedDeadlineCount: true,
              rejectedAt: true,
              rejectionReason: true,
              createdAt: true,
              assignedBy: { select: { id: true, fullName: true, role: true } },
              responsibleReviewer: { select: { id: true, fullName: true, role: true } },
              rejectedBy: { select: { id: true, fullName: true, role: true } },
              submissions: {
                select: { id: true, attemptNumber: true, submittedAt: true, isLate: true, daysLate: true },
                orderBy: { attemptNumber: 'desc' },
              },
              reviews: {
                select: {
                  id: true,
                  decision: true,
                  feedback: true,
                  rejectionReason: true,
                  isAdminOverride: true,
                  reviewedAt: true,
                  reviewer: { select: { id: true, fullName: true, role: true } },
                },
                orderBy: { reviewedAt: 'desc' },
              },
            },
          })
        : Promise.resolve([]),
    ]);

    const aMap = mapStatusCounts(assignmentGroups);
    const totalAssigned = Object.values(aMap).reduce((s, v) => s + v, 0);
    const approvedTasks = aMap[AssignmentStatus.APPROVED] ?? 0;
    const notAcceptedTasks = aMap[AssignmentStatus.NOT_ACCEPTED] ?? 0;
    const requiresRevisionTasks = aMap[AssignmentStatus.REVISION_REQUIRED] ?? 0;
    const awaitingReviewTasks =
      (aMap[AssignmentStatus.REQUIRES_CHECK] ?? 0) +
      (aMap[AssignmentStatus.SUBMITTED] ?? 0) +
      (aMap[AssignmentStatus.UNDER_REVIEW] ?? 0);
    const pendingTasks =
      (aMap[AssignmentStatus.ASSIGNED] ?? 0) +
      (aMap[AssignmentStatus.IN_PROGRESS] ?? 0);
    const completedTasks = approvedTasks + awaitingReviewTasks;

    const makeRoleBucket = () => ({
      total: 0,
      pending: 0,
      underReview: 0,
      revisionRequired: 0,
      accepted: 0,
      notAccepted: 0,
      overdue: 0,
      missedDeadlines: 0,
    });
    const byRole = {
      curator: makeRoleBucket(),
      mentor: makeRoleBucket(),
      admin: makeRoleBucket(),
    };

    let totalMissedDeadlines = 0;
    const assignmentDetails = (detailedAssignments || []).map((a: any) => {
      const ownerRole = resolveAssignmentOwnerRole(a);
      const overdueNow = isAssignmentOverdue(
        a.status,
        a.currentDeadlineAt,
        now,
        a.actualSubmittedAt,
      );
      const latestSub = a.submissions?.[0] ?? null;
      const firstSub =
        Array.isArray(a.submissions) && a.submissions.length > 0
          ? a.submissions[a.submissions.length - 1]
          : null;
      const latestRev = a.reviews?.[0] ?? null;
      const missed = Math.max(
        Number(a.missedDeadlineCount ?? 0),
        overdueNow || firstSub?.isLate ? 1 : 0,
      );
      totalMissedDeadlines += missed;

      const bucket =
        ownerRole === UserRole.CURATOR
          ? byRole.curator
          : ownerRole === UserRole.MENTOR
            ? byRole.mentor
            : byRole.admin;

      bucket.total += 1;
      if (overdueNow) bucket.overdue += 1;
      bucket.missedDeadlines += missed;
      if (a.status === AssignmentStatus.APPROVED) bucket.accepted += 1;
      else if (a.status === AssignmentStatus.NOT_ACCEPTED) bucket.notAccepted += 1;
      else if (a.status === AssignmentStatus.REVISION_REQUIRED) bucket.revisionRequired += 1;
      else if (
        a.status === AssignmentStatus.REQUIRES_CHECK ||
        a.status === AssignmentStatus.SUBMITTED ||
        a.status === AssignmentStatus.UNDER_REVIEW
      ) {
        bucket.underReview += 1;
      } else {
        bucket.pending += 1;
      }

      return {
        id: a.id,
        title: a.title,
        status: a.status,
        isOverdue: overdueNow,
        creatorName: a.assignedBy?.fullName ?? 'Staff',
        creatorRole: ownerRole,
        responsibleReviewerName:
          a.responsibleReviewer?.fullName ?? a.assignedBy?.fullName ?? 'Staff',
        responsibleReviewerRole:
          a.responsibleReviewer?.role ?? a.assignedBy?.role ?? ownerRole,
        createdAt: a.createdAt,
        deadlineAt: a.currentDeadlineAt,
        submissionCount: a.submissions?.length ?? 0,
        latestSubmissionAt: latestSub?.submittedAt ?? a.actualSubmittedAt ?? null,
        latestSubmissionLate: Boolean(latestSub?.isLate),
        reviewCount: a.reviews?.length ?? 0,
        latestReviewAt: latestRev?.reviewedAt ?? null,
        latestReviewDecision: latestRev?.decision ?? null,
        latestReviewerName: latestRev?.reviewer?.fullName ?? null,
        latestReviewerRole: latestRev?.reviewer?.role ?? null,
        latestFeedback: latestRev?.feedback ?? null,
        rejectionReason: a.rejectionReason ?? latestRev?.rejectionReason ?? null,
        rejectedAt: a.rejectedAt ?? null,
        revisionCount: Number(a.revisionCount ?? 0),
        missedDeadlineCount: missed,
      };
    });

    if (assignmentDetails.length === 0 && overdueAssignments > 0) {
      totalMissedDeadlines = overdueAssignments;
    }

    const mMap = mapStatusCounts(milestoneGroups);
    const totalMilestones = Object.values(mMap).reduce((s, v) => s + v, 0);
    const completedMilestones = mMap[MilestoneStatus.APPROVED] ?? 0;
    const averageGoalProgress =
      goals.length > 0
        ? Math.round(
            goals.reduce((s, g) => s + (g.progressPercent ?? 0), 0) /
              goals.length,
          )
        : 0;

    const mtMap = mapStatusCounts(meetingGroups);
    const appMap = mapStatusCounts(applicationGroups);
    const totalApplications = Object.values(appMap).reduce((s, v) => s + v, 0);

    const primaryCurator = studentProfile?.curatorAssignments?.[0]?.curator ?? null;
    const assignedMentor = studentProfile?.mentorAssignments?.[0]?.mentor ?? null;

    return {
      profile: studentProfile
        ? {
            id: studentProfile.id,
            fullName: studentProfile.user?.fullName ?? '',
            email: studentProfile.user?.email ?? '',
            status: studentProfile.status,
            targetCountry: studentProfile.targetCountry ?? null,
            major: studentProfile.major ?? null,
            citizenships: studentProfile.citizenships ?? [],
            admissionCycleName: studentProfile.admissionCycle?.name ?? null,
            programStartDate: studentProfile.programStartDate ?? null,
            programEndDate: studentProfile.programEndDate ?? null,
            primaryCuratorName: primaryCurator?.user?.fullName ?? null,
            primaryCuratorEmail: primaryCurator?.user?.email ?? null,
            assignedMentorName: assignedMentor?.user?.fullName ?? null,
            assignedMentorEmail: assignedMentor?.user?.email ?? null,
            gpa: studentProfile.academicProfile?.gpa ?? null,
            gradingScale: studentProfile.academicProfile?.gradingScale ?? null,
          }
        : null,
      assignments: {
        totalAssigned,
        completed: completedTasks,
        approved: approvedTasks,
        notAccepted: notAcceptedTasks,
        pending: pendingTasks,
        awaitingReview: awaitingReviewTasks,
        requiresRevision: requiresRevisionTasks,
        overdue: overdueAssignments,
        missedDeadlines: totalMissedDeadlines,
        repeatedMissedDeadlines:
          totalMissedDeadlines >= 2 || overdueAssignments >= 2,
        completionRatePercent:
          totalAssigned > 0 ? Math.round((approvedTasks / totalAssigned) * 100) : 0,
        byRole,
      },
      assignmentDetails,
      goalsAndMilestones: {
        totalGoals: goals.length,
        completedGoals: goals.filter((g) => g.status === GoalStatus.COMPLETED)
          .length,
        inProgressGoals: goals.filter(
          (g) => g.status === GoalStatus.IN_PROGRESS,
        ).length,
        averageGoalProgressPercent: averageGoalProgress,
        totalMilestones,
        completedMilestones,
      },
      meetings: {
        total: Object.values(mtMap).reduce((s, v) => s + v, 0),
        completed: mtMap[MeetingStatus.COMPLETED] ?? 0,
        upcoming: upcomingMeetings,
        cancelled: mtMap[MeetingStatus.CANCELLED] ?? 0,
      },
      deadlines: {
        total: totalDeadlines,
        completed: completedDeadlines,
        upcoming: Math.max(0, totalDeadlines - completedDeadlines - overdueDeadlines),
        overdue: overdueDeadlines,
      },
      applications: {
        total: totalApplications,
        submitted:
          (appMap[ApplicationStatus.SUBMITTED] ?? 0) +
          (appMap[ApplicationStatus.ACCEPTED] ?? 0) +
          (appMap[ApplicationStatus.WAITLISTED] ?? 0) +
          (appMap[ApplicationStatus.REJECTED] ?? 0),
        accepted: appMap[ApplicationStatus.ACCEPTED] ?? 0,
        inProgress:
          (appMap[ApplicationStatus.RESEARCHING] ?? 0) +
          (appMap[ApplicationStatus.SHORTLISTED] ?? 0) +
          (appMap[ApplicationStatus.APPLYING] ?? 0),
      },
      learning: {
        completedLessons,
        totalLessons: activeLessonsCount,
        passedQuizzes,
        quizAttempts: quizAgg?._count?._all ?? 0,
        averageQuizScorePercent:
          quizAgg?._avg?.scorePercent != null
            ? Math.round(quizAgg._avg.scorePercent)
            : null,
      },
      testScores: (testScores || []).map((t) => ({
        id: t.id,
        testType: t.testType,
        name: t.name,
        score: t.score,
        maxScore: t.maxScore,
        testDate: t.testDate,
        isVerified: t.isVerified,
      })),
    };
  }

  private async buildCuratorStats(
    curatorId: string,
    createdRange?: Prisma.DateTimeFilter,
  ) {
    const now = new Date();
    const inactivityDays = Number(process.env.INACTIVITY_REMINDER_DAYS || 3);
    const inactivityCutoff = new Date(
      now.getTime() - inactivityDays * 86_400_000,
    );
    const dateFilter = createdRange ? { createdAt: createdRange } : {};
    const meetingDateFilter = createdRange ? { scheduledStartAt: createdRange } : {};

    const [assignedLinks, curatorProfile] = await Promise.all([
      this.prisma.curatorStudentAssignment.findMany({
        where: {
          curatorId,
          isActive: true,
          student: { archivedAt: null, status: StudentStatus.ACTIVE },
        },
        include: {
          student: {
            include: {
              user: {
                select: {
                  id: true,
                  fullName: true,
                  email: true,
                  lastSeenAt: true,
                },
              },
            },
          },
        },
      }),
      this.prisma.curatorProfile?.findUnique
        ? this.prisma.curatorProfile.findUnique({
            where: { id: curatorId },
            select: {
              id: true,
              status: true,
              capacity: true,
              specialization: true,
              region: true,
              user: {
                select: {
                  id: true,
                  fullName: true,
                  email: true,
                  lastSeenAt: true,
                },
              },
            },
          })
        : Promise.resolve(null),
    ]);

    const studentIds = assignedLinks.map((a) => a.studentId);
    const presenceMap =
      this.presenceService && assignedLinks.length > 0
        ? await this.presenceService.computePresenceMap(
            assignedLinks.map((a) => ({
              id: a.student.user.id,
              lastSeenAt: a.student.user.lastSeenAt,
            })),
          )
        : new Map();

    const onlineStudents = assignedLinks.filter(
      (a) => presenceMap.get(a.student.user.id)?.isOnline,
    ).length;

    const inactiveStudents = assignedLinks.filter((a) => {
      const ref = a.student.lastCuratorActivityAt ?? a.assignedAt;
      return ref < inactivityCutoff;
    }).length;
    const activeStudents = Math.max(0, assignedLinks.length - inactiveStudents);

    const curatorOwnerFilter: Prisma.StudentAssignmentWhereInput =
      curatorProfile?.user?.id
        ? {
            OR: [
              { curatorId },
              { responsibleReviewerId: curatorProfile.user.id },
              {
                creatorRole: UserRole.CURATOR,
                assignedById: curatorProfile.user.id,
              },
            ],
          }
        : { curatorId };

    const [
      assignmentStatusGroups,
      overdueAssignmentsCount,
      meetingGroups,
      upcomingMeetings,
      studentAssignmentRows,
      goalProgressRows,
      overdueByStudentRows,
    ] = await Promise.all([
      studentIds.length > 0
        ? this.prisma.studentAssignment.groupBy({
            by: ['status'],
            where: {
              studentId: { in: studentIds },
              archivedAt: null,
              ...curatorOwnerFilter,
              ...dateFilter,
            },
            _count: { _all: true },
          })
        : Promise.resolve([]),
      studentIds.length > 0
        ? this.prisma.studentAssignment.count({
            where: {
              studentId: { in: studentIds },
              archivedAt: null,
              ...curatorOwnerFilter,
              ...dateFilter,
              currentDeadlineAt: { lt: now },
              status: {
                in: [
                  AssignmentStatus.ASSIGNED,
                  AssignmentStatus.IN_PROGRESS,
                  AssignmentStatus.REVISION_REQUIRED,
                  AssignmentStatus.OVERDUE,
                ],
              },
            },
          })
        : Promise.resolve(0),
      this.prisma.meeting.groupBy({
        by: ['status'],
        where: { curatorId, archivedAt: null, ...meetingDateFilter },
        _count: { _all: true },
      }),
      this.prisma.meeting.count({
        where: {
          curatorId,
          archivedAt: null,
          status: { in: [MeetingStatus.SCHEDULED, MeetingStatus.RESCHEDULED] },
          scheduledStartAt: { gte: now },
        },
      }),
      studentIds.length > 0
        ? this.prisma.studentAssignment.groupBy({
            by: ['studentId', 'status'],
            where: {
              studentId: { in: studentIds },
              archivedAt: null,
              ...curatorOwnerFilter,
              ...dateFilter,
            },
            _count: { _all: true },
          })
        : Promise.resolve([]),
      studentIds.length > 0
        ? this.prisma.goal.groupBy({
            by: ['studentId'],
            where: { studentId: { in: studentIds }, archivedAt: null },
            _avg: { progressPercent: true },
            _count: { _all: true },
          })
        : Promise.resolve([]),
      studentIds.length > 0
        ? this.prisma.studentAssignment.groupBy({
            by: ['studentId'],
            where: {
              studentId: { in: studentIds },
              archivedAt: null,
              ...curatorOwnerFilter,
              currentDeadlineAt: { lt: now },
              status: {
                in: [
                  AssignmentStatus.ASSIGNED,
                  AssignmentStatus.IN_PROGRESS,
                  AssignmentStatus.REVISION_REQUIRED,
                  AssignmentStatus.OVERDUE,
                ],
              },
            },
            _count: { _all: true },
          })
        : Promise.resolve([]),
    ]);

    const aMap = mapStatusCounts(assignmentStatusGroups);
    const mtMap = mapStatusCounts(meetingGroups);

    const perStudentCounts = new Map<
      string,
      { total: number; approved: number; awaiting: number }
    >();
    for (const row of studentAssignmentRows as Array<{
      studentId: string;
      status: AssignmentStatus;
      _count: { _all: number };
    }>) {
      const entry = perStudentCounts.get(row.studentId) ?? {
        total: 0,
        approved: 0,
        awaiting: 0,
      };
      const c = row._count._all;
      entry.total += c;
      if (row.status === AssignmentStatus.APPROVED) entry.approved += c;
      if (
        row.status === AssignmentStatus.REQUIRES_CHECK ||
        row.status === AssignmentStatus.SUBMITTED ||
        row.status === AssignmentStatus.UNDER_REVIEW
      ) {
        entry.awaiting += c;
      }
      perStudentCounts.set(row.studentId, entry);
    }

    const goalAvgByStudent = new Map(
      goalProgressRows.map((r) => [
        r.studentId,
        {
          avgProgress: Math.round(r._avg.progressPercent ?? 0),
          goalsCount: r._count._all,
        },
      ]),
    );
    const overdueByStudent = new Map(
      overdueByStudentRows.map((r) => [r.studentId, r._count._all]),
    );

    const studentProgressSummaries = assignedLinks.map((a) => {
      const counts = perStudentCounts.get(a.studentId) ?? {
        total: 0,
        approved: 0,
        awaiting: 0,
      };
      const goalInfo = goalAvgByStudent.get(a.studentId) ?? {
        avgProgress: 0,
        goalsCount: 0,
      };
      const pres = presenceMap.get(a.student.user.id);
      return {
        studentId: a.studentId,
        fullName: a.student.user.fullName,
        email: a.student.user.email,
        assignmentRole: a.assignmentRole,
        tasksTotal: counts.total,
        tasksApproved: counts.approved,
        tasksAwaitingReview: counts.awaiting,
        overdueTasks: overdueByStudent.get(a.studentId) ?? 0,
        goalProgressPercent: goalInfo.avgProgress,
        goalsCount: goalInfo.goalsCount,
        onlineStatus: pres?.status ?? 'OFFLINE',
        lastCuratorActivityAt: a.student.lastCuratorActivityAt,
      };
    });

    const curatorPresence =
      this.presenceService && curatorProfile?.user
        ? (
            await this.presenceService.computePresenceMap([
              {
                id: curatorProfile.user.id,
                lastSeenAt: curatorProfile.user.lastSeenAt,
              },
            ])
          ).get(curatorProfile.user.id)
        : null;

    return {
      profile: curatorProfile
        ? {
            id: curatorProfile.id,
            fullName: curatorProfile.user?.fullName ?? '',
            email: curatorProfile.user?.email ?? '',
            status: curatorProfile.status,
            capacity: curatorProfile.capacity,
            specialization: curatorProfile.specialization ?? null,
            region: curatorProfile.region ?? null,
            onlineStatus: curatorPresence?.status ?? 'OFFLINE',
          }
        : null,
      students: {
        totalAssigned: assignedLinks.length,
        activeStudents,
        inactiveStudents,
        onlineStudents,
      },
      assignments: {
        tasksAssigned: Object.values(aMap).reduce((s, v) => s + v, 0),
        requiresCheck: aMap[AssignmentStatus.REQUIRES_CHECK] ?? 0,
        awaitingReview:
          (aMap[AssignmentStatus.REQUIRES_CHECK] ?? 0) +
          (aMap[AssignmentStatus.SUBMITTED] ?? 0) +
          (aMap[AssignmentStatus.UNDER_REVIEW] ?? 0),
        approved: aMap[AssignmentStatus.APPROVED] ?? 0,
        notAccepted: aMap[AssignmentStatus.NOT_ACCEPTED] ?? 0,
        requiresRevision: aMap[AssignmentStatus.REVISION_REQUIRED] ?? 0,
        overdue: overdueAssignmentsCount,
      },
      meetings: {
        total: Object.values(mtMap).reduce((s, v) => s + v, 0),
        upcoming: upcomingMeetings,
        completed: mtMap[MeetingStatus.COMPLETED] ?? 0,
        cancelled: mtMap[MeetingStatus.CANCELLED] ?? 0,
      },
      studentProgressSummaries,
    };
  }

  private async buildMentorStats(
    mentorId: string,
    createdRange?: Prisma.DateTimeFilter,
  ) {
    const now = new Date();
    const inactivityDays = Number(process.env.INACTIVITY_REMINDER_DAYS || 3);
    const inactivityCutoff = new Date(
      now.getTime() - inactivityDays * 86_400_000,
    );
    const dateFilter = createdRange ? { createdAt: createdRange } : {};
    const meetingDateFilter = createdRange
      ? { scheduledStartAt: createdRange }
      : {};

    const [assignedLinks, mentorProfile] = await Promise.all([
      this.prisma.mentorStudentAssignment.findMany({
        where: {
          mentorId,
          isActive: true,
          student: { archivedAt: null, status: StudentStatus.ACTIVE },
        },
        include: {
          student: {
            include: {
              user: {
                select: {
                  id: true,
                  fullName: true,
                  email: true,
                  lastSeenAt: true,
                },
              },
            },
          },
        },
      }),
      this.prisma.mentorProfile?.findUnique
        ? this.prisma.mentorProfile.findUnique({
            where: { id: mentorId },
            select: {
              id: true,
              status: true,
              capacity: true,
              specialization: true,
              region: true,
              user: {
                select: {
                  id: true,
                  fullName: true,
                  email: true,
                  lastSeenAt: true,
                },
              },
            },
          })
        : Promise.resolve(null),
    ]);

    const studentIds = assignedLinks.map((a) => a.studentId);
    const presenceMap =
      this.presenceService && assignedLinks.length > 0
        ? await this.presenceService.computePresenceMap(
            assignedLinks.map((a) => ({
              id: a.student.user.id,
              lastSeenAt: a.student.user.lastSeenAt,
            })),
          )
        : new Map();

    const onlineStudents = assignedLinks.filter(
      (a) => presenceMap.get(a.student.user.id)?.isOnline,
    ).length;

    const inactiveStudents = assignedLinks.filter((a) => {
      const ref = a.student.lastCuratorActivityAt ?? a.assignedAt;
      return ref < inactivityCutoff;
    }).length;
    const activeStudents = Math.max(0, assignedLinks.length - inactiveStudents);

    const mentorOwnerFilter: Prisma.StudentAssignmentWhereInput =
      mentorProfile?.user?.id
        ? {
            OR: [
              { mentorId },
              { responsibleReviewerId: mentorProfile.user.id },
              {
                creatorRole: UserRole.MENTOR,
                assignedById: mentorProfile.user.id,
              },
            ],
          }
        : { mentorId };

    const [
      assignmentStatusGroups,
      overdueAssignmentsCount,
      meetingGroups,
      upcomingMeetings,
      studentAssignmentRows,
      goalProgressRows,
      overdueByStudentRows,
    ] = await Promise.all([
      studentIds.length > 0
        ? this.prisma.studentAssignment.groupBy({
            by: ['status'],
            where: {
              studentId: { in: studentIds },
              archivedAt: null,
              ...mentorOwnerFilter,
              ...dateFilter,
            },
            _count: { _all: true },
          })
        : Promise.resolve([]),
      studentIds.length > 0
        ? this.prisma.studentAssignment.count({
            where: {
              studentId: { in: studentIds },
              archivedAt: null,
              ...mentorOwnerFilter,
              currentDeadlineAt: { lt: now },
              status: {
                in: [
                  AssignmentStatus.ASSIGNED,
                  AssignmentStatus.IN_PROGRESS,
                  AssignmentStatus.REVISION_REQUIRED,
                  AssignmentStatus.OVERDUE,
                ],
              },
              ...dateFilter,
            },
          })
        : Promise.resolve(0),
      this.prisma.meeting.groupBy({
        by: ['status'],
        where: {
          mentorId,
          archivedAt: null,
          ...meetingDateFilter,
        },
        _count: { _all: true },
      }),
      this.prisma.meeting.count({
        where: {
          mentorId,
          archivedAt: null,
          status: { in: [MeetingStatus.SCHEDULED, MeetingStatus.RESCHEDULED] },
          scheduledStartAt: { gte: now },
        },
      }),
      studentIds.length > 0
        ? this.prisma.studentAssignment.groupBy({
            by: ['studentId', 'status'],
            where: {
              studentId: { in: studentIds },
              archivedAt: null,
              ...mentorOwnerFilter,
              ...dateFilter,
            },
            _count: { _all: true },
          })
        : Promise.resolve([]),
      studentIds.length > 0
        ? this.prisma.goal.groupBy({
            by: ['studentId'],
            where: { studentId: { in: studentIds }, archivedAt: null },
            _avg: { progressPercent: true },
            _count: { _all: true },
          })
        : Promise.resolve([]),
      studentIds.length > 0
        ? this.prisma.studentAssignment.groupBy({
            by: ['studentId'],
            where: {
              studentId: { in: studentIds },
              archivedAt: null,
              ...mentorOwnerFilter,
              currentDeadlineAt: { lt: now },
              status: {
                in: [
                  AssignmentStatus.ASSIGNED,
                  AssignmentStatus.IN_PROGRESS,
                  AssignmentStatus.REVISION_REQUIRED,
                  AssignmentStatus.OVERDUE,
                ],
              },
            },
            _count: { _all: true },
          })
        : Promise.resolve([]),
    ]);

    const aMap = mapStatusCounts(assignmentStatusGroups);
    const mtMap = mapStatusCounts(meetingGroups);

    const perStudentCounts = new Map<
      string,
      { total: number; approved: number; awaiting: number }
    >();
    for (const row of studentAssignmentRows as Array<{
      studentId: string;
      status: AssignmentStatus;
      _count: { _all: number };
    }>) {
      const entry = perStudentCounts.get(row.studentId) ?? {
        total: 0,
        approved: 0,
        awaiting: 0,
      };
      const c = row._count._all;
      entry.total += c;
      if (row.status === AssignmentStatus.APPROVED) entry.approved += c;
      if (
        row.status === AssignmentStatus.REQUIRES_CHECK ||
        row.status === AssignmentStatus.SUBMITTED ||
        row.status === AssignmentStatus.UNDER_REVIEW
      ) {
        entry.awaiting += c;
      }
      perStudentCounts.set(row.studentId, entry);
    }

    const goalAvgByStudent = new Map(
      goalProgressRows.map((r) => [
        r.studentId,
        {
          avgProgress: Math.round(r._avg.progressPercent ?? 0),
          goalsCount: r._count._all,
        },
      ]),
    );
    const overdueByStudent = new Map(
      overdueByStudentRows.map((r) => [r.studentId, r._count._all]),
    );

    const studentProgressSummaries = assignedLinks.map((a) => {
      const counts = perStudentCounts.get(a.studentId) ?? {
        total: 0,
        approved: 0,
        awaiting: 0,
      };
      const goalInfo = goalAvgByStudent.get(a.studentId) ?? {
        avgProgress: 0,
        goalsCount: 0,
      };
      const pres = presenceMap.get(a.student.user.id);
      return {
        studentId: a.studentId,
        fullName: a.student.user.fullName,
        email: a.student.user.email,
        assignmentRole: 'MENTOR',
        tasksTotal: counts.total,
        tasksApproved: counts.approved,
        tasksAwaitingReview: counts.awaiting,
        overdueTasks: overdueByStudent.get(a.studentId) ?? 0,
        goalProgressPercent: goalInfo.avgProgress,
        goalsCount: goalInfo.goalsCount,
        onlineStatus: pres?.status ?? 'OFFLINE',
        lastCuratorActivityAt: a.student.lastCuratorActivityAt,
      };
    });

    const mentorPresence =
      this.presenceService && mentorProfile?.user
        ? (
            await this.presenceService.computePresenceMap([
              {
                id: mentorProfile.user.id,
                lastSeenAt: mentorProfile.user.lastSeenAt,
              },
            ])
          ).get(mentorProfile.user.id)
        : null;

    return {
      profile: mentorProfile
        ? {
            id: mentorProfile.id,
            fullName: mentorProfile.user?.fullName ?? '',
            email: mentorProfile.user?.email ?? '',
            status: mentorProfile.status,
            capacity: mentorProfile.capacity,
            specialization: mentorProfile.specialization ?? null,
            region: mentorProfile.region ?? null,
            onlineStatus: mentorPresence?.status ?? 'OFFLINE',
          }
        : null,
      students: {
        totalAssigned: assignedLinks.length,
        activeStudents,
        inactiveStudents,
        onlineStudents,
      },
      assignments: {
        tasksAssigned: Object.values(aMap).reduce((s, v) => s + v, 0),
        requiresCheck: aMap[AssignmentStatus.REQUIRES_CHECK] ?? 0,
        awaitingReview:
          (aMap[AssignmentStatus.REQUIRES_CHECK] ?? 0) +
          (aMap[AssignmentStatus.SUBMITTED] ?? 0) +
          (aMap[AssignmentStatus.UNDER_REVIEW] ?? 0),
        approved: aMap[AssignmentStatus.APPROVED] ?? 0,
        notAccepted: aMap[AssignmentStatus.NOT_ACCEPTED] ?? 0,
        requiresRevision: aMap[AssignmentStatus.REVISION_REQUIRED] ?? 0,
        overdue: overdueAssignmentsCount,
      },
      meetings: {
        total: Object.values(mtMap).reduce((s, v) => s + v, 0),
        upcoming: upcomingMeetings,
        completed: mtMap[MeetingStatus.COMPLETED] ?? 0,
        cancelled: mtMap[MeetingStatus.CANCELLED] ?? 0,
      },
      studentProgressSummaries,
    };
  }

  private async buildAdminStats(
    createdRange?: Prisma.DateTimeFilter,
    admissionCycleId?: string,
  ) {
    const now = new Date();
    const dateFilter = createdRange ? { createdAt: createdRange } : {};
    const cycleStudentFilter: Prisma.StudentProfileWhereInput = admissionCycleId
      ? { admissionCycleId }
      : {};
    const meetingDateFilter = createdRange ? { scheduledStartAt: createdRange } : {};

    const [
      studentStatusGroups,
      curatorStatusGroups,
      assignmentGroups,
      overdueAssignments,
      totalSubmissions,
      firstSubmissions,
      meetingGroups,
      goalsTotal,
      goalsAvg,
      milestoneGroups,
      curators,
      curatorStudentAssignments,
      admissionCycles,
      cycleStudentCounts,
      cycleApplicationCounts,
    ] = await Promise.all([
      this.prisma.studentProfile.groupBy({
        by: ['status'],
        where: { archivedAt: null, ...cycleStudentFilter },
        _count: { _all: true },
      }),
      this.prisma.curatorProfile.groupBy({
        by: ['status'],
        where: { archivedAt: null },
        _count: { _all: true },
      }),
      this.prisma.studentAssignment.groupBy({
        by: ['status'],
        where: {
          archivedAt: null,
          ...dateFilter,
          ...(admissionCycleId ? { student: cycleStudentFilter } : {}),
        },
        _count: { _all: true },
      }),
      this.prisma.studentAssignment.count({
        where: {
          archivedAt: null,
          ...dateFilter,
          ...(admissionCycleId ? { student: cycleStudentFilter } : {}),
          currentDeadlineAt: { lt: now },
          status: {
            in: [
              AssignmentStatus.ASSIGNED,
              AssignmentStatus.IN_PROGRESS,
              AssignmentStatus.REVISION_REQUIRED,
              AssignmentStatus.OVERDUE,
            ],
          },
        },
      }),
      this.prisma.assignmentSubmission.count({
        where: dateFilter,
      }),
      this.prisma.assignmentSubmission.count({
        where: { isFirstSubmission: true, ...dateFilter },
      }),
      this.prisma.meeting.groupBy({
        by: ['status'],
        where: { archivedAt: null, ...meetingDateFilter },
        _count: { _all: true },
      }),
      this.prisma.goal.count({
        where: {
          archivedAt: null,
          ...dateFilter,
          ...(admissionCycleId ? { student: cycleStudentFilter } : {}),
        },
      }),
      this.prisma.goal.aggregate({
        where: {
          archivedAt: null,
          ...dateFilter,
          ...(admissionCycleId ? { student: cycleStudentFilter } : {}),
        },
        _avg: { progressPercent: true },
      }),
      this.prisma.goalMilestone.groupBy({
        by: ['status'],
        where: { archivedAt: null },
        _count: { _all: true },
      }),
      this.prisma.curatorProfile.findMany({
        where: { archivedAt: null },
        include: { user: { select: { id: true, fullName: true, email: true } } },
      }),
      this.prisma.curatorStudentAssignment.groupBy({
        by: ['curatorId'],
        where: {
          isActive: true,
          assignmentRole: CuratorAssignmentRole.PRIMARY,
          student: { archivedAt: null, ...cycleStudentFilter },
        },
        _count: { _all: true },
      }),
      this.prisma.admissionCycle.findMany({
        orderBy: [{ startDate: 'desc' }, { name: 'asc' }],
      }),
      this.prisma.studentProfile.groupBy({
        by: ['admissionCycleId'],
        where: { archivedAt: null },
        _count: { _all: true },
      }),
      this.prisma.universityApplication.groupBy({
        by: ['admissionCycleId'],
        where: { archivedAt: null },
        _count: { _all: true },
      }),
    ]);

    const sMap = mapStatusCounts(studentStatusGroups);
    const cMap = mapStatusCounts(curatorStatusGroups);
    const aMap = mapStatusCounts(assignmentGroups);
    const mtMap = mapStatusCounts(meetingGroups);
    const mlMap = mapStatusCounts(milestoneGroups);

    const studentsByCuratorId = new Map(
      curatorStudentAssignments.map((r) => [r.curatorId, r._count._all]),
    );
    const cycleStudentCountMap = new Map(
      cycleStudentCounts.map((r) => [r.admissionCycleId, r._count._all]),
    );
    const cycleAppCountMap = new Map(
      cycleApplicationCounts.map((r) => [r.admissionCycleId, r._count._all]),
    );

    const totalAssignments = Object.values(aMap).reduce((s, v) => s + v, 0);
    const approvedAssignments = aMap[AssignmentStatus.APPROVED] ?? 0;

    return {
      accounts: {
        totalStudents: Object.values(sMap).reduce((s, v) => s + v, 0),
        activeStudents: sMap[StudentStatus.ACTIVE] ?? 0,
        totalCurators: Object.values(cMap).reduce((s, v) => s + v, 0),
        activeCurators: cMap[CuratorStatus.ACTIVE] ?? 0,
        pendingCurators: cMap[CuratorStatus.PENDING] ?? 0,
      },
      curatorDistribution: curators.map((c) => ({
        curatorId: c.id,
        fullName: c.user.fullName,
        email: c.user.email,
        status: c.status,
        primaryStudentsCount: studentsByCuratorId.get(c.id) ?? 0,
      })),
      assignmentsAndSubmissions: {
        totalAssignments,
        requiresCheck: aMap[AssignmentStatus.REQUIRES_CHECK] ?? 0,
        awaitingReview:
          (aMap[AssignmentStatus.REQUIRES_CHECK] ?? 0) +
          (aMap[AssignmentStatus.SUBMITTED] ?? 0) +
          (aMap[AssignmentStatus.UNDER_REVIEW] ?? 0),
        approved: approvedAssignments,
        requiresRevision: aMap[AssignmentStatus.REVISION_REQUIRED] ?? 0,
        overdue: overdueAssignments,
        approvalRatePercent:
          totalAssignments > 0
            ? Math.round((approvedAssignments / totalAssignments) * 100)
            : 0,
        totalSubmissions,
        firstSubmissions,
      },
      meetings: {
        total: Object.values(mtMap).reduce((s, v) => s + v, 0),
        scheduled:
          (mtMap[MeetingStatus.SCHEDULED] ?? 0) +
          (mtMap[MeetingStatus.RESCHEDULED] ?? 0),
        completed: mtMap[MeetingStatus.COMPLETED] ?? 0,
        cancelled: mtMap[MeetingStatus.CANCELLED] ?? 0,
      },
      goalsAndMilestones: {
        totalGoals: goalsTotal,
        averageGoalProgressPercent: Math.round(
          goalsAvg._avg.progressPercent ?? 0,
        ),
        totalMilestones: Object.values(mlMap).reduce((s, v) => s + v, 0),
        completedMilestones: mlMap[MilestoneStatus.APPROVED] ?? 0,
      },
      admissionCycles: admissionCycles.map((cyc) => ({
        cycleId: cyc.id,
        name: cyc.name,
        status: cyc.status,
        isActive: cyc.status === AdmissionCycleStatus.ACTIVE,
        archivedAt: cyc.archivedAt,
        studentCount: cycleStudentCountMap.get(cyc.id) ?? 0,
        applicationCount: cycleAppCountMap.get(cyc.id) ?? 0,
      })),
    };
  }

  async exportStatisticsPdf(
    actor: AuthenticatedUser,
    query: StatisticsQueryDto,
  ): Promise<{ filename: string; buffer: Buffer }> {
    const stats = await this.getStatistics(actor, query);
    const dateStamp = new Date().toISOString().slice(0, 10);
    const slug = (value: string) =>
      value
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 40) || 'report';
    const metaLine = `Generated: ${new Date().toISOString().replace('T', ' ').slice(0, 19)} UTC  |  Period: ${stats.periodLabel}  |  Prepared by: ${actor.fullName} (${actor.role})`;

    if (stats.scope === 'STUDENT' && stats.student) {
      const s = stats.student;
      const subjectName = s.profile?.fullName || stats.subjectName || actor.fullName;
      const profileDetails = [
        s.profile?.primaryCuratorName ? `Curator: ${s.profile.primaryCuratorName}` : null,
        s.profile?.assignedMentorName ? `Mentor: ${s.profile.assignedMentorName}` : null,
        s.profile?.admissionCycleName ? `Cycle: ${s.profile.admissionCycleName}` : null,
        s.profile?.programStartDate
          ? `Dates: ${new Date(s.profile.programStartDate).toISOString().slice(0, 10)} - ${s.profile.programEndDate ? new Date(s.profile.programEndDate).toISOString().slice(0, 10) : 'TBD'}`
          : null,
      ]
        .filter(Boolean)
        .join('  |  ');

      const pdf = new WisePdfBuilder(
        'WISE Student Progress & Admissions Report',
        profileDetails
          ? `${subjectName}  —  ${profileDetails}`
          : `Individual Student Report — ${subjectName}`,
        metaLine,
      );

      pdf.addSectionTitle('Key Performance Indicators');
      pdf.addKpiGrid([
        {
          label: 'Total Assigned Tasks',
          value: s.assignments.totalAssigned,
          sublabel: `${s.assignments.completionRatePercent}% accepted`,
        },
        {
          label: 'Accepted / In Review',
          value: `${s.assignments.approved} / ${s.assignments.awaitingReview}`,
          sublabel: `${s.assignments.pending} pending`,
        },
        {
          label: 'Not Accepted / Revision',
          value: `${s.assignments.notAccepted ?? 0} / ${s.assignments.requiresRevision}`,
          sublabel: `${s.assignments.overdue} overdue · ${s.assignments.missedDeadlines ?? 0} missed deadlines`,
        },
        {
          label: 'Goals Avg Progress',
          value: `${s.goalsAndMilestones.averageGoalProgressPercent}%`,
          sublabel: `${s.goalsAndMilestones.completedGoals}/${s.goalsAndMilestones.totalGoals} goals completed`,
        },
        {
          label: 'Milestones Completed',
          value: `${s.goalsAndMilestones.completedMilestones}/${s.goalsAndMilestones.totalMilestones}`,
        },
        {
          label: 'Meetings (Done / Upcoming)',
          value: `${s.meetings.completed} / ${s.meetings.upcoming}`,
          sublabel: `${s.meetings.cancelled} cancelled`,
        },
      ]);

      pdf.addBarChart('Task Status Distribution', [
        { label: 'Accepted', value: s.assignments.approved, colorRgb: [0.12, 0.56, 0.34] },
        { label: 'Awaiting Review', value: s.assignments.awaitingReview, colorRgb: [0.85, 0.52, 0.1] },
        { label: 'Pending / In Progress', value: s.assignments.pending, colorRgb: [0.18, 0.45, 0.8] },
        { label: 'Revision Required', value: s.assignments.requiresRevision, colorRgb: [0.82, 0.32, 0.14] },
        { label: 'Overdue', value: s.assignments.overdue, colorRgb: [0.76, 0.18, 0.2] },
        { label: 'Not Accepted', value: s.assignments.notAccepted ?? 0, colorRgb: [0.55, 0.1, 0.16] },
      ]);

      if (s.assignments.byRole) {
        const curB = s.assignments.byRole.curator;
        const menB = s.assignments.byRole.mentor;
        pdf.addSectionTitle('Curator vs Mentor Assignment Breakdown');
        pdf.addTable(
          [
            { header: 'Owner Role', width: 120 },
            { header: 'Total', width: 55 },
            { header: 'Pending', width: 65 },
            { header: 'Accepted', width: 70 },
            { header: 'Not Accepted', width: 85 },
            { header: 'Overdue / Missed', width: 115 },
          ],
          [
            [
              `Curator (${s.profile?.primaryCuratorName || 'Unassigned'})`,
              curB.total,
              curB.pending + curB.underReview + curB.revisionRequired,
              curB.accepted,
              curB.notAccepted,
              `${curB.overdue} / ${curB.missedDeadlines}`,
            ],
            [
              `Mentor (${s.profile?.assignedMentorName || 'Unassigned'})`,
              menB.total,
              menB.pending + menB.underReview + menB.revisionRequired,
              menB.accepted,
              menB.notAccepted,
              `${menB.overdue} / ${menB.missedDeadlines}`,
            ],
          ],
        );
      }

      if (Array.isArray(s.assignmentDetails) && s.assignmentDetails.length > 0) {
        pdf.addSectionTitle('Assignment Ownership & Review History');
        pdf.addTable(
          [
            { header: 'Assignment', width: 145 },
            { header: 'Creator', width: 115 },
            { header: 'Reviewer', width: 100 },
            { header: 'Status', width: 75 },
            { header: 'Notes / Reason', width: 75 },
          ],
          s.assignmentDetails.slice(0, 25).map((item: any) => [
            item.title,
            `${item.creatorRole}: ${item.creatorName}`,
            item.latestReviewerName
              ? `${item.latestReviewerRole}: ${item.latestReviewerName}`
              : `${item.responsibleReviewerRole}: ${item.responsibleReviewerName}`,
            item.status,
            item.rejectionReason ||
              (item.missedDeadlineCount > 0 ? `Missed: ${item.missedDeadlineCount}` : '-'),
          ]),
        );
      }

      pdf.addSectionTitle('Academic, Deadlines & Learning Summary');
      pdf.addTable(
        [
          { header: 'Category', width: 210 },
          { header: 'Metric', width: 170 },
          { header: 'Value', width: 130 },
        ],
        [
          ['Deadlines', 'Total / Completed', `${s.deadlines.total} / ${s.deadlines.completed}`],
          ['Deadlines', 'Upcoming / Overdue', `${s.deadlines.upcoming} / ${s.deadlines.overdue}`],
          ['University Applications', 'Total Tracked', s.applications.total],
          ['University Applications', 'Submitted / Accepted', `${s.applications.submitted} / ${s.applications.accepted}`],
          ['Learning Library', 'Lessons Completed', `${s.learning.completedLessons} / ${s.learning.totalLessons}`],
          [
            'Learning Library',
            'Quizzes Passed / Avg Score',
            `${s.learning.passedQuizzes} / ${s.learning.averageQuizScorePercent != null ? `${s.learning.averageQuizScorePercent}%` : 'N/A'}`,
          ],
        ],
      );

      if (s.testScores && s.testScores.length > 0) {
        pdf.addSectionTitle('Recorded Test Scores');
        pdf.addTable(
          [
            { header: 'Test', width: 160 },
            { header: 'Score', width: 120 },
            { header: 'Date', width: 120 },
            { header: 'Verified', width: 110 },
          ],
          s.testScores.map((t) => [
            t.name || t.testType,
            t.maxScore ? `${t.score} / ${t.maxScore}` : t.score,
            t.testDate ? new Date(t.testDate).toISOString().slice(0, 10) : '-',
            t.isVerified ? 'Verified' : 'Unverified',
          ]),
        );
      }

      return {
        filename: `wise-student-${slug(subjectName)}-${dateStamp}.pdf`,
        buffer: pdf.build(),
      };
    }

    if (stats.scope === 'CURATOR' || stats.scope === 'MENTOR') {
      const isMentorReport = stats.scope === 'MENTOR';
      const c = stats.scope === 'MENTOR' ? stats.mentor : stats.curator;
      if (!c) {
        throw new NotFoundException('Statistics payload unavailable.');
      }
      const subjectName = c.profile?.fullName || stats.subjectName || actor.fullName;
      const curatorSubtitle = [
        subjectName,
        c.profile?.status ? `Status: ${c.profile.status}` : null,
        c.profile?.capacity ? `Capacity: ${c.students.totalAssigned}/${c.profile.capacity}` : null,
      ]
        .filter(Boolean)
        .join('  |  ');

      const pdf = new WisePdfBuilder(
        isMentorReport
          ? 'WISE Mentor Caseload & Performance Report'
          : 'WISE Curator Caseload & Performance Report',
        curatorSubtitle,
        metaLine,
      );

      pdf.addSectionTitle('Caseload Overview');
      pdf.addKpiGrid([
        {
          label: 'Assigned Students',
          value: c.students.totalAssigned,
          sublabel: `${c.students.onlineStudents} online right now`,
        },
        {
          label: 'Active vs Inactive (3d+)',
          value: `${c.students.activeStudents} / ${c.students.inactiveStudents}`,
        },
        {
          label: 'Awaiting Review',
          value: c.assignments.awaitingReview,
          sublabel: `${c.assignments.requiresCheck} requires initial check`,
        },
        {
          label: 'Accepted / Not Accepted',
          value: `${c.assignments.approved} / ${c.assignments.notAccepted ?? 0}`,
          sublabel: `${c.assignments.tasksAssigned} total owned`,
        },
        {
          label: 'Revision / Overdue',
          value: `${c.assignments.requiresRevision} / ${c.assignments.overdue}`,
        },
        {
          label: 'Meetings (Upcoming / Done)',
          value: `${c.meetings.upcoming} / ${c.meetings.completed}`,
        },
      ]);

      pdf.addBarChart('Workload Task Breakdown', [
        { label: 'Requires Check (1st Sub)', value: c.assignments.requiresCheck, colorRgb: [0.85, 0.52, 0.1] },
        { label: 'Total Awaiting Review', value: c.assignments.awaitingReview, colorRgb: [0.22, 0.48, 0.82] },
        { label: 'Accepted', value: c.assignments.approved, colorRgb: [0.12, 0.56, 0.34] },
        { label: 'Revision Required', value: c.assignments.requiresRevision, colorRgb: [0.84, 0.35, 0.14] },
        { label: 'Overdue', value: c.assignments.overdue, colorRgb: [0.76, 0.18, 0.2] },
        { label: 'Not Accepted', value: c.assignments.notAccepted ?? 0, colorRgb: [0.55, 0.1, 0.16] },
      ]);

      pdf.addSectionTitle('Assigned Student Progress Summary');
      pdf.addTable(
        [
          { header: 'Student', width: 155 },
          { header: 'Role', width: 70 },
          { header: 'Tasks (Done/All)', width: 95 },
          { header: 'Goal Avg', width: 65 },
          { header: 'Overdue', width: 55 },
          { header: 'Presence', width: 70 },
        ],
        c.studentProgressSummaries.map((st) => [
          st.fullName,
          st.assignmentRole,
          `${st.tasksApproved}/${st.tasksTotal}`,
          `${st.goalProgressPercent}%`,
          st.overdueTasks,
          st.onlineStatus,
        ]),
      );

      return {
        filename: `${isMentorReport ? 'wise-mentor' : 'wise-curator'}-${slug(subjectName)}-${dateStamp}.pdf`,
        buffer: pdf.build(),
      };
    }

    const a = stats.admin!;
    const pdf = new WisePdfBuilder(
      'Platform Operations & Admissions Statistics Report',
      'Executive Overview (Admin)',
      metaLine,
    );

    pdf.addSectionTitle('Platform KPIs');
    pdf.addKpiGrid([
      {
        label: 'Students (Active / Total)',
        value: `${a.accounts.activeStudents} / ${a.accounts.totalStudents}`,
      },
      {
        label: 'Curators (Active / Pending)',
        value: `${a.accounts.activeCurators} / ${a.accounts.pendingCurators}`,
        sublabel: `${a.accounts.totalCurators} total curators`,
      },
      {
        label: 'Tasks Approval Rate',
        value: `${a.assignmentsAndSubmissions.approvalRatePercent}%`,
        sublabel: `${a.assignmentsAndSubmissions.approved}/${a.assignmentsAndSubmissions.totalAssignments} approved`,
      },
      {
        label: 'Requires Check / Awaiting',
        value: `${a.assignmentsAndSubmissions.requiresCheck} / ${a.assignmentsAndSubmissions.awaitingReview}`,
        sublabel: `${a.assignmentsAndSubmissions.firstSubmissions} 1st submissions`,
      },
      {
        label: 'Goals & Milestones',
        value: `${a.goalsAndMilestones.averageGoalProgressPercent}% avg`,
        sublabel: `${a.goalsAndMilestones.completedMilestones}/${a.goalsAndMilestones.totalMilestones} milestones`,
      },
      {
        label: 'Meetings (Sched / Done)',
        value: `${a.meetings.scheduled} / ${a.meetings.completed}`,
        sublabel: `${a.meetings.cancelled} cancelled`,
      },
    ]);

    pdf.addBarChart('Platform Assignment Status Overview', [
      { label: 'Approved', value: a.assignmentsAndSubmissions.approved, colorRgb: [0.12, 0.56, 0.34] },
      { label: 'Requires Check', value: a.assignmentsAndSubmissions.requiresCheck, colorRgb: [0.85, 0.52, 0.1] },
      { label: 'Revision Required', value: a.assignmentsAndSubmissions.requiresRevision, colorRgb: [0.84, 0.35, 0.14] },
      { label: 'Overdue', value: a.assignmentsAndSubmissions.overdue, colorRgb: [0.76, 0.18, 0.2] },
    ]);

    pdf.addSectionTitle('Student Distribution by Curator');
    pdf.addTable(
      [
        { header: 'Curator', width: 195 },
        { header: 'Email', width: 175 },
        { header: 'Status', width: 75 },
        { header: 'Students', width: 65 },
      ],
      a.curatorDistribution.map((c) => [
        c.fullName,
        c.email,
        c.status,
        c.primaryStudentsCount,
      ]),
    );

    if (a.admissionCycles.length > 0) {
      pdf.addSectionTitle('Admission Cycles Breakdown');
      pdf.addTable(
        [
          { header: 'Cycle', width: 200 },
          { header: 'State', width: 110 },
          { header: 'Students', width: 100 },
          { header: 'Applications', width: 100 },
        ],
        a.admissionCycles.map((cyc) => [
          cyc.name,
          cyc.isActive ? 'ACTIVE' : cyc.archivedAt ? 'ARCHIVED' : 'INACTIVE',
          cyc.studentCount,
          cyc.applicationCount,
        ]),
      );
    }

    return {
      filename: `wise-platform-statistics-${dateStamp}.pdf`,
      buffer: pdf.build(),
    };
  }
}
