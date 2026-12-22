import {
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import {
  AssignmentStatus,
  AvailabilityHostRole,
  AvailabilitySlotStatus,
  CuratorAssignmentRole,
  CuratorStatus,
  MeetingStatus,
  MentorStatus,
  PriorityLevel,
  StudentStatus,
  UserRole,
} from '@prisma/client';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { OwnershipService } from '../common/services/ownership.service';
import { AcademicProfileService } from './students/academic-profile.service';
import { AssignmentsService } from './assignments/assignments.service';
import { DeadlinesService } from './deadlines/deadlines.service';
import { MeetingsService } from './meetings/meetings.service';

const adminUser: AuthenticatedUser = {
  id: 'u-admin',
  email: 'admin@wise.edu',
  fullName: 'Admin User',
  role: UserRole.ADMIN,
  timezone: 'UTC',
  studentProfileId: null,
  curatorProfileId: null,
  mentorProfileId: null,
};

const curatorUser: AuthenticatedUser = {
  id: 'u-cur',
  email: 'anna@wise.edu',
  fullName: 'Anna Smith',
  role: UserRole.CURATOR,
  timezone: 'UTC',
  studentProfileId: null,
  curatorProfileId: 'cur-1',
  mentorProfileId: null,
};

const mentorUser: AuthenticatedUser = {
  id: 'u-men',
  email: 'david@wise.edu',
  fullName: 'David Johnson',
  role: UserRole.MENTOR,
  timezone: 'UTC',
  studentProfileId: null,
  curatorProfileId: null,
  mentorProfileId: 'men-1',
};

const studentUser: AuthenticatedUser = {
  id: 'u-stu',
  email: 'sofia@wise.edu',
  fullName: 'Sofia Student',
  role: UserRole.STUDENT,
  timezone: 'UTC',
  studentProfileId: 'stu-1',
  curatorProfileId: null,
  mentorProfileId: null,
};

const baseQuery = { page: 1, limit: 50, includeArchived: false };

// Next upcoming Wednesday at 10:00 UTC (inside default Mon-Fri 09:00-17:00 UTC availability)
function getNextWeekdayUtcIso(dayOffsetHours = 0): string {
  const d = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6) {
    d.setUTCDate(d.getUTCDate() + 1);
  }
  d.setUTCHours(10 + dayOffsetHours, 0, 0, 0);
  return d.toISOString();
}

describe('Complete Mentor Integration Across Student Experience (E2E Service & RBAC)', () => {
  const usersById: Record<string, any> = {
    'u-admin': { id: 'u-admin', fullName: 'Admin User', email: 'admin@wise.edu', role: UserRole.ADMIN, timezone: 'UTC' },
    'u-cur': { id: 'u-cur', fullName: 'Anna Smith', email: 'anna@wise.edu', role: UserRole.CURATOR, timezone: 'UTC' },
    'u-men': { id: 'u-men', fullName: 'David Johnson', email: 'david@wise.edu', role: UserRole.MENTOR, timezone: 'UTC' },
    'u-stu': { id: 'u-stu', fullName: 'Sofia Student', email: 'sofia@wise.edu', role: UserRole.STUDENT, timezone: 'UTC' },
  };

  function createHarness() {
    const slot0Start = new Date(getNextWeekdayUtcIso(0));
    const slot2Start = new Date(getNextWeekdayUtcIso(2));
    const slot4Start = new Date(getNextWeekdayUtcIso(4));
    const db = {
      slots: [
        {
          id: 'slot-men-0',
          ownerId: 'men-1',
          ownerRole: AvailabilityHostRole.MENTOR,
          curatorId: null,
          mentorId: 'men-1',
          date: slot0Start.toISOString().slice(0, 10),
          startAt: slot0Start,
          endAt: new Date(slot0Start.getTime() + 60 * 60000),
          durationMinutes: 60,
          timezone: 'UTC',
          description: null,
          status: AvailabilitySlotStatus.AVAILABLE,
          meetingId: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
        {
          id: 'slot-cur-2',
          ownerId: 'cur-1',
          ownerRole: AvailabilityHostRole.CURATOR,
          curatorId: 'cur-1',
          mentorId: null,
          date: slot2Start.toISOString().slice(0, 10),
          startAt: slot2Start,
          endAt: new Date(slot2Start.getTime() + 60 * 60000),
          durationMinutes: 60,
          timezone: 'UTC',
          description: null,
          status: AvailabilitySlotStatus.AVAILABLE,
          meetingId: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
        {
          id: 'slot-men-4',
          ownerId: 'men-1',
          ownerRole: AvailabilityHostRole.MENTOR,
          curatorId: null,
          mentorId: 'men-1',
          date: slot4Start.toISOString().slice(0, 10),
          startAt: slot4Start,
          endAt: new Date(slot4Start.getTime() + 60 * 60000),
          durationMinutes: 60,
          timezone: 'UTC',
          description: null,
          status: AvailabilitySlotStatus.AVAILABLE,
          meetingId: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ] as any[],
      meetings: [] as any[],
      deadlines: [] as any[],
      assignments: [] as any[],
      testScores: [
        {
          id: 'ts-legacy-ielts',
          studentId: 'stu-1',
          testType: 'IELTS',
          name: 'IELTS Academic',
          examCategory: 'Language Proficiency',
          score: '7.5',
          maxScore: '9.0',
          scoreFormat: 'Band Score',
          resultStatus: 'OFFICIAL',
          testDate: new Date('2026-02-15T00:00:00.000Z'),
          registrationDate: null,
          isVerified: true,
          archivedAt: null,
          createdById: 'u-cur',
          additionalDetails: null,
          notes: 'Existing IELTS preserved',
        },
      ] as any[],
      notifications: [] as any[],
      activityLogs: [] as any[],
    };

    const hydrateMeeting = (m: any) => ({
      ...m,
      curator: m.curatorId
        ? { id: m.curatorId, userId: 'u-cur', user: usersById['u-cur'] }
        : null,
      mentor: m.mentorId
        ? { id: m.mentorId, userId: 'u-men', user: usersById['u-men'] }
        : null,
      student: { id: 'stu-1', userId: 'u-stu', user: usersById['u-stu'] },
      createdBy: usersById[m.createdById] ?? null,
      cancelledBy: m.cancelledById ? usersById[m.cancelledById] : null,
    });

    const hydrateDeadline = (dl: any) => {
      const assign = dl.assignmentId
        ? db.assignments.find((a) => a.id === dl.assignmentId)
        : null;
      return {
        ...dl,
        student: { id: 'stu-1', userId: 'u-stu', user: usersById['u-stu'] },
        createdBy: usersById[dl.createdById] ?? null,
        assignment: assign
          ? {
              id: assign.id,
              title: assign.title,
              status: assign.status,
              creatorRole: assign.creatorRole,
              curatorId: assign.curatorId,
              mentorId: assign.mentorId,
              assignedBy: usersById[assign.assignedById] ?? null,
              curator: assign.curatorId
                ? { id: assign.curatorId, user: usersById['u-cur'] }
                : null,
              mentor: assign.mentorId
                ? { id: assign.mentorId, user: usersById['u-men'] }
                : null,
            }
          : null,
        goal: null,
        application: null,
        history: [],
      };
    };

    const matchesMeetingWhere = (m: any, where: any): boolean => {
      if (!where) return true;
      if (where.archivedAt === null && m.archivedAt) return false;
      if (where.studentId && m.studentId !== where.studentId) return false;
      if (where.curatorId) {
        if (typeof where.curatorId === 'string' && m.curatorId !== where.curatorId) return false;
        if (where.curatorId?.not === null && !m.curatorId) return false;
      }
      if (where.mentorId) {
        if (typeof where.mentorId === 'string' && m.mentorId !== where.mentorId) return false;
        if (where.mentorId?.not === null && !m.mentorId) return false;
      }
      if (where.status) {
        if (typeof where.status === 'string' && m.status !== where.status) return false;
        if (where.status?.in && !where.status.in.includes(m.status)) return false;
      }
      if (where.id?.not && m.id === where.id.not) return false;
      if (where.OR) {
        const anyMatch = where.OR.some((clause: any) => matchesMeetingWhere(m, clause));
        if (!anyMatch) return false;
      }
      if (where.AND) {
        for (const clause of where.AND) {
          if (clause.scheduledStartAt?.lt && !(m.scheduledStartAt < clause.scheduledStartAt.lt)) {
            return false;
          }
          if (clause.scheduledEndAt?.gt && !(m.scheduledEndAt > clause.scheduledEndAt.gt)) {
            return false;
          }
        }
      }
      return true;
    };

    const matchesDeadlineWhere = (dl: any, where: any): boolean => {
      if (!where) return true;
      if (where.archivedAt === null && dl.archivedAt) return false;
      if (where.studentId) {
        if (typeof where.studentId === 'string' && dl.studentId !== where.studentId) return false;
        if (where.studentId?.in && !where.studentId.in.includes(dl.studentId)) return false;
      }
      if (where.AND) {
        for (const clause of where.AND) {
          if (!matchesDeadlineWhere(dl, clause)) return false;
        }
      }
      if (where.OR) {
        const anyMatch = where.OR.some((clause: any) => matchesDeadlineWhere(dl, clause));
        if (!anyMatch) return false;
      }
      if (where.assignment) {
        const assign = dl.assignmentId
          ? db.assignments.find((a) => a.id === dl.assignmentId)
          : null;
        if (!assign) return false;
        if (where.assignment.creatorRole && assign.creatorRole !== where.assignment.creatorRole) {
          return false;
        }
        if (where.assignment.mentorId) {
          if (typeof where.assignment.mentorId === 'string' && assign.mentorId !== where.assignment.mentorId) {
            return false;
          }
          if (where.assignment.mentorId?.not === null && !assign.mentorId) return false;
        }
        if (where.assignment.curatorId) {
          if (typeof where.assignment.curatorId === 'string' && assign.curatorId !== where.assignment.curatorId) {
            return false;
          }
          if (where.assignment.curatorId?.not === null && !assign.curatorId) return false;
        }
        if (where.assignment.mentorId === null && assign.mentorId !== null) {
          return false;
        }
      }
      if (where.assignmentId === null && dl.assignmentId !== null) return false;
      if (where.createdBy?.role) {
        const creator = usersById[dl.createdById];
        if (!creator || creator.role !== where.createdBy.role) return false;
      }
      if (where.createdBy?.mentorProfile?.id) {
        if (dl.createdById !== 'u-men' || where.createdBy.mentorProfile.id !== 'men-1') {
          return false;
        }
      }
      return true;
    };

    const prisma: any = {
      $executeRaw: jest.fn(async () => 1),
      $transaction: jest.fn(async (cb: any) => cb(prisma)),
      curatorStudentAssignment: {
        findFirst: jest.fn(async ({ where }: any) => {
          if (where?.studentId === 'stu-1') {
            return {
              curatorId: 'cur-1',
              studentId: 'stu-1',
              assignmentRole: CuratorAssignmentRole.PRIMARY,
              isActive: true,
            };
          }
          return null;
        }),
        findMany: jest.fn(async () => [
          {
            curatorId: 'cur-1',
            studentId: 'stu-1',
            assignmentRole: CuratorAssignmentRole.PRIMARY,
            isActive: true,
          },
        ]),
      },
      mentorStudentAssignment: {
        findFirst: jest.fn(async ({ where }: any) => {
          if (where?.studentId === 'stu-1' && (!where?.mentorId || where.mentorId === 'men-1')) {
            return { mentorId: 'men-1', studentId: 'stu-1', isActive: true };
          }
          return null;
        }),
        findMany: jest.fn(async () => [
          { mentorId: 'men-1', studentId: 'stu-1', isActive: true },
        ]),
      },
      curatorProfile: {
        findFirst: jest.fn(async ({ where }: any) =>
          where?.id === 'cur-1'
            ? {
                id: 'cur-1',
                userId: 'u-cur',
                status: CuratorStatus.ACTIVE,
                archivedAt: null,
                user: usersById['u-cur'],
              }
            : null,
        ),
      },
      mentorProfile: {
        findFirst: jest.fn(async ({ where }: any) =>
          where?.id === 'men-1'
            ? {
                id: 'men-1',
                userId: 'u-men',
                status: MentorStatus.ACTIVE,
                archivedAt: null,
                user: usersById['u-men'],
              }
            : null,
        ),
      },
      studentProfile: {
        findFirst: jest.fn(async ({ where }: any) =>
          where?.id === 'stu-1'
            ? {
                id: 'stu-1',
                userId: 'u-stu',
                status: StudentStatus.ACTIVE,
                archivedAt: null,
                user: usersById['u-stu'],
              }
            : null,
        ),
        findUnique: jest.fn(async ({ where }: any) =>
          where?.id === 'stu-1'
            ? {
                id: 'stu-1',
                userId: 'u-stu',
                status: StudentStatus.ACTIVE,
                archivedAt: null,
                user: usersById['u-stu'],
                curatorAssignments: [
                  {
                    curatorId: 'cur-1',
                    curator: { userId: 'u-cur' },
                  },
                ],
                mentorAssignments: [
                  {
                    mentorId: 'men-1',
                    mentor: { userId: 'u-men' },
                  },
                ],
                academicProfile: {
                  gpa: '3.9',
                  gradingScale: '4.0',
                  satScore: '1500',
                  actScore: null,
                  ieltsScore: '7.5',
                  toeflScore: null,
                  intendedMajors: ['CS'],
                  academicSummary: 'Strong STEM profile',
                },
                schools: [],
                academicRecords: [],
                testScores: db.testScores
                  .filter((t) => !t.archivedAt)
                  .map((t) => ({
                    ...t,
                    createdBy: usersById[t.createdById] ?? null,
                    verifiedBy: null,
                    document: null,
                  })),
                activities: [],
              }
            : null,
        ),
        update: jest.fn(async () => ({})),
      },
      availabilitySlot: {
        findUnique: jest.fn(async ({ where }: any) =>
          db.slots.find((s) => s.id === where.id || s.meetingId === where.meetingId) ?? null,
        ),
        findFirst: jest.fn(async ({ where }: any) =>
          db.slots.find(
            (s) =>
              s.ownerRole === where.ownerRole &&
              s.ownerId === where.ownerId &&
              s.startAt <= where.startAt.lte &&
              s.endAt >= where.endAt.gte,
          ) ?? null,
        ),
        findMany: jest.fn(async ({ where }: any) =>
          db.slots.filter(
            (s) =>
              (!where?.ownerRole || s.ownerRole === where.ownerRole) &&
              (!where?.ownerId || s.ownerId === where.ownerId) &&
              (!where?.status?.in || where.status.in.includes(s.status)),
          ),
        ),
        update: jest.fn(async ({ where, data }: any) => {
          const s = db.slots.find((row) => row.id === where.id);
          if (s) Object.assign(s, data);
          return s;
        }),
        updateMany: jest.fn(async ({ where, data }: any) => {
          let count = 0;
          for (const s of db.slots) {
            if (where.id && s.id !== where.id) continue;
            if (where.status && s.status !== where.status) continue;
            if (where.startAt?.lte && !(s.startAt <= where.startAt.lte)) continue;
            Object.assign(s, data);
            count++;
          }
          return { count };
        }),
      },
      meeting: {
        findFirst: jest.fn(async ({ where }: any) => {
          const found = db.meetings.find((m) => matchesMeetingWhere(m, where));
          return found ? hydrateMeeting(found) : null;
        }),
        findMany: jest.fn(async ({ where }: any) =>
          db.meetings
            .filter((m) => matchesMeetingWhere(m, where))
            .map(hydrateMeeting),
        ),
        count: jest.fn(async ({ where }: any) =>
          db.meetings.filter((m) => matchesMeetingWhere(m, where)).length,
        ),
        create: jest.fn(async ({ data }: any) => {
          const row = {
            id: `mtg-${db.meetings.length + 1}`,
            curatorId: null,
            mentorId: null,
            archivedAt: null,
            createdAt: new Date(),
            updatedAt: new Date(),
            ...data,
          };
          db.meetings.push(row);
          return hydrateMeeting(row);
        }),
      },
      studentAssignment: {
        create: jest.fn(async ({ data }: any) => {
          const row = {
            id: `asgn-${db.assignments.length + 1}`,
            archivedAt: null,
            createdAt: new Date(),
            updatedAt: new Date(),
            ...data,
          };
          db.assignments.push(row);
          return row;
        }),
        findUniqueOrThrow: jest.fn(async ({ where }: any) => {
          const row = db.assignments.find((a) => a.id === where.id);
          return {
            ...row,
            student: { id: 'stu-1', user: usersById['u-stu'] },
            curator: row.curatorId ? { id: row.curatorId, user: usersById['u-cur'] } : null,
            mentor: row.mentorId ? { id: row.mentorId, user: usersById['u-men'] } : null,
            assignedBy: usersById[row.assignedById],
            responsibleReviewer: usersById[row.responsibleReviewerId],
          };
        }),
      },
      deadline: {
        create: jest.fn(async ({ data }: any) => {
          const row = {
            id: `dl-${db.deadlines.length + 1}`,
            assignmentId: null,
            isCompleted: false,
            actualCompletedAt: null,
            archivedAt: null,
            rescheduleCount: 0,
            historicalOverdue: false,
            createdAt: new Date(),
            ...data,
          };
          db.deadlines.push(row);
          return hydrateDeadline(row);
        }),
        findMany: jest.fn(async ({ where }: any) =>
          db.deadlines
            .filter((dl) => matchesDeadlineWhere(dl, where))
            .map(hydrateDeadline),
        ),
        count: jest.fn(async ({ where }: any) =>
          db.deadlines.filter((dl) => matchesDeadlineWhere(dl, where)).length,
        ),
      },
      testScore: {
        create: jest.fn(async ({ data }: any) => {
          const row = {
            id: `ts-${db.testScores.length + 1}`,
            archivedAt: null,
            createdAt: new Date(),
            ...data,
          };
          db.testScores.push(row);
          return {
            ...row,
            createdBy: usersById[row.createdById] ?? null,
            verifiedBy: null,
            document: null,
          };
        }),
      },
      notification: {
        create: jest.fn(async ({ data }: any) => {
          db.notifications.push(data);
          return data;
        }),
      },
      activityLog: {
        create: jest.fn(async ({ data }: any) => {
          db.activityLogs.push(data);
          return data;
        }),
      },
    };

    const notificationsService: any = {
      dispatch: jest.fn(async (payload: any) => {
        db.notifications.push(payload);
        return payload;
      }),
    };

    const ownership = new OwnershipService(prisma);
    const meetingsService = new MeetingsService(
      prisma,
      ownership,
      notificationsService,
    );
    const deadlinesService = new DeadlinesService(
      prisma,
      ownership,
      notificationsService,
    );
    const assignmentsService = new AssignmentsService(
      prisma,
      ownership,
      notificationsService,
    );
    const academicService = new AcademicProfileService(prisma, ownership);

    return {
      db,
      prisma,
      meetingsService,
      deadlinesService,
      assignmentsService,
      academicService,
    };
  }

  it('allows Student to view BOTH Curator and Mentor availability, book separate Mentor & Curator meetings, and enforces separate calendars', async () => {
    const { db, meetingsService } = createHarness();

    // 1. Student gets BOTH Curator and Mentor published manual slots in a single response
    const avail: any = await meetingsService.getAvailability(studentUser, {});
    expect(avail.curator?.fullName).toBe('Anna Smith');
    expect(avail.mentor?.fullName).toBe('David Johnson');
    expect(avail.curatorSlots.length).toBe(1);
    expect(avail.mentorSlots.length).toBe(2);

    // Unauthorized mentorId rejected on backend
    await expect(
      meetingsService.getAvailability(studentUser, { mentorId: 'other-mentor' }),
    ).rejects.toThrow(ForbiddenException);

    // 2. Student books a meeting with Mentor
    const mentorSlot = getNextWeekdayUtcIso(0);
    const mentorMeeting = await meetingsService.createMeeting(studentUser, {
      title: 'Mentor Research Brainstorm',
      hostRole: 'MENTOR',
      scheduledStartAt: mentorSlot,
      durationMinutes: 30,
    });
    expect(mentorMeeting.mentorId).toBe('men-1');
    expect(mentorMeeting.curatorId).toBeNull();
    expect(
      db.notifications.some(
        (n) =>
          n.recipientUserId === 'u-men' &&
          n.targetHref === '/mentor/meetings',
      ),
    ).toBe(true);

    // 3. Student books a separate meeting with Curator (different hour)
    const curatorSlot = getNextWeekdayUtcIso(2);
    const curatorMeeting = await meetingsService.createMeeting(studentUser, {
      title: 'Curator College List Check',
      hostRole: 'CURATOR',
      scheduledStartAt: curatorSlot,
      durationMinutes: 30,
    });
    expect(curatorMeeting.curatorId).toBe('cur-1');
    expect(curatorMeeting.mentorId).toBeNull();

    // 4. Separate calendar queries:
    // Student ALL sees both; hostRole filter separates cleanly
    const stuAll = await meetingsService.findAll(studentUser, { ...baseQuery });
    const stuMentorOnly = await meetingsService.findAll(studentUser, {
      ...baseQuery,
      hostRole: 'MENTOR',
    });
    const stuCuratorOnly = await meetingsService.findAll(studentUser, {
      ...baseQuery,
      hostRole: 'CURATOR',
    });
    expect(stuAll.data).toHaveLength(2);
    expect(stuMentorOnly.data).toHaveLength(1);
    expect(stuMentorOnly.data[0].mentorId).toBe('men-1');
    expect(stuCuratorOnly.data).toHaveLength(1);
    expect(stuCuratorOnly.data[0].curatorId).toBe('cur-1');

    // Mentor sees ONLY Mentor meetings (never Curator meetings)
    const mentorCal = await meetingsService.findAll(mentorUser, { ...baseQuery });
    expect(mentorCal.data).toHaveLength(1);
    expect(mentorCal.data[0].id).toBe(mentorMeeting.id);

    // Curator sees ONLY Curator meetings (never Mentor meetings)
    const curatorCal = await meetingsService.findAll(curatorUser, { ...baseQuery });
    expect(curatorCal.data).toHaveLength(1);
    expect(curatorCal.data[0].id).toBe(curatorMeeting.id);

    // Mentor cannot book on behalf of Curator and vice versa
    await expect(
      meetingsService.createMeeting(mentorUser, {
        studentId: 'stu-1',
        title: 'Spoofed Curator Meeting',
        hostRole: 'CURATOR',
        scheduledStartAt: getNextWeekdayUtcIso(4),
      }),
    ).rejects.toThrow(ForbiddenException);

    // Admin can schedule a Mentor meeting explicitly and filter by mentorId
    const adminMentorMeeting = await meetingsService.createMeeting(adminUser, {
      studentId: 'stu-1',
      mentorId: 'men-1',
      hostRole: 'MENTOR',
      title: 'Admin-Scheduled Mentor Sync',
      scheduledStartAt: getNextWeekdayUtcIso(4),
    });
    expect(adminMentorMeeting.mentorId).toBe('men-1');
    const adminFiltered = await meetingsService.findAll(adminUser, {
      ...baseQuery,
      mentorId: 'men-1',
    });
    expect(adminFiltered.data).toHaveLength(2);
  });

  it('supports explicit Curator/Mentor responsible-role selection on assignments & separates deadlines by ownerRole', async () => {
    const { db, assignmentsService, deadlinesService } = createHarness();
    const dueIso = getNextWeekdayUtcIso(0);

    // Admin assigns explicitly to Mentor -> owned by Mentor, NOT Curator
    const adminMentorTask = await assignmentsService.createForStudent(
      adminUser,
      'stu-1',
      {
        title: 'Mentor Portfolio Outline',
        deadlineAt: dueIso,
        priority: PriorityLevel.HIGH,
        ownerRole: 'MENTOR',
      },
    );
    expect(adminMentorTask.creatorRole).toBe(UserRole.MENTOR);
    expect(adminMentorTask.mentorId).toBe('men-1');
    expect(adminMentorTask.curatorId).toBeNull();
    expect(adminMentorTask.responsibleReviewerId).toBe('u-men');

    // Admin assigns explicitly to Curator -> owned by Curator, NOT Mentor
    const adminCuratorTask = await assignmentsService.createForStudent(
      adminUser,
      'stu-1',
      {
        title: 'Curator Essay Draft',
        deadlineAt: dueIso,
        ownerRole: 'CURATOR',
      },
    );
    expect(adminCuratorTask.creatorRole).toBe(UserRole.CURATOR);
    expect(adminCuratorTask.curatorId).toBe('cur-1');
    expect(adminCuratorTask.mentorId).toBeNull();
    expect(adminCuratorTask.responsibleReviewerId).toBe('u-cur');

    // Curator cannot spoof Mentor ownership and Mentor cannot spoof Curator ownership
    await expect(
      assignmentsService.createForStudent(curatorUser, 'stu-1', {
        title: 'Spoof Mentor',
        deadlineAt: dueIso,
        ownerRole: 'MENTOR',
      }),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      assignmentsService.createForStudent(mentorUser, 'stu-1', {
        title: 'Spoof Curator',
        deadlineAt: dueIso,
        ownerRole: 'CURATOR',
      }),
    ).rejects.toThrow(ForbiddenException);

    // Deadlines created with those assignments carry distinct ownerRole & filter cleanly
    const stuAllDl = await deadlinesService.findAll(studentUser, { ...baseQuery });
    const stuMentorDl = await deadlinesService.findAll(studentUser, {
      ...baseQuery,
      ownerRole: 'MENTOR',
    });
    const stuCuratorDl = await deadlinesService.findAll(studentUser, {
      ...baseQuery,
      ownerRole: 'CURATOR',
    });
    expect(stuAllDl.data).toHaveLength(2);
    expect(stuMentorDl.data).toHaveLength(1);
    expect(stuMentorDl.data[0].ownerRole).toBe(UserRole.MENTOR);
    expect(stuCuratorDl.data).toHaveLength(1);
    expect(stuCuratorDl.data[0].ownerRole).toBe(UserRole.CURATOR);

    // Mentor creating standalone deadline notifies student with "Mentor" attribution
    await deadlinesService.create(mentorUser, {
      studentId: 'stu-1',
      title: 'Mentor Competition Registration',
      category: 'Competition',
      dueAt: dueIso,
    });
    expect(
      db.notifications.some(
        (n) =>
          n.recipientUserId === 'u-stu' &&
          String(n.title).includes('Mentor'),
      ),
    ).toBe(true);
  });

  it('persists CSCA and custom exams in student Academic Headlines alongside existing IELTS records', async () => {
    const { academicService } = createHarness();

    // Student adds CSCA exam
    const csca = await academicService.addTestScore(studentUser, 'stu-1', {
      testType: 'OTHER',
      name: 'CSCA',
      examCategory: 'Academic Entrance',
      score: '92',
      maxScore: '100',
      scoreFormat: 'Numerical',
      resultStatus: 'OFFICIAL',
      testDate: '2026-06-15',
    });
    expect(csca.name).toBe('CSCA');

    // Student adds a custom exam with custom scoring scale
    const custom = await academicService.addTestScore(studentUser, 'stu-1', {
      testType: 'OTHER',
      name: 'University Entrance Math Olympiad',
      examCategory: 'Custom / Institution-Specific',
      score: 'Distinction',
      maxScore: 'Pass / Merit / Distinction',
      scoreFormat: 'Custom',
      resultStatus: 'COMPLETED',
      notes: 'Top 5% tier',
    });
    expect(custom.name).toBe('University Entrance Math Olympiad');

    // Re-loading student academic profile (simulating refresh / re-login) preserves existing IELTS + CSCA + Custom exam
    const reloaded = await academicService.getFullAcademicProfile(studentUser, 'stu-1');
    const examNames = reloaded.testScores.map((t: any) => t.name);
    expect(examNames).toContain('IELTS Academic');
    expect(examNames).toContain('CSCA');
    expect(examNames).toContain('University Entrance Math Olympiad');
  });
});
