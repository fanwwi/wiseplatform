import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import {
  AvailabilityHostRole,
  AvailabilitySlotStatus,
  CuratorAssignmentRole,
  CuratorStatus,
  MeetingStatus,
  MentorStatus,
  StudentStatus,
  UserRole,
} from '@prisma/client';
import { firstValueFrom, of } from 'rxjs';
import { BigIntSerializerInterceptor } from '../../common/interceptors/bigint-serializer.interceptor';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { OwnershipService } from '../../common/services/ownership.service';
import {
  addDaysToDateKey,
  getZonedDateParts,
  zonedDateTimeToUtc,
} from './availability-time.util';
import { AvailabilityService } from './availability.service';
import { MeetingsService } from './meetings.service';

const adminActor: AuthenticatedUser = {
  id: 'u-admin',
  email: 'admin@wise.edu',
  fullName: 'Platform Admin',
  role: UserRole.ADMIN,
  timezone: 'UTC',
  studentProfileId: null,
  curatorProfileId: null,
  mentorProfileId: null,
};

const curatorActor: AuthenticatedUser = {
  id: 'u-cur-1',
  email: 'curator@wise.edu',
  fullName: 'Elena Curator',
  role: UserRole.CURATOR,
  timezone: 'UTC',
  studentProfileId: null,
  curatorProfileId: 'cur-1',
  mentorProfileId: null,
};

const mentorActor: AuthenticatedUser = {
  id: 'u-men-1',
  email: 'mentor@wise.edu',
  fullName: 'Marcus Mentor',
  role: UserRole.MENTOR,
  timezone: 'UTC',
  studentProfileId: null,
  curatorProfileId: null,
  mentorProfileId: 'men-1',
};

const student1Actor: AuthenticatedUser = {
  id: 'u-stu-1',
  email: 'student1@wise.edu',
  fullName: 'Amina Student',
  role: UserRole.STUDENT,
  timezone: 'Asia/Bishkek',
  studentProfileId: 'stu-1',
  curatorProfileId: null,
  mentorProfileId: null,
};

const student2Actor: AuthenticatedUser = {
  id: 'u-stu-2',
  email: 'student2@wise.edu',
  fullName: 'Timur Student',
  role: UserRole.STUDENT,
  timezone: 'UTC',
  studentProfileId: 'stu-2',
  curatorProfileId: null,
  mentorProfileId: null,
};

function futureDateKey(daysAhead: number): string {
  const todayKey = getZonedDateParts(new Date(), 'UTC').dateKey;
  return addDaysToDateKey(todayKey, daysAhead);
}

/**
 * Full stateful in-memory Prisma harness for Manual Availability Slots:
 * - Zero seeded/default slots (new accounts start strictly empty)
 * - Row-locked serialized transactions simulating PostgreSQL FOR UPDATE
 * - Supports slot creation, edit, delete, expiry, booking, cancellation, rescheduling
 */
function createManualSlotsHarness() {
  const users: Record<string, any> = {
    'u-admin': { id: 'u-admin', email: 'admin@wise.edu', fullName: 'Platform Admin', role: UserRole.ADMIN, timezone: 'UTC' },
    'u-cur-1': { id: 'u-cur-1', email: 'curator@wise.edu', fullName: 'Elena Curator', role: UserRole.CURATOR, timezone: 'UTC' },
    'u-men-1': { id: 'u-men-1', email: 'mentor@wise.edu', fullName: 'Marcus Mentor', role: UserRole.MENTOR, timezone: 'UTC' },
    'u-stu-1': { id: 'u-stu-1', email: 'student1@wise.edu', fullName: 'Amina Student', role: UserRole.STUDENT, timezone: 'Asia/Bishkek' },
    'u-stu-2': { id: 'u-stu-2', email: 'student2@wise.edu', fullName: 'Timur Student', role: UserRole.STUDENT, timezone: 'UTC' },
  };

  const db = {
    slots: [] as any[],
    meetings: [] as any[],
    activityLogs: [] as any[],
  };

  let seq = 1;
  const nextId = (p: string) => `${p}-${seq++}`;

  // Mutex chain simulating PostgreSQL SELECT ... FOR UPDATE serialization
  let txChain = Promise.resolve();
  const runSerialized = async <T>(fn: () => Promise<T>): Promise<T> => {
    const prev = txChain;
    let release!: () => void;
    txChain = new Promise<void>((res) => {
      release = res;
    });
    await prev;
    try {
      return await fn();
    } finally {
      release();
    }
  };

  const hydrateMeeting = (m: any) => ({
    ...m,
    curator: m.curatorId
      ? { id: m.curatorId, userId: 'u-cur-1', user: users['u-cur-1'] }
      : null,
    mentor: m.mentorId
      ? { id: m.mentorId, userId: 'u-men-1', user: users['u-men-1'] }
      : null,
    student: {
      id: m.studentId,
      userId: m.studentId === 'stu-1' ? 'u-stu-1' : 'u-stu-2',
      user: users[m.studentId === 'stu-1' ? 'u-stu-1' : 'u-stu-2'],
    },
    createdBy: users[m.createdById] ?? null,
    cancelledBy: m.cancelledById ? users[m.cancelledById] : null,
    availabilitySlot: db.slots.find((s) => s.meetingId === m.id) ?? null,
  });

  const hydrateSlot = (s: any) => {
    const linkedMeeting = s.meetingId
      ? db.meetings.find((m) => m.id === s.meetingId)
      : null;
    return {
      ...s,
      curator: s.curatorId
        ? { id: s.curatorId, userId: 'u-cur-1', user: users['u-cur-1'] }
        : null,
      mentor: s.mentorId
        ? { id: s.mentorId, userId: 'u-men-1', user: users['u-men-1'] }
        : null,
      meeting: linkedMeeting ? hydrateMeeting(linkedMeeting) : null,
    };
  };

  const matchesSlotWhere = (s: any, where: any): boolean => {
    if (!where) return true;
    if (where.id) {
      if (typeof where.id === 'string' && s.id !== where.id) return false;
      if (where.id?.not && s.id === where.id.not) return false;
    }
    if (where.ownerRole && s.ownerRole !== where.ownerRole) return false;
    if (where.ownerId && s.ownerId !== where.ownerId) return false;
    if (where.meetingId !== undefined) {
      if (where.meetingId === null && s.meetingId !== null) return false;
      if (typeof where.meetingId === 'string' && s.meetingId !== where.meetingId) return false;
    }
    if (where.status) {
      if (typeof where.status === 'string' && s.status !== where.status) return false;
      if (where.status?.in && !where.status.in.includes(s.status)) return false;
    }
    if (where.startAt?.gt && !(s.startAt > where.startAt.gt)) return false;
    if (where.startAt?.lte && !(s.startAt <= where.startAt.lte)) return false;
    if (where.startAt?.lt && !(s.startAt < where.startAt.lt)) return false;
    if (where.endAt?.gt && !(s.endAt > where.endAt.gt)) return false;
    if (where.endAt?.gte && !(s.endAt >= where.endAt.gte)) return false;
    return true;
  };

  const matchesMeetingWhere = (m: any, where: any): boolean => {
    if (!where) return true;
    if (where.archivedAt === null && m.archivedAt) return false;
    if (where.id) {
      if (typeof where.id === 'string' && m.id !== where.id) return false;
      if (where.id?.not && m.id === where.id.not) return false;
    }
    if (where.curatorId) {
      if (typeof where.curatorId === 'string' && m.curatorId !== where.curatorId) return false;
      if (where.curatorId?.not === null && !m.curatorId) return false;
    }
    if (where.mentorId) {
      if (typeof where.mentorId === 'string' && m.mentorId !== where.mentorId) return false;
      if (where.mentorId?.not === null && !m.mentorId) return false;
    }
    if (where.studentId && m.studentId !== where.studentId) return false;
    if (where.status) {
      if (typeof where.status === 'string' && m.status !== where.status) return false;
      if (where.status?.in && !where.status.in.includes(m.status)) return false;
      if (where.status?.notIn && where.status.notIn.includes(m.status)) return false;
    }
    if (where.scheduledStartAt?.lt && !(m.scheduledStartAt < where.scheduledStartAt.lt)) return false;
    if (where.scheduledEndAt?.gt && !(m.scheduledEndAt > where.scheduledEndAt.gt)) return false;
    if (where.OR && !where.OR.some((c: any) => matchesMeetingWhere(m, c))) return false;
    if (where.AND && !where.AND.every((c: any) => matchesMeetingWhere(m, c))) return false;
    return true;
  };

  const prisma: any = {
    $executeRaw: jest.fn(async () => 1),
    $transaction: jest.fn(async (cb: any) =>
      runSerialized(async () => cb(prisma)),
    ),
    curatorStudentAssignment: {
      findFirst: jest.fn(async ({ where }: any) => {
        if (where?.studentId === 'stu-1' || where?.studentId === 'stu-2') {
          return {
            curatorId: 'cur-1',
            studentId: where.studentId,
            assignmentRole: CuratorAssignmentRole.PRIMARY,
            isActive: true,
          };
        }
        return null;
      }),
    },
    mentorStudentAssignment: {
      findFirst: jest.fn(async ({ where }: any) => {
        if (where?.studentId === 'stu-1' || where?.studentId === 'stu-2') {
          return {
            mentorId: 'men-1',
            studentId: where.studentId,
            isActive: true,
          };
        }
        return null;
      }),
    },
    curatorProfile: {
      findFirst: jest.fn(async ({ where }: any) =>
        where?.id === 'cur-1'
          ? {
              id: 'cur-1',
              userId: 'u-cur-1',
              status: CuratorStatus.ACTIVE,
              archivedAt: null,
              user: users['u-cur-1'],
            }
          : null,
      ),
      findMany: jest.fn(async () => [
        {
          id: 'cur-1',
          userId: 'u-cur-1',
          status: CuratorStatus.ACTIVE,
          archivedAt: null,
          user: users['u-cur-1'],
        },
      ]),
    },
    mentorProfile: {
      findFirst: jest.fn(async ({ where }: any) =>
        where?.id === 'men-1'
          ? {
              id: 'men-1',
              userId: 'u-men-1',
              status: MentorStatus.ACTIVE,
              archivedAt: null,
              user: users['u-men-1'],
            }
          : null,
      ),
      findMany: jest.fn(async () => [
        {
          id: 'men-1',
          userId: 'u-men-1',
          status: MentorStatus.ACTIVE,
          archivedAt: null,
          user: users['u-men-1'],
        },
      ]),
    },
    studentProfile: {
      findFirst: jest.fn(async ({ where }: any) => {
        if (where?.id === 'stu-1' || where?.id === 'stu-2') {
          const uid = where.id === 'stu-1' ? 'u-stu-1' : 'u-stu-2';
          return {
            id: where.id,
            userId: uid,
            status: StudentStatus.ACTIVE,
            archivedAt: null,
            user: users[uid],
          };
        }
        return null;
      }),
      update: jest.fn(async () => ({})),
    },
    availabilitySlot: {
      findUnique: jest.fn(async ({ where }: any) => {
        const found = db.slots.find(
          (s) =>
            (where.id && s.id === where.id) ||
            (where.meetingId && s.meetingId === where.meetingId),
        );
        return found ? hydrateSlot(found) : null;
      }),
      findFirst: jest.fn(async ({ where }: any) => {
        const found = db.slots.find((s) => matchesSlotWhere(s, where));
        return found ? hydrateSlot(found) : null;
      }),
      findMany: jest.fn(async ({ where }: any) =>
        db.slots
          .filter((s) => matchesSlotWhere(s, where))
          .sort((a, b) => a.startAt.getTime() - b.startAt.getTime())
          .map(hydrateSlot),
      ),
      create: jest.fn(async ({ data }: any) => {
        const row = {
          id: nextId('slot'),
          meetingId: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
        };
        db.slots.push(row);
        return hydrateSlot(row);
      }),
      update: jest.fn(async ({ where, data }: any) => {
        const found = db.slots.find((s) => s.id === where.id);
        Object.assign(found, data, { updatedAt: new Date() });
        return hydrateSlot(found);
      }),
      updateMany: jest.fn(async ({ where, data }: any) => {
        let count = 0;
        for (const s of db.slots) {
          if (matchesSlotWhere(s, where)) {
            Object.assign(s, data, { updatedAt: new Date() });
            count++;
          }
        }
        return { count };
      }),
      delete: jest.fn(async ({ where }: any) => {
        const idx = db.slots.findIndex((s) => s.id === where.id);
        if (idx >= 0) db.slots.splice(idx, 1);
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
          .sort((a, b) => a.scheduledStartAt.getTime() - b.scheduledStartAt.getTime())
          .map(hydrateMeeting),
      ),
      findUniqueOrThrow: jest.fn(async ({ where }: any) => {
        const found = db.meetings.find((m) => m.id === where.id);
        if (!found) throw new Error('Not found');
        return hydrateMeeting(found);
      }),
      count: jest.fn(async ({ where }: any) =>
        db.meetings.filter((m) => matchesMeetingWhere(m, where)).length,
      ),
      create: jest.fn(async ({ data }: any) => {
        await new Promise((r) => setTimeout(r, 15));
        const row = {
          id: nextId('mtg'),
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
      update: jest.fn(async ({ where, data }: any) => {
        const found = db.meetings.find((m) => m.id === where.id);
        Object.assign(found, data, { updatedAt: new Date() });
        return hydrateMeeting(found);
      }),
      updateMany: jest.fn(async ({ where, data }: any) => {
        let count = 0;
        for (const m of db.meetings) {
          if (matchesMeetingWhere(m, where)) {
            Object.assign(m, data, { updatedAt: new Date() });
            count++;
          }
        }
        return { count };
      }),
    },
    activityLog: {
      create: jest.fn(async ({ data }: any) => {
        db.activityLogs.push(data);
        return data;
      }),
    },
  };

  const ownership = new OwnershipService(prisma);
  const dispatchedNotifications: any[] = [];
  const notifications: any = {
    dispatch: jest.fn(async (payload: any) => {
      dispatchedNotifications.push(payload);
      return payload;
    }),
  };
  const availabilityService = new AvailabilityService(prisma);
  const meetingsService = new MeetingsService(
    prisma,
    ownership,
    notifications,
    undefined,
    undefined,
    availabilityService,
  );

  return {
    db,
    users,
    prisma,
    dispatchedNotifications,
    availabilityService,
    meetingsService,
  };
}

describe('WISE — Manual Availability Slots for Curators and Mentors (All 13 Acceptance Tests)', () => {
  it('Tests 1, 2 & 13: New Curator and Mentor accounts have ZERO available slots by default and no automatic slots are ever generated on repeated reads', async () => {
    const { db, availabilityService } = createManualSlotsHarness();

    // 1. New Curator has 0 slots
    const curatorManaged = await availabilityService.listManagedSlots(curatorActor, {});
    expect(curatorManaged.slots).toHaveLength(0);
    expect(curatorManaged.counts.available).toBe(0);

    // 2. New Mentor has 0 slots
    const mentorManaged = await availabilityService.listManagedSlots(mentorActor, {});
    expect(mentorManaged.slots).toHaveLength(0);
    expect(mentorManaged.counts.available).toBe(0);

    // Student sees 0 Curator slots and 0 Mentor slots with NO_SLOTS_PUBLISHED
    const studentView1: any = await availabilityService.getAvailableSlots(student1Actor, {
      timezone: 'UTC',
    });
    expect(studentView1.curatorSlots.slots).toHaveLength(0);
    expect(studentView1.curatorSlots.emptyReason).toBe('NO_SLOTS_PUBLISHED');
    expect(studentView1.mentorSlots.slots).toHaveLength(0);
    expect(studentView1.mentorSlots.emptyReason).toBe('NO_SLOTS_PUBLISHED');

    // 13. Simulated refresh / re-login / repeat queries never generate automatic slots
    await availabilityService.getAvailability(student1Actor, {});
    await availabilityService.getAvailableSlots(curatorActor, {});
    await availabilityService.getAvailableSlots(mentorActor, {});
    expect(db.slots).toHaveLength(0);
  });

  it('Tests 3, 4, 5 & 6: Curator and Mentor manually publish specific slots; Student sees each under the correct person and CANNOT book an unpublished time', async () => {
    const { availabilityService, meetingsService } = createManualSlotsHarness();
    const day1 = futureDateKey(4);
    const day2 = futureDateKey(5);

    // 3. Curator manually adds two slots on day1
    const curSlot1 = await availabilityService.createSlot(curatorActor, {
      date: day1,
      startTime: '10:00',
      endTime: '11:00',
      timezone: 'UTC',
      description: 'Essay Brainstorm',
    });
    const curSlot2 = await availabilityService.createSlot(curatorActor, {
      date: day1,
      startTime: '14:00',
      endTime: '15:00',
      timezone: 'UTC',
    });
    expect(curSlot1.ownerRole).toBe(AvailabilityHostRole.CURATOR);
    expect(curSlot1.status).toBe(AvailabilitySlotStatus.AVAILABLE);
    expect(curSlot2.status).toBe(AvailabilitySlotStatus.AVAILABLE);

    // Validation: overlapping slot rejected, past slot rejected, end <= start rejected
    await expect(
      availabilityService.createSlot(curatorActor, {
        date: day1,
        startTime: '10:30',
        endTime: '11:30',
        timezone: 'UTC',
      }),
    ).rejects.toThrow(ConflictException);

    await expect(
      availabilityService.createSlot(curatorActor, {
        date: '2020-01-01',
        startTime: '10:00',
        endTime: '11:00',
        timezone: 'UTC',
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      availabilityService.createSlot(curatorActor, {
        date: day1,
        startTime: '16:00',
        endTime: '15:00',
        timezone: 'UTC',
      }),
    ).rejects.toThrow(BadRequestException);

    // 4. Mentor manually adds a different slot on day2
    const menSlot1 = await availabilityService.createSlot(mentorActor, {
      date: day2,
      startTime: '11:00',
      endTime: '12:00',
      timezone: 'UTC',
      description: 'Research Portfolio Review',
    });
    expect(menSlot1.ownerRole).toBe(AvailabilityHostRole.MENTOR);

    // 5. Student sees ONLY those exact published slots under the correct person (in Student's timezone Asia/Bishkek = UTC+6)
    const studentView: any = await availabilityService.getAvailableSlots(student1Actor, {
      timezone: 'Asia/Bishkek',
    });
    expect(studentView.curatorSlots.host.fullName).toBe('Elena Curator');
    expect(studentView.curatorSlots.slots).toHaveLength(2);
    expect(studentView.curatorSlots.slots[0]).toMatchObject({
      id: curSlot1.id,
      hostName: 'Elena Curator',
      startTime: '16:00', // 10:00 UTC -> 16:00 Asia/Bishkek
      endTime: '17:00',
      timezone: 'Asia/Bishkek',
      available: true,
    });

    expect(studentView.mentorSlots.host.fullName).toBe('Marcus Mentor');
    expect(studentView.mentorSlots.slots).toHaveLength(1);
    expect(studentView.mentorSlots.slots[0]).toMatchObject({
      id: menSlot1.id,
      hostName: 'Marcus Mentor',
      startTime: '17:00', // 11:00 UTC -> 17:00 Asia/Bishkek
      endTime: '18:00',
      timezone: 'Asia/Bishkek',
    });

    // 6. Student CANNOT book an unpublished time (e.g., day1 12:00 UTC)
    const unpublishedUtc = zonedDateTimeToUtc(day1, 12 * 60, 'UTC')!;
    await expect(
      meetingsService.createMeeting(student1Actor, {
        title: 'Unpublished Time Attempt',
        hostRole: 'CURATOR',
        scheduledStartAt: unpublishedUtc.toISOString(),
        durationMinutes: 60,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('Tests 7 & 8: Booking makes the slot unavailable immediately, two students cannot book the same slot, and cancelling restores a valid future slot', async () => {
    const { db, availabilityService, meetingsService } = createManualSlotsHarness();
    const day1 = futureDateKey(5);

    const slot = await availabilityService.createSlot(curatorActor, {
      date: day1,
      startTime: '10:00',
      endTime: '11:00',
      timezone: 'UTC',
    });

    // 8. Two students attempt to book the SAME slot simultaneously -> exactly one succeeds, one fails with 409 Conflict
    const outcomes = await Promise.allSettled([
      meetingsService.createMeeting(student1Actor, {
        slotId: slot.id,
        hostRole: 'CURATOR',
        title: 'Student 1 Booking',
      }),
      meetingsService.createMeeting(student2Actor, {
        slotId: slot.id,
        hostRole: 'CURATOR',
        title: 'Student 2 Concurrent Booking',
      }),
    ]);

    const fulfilled = outcomes.filter((o) => o.status === 'fulfilled') as PromiseFulfilledResult<any>[];
    const rejected = outcomes.filter((o) => o.status === 'rejected') as PromiseRejectedResult[];

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toBeInstanceOf(ConflictException);
    expect(db.meetings).toHaveLength(1);

    const bookedMeeting = fulfilled[0].value;
    const winningStudent =
      bookedMeeting.studentId === 'stu-1' ? student1Actor : student2Actor;

    // 7 & 8. Booked slot REMAINS VISIBLE to students with status=BOOKED, available=false, AND privacy-safe (zero private details leaked!)
    const otherStudent =
      bookedMeeting.studentId === 'stu-1' ? student2Actor : student1Actor;
    const afterBookOther: any = await availabilityService.getAvailableSlots(otherStudent, {
      hostRole: 'CURATOR',
      timezone: 'UTC',
    });
    expect(afterBookOther.curatorSlots.slots).toHaveLength(1);
    expect(afterBookOther.curatorSlots.availableCount).toBe(0);
    expect(afterBookOther.curatorSlots.bookedCount).toBe(1);
    expect(afterBookOther.curatorSlots.emptyReason).toBe('ALL_SLOTS_BOOKED');
    expect(afterBookOther.curatorSlots.slots[0]).toMatchObject({
      id: slot.id,
      status: AvailabilitySlotStatus.BOOKED,
      available: false,
      bookedByMe: false,
      meetingId: null,
      meeting: null,
    });

    // Winning student also sees status=BOOKED with bookedByMe=true
    const afterBookWinner: any = await availabilityService.getAvailableSlots(winningStudent, {
      hostRole: 'CURATOR',
      timezone: 'UTC',
    });
    expect(afterBookWinner.curatorSlots.slots[0]).toMatchObject({
      id: slot.id,
      status: AvailabilitySlotStatus.BOOKED,
      available: false,
      bookedByMe: true,
      meeting: null,
    });

    // Other student attempting to book the already-BOOKED slot is rejected with 409 Conflict
    await expect(
      meetingsService.createMeeting(otherStudent, {
        slotId: slot.id,
        hostRole: 'CURATOR',
        title: 'Late Duplicate Attempt',
      }),
    ).rejects.toThrow(ConflictException);

    // Slot record is BOOKED and linked to the meeting for the Curator owner
    const managed = await availabilityService.listManagedSlots(curatorActor, {});
    expect(managed.slots[0].status).toBe(AvailabilitySlotStatus.BOOKED);
    expect(managed.slots[0].meetingId).toBe(bookedMeeting.id);

    // Cancelling the meeting restores the future slot back to AVAILABLE
    await meetingsService.cancelMeeting(winningStudent, bookedMeeting.id, {
      reason: 'Schedule conflict',
    });

    const afterCancel: any = await availabilityService.getAvailableSlots(otherStudent, {
      hostRole: 'CURATOR',
      timezone: 'UTC',
    });
    expect(afterCancel.curatorSlots.slots).toHaveLength(1);
    expect(afterCancel.curatorSlots.availableCount).toBe(1);
    expect(afterCancel.curatorSlots.bookedCount).toBe(0);
    expect(afterCancel.curatorSlots.slots[0].id).toBe(slot.id);
    expect(afterCancel.curatorSlots.slots[0].status).toBe(AvailabilitySlotStatus.AVAILABLE);
    expect(afterCancel.curatorSlots.slots[0].available).toBe(true);
  });

  it('Tests 9, 10, 11 & 12: Curator and Mentor edit/delete own unbooked slots, neither can edit the other’s slots, Admin manages both, and booked slots protect existing meetings', async () => {
    const { db, availabilityService, meetingsService } = createManualSlotsHarness();
    const day1 = futureDateKey(6);
    const day2 = futureDateKey(7);

    const curSlot = await availabilityService.createSlot(curatorActor, {
      date: day1,
      startTime: '09:00',
      endTime: '10:00',
      timezone: 'UTC',
    });
    const menSlot = await availabilityService.createSlot(mentorActor, {
      date: day2,
      startTime: '13:00',
      endTime: '14:00',
      timezone: 'UTC',
    });

    // 9. Curator edits their own unbooked slot
    const editedCur = await availabilityService.updateSlot(curatorActor, curSlot.id, {
      startTime: '10:00',
      endTime: '11:00',
      description: 'Updated Curator Slot',
    });
    expect(editedCur.hostStartTime).toBe('10:00');
    expect(editedCur.description).toBe('Updated Curator Slot');

    // 10. Mentor edits their own unbooked slot
    const editedMen = await availabilityService.updateSlot(mentorActor, menSlot.id, {
      startTime: '15:00',
      endTime: '16:00',
      description: 'Updated Mentor Slot',
    });
    expect(editedMen.hostStartTime).toBe('15:00');

    // 11. Neither can edit, delete, or create on the other's schedule
    await expect(
      availabilityService.updateSlot(curatorActor, menSlot.id, { startTime: '16:00', endTime: '17:00' }),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      availabilityService.deleteSlot(curatorActor, menSlot.id),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      availabilityService.createSlot(curatorActor, {
        mentorId: 'men-1',
        date: day2,
        startTime: '10:00',
        endTime: '11:00',
      }),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      availabilityService.updateSlot(mentorActor, curSlot.id, { startTime: '11:00', endTime: '12:00' }),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      availabilityService.deleteSlot(mentorActor, curSlot.id),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      availabilityService.createSlot(mentorActor, {
        curatorId: 'cur-1',
        date: day1,
        startTime: '16:00',
        endTime: '17:00',
      }),
    ).rejects.toThrow(ForbiddenException);

    // 12. Book the Curator slot -> cannot silently edit or delete booked slot; existing meeting remains intact!
    const bookedMtg = await meetingsService.createMeeting(student1Actor, {
      slotId: curSlot.id,
      hostRole: 'CURATOR',
      title: 'Protected Student Meeting',
    });

    await expect(
      availabilityService.updateSlot(curatorActor, curSlot.id, {
        startTime: '12:00',
        endTime: '13:00',
      }),
    ).rejects.toThrow(ConflictException);

    try {
      await availabilityService.deleteSlot(curatorActor, curSlot.id);
      throw new Error('Expected ConflictException');
    } catch (err: any) {
      expect(err).toBeInstanceOf(ConflictException);
      expect(err.getResponse().code).toBe('SLOT_BOOKED');
      expect(err.getResponse().meeting.id).toBe(bookedMtg.id);
    }

    // Existing booked meeting is 100% intact
    expect(db.meetings.find((m) => m.id === bookedMtg.id)?.status).toBe(
      MeetingStatus.SCHEDULED,
    );

    // Admin can manage BOTH Curator and Mentor slots & inspect overview
    const adminAddedCur = await availabilityService.createSlot(adminActor, {
      curatorId: 'cur-1',
      date: day2,
      startTime: '09:00',
      endTime: '10:00',
      timezone: 'UTC',
    });
    expect(adminAddedCur.ownerRole).toBe(AvailabilityHostRole.CURATOR);

    await availabilityService.deleteSlot(adminActor, menSlot.id);
    expect(db.slots.some((s) => s.id === menSlot.id)).toBe(false);

    const overview = await availabilityService.getAdminOverview(adminActor, {
      hostRole: 'ALL',
    });
    expect(overview.curators[0].counts.booked).toBe(1);
    expect(overview.curators[0].counts.available).toBe(1);
    expect(overview.mentors[0].counts.total).toBe(0);

    // Expired slot check: past slot is marked EXPIRED and cannot be booked
    const pastSlot = {
      id: 'slot-past',
      ownerId: 'cur-1',
      ownerRole: AvailabilityHostRole.CURATOR,
      curatorId: 'cur-1',
      mentorId: null,
      date: '2025-01-01',
      startAt: new Date(Date.now() - 3600_000),
      endAt: new Date(Date.now() - 1800_000),
      durationMinutes: 30,
      timezone: 'UTC',
      description: null,
      status: AvailabilitySlotStatus.AVAILABLE,
      meetingId: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    db.slots.push(pastSlot);

    await expect(
      meetingsService.createMeeting(student1Actor, {
        slotId: pastSlot.id,
        hostRole: 'CURATOR',
        title: 'Expired Slot Attempt',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('Resolves the newest active non-archived Primary Curator for a student even when older archived assignments exist', async () => {
    const { prisma, availabilityService, meetingsService } = createManualSlotsHarness();
    const day1 = futureDateKey(5);

    // Simulate a legacy archived curator assignment alongside the newly assigned active Primary Curator
    prisma.curatorStudentAssignment.findMany = jest.fn(async () => [
      {
        curatorId: 'cur-archived',
        studentId: 'stu-1',
        assignmentRole: CuratorAssignmentRole.PRIMARY,
        isActive: true,
        assignedAt: new Date('2025-01-01T00:00:00Z'),
        curator: { id: 'cur-archived', status: CuratorStatus.INACTIVE, archivedAt: new Date('2025-06-01T00:00:00Z') },
      },
      {
        curatorId: 'cur-1',
        studentId: 'stu-1',
        assignmentRole: CuratorAssignmentRole.PRIMARY,
        isActive: true,
        assignedAt: new Date('2026-12-20T00:00:00Z'),
        curator: { id: 'cur-1', status: CuratorStatus.ACTIVE, archivedAt: null },
      },
    ]);

    const curSlot = await availabilityService.createSlot(curatorActor, {
      date: day1,
      startTime: '10:00',
      endTime: '11:00',
      timezone: 'Asia/Bishkek',
    });

    const studentView: any = await availabilityService.getAvailableSlots(student1Actor, {
      timezone: 'Asia/Bishkek',
    });
    expect(studentView.curatorSlots.host).not.toBeNull();
    expect(studentView.curatorSlots.host.id).toBe('cur-1');
    expect(studentView.curatorSlots.slots).toHaveLength(1);
    expect(studentView.curatorSlots.slots[0].id).toBe(curSlot.id);

    const booked = await meetingsService.createMeeting(student1Actor, {
      slotId: curSlot.id,
      hostRole: 'CURATOR',
      title: 'Session With Active Primary Curator',
    });
    expect(booked.curatorId).toBe('cur-1');
  });

  it('Scenarios 11, 14–19: Structured booking/cancellation notifications, mandatory cancellation reason, 6-hour student rule, and auditable Admin override', async () => {
    const {
      db,
      dispatchedNotifications,
      availabilityService,
      meetingsService,
    } = createManualSlotsHarness();

    // 1. Slot more than 6 hours away (2 days from now in Asia/Bishkek)
    const futureDay = futureDateKey(3);
    const farSlot = await availabilityService.createSlot(mentorActor, {
      date: futureDay,
      startTime: '14:00',
      endTime: '15:00',
      timezone: 'Asia/Bishkek',
    });

    // Student books the Mentor slot -> Mentor gets 1 structured notification, Student gets 1 confirmation, Curator gets 0!
    const farMeeting = await meetingsService.createMeeting(student1Actor, {
      slotId: farSlot.id,
      hostRole: 'MENTOR',
      title: 'SAT Strategy Call',
      topic: 'Math pacing review',
    });

    const mentorBookNotifs = dispatchedNotifications.filter(
      (n) => n.recipientUserId === 'u-men-1' && n.eventType === 'MEETING_BOOKED',
    );
    const curatorBookNotifs = dispatchedNotifications.filter(
      (n) => n.recipientUserId === 'u-cur-1' && n.eventType === 'MEETING_BOOKED',
    );
    const studentConfirmNotifs = dispatchedNotifications.filter(
      (n) => n.recipientUserId === 'u-stu-1' && n.eventType === 'MEETING_BOOKED',
    );
    expect(mentorBookNotifs).toHaveLength(1);
    expect(curatorBookNotifs).toHaveLength(0);
    expect(studentConfirmNotifs).toHaveLength(1);
    expect(mentorBookNotifs[0].message).toContain('Amina Student');
    expect(mentorBookNotifs[0].message).toContain('SAT Strategy Call');

    // 15. Student CANNOT cancel without a cancellation reason
    await expect(
      meetingsService.cancelMeeting(student1Actor, farMeeting.id, { reason: '   ' }),
    ).rejects.toThrow(BadRequestException);

    // 14, 16, 17. Student CAN cancel > 6 hours before start with a reason -> slot becomes AVAILABLE again & Mentor gets notification with reason
    await meetingsService.cancelMeeting(student1Actor, farMeeting.id, {
      reason: 'School exam conflict',
    });

    const cancelNotifs = dispatchedNotifications.filter(
      (n) => n.recipientUserId === 'u-men-1' && n.eventType === 'MEETING_CANCELLED',
    );
    expect(cancelNotifs).toHaveLength(1);
    expect(cancelNotifs[0].message).toContain('Amina Student');
    expect(cancelNotifs[0].message).toContain('SAT Strategy Call');
    expect(cancelNotifs[0].message).toContain('School exam conflict');

    const afterCancel: any = await availabilityService.getAvailableSlots(student1Actor, {
      hostRole: 'MENTOR',
      timezone: 'Asia/Bishkek',
    });
    expect(afterCancel.mentorSlots.slots[0].status).toBe(AvailabilitySlotStatus.AVAILABLE);
    expect(afterCancel.mentorSlots.slots[0].available).toBe(true);

    // 18. Meeting starting in 3 hours (< 6 hours) -> Student CANNOT cancel; Admin CAN override with audit log!
    const soonStart = new Date(Date.now() + 3 * 60 * 60 * 1000);
    const soonEnd = new Date(soonStart.getTime() + 60 * 60 * 1000);
    const soonSlot = await availabilityService.createSlot(curatorActor, {
      startAt: soonStart.toISOString(),
      endAt: soonEnd.toISOString(),
      timezone: 'Asia/Bishkek',
    });

    const soonMeeting = await meetingsService.createMeeting(student1Actor, {
      slotId: soonSlot.id,
      hostRole: 'CURATOR',
      title: 'Urgent Essay Check',
    });

    await expect(
      meetingsService.cancelMeeting(student1Actor, soonMeeting.id, {
        reason: 'Too late to attend',
      }),
    ).rejects.toThrow(BadRequestException);

    // Meeting stays SCHEDULED and slot stays BOOKED
    expect(db.meetings.find((m) => m.id === soonMeeting.id)?.status).toBe(
      MeetingStatus.SCHEDULED,
    );
    expect(db.slots.find((s) => s.id === soonSlot.id)?.status).toBe(
      AvailabilitySlotStatus.BOOKED,
    );

    // Admin override succeeds and records MEETING_CANCELLED_ADMIN_OVERRIDE audit log
    await meetingsService.cancelMeeting(adminActor, soonMeeting.id, {
      reason: 'Medical emergency approved by Admin',
    });
    const auditLog = db.activityLogs.find(
      (l) => l.actionType === 'MEETING_CANCELLED_ADMIN_OVERRIDE',
    );
    expect(auditLog).toBeDefined();
    expect(auditLog.metadata.adminOverride).toBe(true);
    expect(db.slots.find((s) => s.id === soonSlot.id)?.status).toBe(
      AvailabilitySlotStatus.AVAILABLE,
    );
  });

  it('Assignment parity & ownership regression: Curator/Mentor assignment, replacement, deactivation, unassigned empty state, privacy isolation, and server-derived slot ownership', async () => {
    const { users, prisma, availabilityService, meetingsService } =
      createManualSlotsHarness();
    const day1 = futureDateKey(6);
    const day2 = futureDateKey(7);

    // 1. Hydrate curatorProfileId/mentorProfileId/studentProfileId strictly from authenticated userId when not pre-populated
    const curatorActorNoProfileId: AuthenticatedUser = {
      ...curatorActor,
      curatorProfileId: null,
    };
    const mentorActorNoProfileId: AuthenticatedUser = {
      ...mentorActor,
      mentorProfileId: null,
    };
    const studentActorNoProfileId: AuthenticatedUser = {
      ...student1Actor,
      studentProfileId: null,
    };

    const curatorRows = [
      { id: 'cur-1', userId: 'u-cur-1', status: CuratorStatus.ACTIVE, archivedAt: null },
    ];
    const mentorRows = [
      { id: 'men-1', userId: 'u-men-1', status: MentorStatus.ACTIVE, archivedAt: null },
    ];
    const studentRows = [
      { id: 'stu-1', userId: 'u-stu-1', status: StudentStatus.ACTIVE, archivedAt: null },
      { id: 'stu-2', userId: 'u-stu-2', status: StudentStatus.ACTIVE, archivedAt: null },
    ];

    prisma.curatorProfile.findFirst = jest.fn(async ({ where }: any) => {
      const c = curatorRows.find((x) => {
        if (where.id && x.id !== where.id) return false;
        if (where.userId && x.userId !== where.userId) return false;
        if (where.archivedAt === null && x.archivedAt) return false;
        if (where.status?.notIn && where.status.notIn.includes(x.status)) return false;
        return true;
      });
      return c ? { ...c, user: users[c.userId] } : null;
    });
    prisma.mentorProfile.findFirst = jest.fn(async ({ where }: any) => {
      const m = mentorRows.find((x) => {
        if (where.id && x.id !== where.id) return false;
        if (where.userId && x.userId !== where.userId) return false;
        if (where.archivedAt === null && x.archivedAt) return false;
        if (where.status?.notIn && where.status.notIn.includes(x.status)) return false;
        return true;
      });
      return m ? { ...m, user: users[m.userId] } : null;
    });
    prisma.studentProfile.findFirst = jest.fn(async ({ where }: any) => {
      const s = studentRows.find((x) => {
        if (where.id && x.id !== where.id) return false;
        if (where.userId && x.userId !== where.userId) return false;
        if (where.archivedAt === null && x.archivedAt) return false;
        return true;
      });
      return s ? { ...s, user: users[s.userId] } : null;
    });

    // Curator & Mentor create slots derived from authenticated user account (never trusting client ownerId)
    const curSlot = await availabilityService.createSlot(curatorActorNoProfileId, {
      date: day1,
      startTime: '10:00',
      endTime: '11:00',
      timezone: 'Asia/Bishkek',
    });
    expect(curSlot.ownerId).toBe('cur-1');
    expect(curSlot.ownerRole).toBe(AvailabilityHostRole.CURATOR);

    const menSlot = await availabilityService.createSlot(mentorActorNoProfileId, {
      date: day2,
      startTime: '14:00',
      endTime: '15:00',
      timezone: 'Asia/Bishkek',
    });
    expect(menSlot.ownerId).toBe('men-1');
    expect(menSlot.ownerRole).toBe(AvailabilityHostRole.MENTOR);

    // 2. Student with assigned Curator & Mentor sees BOTH recognized with exact names and published slots
    const stuView: any = await availabilityService.getAvailableSlots(
      studentActorNoProfileId,
      { timezone: 'Asia/Bishkek' },
    );
    expect(stuView.curatorSlots.host).toMatchObject({
      id: 'cur-1',
      fullName: 'Elena Curator',
      isActive: true,
    });
    expect(stuView.curatorSlots.slots).toHaveLength(1);
    expect(stuView.mentorSlots.host).toMatchObject({
      id: 'men-1',
      fullName: 'Marcus Mentor',
      isActive: true,
    });
    expect(stuView.mentorSlots.slots).toHaveLength(1);

    // 3. Student 1 books Curator slot -> Student 2 sees it as BOOKED with zero private meeting details exposed
    const bookedCur = await meetingsService.createMeeting(student1Actor, {
      slotId: curSlot.id,
      hostRole: 'CURATOR',
      title: 'Confidential Scholarship Strategy',
      notes: 'Private family financial aid note',
    });
    expect(bookedCur.curatorId).toBe('cur-1');

    const stu2View: any = await availabilityService.getAvailableSlots(
      student2Actor,
      { timezone: 'Asia/Bishkek' },
    );
    expect(stu2View.curatorSlots.slots[0].status).toBe(AvailabilitySlotStatus.BOOKED);
    expect(stu2View.curatorSlots.slots[0].available).toBe(false);
    expect(stu2View.curatorSlots.slots[0].meeting).toBeNull();
    expect(stu2View.curatorSlots.slots[0].meetingId).toBeNull();

    // 4. Student without any Curator or Mentor assignment gets a genuine UNASSIGNED empty state
    const unassignedStudent: AuthenticatedUser = {
      id: 'u-stu-unassigned',
      email: 'newstu@wise.edu',
      role: UserRole.STUDENT,
      fullName: 'Unassigned Student',
      timezone: 'Asia/Bishkek',
      curatorProfileId: null,
      mentorProfileId: null,
      studentProfileId: 'stu-unassigned',
    };
    const unassignedView: any = await availabilityService.getAvailableSlots(
      unassignedStudent,
      { timezone: 'Asia/Bishkek' },
    );
    expect(unassignedView.curatorSlots.host).toBeNull();
    expect(unassignedView.curatorSlots.emptyReason).toBe('UNASSIGNED');
    expect(unassignedView.curatorSlots.slots).toEqual([]);
    expect(unassignedView.mentorSlots.host).toBeNull();
    expect(unassignedView.mentorSlots.emptyReason).toBe('UNASSIGNED');
    expect(unassignedView.mentorSlots.slots).toEqual([]);

    // 5. Deactivating Curator user account immediately marks host HOST_INACTIVE (never falsely bookable)
    users['u-cur-1'].isActive = false;
    const afterDeactivate: any = await availabilityService.getAvailableSlots(
      student1Actor,
      { timezone: 'Asia/Bishkek' },
    );
    expect(afterDeactivate.curatorSlots.host?.id).toBe('cur-1');
    expect(afterDeactivate.curatorSlots.host?.isActive).toBe(false);
    expect(afterDeactivate.curatorSlots.emptyReason).toBe('HOST_INACTIVE');
    expect(afterDeactivate.curatorSlots.slots).toEqual([]);
    // Mentor remains completely unaffected and bookable!
    expect(afterDeactivate.mentorSlots.host?.isActive).toBe(true);
    expect(afterDeactivate.mentorSlots.slots).toHaveLength(1);
    const bookedMen = await meetingsService.createMeeting(student1Actor, {
      slotId: menSlot.id,
      hostRole: 'MENTOR',
      title: 'Mentor Portfolio Review',
    });
    expect(bookedMen.mentorId).toBe('men-1');
  });

  it('HTTP wire serialization through BigIntSerializerInterceptor preserves BOTH curatorSlots and mentorSlots (host, dates, slots) for all hostRole queries', async () => {
    const { availabilityService } = createManualSlotsHarness();
    const interceptor = new BigIntSerializerInterceptor();
    const day1 = futureDateKey(6);
    const day2 = futureDateKey(7);

    const serializeLikeHttp = async (payload: unknown) => {
      const normalized = await firstValueFrom(
        interceptor.intercept({} as any, { handle: () => of(payload) }),
      );
      return JSON.parse(JSON.stringify(normalized));
    };

    const curSlot = await availabilityService.createSlot(curatorActor, {
      date: day1,
      startTime: '10:00',
      endTime: '11:00',
      timezone: 'Asia/Bishkek',
    });
    const menSlot = await availabilityService.createSlot(mentorActor, {
      date: day2,
      startTime: '14:00',
      endTime: '15:00',
      timezone: 'Asia/Bishkek',
    });

    // 1. Default student query (no hostRole) -> BOTH curatorSlots and mentorSlots retain host, dates, slots on the wire
    const defaultRaw = await availabilityService.getAvailableSlots(student1Actor, {
      timezone: 'Asia/Bishkek',
    });
    const defaultWire = await serializeLikeHttp(defaultRaw);
    expect(defaultWire.host).toMatchObject({ id: 'cur-1', fullName: 'Elena Curator' });
    expect(defaultWire.curatorSlots.host).toMatchObject({ id: 'cur-1', fullName: 'Elena Curator' });
    expect(defaultWire.curatorSlots.dates).toHaveLength(1);
    expect(defaultWire.curatorSlots.slots).toHaveLength(1);
    expect(defaultWire.curatorSlots.slots[0].id).toBe(curSlot.id);
    expect(defaultWire.mentorSlots.host).toMatchObject({ id: 'men-1', fullName: 'Marcus Mentor' });
    expect(defaultWire.mentorSlots.dates).toHaveLength(1);
    expect(defaultWire.mentorSlots.slots).toHaveLength(1);
    expect(defaultWire.mentorSlots.slots[0].id).toBe(menSlot.id);

    // 2. Explicit hostRole=CURATOR & hostRole=MENTOR queries (used by BookMeetingModal)
    const curOnlyWire = await serializeLikeHttp(
      await availabilityService.getAvailableSlots(student1Actor, {
        hostRole: 'CURATOR',
        timezone: 'Asia/Bishkek',
      }),
    );
    expect(curOnlyWire.curatorSlots.host).toMatchObject({ id: 'cur-1', fullName: 'Elena Curator' });
    expect(curOnlyWire.curatorSlots.slots).toHaveLength(1);

    const menOnlyWire = await serializeLikeHttp(
      await availabilityService.getAvailableSlots(student1Actor, {
        hostRole: 'MENTOR',
        timezone: 'Asia/Bishkek',
      }),
    );
    expect(menOnlyWire.mentorSlots.host).toMatchObject({ id: 'men-1', fullName: 'Marcus Mentor' });
    expect(menOnlyWire.mentorSlots.slots).toHaveLength(1);

    // 3. GET /meetings/availability for Curator, Mentor, and Student retains host/curator/mentor/slots on the wire
    const curatorAvailWire = await serializeLikeHttp(
      await availabilityService.getAvailability(curatorActor, {}),
    );
    expect(curatorAvailWire.host).toMatchObject({ id: 'cur-1', fullName: 'Elena Curator' });
    expect(curatorAvailWire.curator).toMatchObject({ id: 'cur-1', fullName: 'Elena Curator' });
    expect(curatorAvailWire.slots).toHaveLength(1);

    const studentAvailWire = await serializeLikeHttp(
      await availabilityService.getAvailability(student1Actor, {}),
    );
    expect(studentAvailWire.curator).toMatchObject({ id: 'cur-1', fullName: 'Elena Curator' });
    expect(studentAvailWire.mentor).toMatchObject({ id: 'men-1', fullName: 'Marcus Mentor' });
    expect(studentAvailWire.curatorSlots).toHaveLength(1);
    expect(studentAvailWire.mentorSlots).toHaveLength(1);
    expect(studentAvailWire.slots).toHaveLength(1);
  });
});
