import { BadRequestException, ForbiddenException } from '@nestjs/common';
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
import { isAssignmentOverdue } from '../common/utils/overdue.util';
import { AssignmentsService } from './assignments/assignments.service';
import { AvailabilityService } from './meetings/availability.service';
import { MeetingsService } from './meetings/meetings.service';

const adminActor: AuthenticatedUser = {
  id: '00000000-0000-4000-8000-000000000001',
  email: 'admin@wise.edu',
  fullName: 'WISE Admin',
  role: UserRole.ADMIN,
  timezone: 'UTC',
  studentProfileId: null,
  curatorProfileId: null,
  mentorProfileId: null,
};

const curatorActor: AuthenticatedUser = {
  id: '00000000-0000-4000-8000-000000000002',
  email: 'curator@wise.edu',
  fullName: 'Aida Curator',
  role: UserRole.CURATOR,
  timezone: 'Asia/Bishkek',
  studentProfileId: null,
  curatorProfileId: '10000000-0000-4000-8000-000000000002',
  mentorProfileId: null,
};

const mentorActor: AuthenticatedUser = {
  id: '00000000-0000-4000-8000-000000000003',
  email: 'mentor@wise.edu',
  fullName: 'Timur Mentor',
  role: UserRole.MENTOR,
  timezone: 'Asia/Bishkek',
  studentProfileId: null,
  curatorProfileId: null,
  mentorProfileId: '20000000-0000-4000-8000-000000000003',
};

const studentActor: AuthenticatedUser = {
  id: '00000000-0000-4000-8000-000000000004',
  email: 'student@wise.edu',
  fullName: 'Amina Student',
  role: UserRole.STUDENT,
  timezone: 'Asia/Bishkek',
  studentProfileId: '30000000-0000-4000-8000-000000000004',
  curatorProfileId: null,
  mentorProfileId: null,
};

function createMultiSlotAvailabilityHarness() {
  const users: Record<string, any> = {
    [adminActor.id]: { id: adminActor.id, email: adminActor.email, fullName: adminActor.fullName, role: UserRole.ADMIN, timezone: 'UTC', isActive: true },
    [curatorActor.id]: { id: curatorActor.id, email: curatorActor.email, fullName: curatorActor.fullName, role: UserRole.CURATOR, timezone: 'Asia/Bishkek', isActive: true },
    [mentorActor.id]: { id: mentorActor.id, email: mentorActor.email, fullName: mentorActor.fullName, role: UserRole.MENTOR, timezone: 'Asia/Bishkek', isActive: true },
    [studentActor.id]: { id: studentActor.id, email: studentActor.email, fullName: studentActor.fullName, role: UserRole.STUDENT, timezone: 'Asia/Bishkek', isActive: true },
  };

  const slotsStore: any[] = [];
  const meetingsStore: any[] = [];
  const schedulesStore: any[] = [];
  let seq = 1;

  const hydrateSlot = (s: any) => ({
    ...s,
    curator: s.curatorId ? { id: s.curatorId, userId: curatorActor.id, user: users[curatorActor.id] } : null,
    mentor: s.mentorId ? { id: s.mentorId, userId: mentorActor.id, user: users[mentorActor.id] } : null,
    meeting: s.meetingId
      ? (() => {
          const m = meetingsStore.find((x) => x.id === s.meetingId);
          return m
            ? {
                ...m,
                student: { id: m.studentId, userId: studentActor.id, user: users[studentActor.id] },
              }
            : null;
        })()
      : null,
  });

  const matchesSlotWhere = (s: any, where: any): boolean => {
    if (!where) return true;
    if (where.id) {
      if (typeof where.id === 'string' && s.id !== where.id) return false;
      if (where.id?.in && !where.id.in.includes(s.id)) return false;
    }
    if (where.ownerRole && s.ownerRole !== where.ownerRole) return false;
    if (where.ownerId && s.ownerId !== where.ownerId) return false;
    if (where.status) {
      if (typeof where.status === 'string' && s.status !== where.status) return false;
      if (where.status?.in && !where.status.in.includes(s.status)) return false;
    }
    if (where.meetingId === null && s.meetingId !== null) return false;
    if (typeof where.meetingId === 'string' && s.meetingId !== where.meetingId) return false;
    if (where.date) {
      if (typeof where.date === 'string' && s.date !== where.date) return false;
      if (where.date?.startsWith && !String(s.date).startsWith(where.date.startsWith)) return false;
    }
    if (where.startAt?.gt && !(s.startAt > where.startAt.gt)) return false;
    if (where.startAt?.lte && !(s.startAt <= where.startAt.lte)) return false;
    if (where.startAt?.lt && !(s.startAt < where.startAt.lt)) return false;
    if (where.endAt?.gt && !(s.endAt > where.endAt.gt)) return false;
    if (where.OR && !where.OR.some((c: any) => matchesSlotWhere(s, c))) return false;
    return true;
  };

  const matchesMeetingWhere = (m: any, where: any): boolean => {
    if (!where) return true;
    if (where.archivedAt === null && m.archivedAt) return false;
    if (where.curatorId && m.curatorId !== where.curatorId) return false;
    if (where.mentorId && m.mentorId !== where.mentorId) return false;
    if (where.studentId && m.studentId !== where.studentId) return false;
    if (where.status?.in && !where.status.in.includes(m.status)) return false;
    if (where.scheduledStartAt?.lt && !(m.scheduledStartAt < where.scheduledStartAt.lt)) return false;
    if (where.scheduledEndAt?.gt && !(m.scheduledEndAt > where.scheduledEndAt.gt)) return false;
    if (where.OR && !where.OR.some((c: any) => matchesMeetingWhere(m, c))) return false;
    if (where.AND && !where.AND.every((c: any) => matchesMeetingWhere(m, c))) return false;
    return true;
  };

  const prisma: any = {
    $executeRaw: jest.fn(async () => 1),
    $transaction: jest.fn(async (cb: any) => cb(prisma)),
    curatorProfile: {
      findFirst: jest.fn(async ({ where }: any) =>
        where?.id === curatorActor.curatorProfileId
          ? { id: curatorActor.curatorProfileId, userId: curatorActor.id, status: CuratorStatus.ACTIVE, archivedAt: null, user: users[curatorActor.id] }
          : null,
      ),
    },
    mentorProfile: {
      findFirst: jest.fn(async ({ where }: any) =>
        where?.id === mentorActor.mentorProfileId
          ? { id: mentorActor.mentorProfileId, userId: mentorActor.id, status: MentorStatus.ACTIVE, archivedAt: null, user: users[mentorActor.id] }
          : null,
      ),
    },
    studentProfile: {
      findFirst: jest.fn(async ({ where }: any) =>
        where?.id === studentActor.studentProfileId
          ? { id: studentActor.studentProfileId, userId: studentActor.id, status: StudentStatus.ACTIVE, archivedAt: null, user: users[studentActor.id] }
          : null,
      ),
      update: jest.fn(async () => ({})),
    },
    curatorStudentAssignment: {
      findFirst: jest.fn(async ({ where }: any) =>
        where?.studentId === studentActor.studentProfileId
          ? { curatorId: curatorActor.curatorProfileId, studentId: studentActor.studentProfileId, assignmentRole: CuratorAssignmentRole.PRIMARY, isActive: true }
          : null,
      ),
    },
    mentorStudentAssignment: {
      findFirst: jest.fn(async ({ where }: any) =>
        where?.studentId === studentActor.studentProfileId
          ? { mentorId: mentorActor.mentorProfileId, studentId: studentActor.studentProfileId, isActive: true }
          : null,
      ),
    },
    availabilitySlot: {
      findUnique: jest.fn(async ({ where }: any) => {
        const found = slotsStore.find((s) => (where.id && s.id === where.id) || (where.meetingId && s.meetingId === where.meetingId));
        return found ? hydrateSlot(found) : null;
      }),
      findFirst: jest.fn(async ({ where }: any) => {
        const found = slotsStore.find((s) => matchesSlotWhere(s, where));
        return found ? hydrateSlot(found) : null;
      }),
      findMany: jest.fn(async ({ where }: any) =>
        slotsStore
          .filter((s) => matchesSlotWhere(s, where))
          .sort((a, b) => a.startAt.getTime() - b.startAt.getTime())
          .map(hydrateSlot),
      ),
      createMany: jest.fn(async ({ data }: any) => {
        for (const d of data) {
          slotsStore.push({
            id: `slot-${seq++}`,
            meetingId: null,
            createdAt: new Date(),
            updatedAt: new Date(),
            ...d,
          });
        }
        return { count: data.length };
      }),
      updateMany: jest.fn(async ({ where, data }: any) => {
        let count = 0;
        for (const s of slotsStore) {
          if (matchesSlotWhere(s, where)) {
            Object.assign(s, data, { updatedAt: new Date() });
            count++;
          }
        }
        return { count };
      }),
      deleteMany: jest.fn(async ({ where }: any) => {
        let count = 0;
        for (let i = slotsStore.length - 1; i >= 0; i--) {
          if (matchesSlotWhere(slotsStore[i], where)) {
            slotsStore.splice(i, 1);
            count++;
          }
        }
        return { count };
      }),
    },
    monthlyAvailabilitySchedule: {
      findUnique: jest.fn(async ({ where }: any) => {
        const key = where.ownerRole_ownerId_year_month;
        return (
          schedulesStore.find(
            (x) =>
              x.ownerRole === key.ownerRole &&
              x.ownerId === key.ownerId &&
              x.year === key.year &&
              x.month === key.month,
          ) ?? null
        );
      }),
      upsert: jest.fn(async ({ where, create, update }: any) => {
        const key = where.ownerRole_ownerId_year_month;
        const existing = schedulesStore.find(
          (x) =>
            x.ownerRole === key.ownerRole &&
            x.ownerId === key.ownerId &&
            x.year === key.year &&
            x.month === key.month,
        );
        if (existing) {
          Object.assign(existing, update, { updatedAt: new Date() });
          return existing;
        }
        const created = { id: `sched-${seq++}`, ...create, createdAt: new Date(), updatedAt: new Date() };
        schedulesStore.push(created);
        return created;
      }),
    },
    meeting: {
      findFirst: jest.fn(async ({ where }: any) => meetingsStore.find((m) => matchesMeetingWhere(m, where)) ?? null),
      findMany: jest.fn(async ({ where }: any) => meetingsStore.filter((m) => matchesMeetingWhere(m, where))),
      create: jest.fn(async ({ data }: any) => {
        const created = {
          id: `mtg-${seq++}`,
          archivedAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
          curator: data.curatorId ? { id: data.curatorId, userId: curatorActor.id, user: users[curatorActor.id] } : null,
          mentor: data.mentorId ? { id: data.mentorId, userId: mentorActor.id, user: users[mentorActor.id] } : null,
          student: { id: data.studentId, userId: studentActor.id, user: users[studentActor.id] },
        };
        meetingsStore.push(created);
        return created;
      }),
    },
    activityLog: { create: jest.fn(async () => ({})) },
  };

  const ownership = new OwnershipService(prisma);
  const availabilityService = new AvailabilityService(prisma, ownership);
  const meetingsService = new MeetingsService(
    prisma,
    ownership,
    { dispatch: jest.fn(async () => ({})) } as any,
    undefined,
    undefined,
    availabilityService,
  );

  return {
    slotsStore,
    meetingsStore,
    schedulesStore,
    availabilityService,
    meetingsService,
  };
}

describe('Monthly Availability — Multiple Independent Time Slots Per Day', () => {
  it('generates ALL configured intervals for ALL matching dates (3 Monday + 2 Tuesday -> 12 Mon + 8 Tue = 20 slots in Feb 2027), preserves order, supports independent booking, idempotency, booked protection, timezone accuracy, and Curator/Mentor isolation', async () => {
    const {
      slotsStore,
      meetingsStore,
      availabilityService,
      meetingsService,
    } = createMultiSlotAvailabilityHarness();

    // February 2027 has exactly 4 Mondays (Feb 1, 8, 15, 22) and 4 Tuesdays (Feb 2, 9, 16, 23)
    const schedulePayload = {
      year: 2027,
      month: 2,
      timezone: 'Asia/Bishkek',
      generationMode: 'INTERVALS' as const,
      weeklySchedule: {
        '1': {
          enabled: true,
          ranges: [
            { startTime: '09:00', endTime: '11:00' },
            { startTime: '12:00', endTime: '14:00' },
            { startTime: '15:00', endTime: '18:00' },
          ],
        },
        '2': {
          enabled: true,
          ranges: [
            { startTime: '10:00', endTime: '12:00' },
            { startTime: '14:00', endTime: '16:00' },
          ],
        },
        '3': { enabled: false, ranges: [] },
        '4': { enabled: false, ranges: [] },
        '5': { enabled: false, ranges: [] },
        '6': { enabled: false, ranges: [] },
        '0': { enabled: false, ranges: [] },
      },
    };

    // 1. Preview shows ALL 20 intervals (12 Mon + 8 Tue) without writing to DB
    const preview = await availabilityService.previewMonthlyAvailability(
      curatorActor,
      schedulePayload,
    );
    expect(preview.summary.toCreateCount).toBe(20);
    expect(preview.previewSlots).toHaveLength(20);
    expect(preview.previewSlots.every((s) => s.date.startsWith('2027-02-'))).toBe(true);
    expect(slotsStore).toHaveLength(0);

    // Verify Monday Feb 1 has all 3 slots in exact order
    const previewFeb1 = preview.previewSlots.filter((s) => s.date === '2027-02-01');
    expect(previewFeb1.map((s) => `${s.startTime}-${s.endTime}`)).toEqual([
      '09:00-11:00',
      '12:00-14:00',
      '15:00-18:00',
    ]);

    // 2. Generate full month -> creates exactly 20 slots
    const gen1 = await availabilityService.generateMonthlyAvailability(
      curatorActor,
      schedulePayload,
    );
    expect(gen1.generationSummary.createdCount).toBe(20);
    expect(slotsStore).toHaveLength(20);
    expect(gen1.slots).toHaveLength(20);

    // Check Monday count (12) and Tuesday count (8)
    const mondaySlots = slotsStore.filter((s) =>
      ['2027-02-01', '2027-02-08', '2027-02-15', '2027-02-22'].includes(s.date),
    );
    const tuesdaySlots = slotsStore.filter((s) =>
      ['2027-02-02', '2027-02-09', '2027-02-16', '2027-02-23'].includes(s.date),
    );
    expect(mondaySlots).toHaveLength(12);
    expect(tuesdaySlots).toHaveLength(8);

    // 3. Verify Asia/Bishkek (+06:00) timezone accuracy: 09:00-11:00 local == 03:00-05:00 UTC
    const feb1First = slotsStore.find(
      (s) => s.date === '2027-02-01' && s.startAt.toISOString() === '2027-02-01T03:00:00.000Z',
    );
    expect(feb1First).toBeDefined();
    expect(feb1First.endAt.toISOString()).toBe('2027-02-01T05:00:00.000Z');
    expect(feb1First.durationMinutes).toBe(120);

    // 4. Book the first Monday slot independently; verify second & third slots remain AVAILABLE
    const bookedMeeting = await meetingsService.createMeeting(studentActor, {
      slotId: feb1First.id,
      hostRole: 'CURATOR',
      title: 'Essay Brainstorming Session',
    });
    expect(bookedMeeting.id).toBeDefined();
    expect(meetingsStore).toHaveLength(1);
    expect(slotsStore.find((s) => s.id === feb1First.id)?.status).toBe(
      AvailabilitySlotStatus.BOOKED,
    );

    const feb1AfterBook = slotsStore.filter((s) => s.date === '2027-02-01');
    expect(feb1AfterBook.filter((s) => s.status === AvailabilitySlotStatus.BOOKED)).toHaveLength(1);
    expect(feb1AfterBook.filter((s) => s.status === AvailabilitySlotStatus.AVAILABLE)).toHaveLength(2);

    // 5. Repeat generation -> ZERO duplicates, existing booking preserved & conflict explained
    const genRepeat = await availabilityService.generateMonthlyAvailability(
      curatorActor,
      schedulePayload,
    );
    expect(genRepeat.generationSummary.createdCount).toBe(0);
    expect(genRepeat.generationSummary.skippedDuplicatesCount).toBe(19);
    expect(genRepeat.generationSummary.skippedBookedConflictsCount).toBe(1);
    expect(genRepeat.generationSummary.preservedBookedCount).toBe(1);
    expect(genRepeat.skippedBookedConflicts).toHaveLength(1);
    expect(genRepeat.skippedBookedConflicts[0].reason).toContain('Essay Brainstorming Session');
    expect(slotsStore).toHaveLength(20);

    // 6. Regenerate with replaceUnbookedFutureSlots=true -> booked meeting stays completely intact!
    const genReplace = await availabilityService.generateMonthlyAvailability(
      curatorActor,
      {
        ...schedulePayload,
        weeklySchedule: {
          ...schedulePayload.weeklySchedule,
          '1': {
            enabled: true,
            ranges: [
              { startTime: '09:00', endTime: '11:00' }, // conflicts with booked slot on Feb 1
              { startTime: '11:00', endTime: '13:00' }, // adjacent interval! must NOT be merged
            ],
          },
          '2': { enabled: false, ranges: [] },
        },
        replaceUnbookedFutureSlots: true,
      },
    );
    expect(genReplace.generationSummary.preservedBookedCount).toBe(1);
    expect(genReplace.generationSummary.skippedBookedConflictsCount).toBe(1);
    expect(slotsStore.some((s) => s.id === feb1First.id && s.status === AvailabilitySlotStatus.BOOKED)).toBe(true);
    // Feb 8 (unbooked Monday) must have TWO separate adjacent slots: 09:00-11:00 and 11:00-13:00
    const feb8Slots = slotsStore
      .filter((s) => s.date === '2027-02-08')
      .sort((a, b) => a.startAt.getTime() - b.startAt.getTime());
    expect(feb8Slots).toHaveLength(2);
    expect(feb8Slots[0].durationMinutes).toBe(120);
    expect(feb8Slots[1].durationMinutes).toBe(120);
    expect(feb8Slots[0].endAt.getTime()).toBe(feb8Slots[1].startAt.getTime());

    // 7. Mentor generates completely independent schedule; Curator cannot mutate Mentor's schedule
    await expect(
      availabilityService.generateMonthlyAvailability(curatorActor, {
        ...schedulePayload,
        hostRole: 'MENTOR',
        mentorId: mentorActor.mentorProfileId!,
      }),
    ).rejects.toThrow(ForbiddenException);

    const mentorGen = await availabilityService.generateMonthlyAvailability(
      mentorActor,
      {
        year: 2027,
        month: 2,
        timezone: 'Asia/Bishkek',
        generationMode: 'INTERVALS',
        weeklySchedule: {
          '3': {
            enabled: true,
            ranges: [
              { startTime: '16:00', endTime: '17:30' },
              { startTime: '18:00', endTime: '19:30' },
            ],
          },
        },
      },
    );
    expect(mentorGen.generationSummary.createdCount).toBe(8); // 4 Wednesdays in Feb 2027 * 2 intervals
    expect(mentorGen.slots.every((s) => s.ownerRole === AvailabilityHostRole.MENTOR)).toBe(true);
  });

  it('rejects overlapping intervals and endTime <= startTime with clear validation errors', async () => {
    const { availabilityService } = createMultiSlotAvailabilityHarness();

    await expect(
      availabilityService.previewMonthlyAvailability(curatorActor, {
        year: 2027,
        month: 2,
        timezone: 'Asia/Bishkek',
        generationMode: 'INTERVALS',
        weeklySchedule: {
          '1': {
            enabled: true,
            ranges: [
              { startTime: '09:00', endTime: '11:00' },
              { startTime: '10:30', endTime: '12:00' }, // overlaps!
            ],
          },
        },
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      availabilityService.previewMonthlyAvailability(curatorActor, {
        year: 2027,
        month: 2,
        timezone: 'Asia/Bishkek',
        generationMode: 'INTERVALS',
        weeklySchedule: {
          '1': {
            enabled: true,
            ranges: [{ startTime: '14:00', endTime: '13:00' }], // end <= start!
          },
        },
      }),
    ).rejects.toThrow(BadRequestException);
  });
});

describe('Assignments — Admin Deadline & Role Filters + Non-Auto-Reject Overdue Workflow', () => {
  it('applies deadlineFrom/deadlineTo, ownerRole (ALL/CURATOR/MENTOR), curatorId, mentorId, studentId, and overdueOnly on backend queries without auto-rejecting overdue assignments', async () => {
    const capturedWheres: any[] = [];
    const pastDate = new Date(Date.now() - 48 * 3600_000);
    const futureDate = new Date(Date.now() + 72 * 3600_000);

    const sampleRows = [
      {
        id: 'asgn-cur-overdue',
        studentId: studentActor.studentProfileId!,
        curatorId: curatorActor.curatorProfileId,
        mentorId: null,
        assignedById: curatorActor.id,
        creatorRole: UserRole.CURATOR,
        responsibleReviewerId: curatorActor.id,
        title: 'Curator Essay Draft',
        description: 'Write draft 1',
        priority: PriorityLevel.HIGH,
        status: AssignmentStatus.ASSIGNED,
        initialDeadlineAt: pastDate,
        currentDeadlineAt: pastDate,
        missedDeadlineCount: 1,
        archivedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        assignedBy: { id: curatorActor.id, fullName: curatorActor.fullName, role: UserRole.CURATOR },
        submissions: [],
        reviews: [],
        reviewComments: [],
      },
      {
        id: 'asgn-men-upcoming',
        studentId: studentActor.studentProfileId!,
        curatorId: null,
        mentorId: mentorActor.mentorProfileId,
        assignedById: mentorActor.id,
        creatorRole: UserRole.MENTOR,
        responsibleReviewerId: mentorActor.id,
        title: 'Mentor Portfolio Review',
        description: 'Prepare GitHub portfolio',
        priority: PriorityLevel.MEDIUM,
        status: AssignmentStatus.IN_PROGRESS,
        initialDeadlineAt: futureDate,
        currentDeadlineAt: futureDate,
        missedDeadlineCount: 0,
        archivedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        assignedBy: { id: mentorActor.id, fullName: mentorActor.fullName, role: UserRole.MENTOR },
        submissions: [],
        reviews: [],
        reviewComments: [],
      },
    ];

    const prismaMock: any = {
      studentAssignment: {
        findMany: jest.fn(async ({ where }: any) => {
          capturedWheres.push(where);
          return sampleRows;
        }),
        count: jest.fn(async () => sampleRows.length),
      },
    };

    const service = new AssignmentsService(
      prismaMock,
      new OwnershipService(prismaMock),
      { dispatch: jest.fn() } as any,
    );

    const adminRes = await service.findAll(adminActor, {
      page: 1,
      limit: 20,
      includeArchived: false,
      ownerRole: 'ALL',
      studentId: studentActor.studentProfileId!,
      deadlineFrom: '2026-01-01',
      deadlineTo: '2027-12-31',
      overdueOnly: true,
    });

    expect(adminRes.data).toHaveLength(2);
    expect(adminRes.summary.byRole?.CURATOR.total).toBe(1);
    expect(adminRes.summary.byRole?.MENTOR.total).toBe(1);
    expect(adminRes.summary.overdue).toBe(1);

    // Overdue assignment is flagged isOverdue=true while preserving status=ASSIGNED (NEVER auto-rejected to NOT_ACCEPTED!)
    const overdueRow = adminRes.data.find((r) => r.id === 'asgn-cur-overdue');
    expect(overdueRow?.isOverdue).toBe(true);
    expect(overdueRow?.status).toBe(AssignmentStatus.ASSIGNED);
    expect(overdueRow?.status).not.toBe(AssignmentStatus.NOT_ACCEPTED);
    expect(isAssignmentOverdue(AssignmentStatus.ASSIGNED, pastDate)).toBe(true);

    // Verify backend query included currentDeadlineAt range and studentId
    const filterWhere = capturedWheres[0];
    const studentIdClause =
      filterWhere.studentId ??
      filterWhere.AND.find((c: any) => c.studentId)?.studentId;
    expect(studentIdClause).toBe(studentActor.studentProfileId);
    const deadlineClause = filterWhere.AND.find((c: any) => c.currentDeadlineAt);
    expect(deadlineClause).toBeDefined();
    expect(deadlineClause.currentDeadlineAt.gte.toISOString()).toBe('2026-01-01T00:00:00.000Z');
    expect(deadlineClause.currentDeadlineAt.lte.toISOString()).toBe('2027-12-31T23:59:59.999Z');

    // Verify independent role filters construct non-conflicting queries
    capturedWheres.length = 0;
    await service.findAll(adminActor, {
      page: 1,
      limit: 20,
      includeArchived: false,
      ownerRole: 'CURATOR',
      curatorId: curatorActor.curatorProfileId!,
    });
    expect(JSON.stringify(capturedWheres[0])).toContain(UserRole.CURATOR);

    capturedWheres.length = 0;
    await service.findAll(adminActor, {
      page: 1,
      limit: 20,
      includeArchived: false,
      ownerRole: 'MENTOR',
      mentorId: mentorActor.mentorProfileId!,
    });
    expect(JSON.stringify(capturedWheres[0])).toContain(UserRole.MENTOR);
  });
});
