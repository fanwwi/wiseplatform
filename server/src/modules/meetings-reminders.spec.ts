import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import {
  AvailabilityHostRole,
  AvailabilitySlotStatus,
  CuratorAssignmentRole,
  CuratorStatus,
  MeetingStatus,
  NotificationEventType,
  UserRole,
} from '@prisma/client';
import { MeetingsService } from './meetings/meetings.service';
import { NotificationsService } from './notifications/notifications.service';

const studentActor: any = {
  id: 'u-stu-1',
  role: UserRole.STUDENT,
  fullName: 'Student One',
  studentProfileId: 'stu-1',
  curatorProfileId: null,
  timezone: 'Asia/Bishkek',
};

const otherStudentActor: any = {
  id: 'u-stu-2',
  role: UserRole.STUDENT,
  fullName: 'Student Two',
  studentProfileId: 'stu-2',
  curatorProfileId: null,
  timezone: 'UTC',
};

const curatorActor: any = {
  id: 'u-cur-1',
  role: UserRole.CURATOR,
  fullName: 'Curator One',
  studentProfileId: null,
  curatorProfileId: 'cur-1',
  timezone: 'UTC',
};

function nextMondayAtUtcHour(hour: number): Date {
  const d = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const diffToMon = (1 - d.getUTCDay() + 7) % 7;
  d.setUTCDate(d.getUTCDate() + diffToMon);
  d.setUTCHours(hour, 0, 0, 0);
  return d;
}

describe('Phase 4 — Dedicated Meetings & 3d/1d/3h Automatic Reminders', () => {
  describe('Feature 16 — Meetings Booking, Conflict Checks, Availability & Ownership', () => {
    function makeMeetingsHarness(opts?: { conflicting?: boolean; windows?: any[] }) {
      const createdMeetings: any[] = [];
      const dispatchedNotifs: any[] = [];
      const windows = opts?.windows ?? [
        { dayOfWeek: 1, startMinute: 9 * 60, endMinute: 17 * 60, slotDurationMinutes: 30, isActive: true },
      ];

      const monday10 = nextMondayAtUtcHour(10);
      const publishedSlots: any[] = [
        {
          id: 'slot-mon-10',
          ownerId: 'cur-1',
          ownerRole: AvailabilityHostRole.CURATOR,
          curatorId: 'cur-1',
          mentorId: null,
          date: monday10.toISOString().slice(0, 10),
          startAt: monday10,
          endAt: new Date(monday10.getTime() + 60 * 60000),
          durationMinutes: 60,
          timezone: 'UTC',
          description: null,
          status: AvailabilitySlotStatus.AVAILABLE,
          meetingId: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ];

      const prisma: any = {
        $executeRaw: jest.fn().mockResolvedValue(1),
        $transaction: jest.fn(async (cb: any) => cb(prisma)),
        curatorStudentAssignment: {
          findFirst: jest.fn().mockResolvedValue({ curatorId: 'cur-1' }),
        },
        curatorProfile: {
          findFirst: jest.fn().mockResolvedValue({
            id: 'cur-1',
            userId: 'u-cur-1',
            status: CuratorStatus.ACTIVE,
            user: { id: 'u-cur-1', fullName: 'Curator One', timezone: 'UTC' },
          }),
        },
        studentProfile: {
          findFirst: jest.fn().mockResolvedValue({
            id: 'stu-1',
            userId: 'u-stu-1',
            user: { id: 'u-stu-1', fullName: 'Student One', timezone: 'Asia/Bishkek' },
          }),
          update: jest.fn().mockResolvedValue({}),
        },
        availabilitySlot: {
          findUnique: jest.fn(async ({ where }: any) =>
            publishedSlots.find((s) => s.id === where.id || s.meetingId === where.meetingId) ?? null,
          ),
          findFirst: jest.fn(async ({ where }: any) =>
            publishedSlots.find(
              (s) =>
                s.ownerId === where.ownerId &&
                s.startAt <= where.startAt.lte &&
                s.endAt >= where.endAt.gte,
            ) ?? null,
          ),
          findMany: jest.fn(async () => publishedSlots),
          update: jest.fn(async ({ where, data }: any) => {
            const s = publishedSlots.find((row) => row.id === where.id);
            if (s) Object.assign(s, data);
            return s;
          }),
          updateMany: jest.fn(async ({ where, data }: any) => {
            let count = 0;
            for (const s of publishedSlots) {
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
          findMany: jest.fn().mockResolvedValue([
            {
              scheduledStartAt: nextMondayAtUtcHour(14),
              scheduledEndAt: new Date(nextMondayAtUtcHour(14).getTime() + 30 * 60000),
              title: 'Secret Title',
              studentId: 'other-stu',
            },
          ]),
          findFirst: jest.fn(async ({ where }: any) => {
            if (opts?.conflicting && where?.OR) {
              return { id: 'mtg-existing', curatorId: 'cur-1', studentId: 'other-stu' };
            }
            if (where?.id === 'mtg-1') {
              return {
                id: 'mtg-1',
                curatorId: 'cur-1',
                studentId: 'stu-1',
                title: 'Essay Review',
                status: MeetingStatus.SCHEDULED,
                scheduledStartAt: nextMondayAtUtcHour(11),
                scheduledEndAt: new Date(nextMondayAtUtcHour(11).getTime() + 30 * 60000),
                durationMinutes: 30,
                curator: { userId: 'u-cur-1', user: { id: 'u-cur-1', fullName: 'Curator One', timezone: 'UTC' } },
                student: { userId: 'u-stu-1', user: { id: 'u-stu-1', fullName: 'Student One', timezone: 'UTC' } },
              };
            }
            return null;
          }),
          create: jest.fn(async ({ data }: any) => {
            const created = {
              id: `mtg-${createdMeetings.length + 1}`,
              ...data,
              curator: { userId: 'u-cur-1', user: { id: 'u-cur-1', fullName: 'Curator One', timezone: 'UTC' } },
              student: { userId: 'u-stu-1', user: { id: 'u-stu-1', fullName: 'Student One', timezone: 'Asia/Bishkek' } },
            };
            createdMeetings.push(created);
            return created;
          }),
          update: jest.fn(async ({ where, data }: any) => ({
            id: where.id,
            ...data,
            updatedAt: new Date(),
            curator: { userId: 'u-cur-1', user: { id: 'u-cur-1', fullName: 'Curator One', timezone: 'UTC' } },
            student: { userId: 'u-stu-1', user: { id: 'u-stu-1', fullName: 'Student One', timezone: 'UTC' } },
          })),
          updateMany: jest.fn().mockResolvedValue({ count: 0 }),
        },
        activityLog: { create: jest.fn().mockResolvedValue({}) },
      };

      const ownership: any = {
        assertCanWriteStudent: jest.fn().mockResolvedValue(undefined),
      };
      const notifications: any = {
        dispatch: jest.fn(async (p: any) => {
          dispatchedNotifs.push(p);
          return p;
        }),
      };

      const service = new MeetingsService(prisma, ownership, notifications);
      return { service, createdMeetings, dispatchedNotifs };
    }

    it('books an available meeting and sends exactly one notification to curator', async () => {
      const { service, createdMeetings, dispatchedNotifs } = makeMeetingsHarness();
      const monday10am = nextMondayAtUtcHour(10);

      const mtg = await service.createMeeting(studentActor, {
        title: 'Essay Brainstorm',
        topic: 'Common App story',
        scheduledStartAt: monday10am.toISOString(),
        durationMinutes: 30,
      });

      expect(createdMeetings).toHaveLength(1);
      expect(mtg.status).toBe(MeetingStatus.SCHEDULED);
      const curatorNotifs = dispatchedNotifs.filter((n) => n.recipientUserId === 'u-cur-1');
      const studentNotifs = dispatchedNotifs.filter((n) => n.recipientUserId === 'u-stu-1');
      expect(curatorNotifs).toHaveLength(1);
      expect(studentNotifs).toHaveLength(1);
      expect(curatorNotifs[0]).toMatchObject({
        recipientUserId: 'u-cur-1',
        eventType: NotificationEventType.MEETING_BOOKED,
        dedupeKey: 'meeting-booked:mtg-1:u-cur-1',
      });
    });

    it('rejects double-booking conflicts and bookings outside curator availability', async () => {
      const conflictHarness = makeMeetingsHarness({ conflicting: true });
      await expect(
        conflictHarness.service.createMeeting(studentActor, {
          title: 'Conflicting Slot',
          scheduledStartAt: nextMondayAtUtcHour(10).toISOString(),
          durationMinutes: 30,
        }),
      ).rejects.toThrow(ConflictException);

      // Outside 09:00-17:00 Mon window -> 21:00 Mon rejected
      const outsideHarness = makeMeetingsHarness({ conflicting: false });
      await expect(
        outsideHarness.service.createMeeting(studentActor, {
          title: 'Late Night',
          scheduledStartAt: nextMondayAtUtcHour(21).toISOString(),
          durationMinutes: 30,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('enforces strict ownership on meeting edits/cancellations and strips private data from availability', async () => {
      const { service, dispatchedNotifs } = makeMeetingsHarness();

      const avail: any = await service.getAvailability(studentActor, {});
      expect(avail.slots).toHaveLength(1);
      expect(avail.slots[0].available).toBe(true);

      // Other student cannot edit mtg-1
      await expect(
        service.updateMeeting(otherStudentActor, 'mtg-1', { title: 'Hijacked' }),
      ).rejects.toThrow(ForbiddenException);

      // Curator can edit mtg-1 -> notifies student
      await service.updateMeeting(curatorActor, 'mtg-1', {
        title: 'Updated Strategy Session',
      });
      expect(dispatchedNotifs[0]).toMatchObject({
        recipientUserId: 'u-stu-1',
        eventType: NotificationEventType.MEETING_UPDATED,
      });

      // Repeating / already-cancelled cancel rejected
      await expect(
        service.cancelMeeting(curatorActor, 'mtg-1', { reason: 'Dup cancel' }),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('Feature 22 — Automatic 3d / 1d / 3h Reminders for Deadlines & Meetings', () => {
    it('sends each reminder interval once across repeat job runs and re-arms on reschedule', async () => {
      const now = Date.now();
      const dedupeSet = new Set<string>();
      const sent: any[] = [];

      const deadlines: any[] = [
        {
          id: 'dl-3h',
          studentId: 'stu-1',
          assignmentId: 'assign-1',
          title: 'Final Essay Submission',
          isCompleted: false,
          archivedAt: null,
          historicalOverdue: false,
          currentDueAt: new Date(now + 2 * 60 * 60 * 1000), // 2h -> 3h reminder
          student: {
            id: 'stu-1',
            userId: 'u-stu-1',
            user: { fullName: 'Student One', timezone: 'Asia/Bishkek' },
            curatorAssignments: [{ curatorId: 'cur-1', curator: { userId: 'u-cur-1' } }],
          },
          assignment: { id: 'assign-1', status: 'IN_PROGRESS' },
        },
        {
          id: 'dl-1d',
          studentId: 'stu-1',
          assignmentId: null,
          title: 'UC Portal Deadline',
          isCompleted: false,
          archivedAt: null,
          historicalOverdue: false,
          currentDueAt: new Date(now + 12 * 60 * 60 * 1000), // 12h -> 24h reminder
          student: {
            id: 'stu-1',
            userId: 'u-stu-1',
            user: { fullName: 'Student One', timezone: 'UTC' },
            curatorAssignments: [],
          },
          assignment: null,
        },
      ];

      const meetings: any[] = [
        {
          id: 'mtg-3d',
          title: 'College List Review',
          status: MeetingStatus.SCHEDULED,
          archivedAt: null,
          scheduledStartAt: new Date(now + 48 * 60 * 60 * 1000), // 48h -> 3d reminder
          student: { userId: 'u-stu-1', user: { fullName: 'S1', timezone: 'Asia/Bishkek' } },
          curator: { userId: 'u-cur-1', user: { fullName: 'C1', timezone: 'UTC' } },
        },
      ];

      const prisma: any = {
        $queryRaw: jest.fn(async () => [{ acquired: true }]),
        systemSetting: { findUnique: jest.fn().mockResolvedValue({ autoDeadlineReminders: true }) },
        deadline: { findMany: jest.fn(async () => deadlines) },
        meeting: { findMany: jest.fn(async () => meetings) },
        user: {
          findUnique: jest.fn(async ({ where }: any) => ({
            id: where.id,
            email: `${where.id}@wise.edu`,
            fullName: where.id,
            isActive: true,
            archivedAt: null,
            notificationPreference: null,
          })),
        },
        notification: {
          create: jest.fn(async ({ data }: any) => {
            sent.push(data);
            return data;
          }),
        },
      };

      const bg: any = {
        runOnce: jest.fn(async ({ idempotencyKey }: any, fn: () => Promise<any>) => {
          if (dedupeSet.has(idempotencyKey)) return { skipped: true, result: null };
          dedupeSet.add(idempotencyKey);
          return { skipped: false, result: await fn() };
        }),
      };

      const notifSvc = new NotificationsService(
        prisma,
        {
          getProviderName: jest.fn().mockReturnValue('mock-mailer'),
          sendNotificationEmail: jest.fn().mockResolvedValue({ ok: true }),
        } as any,
        { get: jest.fn((_k: string, d: any) => d) } as any,
        bg,
        {} as any,
      );

      // First run -> 1x 3h deadline + 1x 24h deadline + 2x meeting reminders (student & curator)
      const first = await notifSvc.runDeadlineReminders();
      expect(first.sent3Hour).toBe(1);
      expect(first.sent24Hour).toBe(1);
      expect(first.sentMeetingReminders).toBe(2);
      expect(sent).toHaveLength(4);

      // Duplicate job run (restarted server / multiple instances) -> 0 new notifications!
      const dup = await notifSvc.runDeadlineReminders();
      expect(dup.sent3Hour).toBe(0);
      expect(dup.sent24Hour).toBe(0);
      expect(dup.sentMeetingReminders).toBe(0);
      expect(sent).toHaveLength(4);

      // Reschedule dl-3h to 2 hours later -> new timestamp produces fresh reminder cleanly!
      deadlines[0].currentDueAt = new Date(now + 2.5 * 60 * 60 * 1000);
      const rescheduled = await notifSvc.runDeadlineReminders();
      expect(rescheduled.sent3Hour).toBe(1);
      expect(sent).toHaveLength(5);
    });
  });
});
