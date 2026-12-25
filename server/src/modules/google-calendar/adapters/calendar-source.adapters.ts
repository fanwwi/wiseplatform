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
  formatBannerTitle,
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

function formatDetailsBlock(
  ...parts: Array<string | null | undefined>
): string | null {
  const cleaned: string[] = [];
  const seen = new Set<string>();
  for (const part of parts) {
    if (typeof part !== 'string') continue;
    const trimmed = part.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    cleaned.push(trimmed);
  }
  if (cleaned.length === 0) return null;
  const combined = cleaned.join('\n\n');
  const capped =
    combined.length > 1500 ? `${combined.slice(0, 1497)}...` : combined;
  return `Description:\n${capped}`;
}

/**
 * 1. Meetings adapter — role-based authorized meetings:
 *  - ADMIN: ALL meetings across the entire platform (students, Curators, Mentors, Admins).
 *  - CURATOR: meetings where this Curator is host OR involving any of their assigned students.
 *  - MENTOR: meetings where this Mentor is host OR involving any of their assigned students.
 *  - STUDENT: strictly meetings scheduled with/assigned to this Student.
 * Never exposes private `internalStaffNotes`.
 */
export const meetingsAdapter: CalendarSourceAdapter = {
  name: 'meetings',
  category: 'meetings',
  async collect(prisma, ctx) {
    if (typeof prisma.meeting?.findMany !== 'function') return [];

    let meetingWhere: Record<string, unknown>;
    if (ctx.role === UserRole.ADMIN) {
      meetingWhere = {};
    } else if (ctx.role === UserRole.STUDENT) {
      if (!ctx.studentProfileId) return [];
      meetingWhere = { studentId: ctx.studentProfileId };
    } else if (ctx.role === UserRole.CURATOR) {
      const orClauses: Record<string, unknown>[] = [];
      if (ctx.curatorProfileId) {
        orClauses.push({ curatorId: ctx.curatorProfileId });
      }
      if (ctx.authorizedStudentIds.length > 0) {
        orClauses.push({ studentId: { in: ctx.authorizedStudentIds } });
      }
      if (orClauses.length === 0) return [];
      meetingWhere = orClauses.length === 1 ? orClauses[0] : { OR: orClauses };
    } else if (ctx.role === UserRole.MENTOR) {
      const orClauses: Record<string, unknown>[] = [];
      if (ctx.mentorProfileId) {
        orClauses.push({ mentorId: ctx.mentorProfileId });
      }
      if (ctx.authorizedStudentIds.length > 0) {
        orClauses.push({ studentId: { in: ctx.authorizedStudentIds } });
      }
      if (orClauses.length === 0) return [];
      meetingWhere = orClauses.length === 1 ? orClauses[0] : { OR: orClauses };
    } else {
      return [];
    }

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
      if (Number.isNaN(startDate.getTime())) continue;
      let endDate = new Date(m.scheduledEndAt);
      if (Number.isNaN(endDate.getTime()) || endDate.getTime() <= startDate.getTime()) {
        const fallbackMinutes = Math.max(15, Number(m.durationMinutes) || 30);
        endDate = new Date(startDate.getTime() + fallbackMinutes * 60_000);
      }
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

      const meetingPublicNotes =
        m.notesPublished && m.meetingSummary
          ? m.meetingSummary
          : m.notes || null;
      const detailsBlock = formatDetailsBlock(meetingPublicNotes);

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
          detailsBlock,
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
      const timing = buildDeadlineTiming(due, ctx.timezone, {
        forceAllDay: true,
      });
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

      const detailsBlock = formatDetailsBlock(
        a.description,
        a.instructions,
        a.personalInstruction,
      );

      out.push({
        entityType: CalendarSyncEntityType.ASSIGNMENT,
        entityId: a.id,
        eventPurpose: 'PRIMARY',
        category: 'assignments',
        active: isActive,
        summary: formatBannerTitle(a.title, 'Assignment'),
        description: [
          'WISE',
          `Student: ${ctx.fullName}`,
          `Status: ${a.status}`,
          `Deadline: ${formatReadableDate(due, ctx.timezone, timing.allDay)}`,
          detailsBlock,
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
 * 3. Staff Personal Tasks adapter (`meetingId == null`):
 *  - ADMIN: global visibility across Admin's own personal tasks + ALL Curators' and Mentors' personal tasks.
 *  - CURATOR / MENTOR: strictly isolated to own personal tasks (`ownerUserId === ctx.userId`).
 *  - STUDENT: never synced (returns []).
 */
export const staffTasksAdapter: CalendarSourceAdapter = {
  name: 'personalTasks',
  category: 'personalTasks',
  async collect(prisma, ctx) {
    if (ctx.role === UserRole.STUDENT) return [];
    if (typeof prisma.meetingStaffTask?.findMany !== 'function') return [];

    const tasks = await prisma.meetingStaffTask.findMany({
      where: {
        ...(ctx.role === UserRole.ADMIN ? {} : { ownerUserId: ctx.userId }),
        meetingId: null,
        dueAt: { gte: ctx.windowStart, lte: ctx.windowEnd },
      },
      include: {
        ownerUser: { select: { id: true, fullName: true, role: true } },
        student: { select: { user: { select: { fullName: true } } } },
      },
    });

    const basePath = getRoleBasePath(ctx.role);
    const out: SyncCandidateEvent[] = [];

    for (const t of tasks) {
      if (!t.dueAt) continue;
      // Defensive isolation guard against mocks that ignore where.ownerUserId
      if (ctx.role !== UserRole.ADMIN && t.ownerUserId !== ctx.userId) continue;
      const due = new Date(t.dueAt);
      const timing = buildDeadlineTiming(due, ctx.timezone, {
        forceAllDay: true,
      });
      const isCompleted =
        Boolean(t.isCompleted) || t.status === StaffTaskStatus.COMPLETED;
      const isActive = !t.archivedAt && !isCompleted;
      const isOwnTask = t.ownerUserId === ctx.userId;
      const ownerRole = t.ownerUser?.role || null;
      const ownerName = t.ownerUser?.fullName || null;

      let summary: string;
      let deepLinkPath: string;
      if (isOwnTask) {
        summary = formatBannerTitle(t.title, 'Task');
        deepLinkPath = `${basePath}/assignments?tab=my-tasks`;
      } else {
        summary = formatStaffStudentTitle(ownerName || 'Staff', t.title);
        deepLinkPath =
          ownerRole === UserRole.MENTOR
            ? '/admin/assignments?tab=mentor-tasks'
            : '/admin/assignments?tab=curator-tasks';
      }

      const deepLink = buildWiseDeepLink(ctx.frontendOrigin, deepLinkPath);

      const detailsBlock = formatDetailsBlock(t.description, t.notes);

      out.push({
        entityType: CalendarSyncEntityType.STAFF_TASK,
        entityId: t.id,
        eventPurpose: isOwnTask ? 'PRIMARY' : 'ADMIN_STAFF_OVERSIGHT',
        category: 'personalTasks',
        active: isActive,
        summary,
        description: [
          'WISE',
          !isOwnTask && ownerName
            ? `Owner: ${ownerName}${ownerRole ? ` (${ownerRole})` : ''}`
            : null,
          t.student?.user?.fullName
            ? `Related student: ${t.student.user.fullName}`
            : null,
          `Priority: ${t.priority}`,
          `Due: ${formatReadableDate(due, ctx.timezone, timing.allDay)}`,
          detailsBlock,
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
 *  - ADMIN: global visibility over ALL staff private meeting follow-up tasks (`meetingId != null`).
 *  - CURATOR / MENTOR: strictly isolated to own private meeting follow-ups (`ownerUserId === ctx.userId`).
 *  - STUDENT: strictly own published student-facing MeetingFollowUpTask with `deadlineAt != null` (NEVER staff private follow-ups).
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
        const timing = buildDeadlineTiming(due, ctx.timezone, {
          forceAllDay: true,
        });
        const isActive = !f.archivedAt && !f.isCompleted && Boolean(f.isPublished);
        const deepLink = buildWiseDeepLink(
          ctx.frontendOrigin,
          `/student/meetings?meetingId=${f.meetingId}&tab=tasks`,
        );

        const detailsBlock = formatDetailsBlock(
          f.description,
          f.additionalInstructions,
        );

        out.push({
          entityType: CalendarSyncEntityType.MEETING_FOLLOW_UP,
          entityId: f.id,
          eventPurpose: 'STUDENT_FOLLOW_UP',
          category: 'meetingFollowUps',
          active: isActive,
          summary: formatBannerTitle(f.title, 'Follow-up'),
          description: [
            'WISE',
            f.meeting?.title ? `Related meeting: ${f.meeting.title}` : null,
            `Deadline: ${formatReadableDate(due, ctx.timezone, timing.allDay)}`,
            detailsBlock,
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

    if (ctx.role === UserRole.STUDENT) return [];
    if (typeof prisma.meetingStaffTask?.findMany !== 'function') return [];
    const staffFollowUps = await prisma.meetingStaffTask.findMany({
      where: {
        ...(ctx.role === UserRole.ADMIN ? {} : { ownerUserId: ctx.userId }),
        meetingId: { not: null },
        dueAt: { gte: ctx.windowStart, lte: ctx.windowEnd },
      },
      include: {
        ownerUser: { select: { id: true, fullName: true, role: true } },
        meeting: { select: { id: true, title: true } },
        student: { select: { user: { select: { fullName: true } } } },
      },
    });

    for (const f of staffFollowUps) {
      if (!f.dueAt) continue;
      if (ctx.role !== UserRole.ADMIN && f.ownerUserId !== ctx.userId) continue;
      const due = new Date(f.dueAt);
      const timing = buildDeadlineTiming(due, ctx.timezone, {
        forceAllDay: true,
      });
      const isCompleted =
        Boolean(f.isCompleted) || f.status === StaffTaskStatus.COMPLETED;
      const isActive = !f.archivedAt && !isCompleted;
      const isOwnTask = f.ownerUserId === ctx.userId;
      const ownerRole = f.ownerUser?.role || null;
      const ownerName = f.ownerUser?.fullName || null;

      const summary = isOwnTask
        ? formatBannerTitle(f.title, 'Follow-up')
        : formatStaffStudentTitle(ownerName || 'Staff', f.title);

      const deepLink = buildWiseDeepLink(
        ctx.frontendOrigin,
        f.meetingId
          ? `${basePath}/meetings?meetingId=${f.meetingId}`
          : `${basePath}/assignments?tab=my-tasks`,
      );

      const detailsBlock = formatDetailsBlock(f.description, f.notes);

      out.push({
        entityType: CalendarSyncEntityType.MEETING_FOLLOW_UP,
        entityId: f.id,
        eventPurpose: isOwnTask ? 'STAFF_FOLLOW_UP' : 'ADMIN_STAFF_FOLLOW_UP',
        category: 'meetingFollowUps',
        active: isActive,
        summary,
        description: [
          'WISE',
          !isOwnTask && ownerName
            ? `Owner: ${ownerName}${ownerRole ? ` (${ownerRole})` : ''}`
            : null,
          f.meeting?.title ? `Related meeting: ${f.meeting.title}` : null,
          f.student?.user?.fullName
            ? `Related student: ${f.student.user.fullName}`
            : null,
          `Priority: ${f.priority}`,
          `Deadline: ${formatReadableDate(due, ctx.timezone, timing.allDay)}`,
          detailsBlock,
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
 * 5. Student Requests adapter:
 *  - ADMIN: global visibility across ALL Student Requests assigned to staff (Curators & Mentors) with a real deadlineAt.
 *  - CURATOR: strictly requests assigned to this Curator.
 *  - MENTOR: strictly requests assigned to this Mentor.
 *  - STUDENT: never synced (returns []).
 * Never invents deadlines; strictly non-overlapping Curator vs Mentor ownership.
 */
export const studentRequestsAdapter: CalendarSourceAdapter = {
  name: 'studentRequests',
  category: 'studentRequests',
  async collect(prisma, ctx) {
    if (ctx.role === UserRole.STUDENT) return [];
    if (typeof prisma.studentRequest?.findMany !== 'function') return [];

    let where: Record<string, unknown> | null = null;
    if (ctx.role === UserRole.ADMIN) {
      where = {
        deadlineAt: { gte: ctx.windowStart, lte: ctx.windowEnd },
      };
    } else if (ctx.role === UserRole.CURATOR && ctx.curatorProfileId) {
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
        curator: { select: { user: { select: { fullName: true } } } },
        mentor: { select: { user: { select: { fullName: true } } } },
      },
    });

    const basePath = getRoleBasePath(ctx.role);
    const out: SyncCandidateEvent[] = [];

    for (const r of requests) {
      if (!r.deadlineAt) continue;
      const due = new Date(r.deadlineAt);
      const timing = buildDeadlineTiming(due, ctx.timezone, {
        forceAllDay: true,
      });
      const isActive =
        !r.archivedAt && r.status !== StudentRequestStatus.APPROVED;
      const assignedStaffName =
        r.targetRole === UserRole.MENTOR
          ? r.mentor?.user?.fullName
          : r.curator?.user?.fullName || r.mentor?.user?.fullName || null;
      const deepLink = buildWiseDeepLink(
        ctx.frontendOrigin,
        `${basePath}/students/${r.studentId}?tab=requests`,
      );

      const detailsBlock = formatDetailsBlock(r.description);

      out.push({
        entityType: CalendarSyncEntityType.STUDENT_REQUEST,
        entityId: r.id,
        eventPurpose:
          ctx.role === UserRole.ADMIN ? 'ADMIN_STAFF_REQUEST' : 'PRIMARY',
        category: 'studentRequests',
        active: isActive,
        summary: r.student?.user?.fullName
          ? formatStaffStudentTitle(r.student.user.fullName, r.title)
          : formatBannerTitle(r.title, 'Student Request'),
        description: [
          'WISE',
          r.student?.user?.fullName
            ? `Student: ${r.student.user.fullName}`
            : null,
          ctx.role === UserRole.ADMIN && assignedStaffName
            ? `Assigned to: ${assignedStaffName}`
            : null,
          `Status: ${r.status}`,
          `Due: ${formatReadableDate(due, ctx.timezone, timing.allDay)}`,
          detailsBlock,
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
              formatDetailsBlock(exam.notes),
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
          const timing = buildDeadlineTiming(regDt, ctx.timezone, {
            forceAllDay: true,
          });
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
      const timing = buildDeadlineTiming(due, ctx.timezone, {
        forceAllDay: true,
      });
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
        summary: formatBannerTitle(titleName, 'University Application'),
        description: [
          'WISE',
          `University: ${titleName}`,
          app.program?.name ? `Program: ${app.program.name}` : null,
          `Type: ${app.applicationType}`,
          `Deadline: ${formatReadableDate(due, ctx.timezone, timing.allDay)}`,
          formatDetailsBlock(app.notes),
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
        const timing = buildDeadlineTiming(due, ctx.timezone, {
          forceAllDay: true,
        });
        const isDone =
          req.status === RequirementStatus.COMPLETED ||
          req.status === RequirementStatus.SUBMITTED ||
          req.status === RequirementStatus.WAIVED;
        const isActive = !req.archivedAt && !isDone;
        const isDoc = DOCUMENT_REQUIREMENT_TYPES.has(req.requirementType);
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
          summary: formatBannerTitle(
            req.title,
            isDoc ? 'Document Deadline' : 'Application Requirement',
          ),
          description: [
            'WISE',
            req.application?.university?.name
              ? `University: ${req.application.university.name}`
              : null,
            `Due: ${formatReadableDate(due, ctx.timezone, timing.allDay)}`,
            formatDetailsBlock(req.description, req.notes),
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
        const timing = buildDeadlineTiming(due, ctx.timezone, {
          forceAllDay: true,
        });
        const isActive = !d.archivedAt && !d.isCompleted;
        const isDocCategory = /doc|transcript|rec|cert|financial/i.test(
          d.category || '',
        );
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
          summary: formatBannerTitle(
            d.title,
            isDocCategory ? 'Document Deadline' : 'Deadline',
          ),
          description: [
            'WISE',
            d.category ? `Category: ${d.category}` : null,
            `Due: ${formatReadableDate(due, ctx.timezone, timing.allDay)}`,
            formatDetailsBlock(d.notes),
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
        const timing = buildDeadlineTiming(due, ctx.timezone, {
          forceAllDay: true,
        });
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
          summary: formatBannerTitle(g.title, 'Goal'),
          description: [
            'WISE',
            `Stage: ${g.stage}`,
            `Status: ${g.status}`,
            `Target Date: ${formatReadableDate(due, ctx.timezone, timing.allDay)}`,
            formatDetailsBlock(g.description),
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
        const timing = buildDeadlineTiming(due, ctx.timezone, {
          forceAllDay: true,
        });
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
          summary: formatBannerTitle(ms.title, 'Milestone'),
          description: [
            'WISE',
            ms.goal?.title ? `Goal: ${ms.goal.title}` : null,
            `Due: ${formatReadableDate(due, ctx.timezone, timing.allDay)}`,
            formatDetailsBlock(ms.description),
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

// =============================================================================
// STAFF AUTHORIZED STUDENT ACADEMIC ADAPTERS (CURATOR / MENTOR / ADMIN)
// Strictly scoped to server-resolved `ctx.authorizedStudentIds` (never trusts
// frontend IDs; independent `STUDENT_ACADEMIC` eventPurpose per recipient).
// =============================================================================

function formatStaffStudentTitle(
  personName: string,
  itemTitle: string,
): string {
  const cleanPerson = (personName || 'Student').trim();
  const cleanItem = (itemTitle || 'Untitled').trim();
  const combined = `${cleanPerson} — ${cleanItem}`;
  return combined.length > 130 ? `${combined.slice(0, 127)}...` : combined;
}

function getStaffStudentTabLink(
  ctx: CalendarSyncUserContext,
  studentId: string,
  tab: string,
): string {
  const basePath = getRoleBasePath(ctx.role);
  return buildWiseDeepLink(
    ctx.frontendOrigin,
    `${basePath}/students/${studentId}?tab=${tab}`,
  );
}

/**
 * 10. Staff — Authorized Student Assignments & Homework (`studentAssignments`).
 */
export const staffStudentAssignmentsAdapter: CalendarSourceAdapter = {
  name: 'staffStudentAssignments',
  category: 'studentAssignments',
  async collect(prisma, ctx) {
    if (ctx.role === UserRole.STUDENT || ctx.authorizedStudentIds.length === 0) {
      return [];
    }
    if (typeof prisma.studentAssignment?.findMany !== 'function') return [];

    const assignments = await prisma.studentAssignment.findMany({
      where: {
        studentId: { in: ctx.authorizedStudentIds },
        currentDeadlineAt: { gte: ctx.windowStart, lte: ctx.windowEnd },
      },
      include: {
        student: { select: { id: true, user: { select: { fullName: true } } } },
      },
    });

    const out: SyncCandidateEvent[] = [];
    for (const a of assignments) {
      if (!a.currentDeadlineAt) continue;
      const studentName = a.student?.user?.fullName || 'Student';
      const due = new Date(a.currentDeadlineAt);
      const timing = buildDeadlineTiming(due, ctx.timezone, {
        forceAllDay: true,
      });
      const isActive =
        !a.archivedAt &&
        a.status !== AssignmentStatus.APPROVED &&
        a.status !== AssignmentStatus.SUBMITTED &&
        a.status !== AssignmentStatus.UNDER_REVIEW &&
        a.status !== AssignmentStatus.REQUIRES_CHECK;

      const deepLink = getStaffStudentTabLink(ctx, a.studentId, 'assignments');
      out.push({
        entityType: CalendarSyncEntityType.ASSIGNMENT,
        entityId: a.id,
        eventPurpose: 'STUDENT_ACADEMIC',
        category: 'studentAssignments',
        active: isActive,
        summary: formatStaffStudentTitle(studentName, a.title),
        description: [
          `Student: ${studentName}`,
          'Type: Assignment / Homework',
          `Status: ${a.status}`,
          `Due date: ${formatReadableDate(due, ctx.timezone, timing.allDay)}`,
          formatDetailsBlock(a.description, a.instructions, a.personalInstruction),
          'Platform: WISE',
          `Open assignment in WISE: ${deepLink}`,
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
 * 11. Staff — Authorized Student Document & Standalone Academic Deadlines (`studentDeadlines`).
 * Excludes assignment-linked Deadline rows to guarantee zero duplication with `studentAssignments`.
 */
export const staffStudentDeadlinesAdapter: CalendarSourceAdapter = {
  name: 'staffStudentDeadlines',
  category: 'studentDeadlines',
  async collect(prisma, ctx) {
    if (ctx.role === UserRole.STUDENT || ctx.authorizedStudentIds.length === 0) {
      return [];
    }
    const out: SyncCandidateEvent[] = [];

    if (typeof prisma.applicationRequirement?.findMany === 'function') {
      const requirements = await prisma.applicationRequirement.findMany({
        where: {
          application: {
            studentId: { in: ctx.authorizedStudentIds },
            archivedAt: null,
          },
          dueAt: { gte: ctx.windowStart, lte: ctx.windowEnd },
        },
        include: {
          application: {
            select: {
              id: true,
              studentId: true,
              university: { select: { name: true } },
              student: {
                select: { id: true, user: { select: { fullName: true } } },
              },
            },
          },
        },
      });

      for (const req of requirements) {
        if (!req.dueAt || !req.application) continue;
        const studentName = req.application.student?.user?.fullName || 'Student';
        const due = new Date(req.dueAt);
        const timing = buildDeadlineTiming(due, ctx.timezone, {
          forceAllDay: true,
        });
        const isActive =
          !req.archivedAt &&
          req.status !== RequirementStatus.COMPLETED &&
          req.status !== RequirementStatus.WAIVED;
        const deepLink = getStaffStudentTabLink(
          ctx,
          req.application.studentId,
          'universities',
        );

        out.push({
          entityType: CalendarSyncEntityType.DOCUMENT_DEADLINE,
          entityId: req.id,
          eventPurpose: 'STUDENT_ACADEMIC',
          category: 'studentDeadlines',
          active: isActive,
          summary: formatStaffStudentTitle(studentName, req.title),
          description: [
            `Student: ${studentName}`,
            'Type: Document / Application Requirement',
            req.application.university?.name
              ? `University: ${req.application.university.name}`
              : null,
            `Due date: ${formatReadableDate(due, ctx.timezone, timing.allDay)}`,
            formatDetailsBlock(req.description, req.notes),
            'Platform: WISE',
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
          studentId: { in: ctx.authorizedStudentIds },
          assignmentId: null,
          currentDueAt: { gte: ctx.windowStart, lte: ctx.windowEnd },
        },
        include: {
          student: { select: { id: true, user: { select: { fullName: true } } } },
        },
      });

      for (const d of deadlines) {
        if (d.assignmentId) continue;
        const studentName = d.student?.user?.fullName || 'Student';
        const due = new Date(d.currentDueAt);
        const timing = buildDeadlineTiming(due, ctx.timezone, {
          forceAllDay: true,
        });
        const isActive = !d.archivedAt && !d.isCompleted;
        const deepLink = getStaffStudentTabLink(ctx, d.studentId, 'deadlines');

        out.push({
          entityType: CalendarSyncEntityType.DEADLINE,
          entityId: d.id,
          eventPurpose: 'STUDENT_ACADEMIC',
          category: 'studentDeadlines',
          active: isActive,
          summary: formatStaffStudentTitle(studentName, d.title),
          description: [
            `Student: ${studentName}`,
            `Type: ${d.category || 'Academic Deadline'}`,
            `Due date: ${formatReadableDate(due, ctx.timezone, timing.allDay)}`,
            formatDetailsBlock(d.notes),
            'Platform: WISE',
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

    if (typeof prisma.meetingFollowUpTask?.findMany === 'function') {
      const studentFollowUps = await prisma.meetingFollowUpTask.findMany({
        where: {
          studentId: { in: ctx.authorizedStudentIds },
          isPublished: true,
          deadlineAt: { gte: ctx.windowStart, lte: ctx.windowEnd },
        },
        include: {
          meeting: { select: { id: true, title: true } },
          student: { select: { id: true, user: { select: { fullName: true } } } },
        },
      });

      for (const f of studentFollowUps) {
        if (!f.deadlineAt) continue;
        const studentName = f.student?.user?.fullName || 'Student';
        const due = new Date(f.deadlineAt);
        const timing = buildDeadlineTiming(due, ctx.timezone, {
          forceAllDay: true,
        });
        const isActive = !f.archivedAt && !f.isCompleted && Boolean(f.isPublished);
        const deepLink = buildWiseDeepLink(
          ctx.frontendOrigin,
          `${getRoleBasePath(ctx.role)}/meetings?meetingId=${f.meetingId}&tab=tasks`,
        );

        out.push({
          entityType: CalendarSyncEntityType.MEETING_FOLLOW_UP,
          entityId: f.id,
          eventPurpose: 'STUDENT_ACADEMIC',
          category: 'studentDeadlines',
          active: isActive,
          summary: formatStaffStudentTitle(studentName, f.title),
          description: [
            `Student: ${studentName}`,
            'Type: Published Student Meeting Follow-up',
            f.meeting?.title ? `Related meeting: ${f.meeting.title}` : null,
            `Due date: ${formatReadableDate(due, ctx.timezone, timing.allDay)}`,
            formatDetailsBlock(f.description, f.additionalInstructions),
            'Platform: WISE',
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
 * 12. Staff — Authorized Student Exams (`studentExams`).
 */
export const staffStudentExamsAdapter: CalendarSourceAdapter = {
  name: 'staffStudentExams',
  category: 'studentExams',
  async collect(prisma, ctx) {
    if (ctx.role === UserRole.STUDENT || ctx.authorizedStudentIds.length === 0) {
      return [];
    }
    if (typeof prisma.testScore?.findMany !== 'function') return [];

    const tests = await prisma.testScore.findMany({
      where: {
        studentId: { in: ctx.authorizedStudentIds },
        OR: [
          { testDate: { gte: ctx.windowStart, lte: ctx.windowEnd } },
          { registrationDate: { gte: ctx.windowStart, lte: ctx.windowEnd } },
        ],
      },
      include: {
        student: { select: { id: true, user: { select: { fullName: true } } } },
      },
    });

    const out: SyncCandidateEvent[] = [];
    for (const t of tests) {
      const studentName = t.student?.user?.fullName || 'Student';
      const examLabel = t.name?.trim() || String(t.testType);
      const isActive = !t.archivedAt && t.resultStatus !== 'CANCELLED';
      const deepLink = getStaffStudentTabLink(ctx, t.studentId, 'academic');

      if (t.testDate) {
        const dt = new Date(t.testDate);
        if (dt >= ctx.windowStart && dt <= ctx.windowEnd) {
          const timing = buildDeadlineTiming(dt, ctx.timezone, {
            durationMinutes: 120,
          });
          out.push({
            entityType: CalendarSyncEntityType.EXAM,
            entityId: t.id,
            eventPurpose: 'STUDENT_ACADEMIC',
            category: 'studentExams',
            active: isActive,
            summary: formatStaffStudentTitle(studentName, examLabel),
            description: [
              `Student: ${studentName}`,
              `Type: Exam (${t.testType})`,
              `Date: ${formatReadableDate(dt, ctx.timezone, timing.allDay)}`,
              formatDetailsBlock(t.notes),
              'Platform: WISE',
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

      if (t.registrationDate) {
        const regDt = new Date(t.registrationDate);
        if (regDt >= ctx.windowStart && regDt <= ctx.windowEnd) {
          const timing = buildDeadlineTiming(regDt, ctx.timezone, {
            forceAllDay: true,
          });
          out.push({
            entityType: CalendarSyncEntityType.EXAM,
            entityId: t.id,
            eventPurpose: 'STUDENT_ACADEMIC_REGISTRATION',
            category: 'studentExams',
            active: isActive,
            summary: formatStaffStudentTitle(
              studentName,
              `${examLabel} Registration`,
            ),
            description: [
              `Student: ${studentName}`,
              `Type: Exam Registration Deadline (${t.testType})`,
              `Due date: ${formatReadableDate(regDt, ctx.timezone, timing.allDay)}`,
              'Platform: WISE',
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
 * 13. Staff — Authorized Student University Application Deadlines (`studentApplications`).
 */
export const staffStudentApplicationsAdapter: CalendarSourceAdapter = {
  name: 'staffStudentApplications',
  category: 'studentApplications',
  async collect(prisma, ctx) {
    if (ctx.role === UserRole.STUDENT || ctx.authorizedStudentIds.length === 0) {
      return [];
    }
    if (typeof prisma.universityApplication?.findMany !== 'function') return [];

    const apps = await prisma.universityApplication.findMany({
      where: {
        studentId: { in: ctx.authorizedStudentIds },
        deadlineAt: { gte: ctx.windowStart, lte: ctx.windowEnd },
      },
      include: {
        university: { select: { name: true } },
        program: { select: { name: true } },
        student: { select: { id: true, user: { select: { fullName: true } } } },
      },
    });

    const out: SyncCandidateEvent[] = [];
    for (const app of apps) {
      if (!app.deadlineAt) continue;
      const studentName = app.student?.user?.fullName || 'Student';
      const due = new Date(app.deadlineAt);
      const timing = buildDeadlineTiming(due, ctx.timezone, {
        forceAllDay: true,
      });
      const isClosed =
        app.status === ApplicationStatus.SUBMITTED ||
        app.status === ApplicationStatus.ACCEPTED ||
        app.status === ApplicationStatus.REJECTED;
      const isActive = !app.archivedAt && !isClosed;
      const uniName = app.university?.name || 'University Application';
      const deepLink = getStaffStudentTabLink(ctx, app.studentId, 'universities');

      out.push({
        entityType: CalendarSyncEntityType.APPLICATION,
        entityId: app.id,
        eventPurpose: 'STUDENT_ACADEMIC',
        category: 'studentApplications',
        active: isActive,
        summary: formatStaffStudentTitle(studentName, uniName),
        description: [
          `Student: ${studentName}`,
          'Type: University Application Deadline',
          `University: ${uniName}`,
          app.program?.name || app.intendedProgramName
            ? `Program: ${app.program?.name || app.intendedProgramName}`
            : null,
          `Status: ${app.status}`,
          `Due date: ${formatReadableDate(due, ctx.timezone, timing.allDay)}`,
          formatDetailsBlock(app.notes),
          'Platform: WISE',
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
 * 14. Staff — Authorized Student Goals & Milestones (`studentGoalsMilestones`).
 */
export const staffStudentGoalsMilestonesAdapter: CalendarSourceAdapter = {
  name: 'staffStudentGoalsMilestones',
  category: 'studentGoalsMilestones',
  async collect(prisma, ctx) {
    if (ctx.role === UserRole.STUDENT || ctx.authorizedStudentIds.length === 0) {
      return [];
    }
    const out: SyncCandidateEvent[] = [];

    if (typeof prisma.goal?.findMany === 'function') {
      const goals = await prisma.goal.findMany({
        where: {
          studentId: { in: ctx.authorizedStudentIds },
          targetDate: { gte: ctx.windowStart, lte: ctx.windowEnd },
        },
        include: {
          student: { select: { id: true, user: { select: { fullName: true } } } },
        },
      });

      for (const g of goals) {
        if (!g.targetDate) continue;
        const studentName = g.student?.user?.fullName || 'Student';
        const due = new Date(g.targetDate);
        const timing = buildDeadlineTiming(due, ctx.timezone, {
          forceAllDay: true,
        });
        const isActive = !g.archivedAt && g.status !== GoalStatus.COMPLETED;
        const deepLink = getStaffStudentTabLink(ctx, g.studentId, 'goals');

        out.push({
          entityType: CalendarSyncEntityType.GOAL,
          entityId: g.id,
          eventPurpose: 'STUDENT_ACADEMIC',
          category: 'studentGoalsMilestones',
          active: isActive,
          summary: formatStaffStudentTitle(studentName, g.title),
          description: [
            `Student: ${studentName}`,
            'Type: Student Goal Deadline',
            `Status: ${g.status}`,
            `Due date: ${formatReadableDate(due, ctx.timezone, timing.allDay)}`,
            formatDetailsBlock(g.description),
            'Platform: WISE',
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

    if (typeof prisma.goalMilestone?.findMany === 'function') {
      const milestones = await prisma.goalMilestone.findMany({
        where: {
          goal: {
            studentId: { in: ctx.authorizedStudentIds },
            archivedAt: null,
          },
          dueAt: { gte: ctx.windowStart, lte: ctx.windowEnd },
        },
        include: {
          goal: {
            select: {
              id: true,
              title: true,
              studentId: true,
              student: {
                select: { id: true, user: { select: { fullName: true } } },
              },
            },
          },
        },
      });

      for (const ms of milestones) {
        if (!ms.dueAt || !ms.goal) continue;
        const studentName = ms.goal.student?.user?.fullName || 'Student';
        const due = new Date(ms.dueAt);
        const timing = buildDeadlineTiming(due, ctx.timezone, {
          forceAllDay: true,
        });
        const isDone =
          Boolean(ms.isCompleted) || ms.status === MilestoneStatus.APPROVED;
        const isActive = !ms.archivedAt && !isDone;
        const deepLink = getStaffStudentTabLink(ctx, ms.goal.studentId, 'goals');

        out.push({
          entityType: CalendarSyncEntityType.MILESTONE,
          entityId: ms.id,
          eventPurpose: 'STUDENT_ACADEMIC',
          category: 'studentGoalsMilestones',
          active: isActive,
          summary: formatStaffStudentTitle(studentName, ms.title),
          description: [
            `Student: ${studentName}`,
            'Type: Student Milestone Deadline',
            ms.goal.title ? `Goal: ${ms.goal.title}` : null,
            `Due date: ${formatReadableDate(due, ctx.timezone, timing.allDay)}`,
            formatDetailsBlock(ms.description),
            'Platform: WISE',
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
  staffStudentAssignmentsAdapter,
  staffStudentDeadlinesAdapter,
  staffStudentExamsAdapter,
  staffStudentApplicationsAdapter,
  staffStudentGoalsMilestonesAdapter,
];

/**
 * Collects all authorized sync candidate events for a user across enabled categories,
 * deduplicated strictly by (entityType, entityId, eventPurpose).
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
  const deduped = new Map<string, SyncCandidateEvent>();
  for (const item of batches.flat()) {
    const key = `${item.entityType}:${item.entityId}:${item.eventPurpose}`;
    if (!deduped.has(key)) {
      deduped.set(key, item);
    }
  }
  return Array.from(deduped.values());
}
