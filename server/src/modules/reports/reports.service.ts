import { Injectable } from '@nestjs/common';
import {
  AssignmentStatus,
  CuratorAssignmentRole,
  GoalStatus,
  IssueStatus,
  Prisma,
  StudentStatus,
  UserRole,
} from '@prisma/client';
import { escapeCsvCell } from '../../common/utils/csv.util';
import {
  isAssignmentOverdue,
  NON_OVERDUE_ASSIGNMENT_STATUSES,
  resolveAssignmentOwnerRole,
} from '../../common/utils/overdue.util';
import { PrismaService } from '../../prisma/prisma.service';
import { ReportsAnalyticsQueryDto } from './dto/reports.dto';

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async getPlatformOverview() {
    const now = new Date();
    const nowMs = now.getTime();
    const thresholdDays = Math.max(
      1,
      Number(process.env.INACTIVITY_REMINDER_DAYS || 2) || 2,
    );
    const thresholdMs = thresholdDays * 24 * 60 * 60 * 1000;

    const [activeStudents, activeCurators, overdueAssignments, activeStudentRows] =
      await Promise.all([
        this.prisma.studentProfile.count({
          where: { status: StudentStatus.ACTIVE, archivedAt: null },
        }),
        this.prisma.curatorProfile.count({
          where: { archivedAt: null },
        }),
        this.prisma.studentAssignment.count({
          where: { status: AssignmentStatus.OVERDUE, archivedAt: null },
        }),
        this.prisma.studentProfile.findMany({
          where: { status: StudentStatus.ACTIVE, archivedAt: null },
          select: {
            id: true,
            lastCuratorActivityAt: true,
            createdAt: true,
            user: { select: { fullName: true, email: true } },
            curatorAssignments: {
              where: {
                isActive: true,
                assignmentRole: CuratorAssignmentRole.PRIMARY,
              },
              select: {
                assignedAt: true,
                curator: {
                  select: {
                    id: true,
                    user: { select: { fullName: true } },
                  },
                },
              },
              take: 1,
            },
            mentorAssignments: {
              where: { isActive: true },
              select: {
                mentor: {
                  select: {
                    id: true,
                    user: { select: { fullName: true } },
                  },
                },
              },
              take: 1,
            },
          },
        }),
      ]);

    const inactiveStudents = activeStudentRows
      .map((s) => {
        const primary = s.curatorAssignments[0] ?? null;
        const primaryMentor = s.mentorAssignments[0] ?? null;
        const lastActivityMs = s.lastCuratorActivityAt?.getTime() ?? 0;
        const baselineMs = primary
          ? Math.max(primary.assignedAt.getTime(), lastActivityMs)
          : Math.max(lastActivityMs, s.createdAt.getTime());
        const inactiveMs = Math.max(0, nowMs - baselineMs);
        if (inactiveMs <= thresholdMs) {
          return null;
        }
        return {
          id: s.id,
          name: s.user.fullName,
          email: s.user.email,
          curatorId: primary?.curator?.id ?? null,
          curatorName: primary?.curator?.user?.fullName ?? null,
          mentorId: primaryMentor?.mentor?.id ?? null,
          mentorName: primaryMentor?.mentor?.user?.fullName ?? null,
          lastActivityAt: s.lastCuratorActivityAt
            ? s.lastCuratorActivityAt.toISOString()
            : null,
          inactiveDays: Math.max(
            thresholdDays,
            Math.floor(inactiveMs / (24 * 60 * 60 * 1000)),
          ),
          inactiveHours: Math.floor(inactiveMs / (60 * 60 * 1000)),
        };
      })
      .filter((item): item is NonNullable<typeof item> => Boolean(item))
      .sort((a, b) => b.inactiveHours - a.inactiveHours);

    return {
      activeStudents,
      activeCurators,
      overdueAssignments,
      inactiveStudentsThresholdDays: thresholdDays,
      inactiveStudentsCount: inactiveStudents.length,
      inactiveStudents,
      generatedAt: now.toISOString(),
    };
  }

  private buildStudentFilter(
    query: ReportsAnalyticsQueryDto,
  ): Prisma.StudentProfileWhereInput {
    const where: Prisma.StudentProfileWhereInput = {};
    if (query.admissionCycleId) where.admissionCycleId = query.admissionCycleId;
    if (query.country) {
      where.OR = [
        { targetCountry: { contains: query.country, mode: 'insensitive' } },
        { country: { contains: query.country, mode: 'insensitive' } },
      ];
    }
    if (query.curatorId) {
      where.curatorAssignments = {
        some: { curatorId: query.curatorId, isActive: true },
      };
    }
    if (query.mentorId) {
      where.mentorAssignments = {
        some: { mentorId: query.mentorId, isActive: true },
      };
    }
    if (query.studentStatus) {
      where.status = query.studentStatus;
    }
    return where;
  }

  async getAnalytics(query: ReportsAnalyticsQueryDto) {
    const now = new Date();
    const inSevenDays = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const fromDate = query.from ? new Date(query.from) : null;
    const toDate = query.to ? new Date(query.to) : null;

    const studentFilter = this.buildStudentFilter(query);

    const students = await this.prisma.studentProfile.findMany({
      where: studentFilter,
      select: {
        id: true,
        status: true,
        archivedAt: true,
        targetCountry: true,
        country: true,
        cachedProgressPercent: true,
        admissionCycle: { select: { id: true, name: true } },
        user: { select: { fullName: true, email: true } },
        curatorAssignments: {
          where: { isActive: true },
          select: {
            curatorId: true,
            assignmentRole: true,
            curator: {
              select: {
                id: true,
                user: { select: { fullName: true } },
              },
            },
          },
        },
      },
    });

    const studentIds = students.map((s) => s.id);
    const activeStudentsList = students.filter(
      (s) => !s.archivedAt && s.status === StudentStatus.ACTIVE,
    );
    const archivedStudentsCount = students.filter(
      (s) => Boolean(s.archivedAt) || s.status === StudentStatus.ARCHIVED,
    ).length;
    const unassignedStudentsCount = activeStudentsList.filter(
      (s) =>
        !s.curatorAssignments.some(
          (a) => a.assignmentRole === CuratorAssignmentRole.PRIMARY,
        ),
    ).length;

    const dateRangeFilter: Prisma.DateTimeFilter | undefined =
      fromDate || toDate
        ? {
            ...(fromDate ? { gte: fromDate } : {}),
            ...(toDate ? { lte: toDate } : {}),
          }
        : undefined;

    const assignmentWhere: Prisma.StudentAssignmentWhereInput = {
      archivedAt: null,
      studentId: { in: studentIds },
      ...(dateRangeFilter ? { createdAt: dateRangeFilter } : {}),
    };

    const deadlineWhere: Prisma.DeadlineWhereInput = {
      archivedAt: null,
      studentId: { in: studentIds },
      ...(dateRangeFilter ? { currentDueAt: dateRangeFilter } : {}),
    };

    const [assignments, submissions, deadlines, goals, issues, curators, mentors] =
      await Promise.all([
        studentIds.length
          ? this.prisma.studentAssignment.findMany({
              where: assignmentWhere,
              select: {
                id: true,
                studentId: true,
                curatorId: true,
                mentorId: true,
                assignedById: true,
                creatorRole: true,
                responsibleReviewerId: true,
                status: true,
                currentDeadlineAt: true,
                actualSubmittedAt: true,
                revisionCount: true,
                missedDeadlineCount: true,
                assignedBy: { select: { id: true, role: true } },
              },
            })
          : [],
        studentIds.length
          ? this.prisma.assignmentSubmission.findMany({
              where: {
                studentId: { in: studentIds },
                ...(dateRangeFilter ? { submittedAt: dateRangeFilter } : {}),
              },
              select: {
                id: true,
                assignmentId: true,
                attemptNumber: true,
                isLate: true,
                daysLate: true,
                submittedAt: true,
              },
            })
          : [],
        studentIds.length
          ? this.prisma.deadline.findMany({
              where: deadlineWhere,
              select: {
                id: true,
                studentId: true,
                isCompleted: true,
                currentDueAt: true,
                rescheduleCount: true,
                assignment: { select: { status: true } },
              },
            })
          : [],
        studentIds.length
          ? this.prisma.goal.findMany({
              where: {
                archivedAt: null,
                studentId: { in: studentIds },
              },
              select: {
                id: true,
                studentId: true,
                status: true,
                progressPercent: true,
              },
            })
          : [],
        studentIds.length
          ? this.prisma.studentIssue.findMany({
              where: {
                archivedAt: null,
                studentId: { in: studentIds },
              },
              select: {
                id: true,
                severity: true,
                status: true,
                category: true,
              },
            })
          : [],
        this.prisma.curatorProfile.findMany({
          where: {
            archivedAt: null,
            ...(query.curatorId ? { id: query.curatorId } : {}),
          },
          select: {
            id: true,
            userId: true,
            capacity: true,
            specialization: true,
            user: {
              select: { fullName: true, email: true },
            },
            studentAssignments: {
              where: {
                unassignedAt: null,
                studentId: { in: studentIds },
              },
              select: {
                studentId: true,
                assignmentRole: true,
              },
            },
          },
        }),
        this.prisma.mentorProfile.findMany({
          where: {
            archivedAt: null,
            ...(query.mentorId ? { id: query.mentorId } : {}),
          },
          select: {
            id: true,
            userId: true,
            capacity: true,
            specialization: true,
            user: {
              select: { fullName: true, email: true },
            },
            studentAssignments: {
              where: {
                isActive: true,
                studentId: { in: studentIds },
              },
              select: {
                studentId: true,
              },
            },
          },
        }),
      ]);

    // Assignment counts by status and owner role (Curator vs Mentor vs Admin)
    const assignmentsByStatus: Record<string, number> = {};
    for (const st of Object.values(AssignmentStatus)) {
      assignmentsByStatus[st] = 0;
    }
    const makeRoleBucket = () => ({
      total: 0,
      accepted: 0,
      notAccepted: 0,
      awaitingReview: 0,
      revisionRequired: 0,
      overdue: 0,
      missedDeadlines: 0,
    });
    const assignmentsByRole = {
      CURATOR: makeRoleBucket(),
      MENTOR: makeRoleBucket(),
      ADMIN: makeRoleBucket(),
    };
    let overdueAssignments = 0;
    let awaitingReviewAssignments = 0;
    let missedDeadlinesTotal = 0;

    for (const a of assignments) {
      assignmentsByStatus[a.status] = (assignmentsByStatus[a.status] ?? 0) + 1;
      const ownerRole = resolveAssignmentOwnerRole(a);
      const roleBucket =
        ownerRole === UserRole.CURATOR
          ? assignmentsByRole.CURATOR
          : ownerRole === UserRole.MENTOR
            ? assignmentsByRole.MENTOR
            : assignmentsByRole.ADMIN;

      roleBucket.total += 1;
      const isOverdue = isAssignmentOverdue(a.status, a.currentDeadlineAt, now);
      if (isOverdue) {
        overdueAssignments += 1;
        roleBucket.overdue += 1;
      }
      const missed = Math.max(Number(a.missedDeadlineCount ?? 0), isOverdue ? 1 : 0);
      missedDeadlinesTotal += missed;
      roleBucket.missedDeadlines += missed;

      if (a.status === AssignmentStatus.APPROVED) {
        roleBucket.accepted += 1;
      } else if (a.status === AssignmentStatus.NOT_ACCEPTED) {
        roleBucket.notAccepted += 1;
      } else if (a.status === AssignmentStatus.REVISION_REQUIRED) {
        roleBucket.revisionRequired += 1;
      } else if (
        a.status === AssignmentStatus.REQUIRES_CHECK ||
        a.status === AssignmentStatus.SUBMITTED ||
        a.status === AssignmentStatus.UNDER_REVIEW
      ) {
        awaitingReviewAssignments += 1;
        roleBucket.awaitingReview += 1;
      }
    }

    // Submission timeliness & attempts before approval
    const totalSubmissions = submissions.length;
    const lateSubmissions = submissions.filter((s) => s.isLate).length;
    const onTimeSubmissions = totalSubmissions - lateSubmissions;
    const onTimeRate =
      totalSubmissions > 0
        ? Math.round((onTimeSubmissions / totalSubmissions) * 100)
        : 0;
    const lateRate =
      totalSubmissions > 0
        ? Math.round((lateSubmissions / totalSubmissions) * 100)
        : 0;
    const avgDelayDays =
      lateSubmissions > 0
        ? Number(
            (
              submissions
                .filter((s) => s.isLate)
                .reduce((sum, s) => sum + s.daysLate, 0) / lateSubmissions
            ).toFixed(1),
          )
        : 0;

    const approvedAssignmentIds = new Set(
      assignments
        .filter((a) => a.status === AssignmentStatus.APPROVED)
        .map((a) => a.id),
    );
    const maxAttemptByApprovedAssignment = new Map<string, number>();
    for (const sub of submissions) {
      if (approvedAssignmentIds.has(sub.assignmentId)) {
        const prev = maxAttemptByApprovedAssignment.get(sub.assignmentId) ?? 0;
        if (sub.attemptNumber > prev) {
          maxAttemptByApprovedAssignment.set(sub.assignmentId, sub.attemptNumber);
        }
      }
    }
    const approvedAttemptValues = [...maxAttemptByApprovedAssignment.values()];
    const avgAttemptsBeforeApproval =
      approvedAttemptValues.length > 0
        ? Number(
            (
              approvedAttemptValues.reduce((sum, v) => sum + v, 0) /
              approvedAttemptValues.length
            ).toFixed(2),
          )
        : 0;

    // Deadlines summary
    const totalDeadlines = deadlines.length;
    const completedDeadlines = deadlines.filter((d) => d.isCompleted).length;
    const overdueDeadlines = deadlines.filter(
      (d) =>
        !d.isCompleted &&
        !(
          d.assignment?.status &&
          NON_OVERDUE_ASSIGNMENT_STATUSES.includes(d.assignment.status)
        ) &&
        d.currentDueAt < now,
    ).length;
    const upcomingDeadlines7d = deadlines.filter(
      (d) => !d.isCompleted && d.currentDueAt >= now && d.currentDueAt <= inSevenDays,
    ).length;
    const rescheduledDeadlines = deadlines.filter(
      (d) => d.rescheduleCount > 0,
    ).length;

    // Goals summary
    const totalGoals = goals.length;
    const completedGoals = goals.filter(
      (g) => g.status === GoalStatus.COMPLETED,
    ).length;
    const avgGoalProgress =
      totalGoals > 0
        ? Math.round(
            goals.reduce((sum, g) => sum + g.progressPercent, 0) / totalGoals,
          )
        : 0;
    const avgStudentProgress =
      activeStudentsList.length > 0
        ? Math.round(
            activeStudentsList.reduce(
              (sum, s) => sum + Number(s.cachedProgressPercent ?? 0),
              0,
            ) / activeStudentsList.length,
          )
        : 0;

    // Issues summary
    const openIssues = issues.filter(
      (i) => i.status === IssueStatus.OPEN || i.status === IssueStatus.IN_PROGRESS,
    ).length;
    const resolvedIssues = issues.filter(
      (i) => i.status === IssueStatus.RESOLVED || i.status === IssueStatus.CLOSED,
    ).length;

    // Country breakdown
    const countryMap = new Map<string, number>();
    for (const s of activeStudentsList) {
      const key = s.targetCountry || s.country || 'Unspecified';
      countryMap.set(key, (countryMap.get(key) ?? 0) + 1);
    }
    const studentsByCountry = [...countryMap.entries()]
      .map(([country, count]) => ({ country, count }))
      .sort((a, b) => b.count - a.count);

    // Curator & Mentor workload breakdowns (strictly attributed to each owner, never conflated)
    const curatorWorkload = curators.map((c) => {
      const primaryIds = c.studentAssignments
        .filter((sa) => sa.assignmentRole === CuratorAssignmentRole.PRIMARY)
        .map((sa) => sa.studentId);
      const secondaryIds = c.studentAssignments
        .filter((sa) => sa.assignmentRole === CuratorAssignmentRole.SECONDARY)
        .map((sa) => sa.studentId);
      const owned = assignments.filter(
        (a) =>
          a.curatorId === c.id ||
          a.responsibleReviewerId === c.userId ||
          (resolveAssignmentOwnerRole(a) === UserRole.CURATOR &&
            a.assignedById === c.userId),
      );
      const awaitingReview = owned.filter(
        (a) =>
          a.status === AssignmentStatus.REQUIRES_CHECK ||
          a.status === AssignmentStatus.SUBMITTED ||
          a.status === AssignmentStatus.UNDER_REVIEW,
      ).length;
      const overdue = owned.filter((a) =>
        isAssignmentOverdue(a.status, a.currentDeadlineAt, now),
      ).length;
      const approvedTasks = owned.filter(
        (a) => a.status === AssignmentStatus.APPROVED,
      ).length;
      const notAcceptedTasks = owned.filter(
        (a) => a.status === AssignmentStatus.NOT_ACCEPTED,
      ).length;

      return {
        curatorId: c.id,
        name: c.user.fullName,
        email: c.user.email,
        title: c.specialization ?? 'Admissions Curator',
        maxStudents: c.capacity,
        primaryStudents: primaryIds.length,
        secondaryStudents: secondaryIds.length,
        utilizationPercent:
          c.capacity > 0 ? Math.round((primaryIds.length / c.capacity) * 100) : 0,
        awaitingReview,
        overdueAssignments: overdue,
        totalAssignments: owned.length,
        approvedAssignments: approvedTasks,
        notAcceptedAssignments: notAcceptedTasks,
      };
    });

    const mentorWorkload = mentors.map((m) => {
      const assignedCount = m.studentAssignments.length;
      const owned = assignments.filter(
        (a) =>
          a.mentorId === m.id ||
          a.responsibleReviewerId === m.userId ||
          (resolveAssignmentOwnerRole(a) === UserRole.MENTOR &&
            a.assignedById === m.userId),
      );
      const awaitingReview = owned.filter(
        (a) =>
          a.status === AssignmentStatus.REQUIRES_CHECK ||
          a.status === AssignmentStatus.SUBMITTED ||
          a.status === AssignmentStatus.UNDER_REVIEW,
      ).length;
      const overdue = owned.filter((a) =>
        isAssignmentOverdue(a.status, a.currentDeadlineAt, now),
      ).length;
      const approvedTasks = owned.filter(
        (a) => a.status === AssignmentStatus.APPROVED,
      ).length;
      const notAcceptedTasks = owned.filter(
        (a) => a.status === AssignmentStatus.NOT_ACCEPTED,
      ).length;

      return {
        mentorId: m.id,
        name: m.user.fullName,
        email: m.user.email,
        title: m.specialization ?? 'Admissions Mentor',
        maxStudents: m.capacity,
        assignedStudents: assignedCount,
        utilizationPercent:
          m.capacity > 0 ? Math.round((assignedCount / m.capacity) * 100) : 0,
        awaitingReview,
        overdueAssignments: overdue,
        totalAssignments: owned.length,
        approvedAssignments: approvedTasks,
        notAcceptedAssignments: notAcceptedTasks,
      };
    });

    return {
      generatedAt: now.toISOString(),
      filters: query,
      students: {
        total: students.length,
        active: activeStudentsList.length,
        archived: archivedStudentsCount,
        unassigned: unassignedStudentsCount,
        averageProgressPercent: avgStudentProgress,
        byCountry: studentsByCountry,
      },
      assignments: {
        total: assignments.length,
        byStatus: assignmentsByStatus,
        byRole: assignmentsByRole,
        awaitingReview: awaitingReviewAssignments,
        overdue: overdueAssignments,
        approved: assignmentsByStatus[AssignmentStatus.APPROVED] ?? 0,
        notAccepted: assignmentsByStatus[AssignmentStatus.NOT_ACCEPTED] ?? 0,
        missedDeadlines: missedDeadlinesTotal,
        revisions: assignments.reduce((sum, a) => sum + (a.revisionCount || 0), 0),
      },
      submissions: {
        total: totalSubmissions,
        onTime: onTimeSubmissions,
        late: lateSubmissions,
        onTimeRatePercent: onTimeRate,
        lateRatePercent: lateRate,
        averageDelayDays: avgDelayDays,
        averageAttemptsBeforeApproval: avgAttemptsBeforeApproval,
      },
      deadlines: {
        total: totalDeadlines,
        completed: completedDeadlines,
        overdue: overdueDeadlines,
        upcomingNext7Days: upcomingDeadlines7d,
        rescheduled: rescheduledDeadlines,
      },
      goals: {
        total: totalGoals,
        completed: completedGoals,
        completionRatePercent:
          totalGoals > 0 ? Math.round((completedGoals / totalGoals) * 100) : 0,
        averageProgressPercent: avgGoalProgress,
      },
      issues: {
        total: issues.length,
        open: openIssues,
        resolved: resolvedIssues,
      },
      curators: curatorWorkload,
      mentors: mentorWorkload,
    };
  }

  async exportCsv(query: ReportsAnalyticsQueryDto): Promise<string> {
    const now = new Date();
    const studentFilter = this.buildStudentFilter(query);
    const students = await this.prisma.studentProfile.findMany({
      where: studentFilter,
      include: {
        user: { select: { fullName: true, email: true } },
        admissionCycle: { select: { name: true } },
        curatorAssignments: {
          where: {
            unassignedAt: null,
            assignmentRole: CuratorAssignmentRole.PRIMARY,
          },
          include: {
            curator: {
              include: { user: { select: { fullName: true } } },
            },
          },
        },
        mentorAssignments: {
          where: { isActive: true },
          include: {
            mentor: {
              include: { user: { select: { fullName: true } } },
            },
          },
        },
        assignments: {
          where: { archivedAt: null },
          select: {
            status: true,
            currentDeadlineAt: true,
            missedDeadlineCount: true,
            creatorRole: true,
            curatorId: true,
            mentorId: true,
            assignedBy: { select: { role: true } },
          },
        },
        _count: {
          select: {
            goals: { where: { archivedAt: null } },
            assignments: { where: { archivedAt: null } },
            deadlines: { where: { archivedAt: null } },
            issues: { where: { archivedAt: null } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    const headers = [
      'Student Name',
      'Email',
      'Status',
      'Target Country',
      'Admission Cycle',
      'Primary Curator',
      'Assigned Mentor',
      'Progress (%)',
      'Goals',
      'Total Assignments',
      'Curator Assignments',
      'Mentor Assignments',
      'Accepted Assignments',
      'Not Accepted Assignments',
      'Overdue Assignments',
      'Missed Deadlines',
      'Deadlines',
      'Issues',
    ];

    const rows = students.map((s) => {
      const primary = s.curatorAssignments[0]?.curator?.user;
      const curatorName = primary ? primary.fullName : 'Unassigned';
      const mentor = s.mentorAssignments[0]?.mentor?.user;
      const mentorName = mentor ? mentor.fullName : 'Unassigned';
      const curatorTasks = s.assignments.filter(
        (a) => resolveAssignmentOwnerRole(a) === UserRole.CURATOR,
      ).length;
      const mentorTasks = s.assignments.filter(
        (a) => resolveAssignmentOwnerRole(a) === UserRole.MENTOR,
      ).length;
      const acceptedTasks = s.assignments.filter(
        (a) => a.status === AssignmentStatus.APPROVED,
      ).length;
      const notAcceptedTasks = s.assignments.filter(
        (a) => a.status === AssignmentStatus.NOT_ACCEPTED,
      ).length;
      const overdueTasks = s.assignments.filter((a) =>
        isAssignmentOverdue(a.status, a.currentDeadlineAt, now),
      ).length;
      const missedDeadlines = s.assignments.reduce(
        (sum, a) =>
          sum +
          Math.max(
            Number(a.missedDeadlineCount ?? 0),
            isAssignmentOverdue(a.status, a.currentDeadlineAt, now) ? 1 : 0,
          ),
        0,
      );

      return [
        s.user.fullName,
        s.user.email,
        s.archivedAt ? 'ARCHIVED' : s.status,
        s.targetCountry || s.country || '',
        s.admissionCycle?.name || '',
        curatorName,
        mentorName,
        Number(s.cachedProgressPercent ?? 0),
        s._count.goals,
        s._count.assignments,
        curatorTasks,
        mentorTasks,
        acceptedTasks,
        notAcceptedTasks,
        overdueTasks,
        missedDeadlines,
        s._count.deadlines,
        s._count.issues,
      ]
        .map(escapeCsvCell)
        .join(',');
    });

    return [headers.map(escapeCsvCell).join(','), ...rows].join('\r\n');
  }
}
