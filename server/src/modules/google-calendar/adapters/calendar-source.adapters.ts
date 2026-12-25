import {
  ApplicationRequirementType,
  ApplicationStatus,
  AssignmentStatus,
  CalendarSyncEntityType,
  GoalStatus,
  MeetingStatus,
  MilestoneStatus,
  RequirementStatus,
  StaffTaskStatus,
  StudentRequestStatus,
  UserRole,
} from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import {
  CalendarSyncCategory,
  CalendarSyncUserContext,
  EnabledCategoriesMap,
  SyncCandidateEvent,
} from '../calendar-sync.types';
import {
  buildDeadlineTiming,
  buildWiseDeepLink,
  formatEventTitle,
  formatReadableDate,
} from '../calendar-sync.utils';

export interface CalendarSourceAdapter {
  readonly name: string;
  readonly category: CalendarSyncCategory;
  collect(
    prisma: PrismaService,
    ctx: CalendarSyncUserContext,
  ): Promise<SyncCandidateEvent[]>;
}

const DOCUMENT_REQUIREMENT_TYPES = new Set<ApplicationRequirementType>([
  ApplicationRequirementType.TRANSCRIPT,
  ApplicationRequirementType.RECOMMENDATION,
  ApplicationRequirementType.FINANCIAL_AID,
  ApplicationRequirementType.PORTFOLIO,
  ApplicationRequirementType.APPLICATION_FORM,
]);

function getRoleBasePath(role: UserRole): string {
  if (role === UserRole.ADMIN) return '/admin';
  if (role === UserRole.CURATOR) return '/curator';
  if (role === UserRole.MENTOR) return '/mentor';
  return '/student';
}

/**
 * 1. Meetings adapter — confirmed & rescheduled meetings for authorized participants only.
 * Never exposes private `internalStaffNotes`.
 */
export const meetingsAdapter: CalendarSourceAdapter = {
  name: 'meetings',
  category: 'meetings',
  async collect(prisma, ctx) {
    if (typeof prisma.meeting?.findMany !== 'function') return [];

    const meetingWhere =
      ctx.role === UserRole.STUDENT && ctx.studentProfileId
        ? { studentId: ctx.studentProfileId }
        : ctx.role === UserRole.CURATOR && ctx.curatorProfileId
          ? { curatorId: ctx.curatorProfileId }
          : ctx.role === UserRole.MENTOR && ctx.mentorProfileId
            ? { mentorId: ctx.mentorProfileId }
            : { createdById: ctx.userId };

    const meetings = await prisma.meeting.findMany({
      where: {
        ...meetingWhere,
        scheduledStartAt: { gte: ctx.windowStart, lte: ctx.windowEnd },
      },
      include: {
        curator: { include: { user: { select: { fullName: true } } } },
        mentor: { include: { user: { select: { fullName: true } } } },
        student: { include: { user: { select: { fullName: true } } } },
      },
    });

    const basePath = getRoleBasePath(ctx.role);
    const out: SyncCandidateEvent[] = [];

    for (const m of meetings) {
      const startDate = new Date(m.scheduledStartAt);
      const endDate = new Date(m.scheduledEndAt);
      const isActive =
        !m.archivedAt &&
        (m.status === MeetingStatus.SCHEDULED ||
          m.status === MeetingStatus.RESCHEDULED);

      const hostName =
        m.mentor?.user?.fullName || m.curator?.user?.fullName || null;
      const hostRoleLabel = m.mentor?.user?.fullName ? 'Mentor' : 'Curator';
      const deepLink = buildWiseDeepLink(
        ctx.frontendOrigin,
        `${basePath}/meetings?meetingId=${m.id}`,
      );

      out.push({
        entityType: CalendarSyncEntityType.MEETING,
        entityId: m.id,
        eventPurpose: 'PRIMARY',
        category: 'meetings',
        active: isActive,
        summary: formatEventTitle('Meeting', m.title),
        description: [
          'WISE',
          m.student?.user?.fullName
            ? `Student: ${m.student.user.fullName}`
            : null,
          hostName ? `${hostRoleLabel}: ${hostName}` : null,
          m.topic ? `Topic: ${m.topic}` : null,
          m.meetingUrl ? `Meeting Link: ${m.meetingUrl}` : null,
          `Open in WISE: ${deepLink}`,
        ]
          .filter(Boolean)
          .join('\n'),
        location: m.meetingUrl ? 'Online' : null,
        allDay: false,
        startValue: startDate.toISOString(),
        endValue: endDate.toISOString(),
        effectiveStartAt: startDate,
        timezone: ctx.timezone,
        visibility: 'private',
      });
    }

    return out;
  },
};

/**
 * 2. Student Assignments & Homework adapter — exclusively for the Student expected to complete the work.
 * Assignments created by Curator/Mentor/Admin ALWAYS belong to the Student's calendar, never the creator's.
 */
export const assignmentsAdapter: CalendarSourceAdapter = {
  name: 'assignments',
  category: 'assignments',
  async collect(prisma, ctx) {
    if (ctx.role !== UserRole.STUDENT || !ctx.studentProfileId) return [];
    if (typeof prisma.studentAssignment?.findMany !== 'function') return [];

    const assignments = await prisma.studentAssignment.findMany({
      where: {
        studentId: ctx.studentProfileId,
        currentDeadlineAt: { gte: ctx.windowStart, lte: ctx.windowEnd },
      },
    });

    const out: SyncCandidateEvent[] = [];
    for (const a of assignments) {
      if (!a.currentDeadlineAt) continue;
      const due = new Date(a.currentDeadlineAt);
      const timing = buildDeadlineTiming(due, ctx.timezone);
      const isActive =
        !a.archivedAt &&
        a.status !== AssignmentStatus.APPROVED &&
        a.status !== AssignmentStatus.NOT_ACCEPTED &&
        a.status !== AssignmentStatus.REQUIRES_CHECK &&
        a.status !== AssignmentStatus.SUBMITTED &&
        a.status !== AssignmentStatus.UNDER_REVIEW;

      const deepLink = buildWiseDeepLink(
        ctx.frontendOrigin,
        `/student/assignments?assignmentId=${a.id}`,
      );

      out.push({
        entityType: CalendarSyncEntityType.ASSIGNMENT,
        entityId: a.id,
        eventPurpose: 'PRIMARY',
        category: 'assignments',
        active: isActive,
        summary: formatEventTitle('Assignment Deadline', a.title),
        description: [
          'WISE',
          `Student: ${ctx.fullName}`,
          `Status: ${a.status}`,
          `Deadline: ${formatReadableDate(due, ctx.timezone, timing.allDay)}`,
          `Open in WISE: ${deepLink}`,
        ].join('\n'),
        ...timing,
        timezone: ctx.timezone,
        visibility: 'private',
      });
    }

    return out;
  },
};

/**
 * 3. Personal Staff Tasks adapter — strictly owned by `ownerUserId = ctx.userId` (meetingId == null).
 * Never synced to Students, other staff members, or Admins who merely have read access.
 */
export const staffTasksAdapter: CalendarSourceAdapter = {
  name: 'personalTasks',
  category: 'personalTasks',
  async collect(prisma, ctx) {
    if (ctx.role === UserRole.STUDENT) return [];
    if (typeof prisma.meetingStaffTask?.findMany !== 'function') return [];

    const tasks = await prisma.meetingStaffTask.findMany({
      where: {
        ownerUserId: ctx.userId,
        meetingId: null,
        dueAt: { gte: ctx.windowStart, lte: ctx.windowEnd },
      },
      include: {
        student: { select: { user: { select: { fullName: true } } } },
      },
    });

    const basePath = getRoleBasePath(ctx.role);
    const out: SyncCandidateEvent[] = [];

    for (const t of tasks) {
      if (!t.dueAt) continue;
      const due = new Date(t.dueAt);
      const timing = buildDeadlineTiming(due, ctx.timezone);
      const isCompleted =
        Boolean(t.isCompleted) || t.status === StaffTaskStatus.COMPLETED;
      const isActive = !t.archivedAt && !isCompleted;
      const deepLink = buildWiseDeepLink(
        ctx.frontendOrigin,
        `${basePath}/assignments?tab=my-tasks`,
      );

      out.push({
        entityType: CalendarSyncEntityType.STAFF_TASK,
        entityId: t.id,
        eventPurpose: 'PRIMARY',
        category: 'personalTasks',
        active: isActive,
        summary: formatEventTitle('Task Deadline', t.title),
        description: [
          'WISE',
          t.student?.user?.fullName
            ? `Related student: ${t.student.user.fullName}`
            : null,
          `Priority: ${t.priority}`,
          `Due: ${formatReadableDate(due, ctx.timezone, timing.allDay)}`,
          `Open in WISE: ${deepLink}`,
        ]
          .filter(Boolean)
          .join('\n'),
        ...timing,
        timezone: ctx.timezone,
        visibility: 'private',
      });
    }

    return out;
  },
};

/**
 * 4. Meeting Follow-ups adapter:
 *  - For Staff (CURATOR/MENTOR/ADMIN): private MeetingStaffTask with meetingId != null, strictly ownerUserId = ctx.userId.
 *  - For Student: published student-facing MeetingFollowUpTask with deadlineAt != null.
 */
export const meetingFollowUpsAdapter: CalendarSourceAdapter = {
  name: 'meetingFollowUps',
  category: 'meetingFollowUps',
  async collect(prisma, ctx) {
    const out: SyncCandidateEvent[] = [];
    const basePath = getRoleBasePath(ctx.role);

    if (ctx.role === UserRole.STUDENT && ctx.studentProfileId) {
      if (typeof prisma.meetingFollowUpTask?.findMany !== 'function') return [];
      const studentFollowUps = await prisma.meetingFollowUpTask.findMany({
        where: {
          studentId: ctx.studentProfileId,
          isPublished: true,
          deadlineAt: { gte: ctx.windowStart, lte: ctx.windowEnd },
        },
        include: {
          meeting: { select: { id: true, title: true } },
        },
      });

      for (const f of studentFollowUps) {
        if (!f.deadlineAt) continue;
        const due = new Date(f.deadlineAt);
        const timing = buildDeadlineTiming(due, ctx.timezone);
        const isActive = !f.archivedAt && !f.isCompleted && Boolean(f.isPublished);
        const deepLink = buildWiseDeepLink(
          ctx.frontendOrigin,
          `/student/meetings?meetingId=${f.meetingId}&tab=tasks`,
        );

        out.push({
          entityType: CalendarSyncEntityType.MEETING_FOLLOW_UP,
          entityId: f.id,
          eventPurpose: 'STUDENT_FOLLOW_UP',
          category: 'meetingFollowUps',
          active: isActive,
          summary: formatEventTitle('Meeting Follow-up', f.title),
          description: [
            'WISE',
            f.meeting?.title ? `Related meeting: ${f.meeting.title}` : null,
            `Deadline: ${formatReadableDate(due, ctx.timezone, timing.allDay)}`,
            `Open in WISE: ${deepLink}`,
          ]
            .filter(Boolean)
            .join('\n'),
          ...timing,
          timezone: ctx.timezone,
          visibility: 'private',
        });
      }
      return out;
    }

    if (typeof prisma.meetingStaffTask?.findMany !== 'function') return [];
    const staffFollowUps = await prisma.meetingStaffTask.findMany({
      where: {
        ownerUserId: ctx.userId,
        meetingId: { not: null },
        dueAt: { gte: ctx.windowStart, lte: ctx.windowEnd },
      },
      include: {
        meeting: { select: { id: true, title: true } },
        student: { select: { user: { select: { fullName: true } } } },
      },
    });

    for (const f of staffFollowUps) {
      if (!f.dueAt) continue;
      const due = new Date(f.dueAt);
      const timing = buildDeadlineTiming(due, ctx.timezone);
      const isCompleted =
        Boolean(f.isCompleted) || f.status === StaffTaskStatus.COMPLETED;
      const isActive = !f.archivedAt && !isCompleted;
      const deepLink = buildWiseDeepLink(
        ctx.frontendOrigin,
        f.meetingId
          ? `${basePath}/meetings?meetingId=${f.meetingId}`
          : `${basePath}/assignments?tab=my-tasks`,
      );

      out.push({
        entityType: CalendarSyncEntityType.MEETING_FOLLOW_UP,
        entityId: f.id,
        eventPurpose: 'STAFF_FOLLOW_UP',
        category: 'meetingFollowUps',
        active: isActive,
        summary: formatEventTitle('Meeting Follow-up', f.title),
        description: [
          'WISE',
          f.meeting?.title ? `Related meeting: ${f.meeting.title}` : null,
          f.student?.user?.fullName
            ? `Related student: ${f.student.user.fullName}`
            : null,
          `Priority: ${f.priority}`,
          `Deadline: ${formatReadableDate(due, ctx.timezone, timing.allDay)}`,
          `Open in WISE: ${deepLink}`,
        ]
          .filter(Boolean)
          .join('\n'),
        ...timing,
        timezone: ctx.timezone,
        visibility: 'private',
      });
    }

    return out;
  },
};

/**
 * 5. Student Requests adapter — exclusively for the assigned Curator or Mentor when a real deadlineAt exists.
 * Never invents deadlines; strictly non-overlapping Curator vs Mentor ownership.
 */
export const studentRequestsAdapter: CalendarSourceAdapter = {
  name: 'studentRequests',
  category: 'studentRequests',
  async collect(prisma, ctx) {
    if (ctx.role !== UserRole.CURATOR && ctx.role !== UserRole.MENTOR) return [];
    if (typeof prisma.studentRequest?.findMany !== 'function') return [];

    let where: Record<string, unknown> | null = null;
    if (ctx.role === UserRole.CURATOR && ctx.curatorProfileId) {
      where = {
        curatorId: ctx.curatorProfileId,
        deadlineAt: { gte: ctx.windowStart, lte: ctx.windowEnd },
        OR: [{ targetRole: UserRole.CURATOR }, { targetRole: null }],
      };
    } else if (ctx.role === UserRole.MENTOR && ctx.mentorProfileId) {
      where = {
        mentorId: ctx.mentorProfileId,
        deadlineAt: { gte: ctx.windowStart, lte: ctx.windowEnd },
        OR: [
          { targetRole: UserRole.MENTOR },
          { targetRole: null, curatorId: null },
        ],
      };
    }
    if (!where) return [];

    const requests = await prisma.studentRequest.findMany({
      where,
      include: {
        student: { select: { id: true, user: { select: { fullName: true } } } },
      },
    });

    const basePath = getRoleBasePath(ctx.role);
    const out: SyncCandidateEvent[] = [];

    for (const r of requests) {
      if (!r.deadlineAt) continue;
      const due = new Date(r.deadlineAt);
      const timing = buildDeadlineTiming(due, ctx.timezone);
      const isActive =
        !r.archivedAt && r.status !== StudentRequestStatus.APPROVED;
      const deepLink = buildWiseDeepLink(
        ctx.frontendOrigin,
        `${basePath}/students/${r.studentId}?tab=requests`,
      );

      out.push({
        entityType: CalendarSyncEntityType.STUDENT_REQUEST,
        entityId: r.id,
        eventPurpose: 'PRIMARY',
        category: 'studentRequests',
        active: isActive,
        summary: formatEventTitle('Student Request', r.title),
        description: [
          'WISE',
          r.student?.user?.fullName
            ? `Student: ${r.student.user.fullName}`
            : null,
          `Status: ${r.status}`,
          `Due: ${formatReadableDate(due, ctx.timezone, timing.allDay)}`,
          `Open in WISE: ${deepLink}`,
        ]
          .filter(Boolean)
          .join('\n'),
        ...timing,
        timezone: ctx.timezone,
        visibility: 'private',
      });
    }

    return out;
  },
};

/**
 * 6. Exams adapter — synchronizes Student TestScore scheduled test dates and registration deadlines.
 */
export const examsAdapter: CalendarSourceAdapter = {
  name: 'exams',
  category: 'exams',
  async collect(prisma, ctx) {
    if (ctx.role !== UserRole.STUDENT || !ctx.studentProfileId) return [];
    if (typeof prisma.testScore?.findMany !== 'function') return [];

    const exams = await prisma.testScore.findMany({
      where: {
        studentId: ctx.studentProfileId,
        OR: [
          { testDate: { gte: ctx.windowStart, lte: ctx.windowEnd } },
          { registrationDate: { gte: ctx.windowStart, lte: ctx.windowEnd } },
        ],
      },
    });

    const deepLink = buildWiseDeepLink(
      ctx.frontendOrigin,
      '/student/profile?tab=academics',
    );
    const out: SyncCandidateEvent[] = [];

    for (const exam of exams) {
      const label = exam.name || exam.testType;
      const isActive =
        !exam.archivedAt &&
        String(exam.resultStatus || '').toUpperCase() !== 'CANCELLED';

      if (exam.testDate) {
        const dt = new Date(exam.testDate);
        if (dt >= ctx.windowStart && dt <= ctx.windowEnd) {
          const timing = buildDeadlineTiming(dt, ctx.timezone, {
            durationMinutes: 120,
          });
          out.push({
            entityType: CalendarSyncEntityType.EXAM,
            entityId: exam.id,
            eventPurpose: 'PRIMARY',
            category: 'exams',
            active: isActive,
            summary: formatEventTitle('Exam', label),
            description: [
              'WISE',
              `Exam: ${label}`,
              exam.examCategory ? `Category: ${exam.examCategory}` : null,
              `Date: ${formatReadableDate(dt, ctx.timezone, timing.allDay)}`,
              `Open in WISE: ${deepLink}`,
            ]
              .filter(Boolean)
              .join('\n'),
            ...timing,
            timezone: ctx.timezone,
            visibility: 'private',
          });
        }
      }

      if (exam.registrationDate) {
        const regDt = new Date(exam.registrationDate);
        if (regDt >= ctx.windowStart && regDt <= ctx.windowEnd) {
          const timing = buildDeadlineTiming(regDt, ctx.timezone);
          out.push({
            entityType: CalendarSyncEntityType.EXAM,
            entityId: exam.id,
            eventPurpose: 'REGISTRATION',
            category: 'exams',
            active: isActive,
            summary: formatEventTitle('Exam', `${label} Registration`),
            description: [
              'WISE',
              `Exam Registration Deadline: ${label}`,
              `Date: ${formatReadableDate(regDt, ctx.timezone, timing.allDay)}`,
              `Open in WISE: ${deepLink}`,
            ].join('\n'),
            ...timing,
            timezone: ctx.timezone,
            visibility: 'private',
          });
        }
      }
    }

    return out;
  },
};

/**
 * 7. University Applications adapter — personal university application deadlines for the Student.
 */
export const applicationsAdapter: CalendarSourceAdapter = {
  name: 'applications',
  category: 'applications',
  async collect(prisma, ctx) {
    if (ctx.role !== UserRole.STUDENT || !ctx.studentProfileId) return [];
    if (typeof prisma.universityApplication?.findMany !== 'function') return [];

    const applications = await prisma.universityApplication.findMany({
      where: {
        studentId: ctx.studentProfileId,
        deadlineAt: { gte: ctx.windowStart, lte: ctx.windowEnd },
      },
      include: {
        university: { select: { name: true } },
        program: { select: { name: true } },
      },
    });

    const out: SyncCandidateEvent[] = [];
    for (const app of applications) {
      if (!app.deadlineAt) continue;
      const due = new Date(app.deadlineAt);
      const timing = buildDeadlineTiming(due, ctx.timezone);
      const isSubmittedOrFinal =
        app.status === ApplicationStatus.SUBMITTED ||
        app.status === ApplicationStatus.ACCEPTED ||
        app.status === ApplicationStatus.REJECTED;
      const isActive = !app.archivedAt && !isSubmittedOrFinal;
      const titleName = app.university?.name || app.intendedProgramName || 'University Application';
      const deepLink = buildWiseDeepLink(
        ctx.frontendOrigin,
        `/student/universities?applicationId=${app.id}`,
      );

      out.push({
        entityType: CalendarSyncEntityType.APPLICATION,
        entityId: app.id,
        eventPurpose: 'PRIMARY',
        category: 'applications',
        active: isActive,
        summary: formatEventTitle('Application Deadline', titleName),
        description: [
          'WISE',
          `University: ${titleName}`,
          app.program?.name ? `Program: ${app.program.name}` : null,
          `Type: ${app.applicationType}`,
          `Deadline: ${formatReadableDate(due, ctx.timezone, timing.allDay)}`,
          `Open in WISE: ${deepLink}`,
        ]
          .filter(Boolean)
          .join('\n'),
        ...timing,
        timezone: ctx.timezone,
        visibility: 'private',
      });
    }

    return out;
  },
};

/**
 * 8. Document & Custom Deadlines adapter:
 *  - `ApplicationRequirement` with `dueAt != null` for the Student (transcripts, recs, financial aid, essays, etc.)
 *  - Standalone `Deadline` records (`assignmentId == null` to prevent duplicating `StudentAssignment` events!)
 */
export const documentDeadlinesAdapter: CalendarSourceAdapter = {
  name: 'documents',
  category: 'documents',
  async collect(prisma, ctx) {
    if (ctx.role !== UserRole.STUDENT || !ctx.studentProfileId) return [];

    const out: SyncCandidateEvent[] = [];

    if (typeof prisma.applicationRequirement?.findMany === 'function') {
      const reqs = await prisma.applicationRequirement.findMany({
        where: {
          application: { studentId: ctx.studentProfileId, archivedAt: null },
          dueAt: { gte: ctx.windowStart, lte: ctx.windowEnd },
        },
        include: {
          application: {
            select: {
              id: true,
              university: { select: { name: true } },
            },
          },
        },
      });

      for (const req of reqs) {
        if (!req.dueAt) continue;
        const due = new Date(req.dueAt);
        const timing = buildDeadlineTiming(due, ctx.timezone);
        const isDone =
          req.status === RequirementStatus.COMPLETED ||
          req.status === RequirementStatus.SUBMITTED ||
          req.status === RequirementStatus.WAIVED;
        const isActive = !req.archivedAt && !isDone;
        const isDoc = DOCUMENT_REQUIREMENT_TYPES.has(req.requirementType);
        const prefix = isDoc ? 'Document Deadline' : 'Application Deadline';
        const deepLink = buildWiseDeepLink(
          ctx.frontendOrigin,
          `/student/universities?applicationId=${req.applicationId}`,
        );

        out.push({
          entityType: CalendarSyncEntityType.DOCUMENT_DEADLINE,
          entityId: req.id,
          eventPurpose: 'PRIMARY',
          category: 'documents',
          active: isActive,
          summary: formatEventTitle(prefix, req.title),
          description: [
            'WISE',
            req.application?.university?.name
              ? `University: ${req.application.university.name}`
              : null,
            `Due: ${formatReadableDate(due, ctx.timezone, timing.allDay)}`,
            `Open in WISE: ${deepLink}`,
          ]
            .filter(Boolean)
            .join('\n'),
          ...timing,
          timezone: ctx.timezone,
          visibility: 'private',
        });
      }
    }

    if (typeof prisma.deadline?.findMany === 'function') {
      const deadlines = await prisma.deadline.findMany({
        where: {
          studentId: ctx.studentProfileId,
          assignmentId: null,
          currentDueAt: { gte: ctx.windowStart, lte: ctx.windowEnd },
        },
      });

      for (const d of deadlines) {
        if (d.assignmentId) continue; // Defensive dedupe against mocks ignoring where.assignmentId
        const due = new Date(d.currentDueAt);
        const timing = buildDeadlineTiming(due, ctx.timezone);
        const isActive = !d.archivedAt && !d.isCompleted;
        const isDocCategory = /doc|transcript|rec|cert|financial/i.test(
          d.category || '',
        );
        const prefix = isDocCategory ? 'Document Deadline' : 'Deadline';
        const deepLink = buildWiseDeepLink(
          ctx.frontendOrigin,
          '/student/deadlines',
        );

        out.push({
          entityType: CalendarSyncEntityType.DEADLINE,
          entityId: d.id,
          eventPurpose: 'PRIMARY',
          category: 'documents',
          active: isActive,
          summary: formatEventTitle(prefix, d.title),
          description: [
            'WISE',
            d.category ? `Category: ${d.category}` : null,
            `Due: ${formatReadableDate(due, ctx.timezone, timing.allDay)}`,
            `Open in WISE: ${deepLink}`,
          ]
            .filter(Boolean)
            .join('\n'),
          ...timing,
          timezone: ctx.timezone,
          visibility: 'private',
        });
      }
    }

    return out;
  },
};

/**
 * 9. Goals & Milestones adapter — Student personal Goal targetDates and GoalMilestone dueAt deadlines.
 */
export const goalsMilestonesAdapter: CalendarSourceAdapter = {
  name: 'goalsMilestones',
  category: 'goalsMilestones',
  async collect(prisma, ctx) {
    if (ctx.role !== UserRole.STUDENT || !ctx.studentProfileId) return [];
    const out: SyncCandidateEvent[] = [];

    if (typeof prisma.goal?.findMany === 'function') {
      const goals = await prisma.goal.findMany({
        where: {
          studentId: ctx.studentProfileId,
          targetDate: { gte: ctx.windowStart, lte: ctx.windowEnd },
        },
      });

      for (const g of goals) {
        if (!g.targetDate) continue;
        const due = new Date(g.targetDate);
        const timing = buildDeadlineTiming(due, ctx.timezone);
        const isActive = !g.archivedAt && g.status !== GoalStatus.COMPLETED;
        const deepLink = buildWiseDeepLink(
          ctx.frontendOrigin,
          '/student/dashboard',
        );

        out.push({
          entityType: CalendarSyncEntityType.GOAL,
          entityId: g.id,
          eventPurpose: 'PRIMARY',
          category: 'goalsMilestones',
          active: isActive,
          summary: formatEventTitle('Goal Deadline', g.title),
          description: [
            'WISE',
            `Stage: ${g.stage}`,
            `Status: ${g.status}`,
            `Target Date: ${formatReadableDate(due, ctx.timezone, timing.allDay)}`,
            `Open in WISE: ${deepLink}`,
          ].join('\n'),
          ...timing,
          timezone: ctx.timezone,
          visibility: 'private',
        });
      }
    }

    if (typeof prisma.goalMilestone?.findMany === 'function') {
      const milestones = await prisma.goalMilestone.findMany({
        where: {
          goal: { studentId: ctx.studentProfileId, archivedAt: null },
          dueAt: { gte: ctx.windowStart, lte: ctx.windowEnd },
        },
        include: {
          goal: { select: { id: true, title: true } },
        },
      });

      for (const ms of milestones) {
        if (!ms.dueAt) continue;
        const due = new Date(ms.dueAt);
        const timing = buildDeadlineTiming(due, ctx.timezone);
        const isDone =
          Boolean(ms.isCompleted) || ms.status === MilestoneStatus.APPROVED;
        const isActive = !ms.archivedAt && !isDone;
        const deepLink = buildWiseDeepLink(
          ctx.frontendOrigin,
          '/student/dashboard',
        );

        out.push({
          entityType: CalendarSyncEntityType.MILESTONE,
          entityId: ms.id,
          eventPurpose: 'PRIMARY',
          category: 'goalsMilestones',
          active: isActive,
          summary: formatEventTitle('Milestone', ms.title),
          description: [
            'WISE',
            ms.goal?.title ? `Goal: ${ms.goal.title}` : null,
            `Due: ${formatReadableDate(due, ctx.timezone, timing.allDay)}`,
            `Open in WISE: ${deepLink}`,
          ]
            .filter(Boolean)
            .join('\n'),
          ...timing,
          timezone: ctx.timezone,
          visibility: 'private',
        });
      }
    }

    return out;
  },
};

export const CALENDAR_SOURCE_ADAPTERS: readonly CalendarSourceAdapter[] = [
  meetingsAdapter,
  assignmentsAdapter,
  staffTasksAdapter,
  meetingFollowUpsAdapter,
  studentRequestsAdapter,
  examsAdapter,
  applicationsAdapter,
  documentDeadlinesAdapter,
  goalsMilestonesAdapter,
];

/**
 * Collects all authorized sync candidate events for a user across enabled categories.
 */
export async function collectAllCalendarCandidates(
  prisma: PrismaService,
  ctx: CalendarSyncUserContext,
  enabledCategories: EnabledCategoriesMap,
): Promise<SyncCandidateEvent[]> {
  const activeAdapters = CALENDAR_SOURCE_ADAPTERS.filter(
    (adapter) => enabledCategories[adapter.category],
  );
  const batches = await Promise.all(
    activeAdapters.map((adapter) => adapter.collect(prisma, ctx)),
  );
  return batches.flat();
}
