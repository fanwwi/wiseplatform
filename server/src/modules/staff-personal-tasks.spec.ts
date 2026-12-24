import { ForbiddenException } from '@nestjs/common';
import {
  CuratorAssignmentRole,
  MeetingStatus,
  PriorityLevel,
  StaffTaskStatus,
  StudentRequestStatus,
  StudentRequestType,
  UserRole,
} from '@prisma/client';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { MeetingsService } from './meetings/meetings.service';
import { StudentRequestReviewDecision } from './requests/dto/requests.dto';
import { RequestsService } from './requests/requests.service';

const adminActor: AuthenticatedUser = {
  id: '00000000-0000-4000-8000-000000000101',
  email: 'admin@wise.edu',
  fullName: 'Platform Admin',
  role: UserRole.ADMIN,
  timezone: 'UTC',
  studentProfileId: null,
  curatorProfileId: null,
  mentorProfileId: null,
};

const curatorA: AuthenticatedUser = {
  id: '00000000-0000-4000-8000-000000000102',
  email: 'curatorA@wise.edu',
  fullName: 'Curator A',
  role: UserRole.CURATOR,
  timezone: 'Asia/Bishkek',
  studentProfileId: null,
  curatorProfileId: '10000000-0000-4000-8000-000000000102',
  mentorProfileId: null,
};

const curatorB: AuthenticatedUser = {
  id: '00000000-0000-4000-8000-000000000103',
  email: 'curatorB@wise.edu',
  fullName: 'Curator B',
  role: UserRole.CURATOR,
  timezone: 'Asia/Bishkek',
  studentProfileId: null,
  curatorProfileId: '10000000-0000-4000-8000-000000000103',
  mentorProfileId: null,
};

const mentorA: AuthenticatedUser = {
  id: '00000000-0000-4000-8000-000000000104',
  email: 'mentorA@wise.edu',
  fullName: 'Mentor A',
  role: UserRole.MENTOR,
  timezone: 'Asia/Bishkek',
  studentProfileId: null,
  curatorProfileId: null,
  mentorProfileId: '20000000-0000-4000-8000-000000000104',
};

const studentActor: AuthenticatedUser = {
  id: '00000000-0000-4000-8000-000000000105',
  email: 'student@wise.edu',
  fullName: 'Amina Student',
  role: UserRole.STUDENT,
  timezone: 'Asia/Bishkek',
  studentProfileId: '30000000-0000-4000-8000-000000000105',
  curatorProfileId: null,
  mentorProfileId: null,
};

describe('Personal Staff Tasks ("My Tasks") Workspace — Strict Isolation, Student Requests Sync & Meeting Follow-ups', () => {
  it('verifies scenarios 1–17: strict per-user isolation, Student Request assignment & sync, private meeting follow-ups without student homework or notifications, Admin personal workspace isolation, editing, overdue display, and direct API blocking', async () => {
    const usersById: Record<string, any> = {
      [adminActor.id]: { id: adminActor.id, fullName: adminActor.fullName, email: adminActor.email, role: UserRole.ADMIN },
      [curatorA.id]: { id: curatorA.id, fullName: curatorA.fullName, email: curatorA.email, role: UserRole.CURATOR },
      [curatorB.id]: { id: curatorB.id, fullName: curatorB.fullName, email: curatorB.email, role: UserRole.CURATOR },
      [mentorA.id]: { id: mentorA.id, fullName: mentorA.fullName, email: mentorA.email, role: UserRole.MENTOR },
      [studentActor.id]: { id: studentActor.id, fullName: studentActor.fullName, email: studentActor.email, role: UserRole.STUDENT },
    };

    const staffTasksStore: any[] = [];
    const requestsStore: any[] = [];
    const homeworkStore: any[] = [];
    const notificationsDispatched: any[] = [];
    let seq = 1;

    const meetingCuratorA = {
      id: '40000000-0000-4000-8000-000000000001',
      title: 'University Shortlist Strategy Call',
      curatorId: curatorA.curatorProfileId,
      mentorId: null,
      studentId: studentActor.studentProfileId!,
      scheduledStartAt: new Date('2027-01-10T10:00:00.000Z'),
      scheduledEndAt: new Date('2027-01-10T11:00:00.000Z'),
      status: MeetingStatus.COMPLETED,
      archivedAt: null,
      student: { id: studentActor.studentProfileId!, userId: studentActor.id, user: usersById[studentActor.id] },
      curator: { id: curatorA.curatorProfileId, userId: curatorA.id, user: usersById[curatorA.id] },
      mentor: null,
      followUpTasks: [],
      homeworkAssignments: [],
    };

    const meetingMentorA = {
      id: '40000000-0000-4000-8000-000000000002',
      title: 'Mentor Portfolio Call',
      curatorId: null,
      mentorId: mentorA.mentorProfileId,
      studentId: studentActor.studentProfileId!,
      scheduledStartAt: new Date('2027-01-11T10:00:00.000Z'),
      scheduledEndAt: new Date('2027-01-11T11:00:00.000Z'),
      status: MeetingStatus.COMPLETED,
      archivedAt: null,
      student: { id: studentActor.studentProfileId!, userId: studentActor.id, user: usersById[studentActor.id] },
      curator: null,
      mentor: { id: mentorA.mentorProfileId, userId: mentorA.id, user: usersById[mentorA.id] },
      followUpTasks: [],
      homeworkAssignments: [],
    };

    const matchesRequestWhere = (r: any, where: any): boolean => {
      if (!where) return true;
      if (where.archivedAt === null && r.archivedAt) return false;
      if (where.curatorId !== undefined) {
        if (where.curatorId === null && r.curatorId !== null) return false;
        if (typeof where.curatorId === 'string' && r.curatorId !== where.curatorId) return false;
      }
      if (where.mentorId !== undefined) {
        if (where.mentorId === null && r.mentorId !== null) return false;
        if (typeof where.mentorId === 'string' && r.mentorId !== where.mentorId) return false;
      }
      if (where.targetRole !== undefined) {
        if (where.targetRole === null && r.targetRole !== null) return false;
        if (typeof where.targetRole === 'string' && r.targetRole !== where.targetRole) return false;
      }
      if (where.OR && !where.OR.some((c: any) => matchesRequestWhere(r, c))) return false;
      return true;
    };

    const hydrateTask = (t: any) => ({
      ...t,
      ownerUser: usersById[t.ownerUserId] ?? null,
      meeting: t.meetingId === meetingCuratorA.id
        ? meetingCuratorA
        : t.meetingId === meetingMentorA.id
          ? meetingMentorA
          : null,
      student: t.studentId === studentActor.studentProfileId
        ? { id: studentActor.studentProfileId, user: usersById[studentActor.id] }
        : null,
    });

    const hydrateRequest = (r: any) => ({
      ...r,
      student: { id: r.studentId, userId: studentActor.id, user: usersById[studentActor.id] },
      curator: r.curatorId ? { id: r.curatorId, user: usersById[curatorA.id] } : null,
      mentor: r.mentorId ? { id: r.mentorId, user: usersById[mentorA.id] } : null,
      category: { id: 'cat-1', nameEn: 'Essay Review', nameRu: 'Проверка эссе', color: '#2563eb', isActive: true },
      reviewedBy: r.reviewedById ? usersById[r.reviewedById] : null,
      attachments: [],
    });

    const prismaMock: any = {
      $transaction: jest.fn(async (cb: any) => cb(prismaMock)),
      meeting: {
        findFirst: jest.fn(async ({ where }: any) => {
          const m = where?.id === meetingCuratorA.id
            ? meetingCuratorA
            : where?.id === meetingMentorA.id
              ? meetingMentorA
              : null;
          if (!m) return null;
          return {
            ...m,
            staffTasks: staffTasksStore
              .filter((t) => !t.archivedAt && t.meetingId === m.id)
              .map(hydrateTask),
          };
        }),
      },
      meetingStaffTask: {
        findMany: jest.fn(async ({ where }: any) =>
          staffTasksStore
            .filter(
              (t) =>
                !t.archivedAt &&
                t.ownerUserId === where.ownerUserId &&
                (!where.meetingId || t.meetingId === where.meetingId),
            )
            .map(hydrateTask),
        ),
        findFirst: jest.fn(async ({ where }: any) => {
          const found = staffTasksStore.find((t) => t.id === where.id && !t.archivedAt);
          return found ? hydrateTask(found) : null;
        }),
        create: jest.fn(async ({ data }: any) => {
          const row = {
            id: `stask-${seq++}`,
            status: StaffTaskStatus.PENDING,
            isCompleted: false,
            completedAt: null,
            archivedAt: null,
            createdAt: new Date(),
            updatedAt: new Date(),
            ...data,
          };
          staffTasksStore.push(row);
          return hydrateTask(row);
        }),
        update: jest.fn(async ({ where, data }: any) => {
          const found = staffTasksStore.find((t) => t.id === where.id);
          Object.assign(found, data, { updatedAt: new Date() });
          return hydrateTask(found);
        }),
      },
      studentRequestCategory: {
        findFirst: jest.fn(async () => ({ id: 'cat-1', nameEn: 'Essay Review' })),
      },
      studentProfile: {
        findUnique: jest.fn(async () => ({
          id: studentActor.studentProfileId,
          userId: studentActor.id,
          archivedAt: null,
          user: { fullName: studentActor.fullName },
          curatorAssignments: [
            {
              curatorId: curatorA.curatorProfileId,
              assignmentRole: CuratorAssignmentRole.PRIMARY,
              curator: { userId: curatorA.id },
            },
          ],
          mentorAssignments: [
            {
              mentorId: mentorA.mentorProfileId,
              mentor: { userId: mentorA.id },
            },
          ],
        })),
      },
      studentRequest: {
        findMany: jest.fn(async ({ where }: any) =>
          requestsStore.filter((r) => matchesRequestWhere(r, where)).map(hydrateRequest),
        ),
        findFirst: jest.fn(async ({ where }: any) => {
          const found = requestsStore.find((r) => r.id === where.id && !r.archivedAt);
          return found ? hydrateRequest(found) : null;
        }),
        findUniqueOrThrow: jest.fn(async ({ where }: any) => {
          const found = requestsStore.find((r) => r.id === where.id);
          return hydrateRequest(found);
        }),
        create: jest.fn(async ({ data }: any) => {
          const row = {
            id: `req-${seq++}`,
            revisionCount: 0,
            feedback: null,
            reviewedById: null,
            reviewedAt: null,
            resubmittedAt: null,
            archivedAt: null,
            createdAt: new Date(),
            updatedAt: new Date(),
            ...data,
          };
          requestsStore.push(row);
          return hydrateRequest(row);
        }),
        updateMany: jest.fn(async ({ where, data }: any) => {
          const found = requestsStore.find((r) => r.id === where.id && !r.archivedAt);
          if (!found || found.status === StudentRequestStatus.APPROVED) return { count: 0 };
          const { revisionCount, ...rest } = data;
          Object.assign(found, rest, { updatedAt: new Date() });
          if (revisionCount?.increment) found.revisionCount += revisionCount.increment;
          return { count: 1 };
        }),
      },
      studentAssignment: {
        create: jest.fn(async ({ data }: any) => {
          homeworkStore.push(data);
          return data;
        }),
      },
      activityLog: { create: jest.fn(async () => ({})) },
    };

    const ownershipMock: any = {
      assertCanReadStudent: jest.fn(async () => undefined),
      assertCanWriteStudent: jest.fn(async () => undefined),
    };
    const notificationsMock: any = {
      dispatch: jest.fn(async (payload: any) => {
        notificationsDispatched.push(payload);
        return payload;
      }),
    };

    const requestsService = new RequestsService(
      prismaMock,
      ownershipMock,
      notificationsMock,
    );
    const meetingsService = new MeetingsService(
      prismaMock,
      ownershipMock,
      notificationsMock,
    );

    // 1–4. Student submits a request explicitly targeted to Curator A
    const reqForCuratorA = await requestsService.create(studentActor, {
      categoryId: 'cat-1',
      title: 'Review my UCAS personal statement',
      description: 'Please review tone and structure before Friday',
      targetRole: UserRole.CURATOR,
      requestType: StudentRequestType.ESSAY_REVIEW,
      deadlineAt: new Date(Date.now() - 24 * 3600_000).toISOString(), // already overdue!
      links: [{ title: 'Google Doc', url: 'https://docs.google.com/document/d/abc' }],
    });

    const curAWorkspace1 = await meetingsService.getPersonalTasksWorkspace(curatorA, {});
    expect(curAWorkspace1.items).toHaveLength(1);
    expect(curAWorkspace1.items[0].sourceType).toBe('STUDENT_REQUEST');
    expect(curAWorkspace1.items[0].requestId).toBe(reqForCuratorA.id);
    expect(curAWorkspace1.items[0].isOverdue).toBe(true); // Scenario 13: overdue displayed!
    expect(curAWorkspace1.items[0].status).toBe(StaffTaskStatus.PENDING); // NOT auto-rejected or auto-completed

    // Curator B does NOT see Curator A's Student Request
    const curBWorkspace1 = await meetingsService.getPersonalTasksWorkspace(curatorB, {});
    expect(curBWorkspace1.items).toHaveLength(0);

    // Mentor A does NOT see Curator A's Student Request
    const menAWorkspace1 = await meetingsService.getPersonalTasksWorkspace(mentorA, {});
    expect(menAWorkspace1.items).toHaveLength(0);

    // 5. Mentor A receives their own assigned Student Request
    const reqForMentorA = await requestsService.create(studentActor, {
      categoryId: 'cat-1',
      title: 'Check GitHub portfolio projects',
      description: 'Feedback on README and demos',
      targetRole: UserRole.MENTOR,
      requestType: StudentRequestType.GENERAL,
      deadlineAt: new Date(Date.now() + 24 * 3600_000).toISOString(),
    });
    const menAWorkspace2 = await meetingsService.getPersonalTasksWorkspace(mentorA, {});
    expect(menAWorkspace2.items).toHaveLength(1);
    expect(menAWorkspace2.items[0].requestId).toBe(reqForMentorA.id);
    // Curator A still does NOT see Mentor A's request!
    expect((await meetingsService.getPersonalTasksWorkspace(curatorA, {})).items).toHaveLength(1);

    // 6–9. Curator A creates a private post-meeting follow-up task
    const notifCountBefore = notificationsDispatched.length;
    const homeworkCountBefore = homeworkStore.length;

    const curatorFollowUp = await meetingsService.createStaffTask(curatorA, {
      meetingId: meetingCuratorA.id,
      title: "Review student's motivation letter",
      description: 'Check alignment with Oxford requirements before next call',
      notes: 'Keep private draft notes',
      dueAt: '2027-01-15T14:30:00.000Z',
      priority: PriorityLevel.HIGH,
    });
    expect(curatorFollowUp.task.ownerUserId).toBe(curatorA.id);

    // Appears in Curator A's My Tasks as MEETING_FOLLOW_UP
    const curAWorkspace2 = await meetingsService.getPersonalTasksWorkspace(curatorA, {
      source: 'MEETING_FOLLOW_UP',
    });
    expect(curAWorkspace2.items).toHaveLength(1);
    expect(curAWorkspace2.items[0].title).toBe("Review student's motivation letter");
    expect(curAWorkspace2.items[0].description).toBe(
      'Check alignment with Oxford requirements before next call',
    );
    // Does NOT appear as student homework & does NOT send ANY notification to the student!
    expect(homeworkStore.length).toBe(homeworkCountBefore);
    expect(notificationsDispatched.length).toBe(notifCountBefore);

    // 10. Mentor A creates an independent personal follow-up task after their meeting
    const mentorFollowUp = await meetingsService.createStaffTask(mentorA, {
      meetingId: meetingMentorA.id,
      title: 'Prepare scholarship shortlist for student',
      description: 'Compare Erasmus and DAAD deadlines',
      dueAt: '2027-01-20T12:00:00.000Z',
      priority: PriorityLevel.MEDIUM,
    });
    expect(mentorFollowUp.task.ownerUserId).toBe(mentorA.id);
    expect(
      (await meetingsService.getPersonalTasksWorkspace(mentorA, { source: 'MEETING_FOLLOW_UP' }))
        .items,
    ).toHaveLength(1);
    // Curator A does NOT see Mentor A's personal follow-up task
    expect(
      (await meetingsService.getPersonalTasksWorkspace(curatorA, { source: 'MEETING_FOLLOW_UP' }))
        .items,
    ).toHaveLength(1);

    // 11. Admin creates a personal operational task and sees ONLY their own tasks (never Curator's or Mentor's!)
    const adminPersonalTask = await meetingsService.createStaffTask(adminActor, {
      title: 'Audit Q1 admission cycle quotas',
      description: 'Verify curator capacity before February intake',
      dueAt: '2027-01-25T10:00:00.000Z',
      priority: PriorityLevel.HIGH,
    });
    const adminWorkspace = await meetingsService.getPersonalTasksWorkspace(adminActor, {});
    expect(adminWorkspace.items).toHaveLength(1);
    expect(adminWorkspace.items[0].id).toBe(adminPersonalTask.task.id);
    expect(adminWorkspace.items[0].sourceType).toBe('PERSONAL');

    // 12. Each staff member can edit their own task description, deadline, and status
    const edited = await meetingsService.updateStaffTask(curatorA, curatorFollowUp.task.id, {
      description: 'Updated description: also check word limit',
      dueAt: '2027-01-16T18:00:00.000Z',
      status: StaffTaskStatus.IN_PROGRESS,
    });
    expect(edited.task.description).toBe('Updated description: also check word limit');
    expect(edited.task.dueAt?.toISOString()).toBe('2027-01-16T18:00:00.000Z');
    expect(edited.task.status).toBe(StaffTaskStatus.IN_PROGRESS);
    expect(edited.task.isCompleted).toBe(false);

    // 14. Student Request status synchronization: Curator A approves the request -> synced to COMPLETED in My Tasks!
    await requestsService.review(curatorA, reqForCuratorA.id, {
      decision: StudentRequestReviewDecision.APPROVED,
      feedback: 'Looks great, approved!',
    });
    const curAAfterApprove = await meetingsService.getPersonalTasksWorkspace(curatorA, {
      source: 'STUDENT_REQUEST',
    });
    expect(curAAfterApprove.items[0].status).toBe(StaffTaskStatus.COMPLETED);
    expect(curAAfterApprove.items[0].isCompleted).toBe(true);
    expect(curAAfterApprove.items[0].isOverdue).toBe(false);

    // 17. Direct API requests CANNOT expose, edit, or delete another employee's private tasks — even for Admin!
    await expect(
      meetingsService.getStaffTaskById(curatorB, curatorFollowUp.task.id),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      meetingsService.getStaffTaskById(mentorA, curatorFollowUp.task.id),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      meetingsService.getStaffTaskById(adminActor, curatorFollowUp.task.id),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      meetingsService.updateStaffTask(adminActor, curatorFollowUp.task.id, {
        title: 'Admin hijack attempt',
      }),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      meetingsService.deleteStaffTask(adminActor, curatorFollowUp.task.id),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      meetingsService.getPersonalTasksWorkspace(studentActor, {}),
    ).rejects.toThrow(ForbiddenException);

    // Even when Admin views Curator A's meeting details, Curator A's private staffTasks are NOT exposed to Admin!
    const adminMeetingView: any = await meetingsService.findOne(
      adminActor,
      meetingCuratorA.id,
    );
    expect(adminMeetingView.staffTasks).toEqual([]);
  });
});
