import { BadRequestException, ForbiddenException } from '@nestjs/common';
import {
  AssignmentStatus,
  CuratorAssignmentRole,
  MeetingStatus,
  PriorityLevel,
  StaffTaskStatus,
  StudentRequestStatus,
  StudentRequestType,
  StudentStatus,
  UserRole,
} from '@prisma/client';
import { ROLES_KEY } from '../common/decorators/roles.decorator';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { OwnershipService } from '../common/services/ownership.service';
import { AssignmentsService } from './assignments/assignments.service';
import { AdminAssignmentsController } from './meetings/admin-assignments.controller';
import { MeetingsService } from './meetings/meetings.service';
import { RequestsService } from './requests/requests.service';

/**
 * WISE — Admin Assignments 3-Tab Data Separation, Reassignment & RBAC Suite
 *
 * Essential business invariant verified across all tests:
 *  - Students tab      = work completed by students (StudentAssignment)
 *  - Curator Tasks tab = operational work completed by curators (MeetingStaffTask + Curator StudentRequest)
 *  - Mentor Tasks tab  = operational work completed by mentors (MeetingStaffTask + Mentor StudentRequest)
 * Zero overlap, zero duplication, strict RBAC, and preserved staff privacy.
 */
describe('WISE — Admin Assignments 3-Tab Separation (Students, Curator Tasks, Mentor Tasks)', () => {
  const adminActor: AuthenticatedUser = {
    id: '00000000-0000-4000-8000-000000000001',
    email: 'admin@wise.edu',
    fullName: 'Platform Admin',
    role: UserRole.ADMIN,
    timezone: 'UTC',
    studentProfileId: null,
    curatorProfileId: null,
    mentorProfileId: null,
  };

  const curatorA: AuthenticatedUser = {
    id: '00000000-0000-4000-8000-000000000011',
    email: 'curatorA@wise.edu',
    fullName: 'Amina Curator A',
    role: UserRole.CURATOR,
    timezone: 'Asia/Bishkek',
    studentProfileId: null,
    curatorProfileId: '10000000-0000-4000-8000-000000000011',
    mentorProfileId: null,
  };

  const curatorB: AuthenticatedUser = {
    id: '00000000-0000-4000-8000-000000000012',
    email: 'curatorB@wise.edu',
    fullName: 'Daniel Curator B',
    role: UserRole.CURATOR,
    timezone: 'Asia/Bishkek',
    studentProfileId: null,
    curatorProfileId: '10000000-0000-4000-8000-000000000012',
    mentorProfileId: null,
  };

  const mentorA: AuthenticatedUser = {
    id: '00000000-0000-4000-8000-000000000021',
    email: 'mentorA@wise.edu',
    fullName: 'Nadia Mentor A',
    role: UserRole.MENTOR,
    timezone: 'Asia/Bishkek',
    studentProfileId: null,
    curatorProfileId: null,
    mentorProfileId: '20000000-0000-4000-8000-000000000021',
  };

  const mentorB: AuthenticatedUser = {
    id: '00000000-0000-4000-8000-000000000022',
    email: 'mentorB@wise.edu',
    fullName: 'Timur Mentor B',
    role: UserRole.MENTOR,
    timezone: 'Asia/Bishkek',
    studentProfileId: null,
    curatorProfileId: null,
    mentorProfileId: '20000000-0000-4000-8000-000000000022',
  };

  const studentA: AuthenticatedUser = {
    id: '00000000-0000-4000-8000-000000000101',
    email: 'studentA@wise.edu',
    fullName: 'Alina Student',
    role: UserRole.STUDENT,
    timezone: 'UTC',
    studentProfileId: '30000000-0000-4000-8000-000000000101',
    curatorProfileId: null,
    mentorProfileId: null,
  };

  const studentB: AuthenticatedUser = {
    id: '00000000-0000-4000-8000-000000000102',
    email: 'studentB@wise.edu',
    fullName: 'Bakyt Student',
    role: UserRole.STUDENT,
    timezone: 'UTC',
    studentProfileId: '30000000-0000-4000-8000-000000000102',
    curatorProfileId: null,
    mentorProfileId: null,
  };

  function createHarness() {
    const db = {
      curatorAssignments: [
        {
          id: 'csa-1',
          curatorId: curatorA.curatorProfileId!,
          studentId: studentA.studentProfileId!,
          assignmentRole: CuratorAssignmentRole.PRIMARY,
          isActive: true,
          assignedAt: new Date(),
        },
        {
          id: 'csa-2',
          curatorId: curatorB.curatorProfileId!,
          studentId: studentB.studentProfileId!,
          assignmentRole: CuratorAssignmentRole.PRIMARY,
          isActive: true,
          assignedAt: new Date(),
        },
      ] as any[],
      mentorAssignments: [
        {
          id: 'msa-1',
          mentorId: mentorA.mentorProfileId!,
          studentId: studentA.studentProfileId!,
          isActive: true,
          assignedAt: new Date(),
        },
        {
          id: 'msa-2',
          mentorId: mentorB.mentorProfileId!,
          studentId: studentB.studentProfileId!,
          isActive: true,
          assignedAt: new Date(),
        },
      ] as any[],
      assignments: [] as any[],
      staffTasks: [] as any[],
      requests: [] as any[],
      meetings: [
        {
          id: '40000000-0000-4000-8000-000000000011',
          title: 'Curator A Review Call',
          curatorId: curatorA.curatorProfileId!,
          mentorId: null,
          studentId: studentA.studentProfileId!,
          scheduledStartAt: new Date('2027-02-01T10:00:00Z'),
          scheduledEndAt: new Date('2027-02-01T10:30:00Z'),
          status: MeetingStatus.COMPLETED,
          archivedAt: null,
        },
        {
          id: '40000000-0000-4000-8000-000000000021',
          title: 'Mentor A Career Session',
          curatorId: null,
          mentorId: mentorA.mentorProfileId!,
          studentId: studentA.studentProfileId!,
          scheduledStartAt: new Date('2027-02-02T10:00:00Z'),
          scheduledEndAt: new Date('2027-02-02T10:30:00Z'),
          status: MeetingStatus.COMPLETED,
          archivedAt: null,
        },
      ] as any[],
      activityLogs: [] as any[],
      notifications: [] as any[],
    };

    const usersById: Record<string, any> = {
      [adminActor.id]: {
        id: adminActor.id,
        fullName: adminActor.fullName,
        initials: 'PA',
        email: adminActor.email,
        role: UserRole.ADMIN,
        isActive: true,
        archivedAt: null,
      },
      [curatorA.id]: {
        id: curatorA.id,
        fullName: curatorA.fullName,
        initials: 'AC',
        email: curatorA.email,
        role: UserRole.CURATOR,
        isActive: true,
        archivedAt: null,
        curatorProfile: { id: curatorA.curatorProfileId },
      },
      [curatorB.id]: {
        id: curatorB.id,
        fullName: curatorB.fullName,
        initials: 'DC',
        email: curatorB.email,
        role: UserRole.CURATOR,
        isActive: true,
        archivedAt: null,
        curatorProfile: { id: curatorB.curatorProfileId },
      },
      [mentorA.id]: {
        id: mentorA.id,
        fullName: mentorA.fullName,
        initials: 'NM',
        email: mentorA.email,
        role: UserRole.MENTOR,
        isActive: true,
        archivedAt: null,
        mentorProfile: { id: mentorA.mentorProfileId },
      },
      [mentorB.id]: {
        id: mentorB.id,
        fullName: mentorB.fullName,
        initials: 'TM',
        email: mentorB.email,
        role: UserRole.MENTOR,
        isActive: true,
        archivedAt: null,
        mentorProfile: { id: mentorB.mentorProfileId },
      },
      [studentA.id]: {
        id: studentA.id,
        fullName: studentA.fullName,
        initials: 'AS',
        email: studentA.email,
        role: UserRole.STUDENT,
        isActive: true,
        archivedAt: null,
      },
      [studentB.id]: {
        id: studentB.id,
        fullName: studentB.fullName,
        initials: 'BS',
        email: studentB.email,
        role: UserRole.STUDENT,
        isActive: true,
        archivedAt: null,
      },
    };

    const curatorProfiles: Record<string, any> = {
      [curatorA.curatorProfileId!]: {
        id: curatorA.curatorProfileId!,
        userId: curatorA.id,
        archivedAt: null,
        user: usersById[curatorA.id],
      },
      [curatorB.curatorProfileId!]: {
        id: curatorB.curatorProfileId!,
        userId: curatorB.id,
        archivedAt: null,
        user: usersById[curatorB.id],
      },
    };

    const mentorProfiles: Record<string, any> = {
      [mentorA.mentorProfileId!]: {
        id: mentorA.mentorProfileId!,
        userId: mentorA.id,
        archivedAt: null,
        user: usersById[mentorA.id],
      },
      [mentorB.mentorProfileId!]: {
        id: mentorB.mentorProfileId!,
        userId: mentorB.id,
        archivedAt: null,
        user: usersById[mentorB.id],
      },
    };

    const studentProfiles: Record<string, any> = {
      [studentA.studentProfileId!]: {
        id: studentA.studentProfileId!,
        userId: studentA.id,
        status: StudentStatus.ACTIVE,
        archivedAt: null,
        user: usersById[studentA.id],
      },
      [studentB.studentProfileId!]: {
        id: studentB.studentProfileId!,
        userId: studentB.id,
        status: StudentStatus.ACTIVE,
        archivedAt: null,
        user: usersById[studentB.id],
      },
    };

    const hydrateStudent = (studentId: string) => {
      const s = studentProfiles[studentId];
      if (!s) return null;
      return {
        ...s,
        curatorAssignments: db.curatorAssignments
          .filter((c) => c.studentId === studentId && c.isActive)
          .map((c) => ({ ...c, curator: curatorProfiles[c.curatorId] })),
        mentorAssignments: db.mentorAssignments
          .filter((m) => m.studentId === studentId && m.isActive)
          .map((m) => ({ ...m, mentor: mentorProfiles[m.mentorId] })),
      };
    };

    const hydrateAssignment = (row: any) => ({
      ...row,
      assignedBy: usersById[row.assignedById] ?? null,
      responsibleReviewer: row.responsibleReviewerId
        ? usersById[row.responsibleReviewerId] ?? null
        : null,
      curator: row.curatorId ? curatorProfiles[row.curatorId] ?? null : null,
      mentor: row.mentorId ? mentorProfiles[row.mentorId] ?? null : null,
      student: hydrateStudent(row.studentId),
      submissions: [],
      reviews: [],
      reviewComments: [],
      checklistItems: [],
      category: { id: 'cat-1', name: 'Essays' },
      goal: null,
      milestone: null,
      meeting: row.meetingId
        ? db.meetings.find((m) => m.id === row.meetingId) ?? null
        : null,
      template: null,
    });

    const hydrateStaffTask = (t: any) => ({
      ...t,
      ownerUser: usersById[t.ownerUserId] ?? null,
      meeting: t.meetingId
        ? (() => {
            const m = db.meetings.find((x) => x.id === t.meetingId);
            return m ? { ...m, student: hydrateStudent(m.studentId) } : null;
          })()
        : null,
      student: t.studentId ? hydrateStudent(t.studentId) : null,
    });

    const hydrateRequest = (r: any) => ({
      ...r,
      student: hydrateStudent(r.studentId),
      curator: r.curatorId ? curatorProfiles[r.curatorId] ?? null : null,
      mentor: r.mentorId ? mentorProfiles[r.mentorId] ?? null : null,
      category: { id: 'rcat-1', nameEn: 'Essay Review', nameRu: 'Проверка эссе', color: '#2563eb', isActive: true },
      reviewedBy: r.reviewedById ? usersById[r.reviewedById] ?? null : null,
      attachments: [],
    });

    const matchesWhere = (row: any, where: any): boolean => {
      if (!where) return true;
      for (const [key, cond] of Object.entries(where)) {
        if (cond === undefined) continue;
        if (key === 'AND') {
          const list = Array.isArray(cond) ? cond : [cond];
          if (!list.every((c) => matchesWhere(row, c))) return false;
          continue;
        }
        if (key === 'OR') {
          const list = Array.isArray(cond) ? cond : [cond];
          if (!list.some((c) => matchesWhere(row, c))) return false;
          continue;
        }
        if (key === 'ownerUser' && typeof cond === 'object' && cond !== null) {
          const u = usersById[row.ownerUserId];
          if ((cond as any).role && u?.role !== (cond as any).role) return false;
          continue;
        }
        if (key === 'curator' && typeof cond === 'object' && cond !== null) {
          const cp = row.curatorId ? curatorProfiles[row.curatorId] : null;
          if ((cond as any).userId && cp?.userId !== (cond as any).userId) return false;
          continue;
        }
        if (key === 'mentor' && typeof cond === 'object' && cond !== null) {
          const mp = row.mentorId ? mentorProfiles[row.mentorId] : null;
          if ((cond as any).userId && mp?.userId !== (cond as any).userId) return false;
          continue;
        }

        const val = row[key];
        if (cond === null) {
          if (val !== null && val !== undefined) return false;
        } else if (typeof cond === 'object') {
          const obj = cond as Record<string, any>;
          if ('in' in obj && !obj.in.includes(val)) return false;
          if ('not' in obj) {
            if (obj.not === null && (val === null || val === undefined)) return false;
            if (obj.not !== null && val === obj.not) return false;
          }
        } else if (val !== cond) {
          return false;
        }
      }
      return true;
    };

    let seq = 1;
    const nextUuid = (prefix: string) =>
      `${prefix}-0000-4000-8000-${String(seq++).padStart(12, '0')}`;

    const prismaMock: any = {
      $transaction: jest.fn(async (fn: any) => fn(prismaMock)),
      user: {
        findFirst: jest.fn(async ({ where }: any) => {
          const found = Object.values(usersById).find((u) => matchesWhere(u, where));
          return found ?? null;
        }),
      },
      curatorProfile: {
        findFirst: jest.fn(async ({ where }: any) => {
          const found = Object.values(curatorProfiles).find((c) => matchesWhere(c, where));
          return found ?? null;
        }),
      },
      mentorProfile: {
        findFirst: jest.fn(async ({ where }: any) => {
          const found = Object.values(mentorProfiles).find((m) => matchesWhere(m, where));
          return found ?? null;
        }),
      },
      studentProfile: {
        findFirst: jest.fn(async ({ where }: any) => {
          const s = Object.values(studentProfiles).find((sp) => matchesWhere(sp, where));
          return s ? hydrateStudent(s.id) : null;
        }),
        findUnique: jest.fn(async ({ where }: any) => hydrateStudent(where.id)),
        update: jest.fn(async ({ where, data }: any) => {
          if (studentProfiles[where.id]) {
            Object.assign(studentProfiles[where.id], data);
          }
          return hydrateStudent(where.id);
        }),
      },
      curatorStudentAssignment: {
        findMany: jest.fn(async ({ where }: any) =>
          db.curatorAssignments.filter((c) => matchesWhere(c, where)),
        ),
        findFirst: jest.fn(async ({ where }: any) =>
          db.curatorAssignments.find((c) => matchesWhere(c, where)) ?? null,
        ),
      },
      mentorStudentAssignment: {
        findMany: jest.fn(async ({ where }: any) =>
          db.mentorAssignments.filter((m) => matchesWhere(m, where)),
        ),
        findFirst: jest.fn(async ({ where }: any) =>
          db.mentorAssignments.find((m) => matchesWhere(m, where)) ?? null,
        ),
      },
      studentAssignment: {
        findMany: jest.fn(async ({ where }: any) =>
          db.assignments.filter((a) => matchesWhere(a, where)).map(hydrateAssignment),
        ),
        findFirst: jest.fn(async ({ where }: any) => {
          const found = db.assignments.find((a) => matchesWhere(a, where));
          return found ? hydrateAssignment(found) : null;
        }),
        findUniqueOrThrow: jest.fn(async ({ where }: any) => {
          const found = db.assignments.find((a) => a.id === where.id);
          if (!found) throw new Error(`Assignment ${where.id} not found`);
          return hydrateAssignment(found);
        }),
        count: jest.fn(async ({ where }: any) =>
          db.assignments.filter((a) => matchesWhere(a, where)).length,
        ),
        create: jest.fn(async ({ data }: any) => {
          const row = {
            id: nextUuid('50000000'),
            status: AssignmentStatus.ASSIGNED,
            priority: PriorityLevel.MEDIUM,
            missedDeadlineCount: 0,
            rescheduleCount: 0,
            revisionCount: 0,
            allowResubmission: true,
            archivedAt: null,
            createdAt: new Date(),
            updatedAt: new Date(),
            ...data,
          };
          db.assignments.push(row);
          return hydrateAssignment(row);
        }),
      },
      deadline: {
        create: jest.fn(async () => ({ id: nextUuid('80000000') })),
      },
      notification: {
        create: jest.fn(async ({ data }: any) => {
          db.notifications.push(data);
          return { id: nextUuid('90000000'), ...data };
        }),
      },
      meeting: {
        findFirst: jest.fn(async ({ where }: any) => {
          const m = db.meetings.find((x) => matchesWhere(x, where));
          return m
            ? {
                ...m,
                student: hydrateStudent(m.studentId),
                curator: m.curatorId ? curatorProfiles[m.curatorId] : null,
                mentor: m.mentorId ? mentorProfiles[m.mentorId] : null,
              }
            : null;
        }),
      },
      meetingStaffTask: {
        findMany: jest.fn(async ({ where }: any) =>
          db.staffTasks.filter((t) => matchesWhere(t, where)).map(hydrateStaffTask),
        ),
        findFirst: jest.fn(async ({ where }: any) => {
          const t = db.staffTasks.find((x) => matchesWhere(x, where));
          return t ? hydrateStaffTask(t) : null;
        }),
        create: jest.fn(async ({ data }: any) => {
          const row = {
            id: nextUuid('60000000'),
            status: StaffTaskStatus.PENDING,
            isCompleted: false,
            priority: PriorityLevel.MEDIUM,
            archivedAt: null,
            createdAt: new Date(),
            updatedAt: new Date(),
            completedAt: null,
            ...data,
          };
          db.staffTasks.push(row);
          return hydrateStaffTask(row);
        }),
        update: jest.fn(async ({ where, data }: any) => {
          const t = db.staffTasks.find((x) => x.id === where.id);
          Object.assign(t, data, { updatedAt: new Date() });
          return hydrateStaffTask(t);
        }),
      },
      studentRequestCategory: {
        findFirst: jest.fn(async () => ({
          id: 'rcat-1',
          nameEn: 'Essay Review',
          nameRu: 'Проверка эссе',
          isActive: true,
        })),
      },
      studentRequest: {
        findMany: jest.fn(async ({ where }: any) =>
          db.requests.filter((r) => matchesWhere(r, where)).map(hydrateRequest),
        ),
        findFirst: jest.fn(async ({ where }: any) => {
          const r = db.requests.find((x) => matchesWhere(x, where));
          return r ? hydrateRequest(r) : null;
        }),
        create: jest.fn(async ({ data }: any) => {
          const row = {
            id: nextUuid('70000000'),
            status: StudentRequestStatus.PENDING_REVIEW,
            revisionCount: 0,
            links: [],
            archivedAt: null,
            createdAt: new Date(),
            updatedAt: new Date(),
            ...data,
          };
          db.requests.push(row);
          return hydrateRequest(row);
        }),
        update: jest.fn(async ({ where, data }: any) => {
          const r = db.requests.find((x) => x.id === where.id);
          Object.assign(r, data, { updatedAt: new Date() });
          return hydrateRequest(r);
        }),
      },
      activityLog: {
        create: jest.fn(async ({ data }: any) => {
          db.activityLogs.push(data);
          return data;
        }),
      },
    };

    const notificationsMock: any = {
      dispatch: jest.fn(async (payload: any) => {
        db.notifications.push(payload);
        return payload;
      }),
    };

    const ownershipService = new OwnershipService(prismaMock);
    const assignmentsService = new AssignmentsService(
      prismaMock,
      ownershipService,
      notificationsMock,
    );
    const meetingsService = new MeetingsService(
      prismaMock,
      ownershipService,
      notificationsMock,
      undefined,
      undefined,
      undefined,
      assignmentsService,
    );
    const requestsService = new RequestsService(
      prismaMock,
      ownershipService,
      notificationsMock,
    );

    return {
      db,
      assignmentsService,
      meetingsService,
      requestsService,
    };
  }

  it('strictly classifies Students vs Curator Tasks vs Mentor Tasks, supports reassignment, preserves staff privacy, and enforces ADMIN RBAC', async () => {
    const { db, assignmentsService, meetingsService, requestsService } = createHarness();
    const deadlineIso = new Date(Date.now() + 5 * 86400 * 1000).toISOString();

    // =========================================================================
    // SEED DATA ACROSS ALL BUSINESS CATEGORIES
    // =========================================================================

    // 1) Student-facing assignments (by Curator, Mentor, Admin, and Meeting Homework)
    const hwByCurator = await assignmentsService.createForStudent(
      curatorA,
      studentA.studentProfileId!,
      { title: 'Essay Draft (by Curator)', deadlineAt: deadlineIso },
    );
    const hwByMentor = await assignmentsService.createForStudent(
      mentorA,
      studentA.studentProfileId!,
      { title: 'University Research (by Mentor)', deadlineAt: deadlineIso },
    );
    const hwByAdmin = await assignmentsService.createForStudent(
      adminActor,
      studentB.studentProfileId!,
      { title: 'Admin Onboarding Homework', deadlineAt: deadlineIso },
    );
    const hwFromMeeting = await meetingsService.createMeetingHomework(
      curatorA,
      db.meetings[0].id,
      { title: 'Post-Meeting Student Homework', deadlineAt: deadlineIso },
    );

    // 2) Curator operational tasks (Curator A personal, Curator B personal, Curator A meeting follow-up, Curator A Student Request)
    const curAPersonal = await meetingsService.createStaffTask(curatorA, {
      title: 'Curator A Personal Reminder',
      priority: PriorityLevel.HIGH,
      studentId: studentA.studentProfileId!,
    });
    const curBPersonal = await meetingsService.createStaffTask(curatorB, {
      title: 'Curator B Personal Checklist',
      priority: PriorityLevel.MEDIUM,
      studentId: studentB.studentProfileId!,
    });
    const curAFollowUp = await meetingsService.createStaffTask(curatorA, {
      meetingId: db.meetings[0].id,
      title: 'Curator A Private Follow-up',
    });
    const curARequest = await requestsService.create(studentA, {
      categoryId: 'rcat-1',
      title: 'Curator A Student Request',
      targetRole: UserRole.CURATOR,
      requestType: StudentRequestType.ESSAY_REVIEW,
    });

    // 3) Mentor operational tasks (Mentor A personal, Mentor B personal, Mentor A meeting follow-up, Mentor A Student Request)
    const menAPersonal = await meetingsService.createStaffTask(mentorA, {
      title: 'Mentor A Personal Note',
      priority: PriorityLevel.HIGH,
      studentId: studentA.studentProfileId!,
    });
    const menBPersonal = await meetingsService.createStaffTask(mentorB, {
      title: 'Mentor B Portfolio Prep',
      priority: PriorityLevel.LOW,
      studentId: studentB.studentProfileId!,
    });
    const menAFollowUp = await meetingsService.createStaffTask(mentorA, {
      meetingId: db.meetings[1].id,
      title: 'Mentor A Private Follow-up',
    });
    const menARequest = await requestsService.create(studentA, {
      categoryId: 'rcat-1',
      title: 'Mentor A Student Request',
      targetRole: UserRole.MENTOR,
      requestType: StudentRequestType.COLLEGE_LIST,
    });

    // 4) Admin private personal task (must NOT leak into Students, Curator Tasks, or Mentor Tasks)
    const adminPersonal = await meetingsService.createStaffTask(adminActor, {
      title: 'Admin Private Strategy Task',
    });

    // =========================================================================
    // TAB 1 — STUDENTS (exclusively student-facing assignments)
    // =========================================================================
    const studentsTab = await assignmentsService.findAll(adminActor, {
      page: 1,
      limit: 50,
      includeArchived: false,
    });
    const studentTitles = studentsTab.data.map((a) => a.title);
    expect(studentTitles).toEqual(
      expect.arrayContaining([
        hwByCurator.title,
        hwByMentor.title,
        hwByAdmin.title,
        hwFromMeeting.homework.title,
      ]),
    );
    expect(studentsTab.data).toHaveLength(4);
    expect(studentTitles).not.toContain(curAPersonal.task.title);
    expect(studentTitles).not.toContain(menAPersonal.task.title);
    expect(studentTitles).not.toContain(curAFollowUp.task.title);
    expect(studentTitles).not.toContain(curARequest.title);
    expect(studentTitles).not.toContain(adminPersonal.task.title);

    // =========================================================================
    // TAB 2 — CURATOR TASKS (exclusively curator operational work)
    // =========================================================================
    const curatorTasksAll = await meetingsService.listAdminStaffTasks(
      adminActor,
      UserRole.CURATOR,
      { page: 1, limit: 50, includeArchived: false },
    );
    const curatorTaskTitles = curatorTasksAll.data.map((t) => t.title);
    expect(curatorTasksAll.data).toHaveLength(4);
    expect(curatorTaskTitles).toEqual(
      expect.arrayContaining([
        curAPersonal.task.title,
        curBPersonal.task.title,
        curAFollowUp.task.title,
        curARequest.title,
      ]),
    );
    // Must NEVER include mentor tasks, student homework, or admin private tasks
    expect(curatorTaskTitles).not.toContain(menAPersonal.task.title);
    expect(curatorTaskTitles).not.toContain(menARequest.title);
    expect(curatorTaskTitles).not.toContain(hwByCurator.title);
    expect(curatorTaskTitles).not.toContain(hwByMentor.title);
    expect(curatorTaskTitles).not.toContain(adminPersonal.task.title);

    // Filtering by Curator A vs Curator B
    const onlyCurA = await meetingsService.listAdminStaffTasks(
      adminActor,
      UserRole.CURATOR,
      { page: 1, limit: 50, includeArchived: false, curatorId: curatorA.curatorProfileId! },
    );
    expect(onlyCurA.data.map((t) => t.title).sort()).toEqual(
      [curAPersonal.task.title, curAFollowUp.task.title, curARequest.title].sort(),
    );

    const onlyCurB = await meetingsService.listAdminStaffTasks(
      adminActor,
      UserRole.CURATOR,
      { page: 1, limit: 50, includeArchived: false, curatorId: curatorB.curatorProfileId! },
    );
    expect(onlyCurB.data.map((t) => t.title)).toEqual([curBPersonal.task.title]);

    // =========================================================================
    // TAB 3 — MENTOR TASKS (exclusively mentor operational work)
    // =========================================================================
    const mentorTasksAll = await meetingsService.listAdminStaffTasks(
      adminActor,
      UserRole.MENTOR,
      { page: 1, limit: 50, includeArchived: false },
    );
    const mentorTaskTitles = mentorTasksAll.data.map((t) => t.title);
    expect(mentorTasksAll.data).toHaveLength(4);
    expect(mentorTaskTitles).toEqual(
      expect.arrayContaining([
        menAPersonal.task.title,
        menBPersonal.task.title,
        menAFollowUp.task.title,
        menARequest.title,
      ]),
    );
    // Must NEVER include curator tasks, student homework, or admin private tasks
    expect(mentorTaskTitles).not.toContain(curAPersonal.task.title);
    expect(mentorTaskTitles).not.toContain(curARequest.title);
    expect(mentorTaskTitles).not.toContain(hwByMentor.title);
    expect(mentorTaskTitles).not.toContain(hwByCurator.title);
    expect(mentorTaskTitles).not.toContain(adminPersonal.task.title);

    // Filtering by Mentor A vs Mentor B
    const onlyMenA = await meetingsService.listAdminStaffTasks(
      adminActor,
      UserRole.MENTOR,
      { page: 1, limit: 50, includeArchived: false, mentorId: mentorA.mentorProfileId! },
    );
    expect(onlyMenA.data.map((t) => t.title).sort()).toEqual(
      [menAPersonal.task.title, menAFollowUp.task.title, menARequest.title].sort(),
    );

    const onlyMenB = await meetingsService.listAdminStaffTasks(
      adminActor,
      UserRole.MENTOR,
      { page: 1, limit: 50, includeArchived: false, mentorId: mentorB.mentorProfileId! },
    );
    expect(onlyMenB.data.map((t) => t.title)).toEqual([menBPersonal.task.title]);

    // Non-overlapping summary counters
    const initialSummary = await meetingsService.getAdminAssignmentsSummary(adminActor);
    expect(initialSummary.students).toBe(4);
    expect(initialSummary.curatorTasks.total).toBe(4);
    expect(initialSummary.mentorTasks.total).toBe(4);

    // =========================================================================
    // REASSIGNMENT (Curator A -> Curator B, then Curator B -> Mentor A)
    // =========================================================================
    await requestsService.reassign(adminActor, curARequest.id, {
      targetRole: UserRole.CURATOR,
      curatorId: curatorB.curatorProfileId!,
      reason: 'Curator workload transfer',
    });

    // Disappears from Curator A My Tasks & Admin Curator A filter; appears in Curator B
    expect(
      (await meetingsService.getPersonalTasksWorkspace(curatorA, { source: 'STUDENT_REQUEST' })).items,
    ).toHaveLength(0);
    expect(
      (await meetingsService.getPersonalTasksWorkspace(curatorB, { source: 'STUDENT_REQUEST' })).items.map(
        (i) => i.requestId,
      ),
    ).toEqual([curARequest.id]);
    expect(
      (
        await meetingsService.listAdminStaffTasks(adminActor, UserRole.CURATOR, {
          page: 1,
          limit: 50,
          includeArchived: false,
          curatorId: curatorB.curatorProfileId!,
        })
      ).data.map((t) => t.title),
    ).toContain(curARequest.title);

    // Now reassign from Curator B -> Mentor A (cross-role reassignment!)
    await requestsService.reassign(adminActor, curARequest.id, {
      targetRole: UserRole.MENTOR,
      mentorId: mentorA.mentorProfileId!,
      reason: 'Transfer to Mentor review',
    });

    // Zero duplicate records in DB; Curator Tasks drops 4 -> 3, Mentor Tasks rises 4 -> 5
    expect(db.requests).toHaveLength(2);
    const afterCrossReassignSummary =
      await meetingsService.getAdminAssignmentsSummary(adminActor);
    expect(afterCrossReassignSummary.curatorTasks.total).toBe(3);
    expect(afterCrossReassignSummary.mentorTasks.total).toBe(5);
    expect(
      (await meetingsService.getPersonalTasksWorkspace(curatorB, { source: 'STUDENT_REQUEST' })).items,
    ).toHaveLength(0);
    expect(
      (await meetingsService.getPersonalTasksWorkspace(mentorA, { source: 'STUDENT_REQUEST' })).items.map(
        (i) => i.requestId,
      ),
    ).toContain(curARequest.id);

    // =========================================================================
    // ADMIN STAFF TASK MANAGEMENT & ROLE VALIDATION
    // =========================================================================
    const hwCountBefore = db.assignments.length;
    const adminCreatedForCurA = await meetingsService.createAdminStaffTask(adminActor, {
      ownerUserId: curatorA.id,
      ownerRole: 'CURATOR',
      title: 'Admin Assigned Curator Operational Audit',
      priority: PriorityLevel.HIGH,
    });
    expect(db.assignments.length).toBe(hwCountBefore); // Never creates student homework
    expect(
      (await meetingsService.getPersonalTasksWorkspace(curatorA, {})).items.map((i) => i.title),
    ).toContain(adminCreatedForCurA.task.title);

    // Mismatched role rejected (cannot create MENTOR task owned by Curator user)
    await expect(
      meetingsService.createAdminStaffTask(adminActor, {
        ownerUserId: curatorA.id,
        ownerRole: 'MENTOR',
        title: 'Mismatched Role Task',
      }),
    ).rejects.toThrow(BadRequestException);

    // Admin updates status -> reflected in Curator A's My Tasks
    await meetingsService.updateAdminStaffTask(adminActor, adminCreatedForCurA.task.id, {
      status: StaffTaskStatus.COMPLETED,
    });
    const curATasksAfterUpdate = await meetingsService.getPersonalTasksWorkspace(curatorA, {});
    expect(
      curATasksAfterUpdate.items.find((i) => i.taskId === adminCreatedForCurA.task.id)?.isCompleted,
    ).toBe(true);

    // =========================================================================
    // STAFF PRIVACY & RBAC PROTECTION (DIRECT API / SERVICE CALLS DENIED)
    // =========================================================================
    // Curators & Mentors cannot access Admin centralized endpoints
    for (const nonAdmin of [curatorA, mentorA, studentA]) {
      await expect(
        meetingsService.getAdminAssignmentsSummary(nonAdmin),
      ).rejects.toThrow(ForbiddenException);
      await expect(
        meetingsService.listAdminStaffTasks(nonAdmin, UserRole.CURATOR, {
          page: 1,
          limit: 20,
          includeArchived: false,
        }),
      ).rejects.toThrow(ForbiddenException);
      await expect(
        meetingsService.listAdminStaffTasks(nonAdmin, UserRole.MENTOR, {
          page: 1,
          limit: 20,
          includeArchived: false,
        }),
      ).rejects.toThrow(ForbiddenException);
      await expect(
        requestsService.reassign(nonAdmin, curARequest.id, {
          targetRole: UserRole.CURATOR,
          curatorId: curatorA.curatorProfileId!,
        }),
      ).rejects.toThrow(ForbiddenException);
    }

    // Personal privacy remains intact between peers and across roles
    await expect(
      meetingsService.getStaffTaskById(curatorA, curBPersonal.task.id),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      meetingsService.getStaffTaskById(mentorA, menBPersonal.task.id),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      meetingsService.getStaffTaskById(curatorA, menAPersonal.task.id),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      meetingsService.getStaffTaskById(mentorA, curAPersonal.task.id),
    ).rejects.toThrow(ForbiddenException);

    // Verify controller metadata enforces @Roles(UserRole.ADMIN) & private no-store cache headers
    for (const method of [
      'getSummary',
      'listStudentAssignments',
      'listCuratorTasks',
      'listMentorTasks',
      'getStaffTaskById',
      'createStaffTask',
      'updateStaffTask',
      'deleteStaffTask',
    ] as const) {
      const roles = Reflect.getMetadata(
        ROLES_KEY,
        AdminAssignmentsController.prototype[method],
      );
      expect(roles).toEqual([UserRole.ADMIN]);
    }
    const curatorHeaders = Reflect.getMetadata(
      '__headers__',
      AdminAssignmentsController.prototype.listCuratorTasks,
    );
    expect(curatorHeaders).toEqual(
      expect.arrayContaining([
        { name: 'Cache-Control', value: 'private, no-store, max-age=0' },
        { name: 'Vary', value: 'Cookie, Authorization' },
      ]),
    );
  });
});
