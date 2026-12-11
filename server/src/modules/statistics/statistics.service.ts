import {
  BadRequestException,
  ForbiddenException,
  Injectable,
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
import { WisePdfBuilder } from '../../common/utils/pdf-builder.util';
import { PrismaService } from '../../prisma/prisma.service';
import { PresenceService } from '../presence/presence.service';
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
  ) {}

  async getStatistics(actor: AuthenticatedUser, query: StatisticsQueryDto) {
    const window = parseDateWindow(query);
    const periodLabel =
      window.fromDate || window.toDate
        ? `${window.fromDate ? window.fromDate.toISOString().slice(0, 10) : '...'} to ${window.toDate ? window.toDate.toISOString().slice(0, 10) : '...'}`
        : 'All recorded activity';

    if (actor.role === UserRole.STUDENT) {
      if (!actor.studentProfileId) {
        throw new ForbiddenException('Student profile is not linked.');
      }
      const data = await this.buildStudentStats(
        actor.studentProfileId,
        window.createdRange,
      );
      return {
        role: UserRole.STUDENT,
        generatedAt: new Date().toISOString(),
        periodLabel,
        student: data,
      };
    }

    if (actor.role === UserRole.CURATOR) {
      if (!actor.curatorProfileId) {
        throw new ForbiddenException('Curator profile is not linked.');
      }
      const data = await this.buildCuratorStats(
        actor.curatorProfileId,
        window.createdRange,
      );
      return {
        role: UserRole.CURATOR,
        generatedAt: new Date().toISOString(),
        periodLabel,
        curator: data,
      };
    }

    const data = await this.buildAdminStats(
      window.createdRange,
      query.admissionCycleId,
    );
    return {
      role: UserRole.ADMIN,
      generatedAt: new Date().toISOString(),
      periodLabel,
      admin: data,
    };
  }

  private async buildStudentStats(
    studentId: string,
    createdRange?: Prisma.DateTimeFilter,
  ) {
    const now = new Date();
    const dateFilter = createdRange ? { createdAt: createdRange } : {};
    const meetingDateFilter = createdRange ? { scheduledStartAt: createdRange } : {};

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
        where: { studentId, status: LessonProgressStatus.COMPLETED },
      }),
      this.prisma.videoLesson.count({
        where: {
          archivedAt: null,
          isActive: true,
          stage: { archivedAt: null, module: { archivedAt: null, isActive: true } },
        },
      }),
      this.prisma.videoLessonProgress.count({
        where: { studentId, passedQuizAt: { not: null } },
      }),
    ]);

    const aMap = mapStatusCounts(assignmentGroups);
    const totalAssigned = Object.values(aMap).reduce((s, v) => s + v, 0);
    const approvedTasks = aMap[AssignmentStatus.APPROVED] ?? 0;
    const requiresRevisionTasks = aMap[AssignmentStatus.REVISION_REQUIRED] ?? 0;
    const awaitingReviewTasks =
      (aMap[AssignmentStatus.REQUIRES_CHECK] ?? 0) +
      (aMap[AssignmentStatus.SUBMITTED] ?? 0) +
      (aMap[AssignmentStatus.UNDER_REVIEW] ?? 0);
    const pendingTasks =
      (aMap[AssignmentStatus.ASSIGNED] ?? 0) +
      (aMap[AssignmentStatus.IN_PROGRESS] ?? 0);
    const completedTasks = approvedTasks + awaitingReviewTasks;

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

    return {
      assignments: {
        totalAssigned,
        completed: completedTasks,
        approved: approvedTasks,
        pending: pendingTasks,
        awaitingReview: awaitingReviewTasks,
        requiresRevision: requiresRevisionTasks,
        overdue: overdueAssignments,
        completionRatePercent:
          totalAssigned > 0 ? Math.round((approvedTasks / totalAssigned) * 100) : 0,
      },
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
      },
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

    const assignedLinks = await this.prisma.curatorStudentAssignment.findMany({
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
    });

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

    return {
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
    const metaLine = `Generated: ${new Date().toISOString().replace('T', ' ').slice(0, 19)} UTC  |  Period: ${stats.periodLabel}  |  Prepared for: ${actor.fullName} (${actor.role})`;

    if (stats.role === UserRole.STUDENT && stats.student) {
      const s = stats.student;
      const pdf = new WisePdfBuilder(
        'Student Progress & Admissions Statistics Report',
        `Individual Performance Summary - ${actor.fullName}`,
        metaLine,
      );

      pdf.addSectionTitle('Key Performance Indicators');
      pdf.addKpiGrid([
        {
          label: 'Total Assigned Tasks',
          value: s.assignments.totalAssigned,
          sublabel: `${s.assignments.completionRatePercent}% approval rate`,
        },
        {
          label: 'Approved / Completed',
          value: s.assignments.approved,
          sublabel: `${s.assignments.awaitingReview} awaiting review`,
        },
        {
          label: 'Needs Revision / Overdue',
          value: `${s.assignments.requiresRevision} / ${s.assignments.overdue}`,
          sublabel: `${s.assignments.pending} pending`,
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
        { label: 'Approved', value: s.assignments.approved, colorRgb: [0.12, 0.56, 0.34] },
        { label: 'Awaiting Review', value: s.assignments.awaitingReview, colorRgb: [0.85, 0.52, 0.1] },
        { label: 'Pending / In Progress', value: s.assignments.pending, colorRgb: [0.18, 0.45, 0.8] },
        { label: 'Revision Required', value: s.assignments.requiresRevision, colorRgb: [0.82, 0.32, 0.14] },
        { label: 'Overdue', value: s.assignments.overdue, colorRgb: [0.76, 0.18, 0.2] },
      ]);

      pdf.addSectionTitle('Academic & Admissions Summary');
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
          ['Video Lessons LMS', 'Lessons Completed', `${s.learning.completedLessons} / ${s.learning.totalLessons}`],
          ['Video Lessons LMS', 'Required Quizzes Passed', s.learning.passedQuizzes],
        ],
      );

      return {
        filename: `wise-student-statistics-${dateStamp}.pdf`,
        buffer: pdf.build(),
      };
    }

    if (stats.role === UserRole.CURATOR && stats.curator) {
      const c = stats.curator;
      const pdf = new WisePdfBuilder(
        'Curator Caseload & Student Progress Report',
        `Authorized Caseload Statistics - ${actor.fullName}`,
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
          label: 'Approved Tasks',
          value: c.assignments.approved,
          sublabel: `${c.assignments.tasksAssigned} total assigned`,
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
        { label: 'Approved', value: c.assignments.approved, colorRgb: [0.12, 0.56, 0.34] },
        { label: 'Revision Required', value: c.assignments.requiresRevision, colorRgb: [0.84, 0.35, 0.14] },
        { label: 'Overdue', value: c.assignments.overdue, colorRgb: [0.76, 0.18, 0.2] },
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
        filename: `wise-curator-statistics-${dateStamp}.pdf`,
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
