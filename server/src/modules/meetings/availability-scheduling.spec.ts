import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import {
  AvailabilityExceptionType,
  AvailabilityHostRole,
  CuratorAssignmentRole,
  CuratorStatus,
  MeetingStatus,
  MentorStatus,
  StudentStatus,
  UserRole,
} from '@prisma/client';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { OwnershipService } from '../../common/services/ownership.service';
import {
  addDaysToDateKey,
  getDayOfWeekFromDateKey,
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

/**
 * Picks a future dateKey (YYYY-MM-DD) for the requested weekday (0=Sun..6=Sat),
 * at least `minDaysAhead` days from today in UTC so advance notice is always satisfied.
 */
function upcomingDateKeyForWeekday(targetDow: number, minDaysAhead = 5): string {
  const baseKey = getZonedDateParts(new Date(), 'UTC').dateKey;
  let candidate = addDaysToDateKey(baseKey, minDaysAhead);
  for (let i = 0; i < 7; i++) {
    if (getDayOfWeekFromDateKey(candidate) === targetDow) return candidate;
    candidate = addDaysToDateKey(candidate, 1);
  }
  return candidate;
}

/**
 * Full stateful in-memory Prisma harness that simulates:
 * - Independent curator_availabilities & mentor_availabilities
 * - Shared availability_schedule_configs & availability_exceptions
 * - Meetings with booking, rescheduling, cancellation
 * - Serialized row-locked transactions (simulating PostgreSQL SELECT ... FOR UPDATE)
 */
function createSchedulingHarness() {
  const users: Record<string, any> = {
    'u-admin': { id: 'u-admin', email: 'admin@wise.edu', fullName: 'Platform Admin', role: UserRole.ADMIN, timezone: 'UTC' },
    'u-cur-1': { id: 'u-cur-1', email: 'curator@wise.edu', fullName: 'Elena Curator', role: UserRole.CURATOR, timezone: 'UTC' },
    'u-men-1': { id: 'u-men-1', email: 'mentor@wise.edu', fullName: 'Marcus Mentor', role: UserRole.MENTOR, timezone: 'UTC' },
    'u-stu-1': { id: 'u-stu-1', email: 'student1@wise.edu', fullName: 'Amina Student', role: UserRole.STUDENT, timezone: 'Asia/Bishkek' },
    'u-stu-2': { id: 'u-stu-2', email: 'student2@wise.edu', fullName: 'Timur Student', role: UserRole.STUDENT, timezone: 'UTC' },
  };

  const db = {
    curatorAvailabilities: [] as any[],
    mentorAvailabilities: [] as any[],
    scheduleConfigs: [] as any[],
    exceptions: [] as any[],
    meetings: [] as any[],
    activityLogs: [] as any[],
  };

  let idSeq = 1;
  const nextId = (prefix: string) => `${prefix}-${idSeq++}`;

  // Mutex chain simulating PostgreSQL row-level FOR UPDATE serialization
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
  });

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
    if (where.scheduledStartAt?.lte && !(m.scheduledStartAt <= where.scheduledStartAt.lte)) return false;
    if (where.scheduledStartAt?.gte && !(m.scheduledStartAt >= where.scheduledStartAt.gte)) return false;
    if (where.scheduledEndAt?.gt && !(m.scheduledEndAt > where.scheduledEndAt.gt)) return false;
    if (where.scheduledEndAt?.gte && !(m.scheduledEndAt >= where.scheduledEndAt.gte)) return false;
    if (where.OR && !where.OR.some((clause: any) => matchesMeetingWhere(m, clause))) {
      return false;
    }
    if (where.AND) {
      for (const clause of where.AND) {
        if (!matchesMeetingWhere(m, clause)) return false;
      }
    }
    return true;
  };

  const prisma: any = {
    $executeRaw: jest.fn(async () => 1),
    $transaction: jest.fn(async (cb: any) =>
      runSerialized(async () => cb(prisma)),
    ),
    user: {
      update: jest.fn(async ({ where, data }: any) => {
        if (users[where.id]) {
          Object.assign(users[where.id], data);
        }
        return users[where.id];
      }),
    },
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
        if (where?.id === 'stu-1') {
          return {
            id: 'stu-1',
            userId: 'u-stu-1',
            status: StudentStatus.ACTIVE,
            archivedAt: null,
            user: users['u-stu-1'],
          };
        }
        if (where?.id === 'stu-2') {
          return {
            id: 'stu-2',
            userId: 'u-stu-2',
            status: StudentStatus.ACTIVE,
            archivedAt: null,
            user: users['u-stu-2'],
          };
        }
        return null;
      }),
      update: jest.fn(async () => ({})),
    },
    curatorAvailability: {
      findMany: jest.fn(async ({ where }: any) =>
        db.curatorAvailabilities.filter((r) => r.curatorId === where.curatorId),
      ),
      deleteMany: jest.fn(async ({ where }: any) => {
        db.curatorAvailabilities = db.curatorAvailabilities.filter(
          (r) => r.curatorId !== where.curatorId,
        );
      }),
      createMany: jest.fn(async ({ data }: any) => {
        for (const row of data) {
          db.curatorAvailabilities.push({ id: nextId('ca'), ...row });
        }
      }),
    },
    mentorAvailability: {
      findMany: jest.fn(async ({ where }: any) =>
        db.mentorAvailabilities.filter((r) => r.mentorId === where.mentorId),
      ),
      deleteMany: jest.fn(async ({ where }: any) => {
        db.mentorAvailabilities = db.mentorAvailabilities.filter(
          (r) => r.mentorId !== where.mentorId,
        );
      }),
      createMany: jest.fn(async ({ data }: any) => {
        for (const row of data) {
          db.mentorAvailabilities.push({ id: nextId('ma'), ...row });
        }
      }),
    },
    availabilityScheduleConfig: {
      findUnique: jest.fn(async ({ where }: any) =>
        db.scheduleConfigs.find(
          (c) =>
            (where.curatorId && c.curatorId === where.curatorId) ||
            (where.mentorId && c.mentorId === where.mentorId),
        ) ?? null,
      ),
      upsert: jest.fn(async ({ where, create, update }: any) => {
        const idx = db.scheduleConfigs.findIndex(
          (c) =>
            (where.curatorId && c.curatorId === where.curatorId) ||
            (where.mentorId && c.mentorId === where.mentorId),
        );
        if (idx >= 0) {
          db.scheduleConfigs[idx] = { ...db.scheduleConfigs[idx], ...update };
          return db.scheduleConfigs[idx];
        }
        const created = { id: nextId('cfg'), ...create };
        db.scheduleConfigs.push(created);
        return created;
      }),
    },
    availabilityException: {
      findMany: jest.fn(async ({ where }: any) =>
        db.exceptions.filter((ex) => {
          if (where?.curatorId && ex.curatorId !== where.curatorId) return false;
          if (where?.mentorId && ex.mentorId !== where.mentorId) return false;
          if (where?.OR) {
            const matchesDate = where.OR.some((clause: any) => {
              if (clause.date?.gte) return ex.date >= clause.date.gte;
              if (clause.endDate?.gte) return ex.endDate && ex.endDate >= clause.endDate.gte;
              return false;
            });
            if (!matchesDate) return false;
          }
          return true;
        }),
      ),
      findUnique: jest.fn(async ({ where }: any) =>
        db.exceptions.find((ex) => ex.id === where.id) ?? null,
      ),
      create: jest.fn(async ({ data }: any) => {
        const row = { id: nextId('ex'), createdAt: new Date(), ...data };
        db.exceptions.push(row);
        return row;
      }),
      delete: jest.fn(async ({ where }: any) => {
        const idx = db.exceptions.findIndex((ex) => ex.id === where.id);
        if (idx >= 0) db.exceptions.splice(idx, 1);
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
        // Yield slightly to expose concurrency races if transactions aren't serialized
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
  const notifications: any = { dispatch: jest.fn(async () => ({})) };
  const availabilityService = new AvailabilityService(prisma);
  const meetingsService = new MeetingsService(
    prisma,
    ownership,
    notifications,
    undefined,
    undefined,
    availabilityService,
  );

  return { db, users, prisma, availabilityService, meetingsService };
}

describe('WISE — Curator & Mentor Availability, Scheduling and Slot Management (All 15 Required Scenarios)', () => {
  it('Scenarios 1–6: Curator & Mentor set independent weekly schedules (multi-range) and update them; Student sees accurate live slots for each', async () => {
    const { availabilityService } = createSchedulingHarness();
    const nextMon = upcomingDateKeyForWeekday(1, 6);
    const nextTue = addDaysToDateKey(nextMon, 1);
    const nextWed = addDaysToDateKey(nextMon, 2);

    // 1. Curator sets weekly availability: Mon 09:00-12:00 & 14:00-16:00, Tue 10:00-12:00, Wed unavailable
    await availabilityService.updateAvailability(curatorActor, {
      timezone: 'UTC',
      defaultSlotDurationMinutes: 60,
      slots: [
        { dayOfWeek: 1, startMinute: 9 * 60, endMinute: 12 * 60, slotDurationMinutes: 60, isActive: true },
        { dayOfWeek: 1, startMinute: 14 * 60, endMinute: 16 * 60, slotDurationMinutes: 60, isActive: true },
        { dayOfWeek: 2, startMinute: 10 * 60, endMinute: 12 * 60, slotDurationMinutes: 60, isActive: true },
      ],
    });

    // 2. Student sees Curator's exact available slots (Mon: 09, 10, 11, 14, 15; Tue: 10, 11; Wed: none)
    const stuCurRes: any = await availabilityService.getAvailableSlots(student1Actor, {
      hostRole: 'CURATOR',
      fromDate: nextMon,
      toDate: nextWed,
      durationMinutes: 60,
      timezone: 'UTC',
    });
    expect(stuCurRes.curatorSlots.slots.map((s: any) => `${s.date} ${s.startTime}-${s.endTime}`)).toEqual([
      `${nextMon} 09:00-10:00`,
      `${nextMon} 10:00-11:00`,
      `${nextMon} 11:00-12:00`,
      `${nextMon} 14:00-15:00`,
      `${nextMon} 15:00-16:00`,
      `${nextTue} 10:00-11:00`,
      `${nextTue} 11:00-12:00`,
    ]);
    expect(stuCurRes.curatorSlots.slots.every((s: any) => s.available === true && s.timezone === 'UTC')).toBe(true);
    const wedSummary = stuCurRes.curatorSlots.dates.find((d: any) => d.date === nextWed);
    expect(wedSummary.status).toBe('UNAVAILABLE');

    // 3. Mentor sets DIFFERENT weekly availability: Wed 15:00-17:00 only
    await availabilityService.updateAvailability(mentorActor, {
      timezone: 'UTC',
      defaultSlotDurationMinutes: 60,
      slots: [
        { dayOfWeek: 3, startMinute: 15 * 60, endMinute: 17 * 60, slotDurationMinutes: 60, isActive: true },
      ],
    });

    // 4. Student sees Mentor's available slots independently of Curator
    const stuBothRes: any = await availabilityService.getAvailableSlots(student1Actor, {
      fromDate: nextMon,
      toDate: nextWed,
      durationMinutes: 60,
      timezone: 'UTC',
    });
    expect(stuBothRes.mentorSlots.slots.map((s: any) => `${s.date} ${s.startTime}-${s.endTime}`)).toEqual([
      `${nextWed} 15:00-16:00`,
      `${nextWed} 16:00-17:00`,
    ]);
    // Curator slots untouched
    expect(stuBothRes.curatorSlots.slots).toHaveLength(7);

    // 5. Curator changes availability -> Student immediately sees updated Curator slots
    await availabilityService.updateAvailability(curatorActor, {
      timezone: 'UTC',
      defaultSlotDurationMinutes: 60,
      slots: [
        { dayOfWeek: 1, startMinute: 11 * 60, endMinute: 13 * 60, slotDurationMinutes: 60, isActive: true },
      ],
    });
    const stuCurUpdated: any = await availabilityService.getAvailableSlots(student1Actor, {
      hostRole: 'CURATOR',
      fromDate: nextMon,
      toDate: nextWed,
      durationMinutes: 60,
      timezone: 'UTC',
    });
    expect(stuCurUpdated.curatorSlots.slots.map((s: any) => `${s.date} ${s.startTime}`)).toEqual([
      `${nextMon} 11:00`,
      `${nextMon} 12:00`,
    ]);

    // 6. Mentor changes availability -> Student immediately sees updated Mentor slots
    await availabilityService.updateAvailability(mentorActor, {
      timezone: 'UTC',
      defaultSlotDurationMinutes: 60,
      slots: [
        { dayOfWeek: 2, startMinute: 16 * 60, endMinute: 18 * 60, slotDurationMinutes: 60, isActive: true },
      ],
    });
    const stuMenUpdated: any = await availabilityService.getAvailableSlots(student1Actor, {
      hostRole: 'MENTOR',
      fromDate: nextMon,
      toDate: nextWed,
      durationMinutes: 60,
      timezone: 'UTC',
    });
    expect(stuMenUpdated.mentorSlots.slots.map((s: any) => `${s.date} ${s.startTime}`)).toEqual([
      `${nextTue} 16:00`,
      `${nextTue} 17:00`,
    ]);
  });

  it('Scenarios 7 & 8: Booked meeting disappears from available slots (respecting buffer), and cancelled meeting makes the slot available again', async () => {
    const { availabilityService, meetingsService } = createSchedulingHarness();
    const nextMon = upcomingDateKeyForWeekday(1, 6);

    await availabilityService.updateAvailability(curatorActor, {
      timezone: 'UTC',
      defaultSlotDurationMinutes: 30,
      bufferAfterMinutes: 15,
      slots: [
        { dayOfWeek: 1, startMinute: 9 * 60, endMinute: 11 * 60, slotDurationMinutes: 30, isActive: true },
      ],
    });

    const before: any = await availabilityService.getAvailableSlots(student1Actor, {
      hostRole: 'CURATOR',
      date: nextMon,
      durationMinutes: 30,
      timezone: 'UTC',
    });
    expect(before.curatorSlots.slots.map((s: any) => s.startTime)).toEqual([
      '09:00',
      '09:30',
      '10:00',
      '10:30',
    ]);

    // 7. Book 09:30-10:00 -> disappears AND buffer (15m) also blocks adjacent 09:00 and 10:00!
    const targetSlot = before.curatorSlots.slots.find((s: any) => s.startTime === '09:30');
    const booked = await meetingsService.createMeeting(student1Actor, {
      title: 'Essay Consultation',
      hostRole: 'CURATOR',
      scheduledStartAt: targetSlot.startAt,
      durationMinutes: 30,
    });

    const afterBook: any = await availabilityService.getAvailableSlots(student1Actor, {
      hostRole: 'CURATOR',
      date: nextMon,
      durationMinutes: 30,
      timezone: 'UTC',
    });
    expect(afterBook.curatorSlots.slots.map((s: any) => s.startTime)).toEqual(['10:30']);

    // Backend also rejects booking 10:00 due to 15-min buffer
    const tenAmUtc = zonedDateTimeToUtc(nextMon, 10 * 60, 'UTC', { strict: true })!;
    await expect(
      meetingsService.createMeeting(student2Actor, {
        title: 'Buffer Violation',
        hostRole: 'CURATOR',
        scheduledStartAt: tenAmUtc.toISOString(),
        durationMinutes: 30,
      }),
    ).rejects.toThrow(ConflictException);

    // 8. Cancel the meeting -> all slots return!
    await meetingsService.cancelMeeting(student1Actor, booked.id, {
      reason: 'Need to reschedule',
    });

    const afterCancel: any = await availabilityService.getAvailableSlots(student1Actor, {
      hostRole: 'CURATOR',
      date: nextMon,
      durationMinutes: 30,
      timezone: 'UTC',
    });
    expect(afterCancel.curatorSlots.slots.map((s: any) => s.startTime)).toEqual([
      '09:00',
      '09:30',
      '10:00',
      '10:30',
    ]);
  });

  it('Scenario 9: Blocked date, blocked time range, and temporary availability accurately control slot visibility and backend booking validation', async () => {
    const { availabilityService, meetingsService } = createSchedulingHarness();
    const nextMon = upcomingDateKeyForWeekday(1, 6);
    const nextTue = addDaysToDateKey(nextMon, 1);
    const nextSat = addDaysToDateKey(nextMon, 5);

    await availabilityService.updateAvailability(curatorActor, {
      timezone: 'UTC',
      defaultSlotDurationMinutes: 60,
      slots: [
        { dayOfWeek: 1, startMinute: 9 * 60, endMinute: 13 * 60, slotDurationMinutes: 60, isActive: true },
        { dayOfWeek: 2, startMinute: 9 * 60, endMinute: 13 * 60, slotDurationMinutes: 60, isActive: true },
      ],
    });

    // Block Monday as Holiday
    await availabilityService.createException(curatorActor, {
      type: AvailabilityExceptionType.BLOCKED_DATE,
      date: nextMon,
      reason: 'National Holiday',
      isHoliday: true,
    });

    // Block Tuesday 10:00-12:00 range
    await availabilityService.createException(curatorActor, {
      type: AvailabilityExceptionType.BLOCKED_RANGE,
      date: nextTue,
      startMinute: 10 * 60,
      endMinute: 12 * 60,
      reason: 'Staff Meeting',
    });

    // Add Temporary Availability on Saturday 10:00-12:00 (normally unavailable!)
    await availabilityService.createException(curatorActor, {
      type: AvailabilityExceptionType.TEMPORARY_AVAILABILITY,
      date: nextSat,
      startMinute: 10 * 60,
      endMinute: 12 * 60,
      reason: 'Special Weekend Office Hours',
    });

    // Monday blocked -> 0 slots, DATE_BLOCKED emptyReason, backend rejects booking
    const monRes: any = await availabilityService.getAvailableSlots(student1Actor, {
      hostRole: 'CURATOR',
      date: nextMon,
      durationMinutes: 60,
      timezone: 'UTC',
    });
    expect(monRes.curatorSlots.slots).toHaveLength(0);
    expect(monRes.curatorSlots.emptyReason).toBe('DATE_BLOCKED');
    expect(monRes.curatorSlots.dates[0].blockedReason).toBe('National Holiday');

    await expect(
      meetingsService.createMeeting(student1Actor, {
        title: 'Blocked Day Attempt',
        hostRole: 'CURATOR',
        scheduledStartAt: zonedDateTimeToUtc(nextMon, 10 * 60, 'UTC')!.toISOString(),
        durationMinutes: 60,
      }),
    ).rejects.toThrow(BadRequestException);

    // Tuesday -> 09:00 and 12:00 open, 10:00 and 11:00 removed
    const tueRes: any = await availabilityService.getAvailableSlots(student1Actor, {
      hostRole: 'CURATOR',
      date: nextTue,
      durationMinutes: 60,
      timezone: 'UTC',
    });
    expect(tueRes.curatorSlots.slots.map((s: any) => s.startTime)).toEqual(['09:00', '12:00']);

    // Saturday temporary availability -> 10:00 and 11:00 open AND bookable!
    const satRes: any = await availabilityService.getAvailableSlots(student1Actor, {
      hostRole: 'CURATOR',
      date: nextSat,
      durationMinutes: 60,
      timezone: 'UTC',
    });
    expect(satRes.curatorSlots.slots.map((s: any) => s.startTime)).toEqual(['10:00', '11:00']);

    const satBooking = await meetingsService.createMeeting(student1Actor, {
      title: 'Weekend Session',
      hostRole: 'CURATOR',
      scheduledStartAt: satRes.curatorSlots.slots[0].startAt,
      durationMinutes: 60,
    });
    expect(satBooking.status).toBe(MeetingStatus.SCHEDULED);
  });

  it('Scenario 10: Existing meetings are preserved when availability changes; conflict warning requires explicit confirmation', async () => {
    const { db, availabilityService, meetingsService } = createSchedulingHarness();
    const nextMon = upcomingDateKeyForWeekday(1, 6);

    await availabilityService.updateAvailability(curatorActor, {
      timezone: 'UTC',
      slots: [
        { dayOfWeek: 1, startMinute: 9 * 60, endMinute: 17 * 60, slotDurationMinutes: 60, isActive: true },
      ],
    });

    const mon10Utc = zonedDateTimeToUtc(nextMon, 10 * 60, 'UTC')!;
    const existingMeeting = await meetingsService.createMeeting(student1Actor, {
      title: 'Important Strategy Review',
      hostRole: 'CURATOR',
      scheduledStartAt: mon10Utc.toISOString(),
      durationMinutes: 60,
    });

    // Removing Monday availability WITHOUT acknowledgeConflicts -> rejects with ConflictException listing affected meeting!
    try {
      await availabilityService.updateAvailability(curatorActor, {
        timezone: 'UTC',
        slots: [
          { dayOfWeek: 2, startMinute: 10 * 60, endMinute: 14 * 60, slotDurationMinutes: 60, isActive: true },
        ],
      });
      throw new Error('Expected ConflictException');
    } catch (err: any) {
      expect(err).toBeInstanceOf(ConflictException);
      const res = err.getResponse();
      expect(res.code).toBe('AVAILABILITY_MEETING_CONFLICT');
      expect(res.affectedMeetings).toHaveLength(1);
      expect(res.affectedMeetings[0].id).toBe(existingMeeting.id);
    }

    // Blocking Monday WITHOUT acknowledgeConflicts -> also warns!
    await expect(
      availabilityService.createException(curatorActor, {
        type: AvailabilityExceptionType.BLOCKED_DATE,
        date: nextMon,
        reason: 'Conference',
      }),
    ).rejects.toThrow(ConflictException);

    // Explicit acknowledgement -> saves new schedule AND preserves existing meeting untouched!
    const saved: any = await availabilityService.updateAvailability(curatorActor, {
      timezone: 'UTC',
      slots: [
        { dayOfWeek: 2, startMinute: 10 * 60, endMinute: 14 * 60, slotDurationMinutes: 60, isActive: true },
      ],
      acknowledgeConflicts: true,
    });

    expect(saved.preservedAffectedMeetings).toHaveLength(1);
    const preserved = db.meetings.find((m) => m.id === existingMeeting.id);
    expect(preserved).toBeDefined();
    expect(preserved.status).toBe(MeetingStatus.SCHEDULED);
    expect(preserved.scheduledStartAt.getTime()).toBe(mon10Utc.getTime());
  });

  it('Scenario 11: Two simultaneous booking attempts for the same slot cannot create overlapping meetings', async () => {
    const { db, availabilityService, meetingsService } = createSchedulingHarness();
    const nextMon = upcomingDateKeyForWeekday(1, 6);

    await availabilityService.updateAvailability(curatorActor, {
      timezone: 'UTC',
      slots: [
        { dayOfWeek: 1, startMinute: 9 * 60, endMinute: 17 * 60, slotDurationMinutes: 30, isActive: true },
      ],
    });

    const slotStartIso = zonedDateTimeToUtc(nextMon, 10 * 60, 'UTC')!.toISOString();

    const results = await Promise.allSettled([
      meetingsService.createMeeting(student1Actor, {
        title: 'Student 1 Booking',
        hostRole: 'CURATOR',
        scheduledStartAt: slotStartIso,
        durationMinutes: 30,
      }),
      meetingsService.createMeeting(student2Actor, {
        title: 'Student 2 Concurrent Booking',
        hostRole: 'CURATOR',
        scheduledStartAt: slotStartIso,
        durationMinutes: 30,
      }),
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected') as PromiseRejectedResult[];

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toBeInstanceOf(ConflictException);
    expect(db.meetings).toHaveLength(1);
  });

  it('Scenarios 12, 13 & 14: Curator cannot edit Mentor schedule, Mentor cannot edit Curator schedule, Admin can manage both & inspect conflicts', async () => {
    const { availabilityService, meetingsService } = createSchedulingHarness();
    const nextMon = upcomingDateKeyForWeekday(1, 6);

    // 12. Curator CANNOT edit or block Mentor's schedule
    await expect(
      availabilityService.updateAvailability(curatorActor, {
        mentorId: 'men-1',
        slots: [{ dayOfWeek: 1, startMinute: 9 * 60, endMinute: 12 * 60, isActive: true }],
      }),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      availabilityService.createException(curatorActor, {
        hostRole: 'MENTOR',
        mentorId: 'men-1',
        type: AvailabilityExceptionType.BLOCKED_DATE,
        date: nextMon,
      }),
    ).rejects.toThrow(ForbiddenException);

    // 13. Mentor CANNOT edit or block Curator's schedule
    await expect(
      availabilityService.updateAvailability(mentorActor, {
        curatorId: 'cur-1',
        slots: [{ dayOfWeek: 1, startMinute: 9 * 60, endMinute: 12 * 60, isActive: true }],
      }),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      availabilityService.createException(mentorActor, {
        hostRole: 'CURATOR',
        curatorId: 'cur-1',
        type: AvailabilityExceptionType.BLOCKED_DATE,
        date: nextMon,
      }),
    ).rejects.toThrow(ForbiddenException);

    // 14. Admin CAN manage both Curator and Mentor schedules independently
    await availabilityService.updateAvailability(adminActor, {
      curatorId: 'cur-1',
      timezone: 'UTC',
      slots: [{ dayOfWeek: 1, startMinute: 9 * 60, endMinute: 12 * 60, slotDurationMinutes: 60, isActive: true }],
    });

    await availabilityService.updateAvailability(adminActor, {
      mentorId: 'men-1',
      timezone: 'UTC',
      slots: [{ dayOfWeek: 3, startMinute: 14 * 60, endMinute: 17 * 60, slotDurationMinutes: 60, isActive: true }],
    });

    // Book a meeting on Monday 10:00, then Admin blocks Monday with acknowledgement -> Admin overview detects the conflict!
    await meetingsService.createMeeting(student1Actor, {
      title: 'Monday Check-in',
      hostRole: 'CURATOR',
      scheduledStartAt: zonedDateTimeToUtc(nextMon, 10 * 60, 'UTC')!.toISOString(),
      durationMinutes: 60,
    });

    await availabilityService.createException(adminActor, {
      curatorId: 'cur-1',
      type: AvailabilityExceptionType.BLOCKED_DATE,
      date: nextMon,
      reason: 'Admin Emergency Block',
      acknowledgeConflicts: true,
    });

    const overview = await availabilityService.getAdminOverview(adminActor, {
      hostRole: 'ALL',
    });
    expect(overview.curators).toHaveLength(1);
    expect(overview.mentors).toHaveLength(1);
    expect(overview.curators[0].host.hostRole).toBe(AvailabilityHostRole.CURATOR);
    expect(overview.mentors[0].host.hostRole).toBe(AvailabilityHostRole.MENTOR);
    expect(overview.curators[0].hasConflicts).toBe(true);
    expect(overview.curators[0].conflicts[0].title).toBe('Monday Check-in');
    expect(overview.mentors[0].hasConflicts).toBe(false);
    expect(overview.summary.totalConflicts).toBe(1);
  });

  it('Scenario 15: Different time zones (America/New_York host vs Asia/Bishkek student & DST transitions) display and book the exact matching UTC time', async () => {
    const { availabilityService, meetingsService } = createSchedulingHarness();

    // Curator configured in America/New_York (EST UTC-5 in Jan, EDT UTC-4 in summer)
    const nextMon = upcomingDateKeyForWeekday(1, 6);
    await availabilityService.updateAvailability(curatorActor, {
      timezone: 'America/New_York',
      defaultSlotDurationMinutes: 60,
      slots: [
        // 09:00-11:00 New York time
        { dayOfWeek: 1, startMinute: 9 * 60, endMinute: 11 * 60, slotDurationMinutes: 60, isActive: true },
      ],
    });

    // Student views slots in Asia/Bishkek (UTC+6 -> +11h ahead of EST or +10h ahead of EDT)
    const slotsRes: any = await availabilityService.getAvailableSlots(student1Actor, {
      hostRole: 'CURATOR',
      fromDate: nextMon,
      toDate: addDaysToDateKey(nextMon, 1),
      durationMinutes: 60,
      timezone: 'Asia/Bishkek',
    });

    expect(slotsRes.curatorSlots.slots).toHaveLength(2);
    const firstSlot = slotsRes.curatorSlots.slots[0];
    expect(firstSlot.timezone).toBe('Asia/Bishkek');
    expect(firstSlot.hostTimezone).toBe('America/New_York');
    expect(firstSlot.hostStartTime).toBe('09:00');
    expect(firstSlot.hostEndTime).toBe('10:00');

    // Verify displayed Bishkek time matches the exact UTC instant converted to Asia/Bishkek
    const utcDate = new Date(firstSlot.startAt);
    const bishkekParts = getZonedDateParts(utcDate, 'Asia/Bishkek');
    const nyParts = getZonedDateParts(utcDate, 'America/New_York');
    expect(nyParts.hour).toBe(9);
    expect(nyParts.minute).toBe(0);
    expect(`${String(bishkekParts.hour).padStart(2, '0')}:${String(bishkekParts.minute).padStart(2, '0')}`).toBe(
      firstSlot.startTime,
    );

    // Booking the displayed slot's startAt succeeds and stores exact UTC timestamp!
    const booked = await meetingsService.createMeeting(student1Actor, {
      title: 'Cross-Timezone Sync',
      hostRole: 'CURATOR',
      scheduledStartAt: firstSlot.startAt,
      durationMinutes: 60,
    });
    expect(booked.scheduledStartAt.toISOString()).toBe(firstSlot.startAt);

    // Verify DST spring-forward gap handling in America/New_York (2027-03-14 02:30 does not exist!)
    const nonExistentDst = zonedDateTimeToUtc('2027-03-14', 2 * 60 + 30, 'America/New_York', {
      strict: true,
    });
    expect(nonExistentDst).toBeNull();
    // 03:00 EDT on 2027-03-14 IS valid -> 07:00 UTC
    const afterSpringForward = zonedDateTimeToUtc('2027-03-14', 3 * 60, 'America/New_York', {
      strict: true,
    });
    expect(afterSpringForward?.toISOString()).toBe('2027-03-14T07:00:00.000Z');
  });
});
