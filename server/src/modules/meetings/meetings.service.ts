import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  CuratorAssignmentRole,
  CuratorStatus,
  MeetingStatus,
  MentorStatus,
  NotificationEventType,
  Prisma,
  UserRole,
} from '@prisma/client';
import { SAFE_USER_SELECT } from '../../common/constants/prisma-selects';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { OwnershipService } from '../../common/services/ownership.service';
import { StudentWorkTrackerService } from '../../common/services/student-work-tracker.service';
import { buildPaginatedResponse } from '../../common/utils/pagination.util';
import { PrismaService } from '../../prisma/prisma.service';
import { GoogleCalendarService } from '../google-calendar/google-calendar.service';
import { NotificationsService } from '../notifications/notifications.service';
import {
  CancelMeetingDto,
  CreateMeetingDto,
  GetAvailabilityQueryDto,
  ListMeetingsQueryDto,
  UpdateAvailabilityDto,
  UpdateMeetingDto,
} from './dto/meetings.dto';

const DEFAULT_AVAILABILITY_WINDOWS = [1, 2, 3, 4, 5].map((dayOfWeek) => ({
  dayOfWeek,
  startMinute: 9 * 60,
  endMinute: 17 * 60,
  slotDurationMinutes: 30,
  isActive: true,
}));

const MEETING_INCLUDE = {
  curator: {
    select: {
      id: true,
      userId: true,
      user: { select: SAFE_USER_SELECT },
    },
  },
  mentor: {
    select: {
      id: true,
      userId: true,
      user: { select: SAFE_USER_SELECT },
    },
  },
  student: {
    select: {
      id: true,
      userId: true,
      user: { select: SAFE_USER_SELECT },
    },
  },
  createdBy: { select: SAFE_USER_SELECT },
  cancelledBy: { select: SAFE_USER_SELECT },
} satisfies Prisma.MeetingInclude;

function getZonedDateParts(
  date: Date,
  timezone: string,
): { dayOfWeek: number; minuteOfDay: number; dateKey: string } {
  const safeTz = timezone || 'UTC';
  try {
    const dtf = new Intl.DateTimeFormat('en-US', {
      timeZone: safeTz,
      weekday: 'short',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    const parts = dtf.formatToParts(date);
    const get = (type: string) => parts.find((p) => p.type === type)?.value || '';
    const weekdayMap: Record<string, number> = {
      Sun: 0,
      Mon: 1,
      Tue: 2,
      Wed: 3,
      Thu: 4,
      Fri: 5,
      Sat: 6,
    };
    const hr = Number(get('hour')) % 24;
    const min = Number(get('minute'));
    return {
      dayOfWeek: weekdayMap[get('weekday')] ?? date.getUTCDay(),
      minuteOfDay: hr * 60 + min,
      dateKey: `${get('year')}-${get('month')}-${get('day')}`,
    };
  } catch {
    return {
      dayOfWeek: date.getUTCDay(),
      minuteOfDay: date.getUTCHours() * 60 + date.getUTCMinutes(),
      dateKey: date.toISOString().slice(0, 10),
    };
  }
}

function formatWhenForUser(date: Date, timezone?: string | null): string {
  const tz = timezone || 'UTC';
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
  }
}

@Injectable()
export class MeetingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ownershipService: OwnershipService,
    private readonly notificationsService: NotificationsService,
    @Optional() private readonly workTracker?: StudentWorkTrackerService,
    @Optional() private readonly googleCalendar?: GoogleCalendarService,
  ) {}

  private async getEffectiveAvailabilityWindows(
    tx: Prisma.TransactionClient | PrismaService,
    curatorId: string,
  ) {
    const saved = await tx.curatorAvailability.findMany({
      where: { curatorId },
      orderBy: [{ dayOfWeek: 'asc' }, { startMinute: 'asc' }],
    });
    if (saved.length === 0) {
      return DEFAULT_AVAILABILITY_WINDOWS;
    }
    return saved;
  }

  private assertTimeInsideAvailability(
    startAt: Date,
    endAt: Date,
    curatorTimezone: string,
    windows: Array<{
      dayOfWeek: number;
      startMinute: number;
      endMinute: number;
      isActive: boolean;
    }>,
  ) {
    const activeWindows = windows.filter((w) => w.isActive);
    if (activeWindows.length === 0) {
      throw new BadRequestException(
        'This curator currently has no available meeting hours configured.',
      );
    }

    const startParts = getZonedDateParts(startAt, curatorTimezone);
    const endParts = getZonedDateParts(endAt, curatorTimezone);
    const endMinuteEffective =
      endParts.dateKey !== startParts.dateKey && endParts.minuteOfDay === 0
        ? 1440
        : endParts.minuteOfDay;

    if (
      startParts.dateKey !== endParts.dateKey &&
      !(endMinuteEffective === 1440)
    ) {
      throw new BadRequestException(
        'Meetings cannot span across midnight in the curator timezone.',
      );
    }

    const matchingWindow = activeWindows.find(
      (w) =>
        w.dayOfWeek === startParts.dayOfWeek &&
        startParts.minuteOfDay >= w.startMinute &&
        endMinuteEffective <= w.endMinute,
    );
    if (!matchingWindow) {
      throw new BadRequestException(
        'Selected time is outside the curator’s allowed availability window.',
      );
    }
  }

  private async assertNoConflictTx(
    tx: Prisma.TransactionClient,
    curatorId: string,
    studentId: string,
    startAt: Date,
    endAt: Date,
    excludeMeetingId?: string,
  ) {
    const overlapping = await tx.meeting.findFirst({
      where: {
        archivedAt: null,
        status: { in: [MeetingStatus.SCHEDULED, MeetingStatus.RESCHEDULED] },
        ...(excludeMeetingId ? { id: { not: excludeMeetingId } } : {}),
        OR: [{ curatorId }, { studentId }],
        AND: [
          { scheduledStartAt: { lt: endAt } },
          { scheduledEndAt: { gt: startAt } },
        ],
      },
      select: { id: true, curatorId: true, studentId: true },
    });

    if (overlapping) {
      if (overlapping.curatorId === curatorId) {
        throw new ConflictException(
          'Curator already has a conflicting meeting at the selected time.',
        );
      }
      throw new ConflictException(
        'Student already has a conflicting meeting at the selected time.',
      );
    }
  }

  private async getEffectiveMentorAvailabilityWindows(
    tx: Prisma.TransactionClient | PrismaService,
    mentorId: string,
  ) {
    const rows = await tx.mentorAvailability.findMany({
      where: { mentorId },
      orderBy: [{ dayOfWeek: 'asc' }, { startMinute: 'asc' }],
    });
    if (rows.length === 0) {
      return DEFAULT_AVAILABILITY_WINDOWS;
    }
    return rows.filter((r) => r.isActive);
  }

  private async assertNoMentorConflictTx(
    tx: Prisma.TransactionClient,
    mentorId: string,
    studentId: string,
    startAt: Date,
    endAt: Date,
    excludeMeetingId?: string,
  ) {
    const overlapping = await tx.meeting.findFirst({
      where: {
        archivedAt: null,
        status: { in: [MeetingStatus.SCHEDULED, MeetingStatus.RESCHEDULED] },
        ...(excludeMeetingId ? { id: { not: excludeMeetingId } } : {}),
        OR: [{ mentorId }, { studentId }],
        AND: [
          { scheduledStartAt: { lt: endAt } },
          { scheduledEndAt: { gt: startAt } },
        ],
      },
      select: { id: true, mentorId: true, studentId: true },
    });

    if (overlapping) {
      if (overlapping.mentorId === mentorId) {
        throw new ConflictException(
          'Mentor already has a conflicting meeting at the selected time.',
        );
      }
      throw new ConflictException(
        'Student already has a conflicting meeting at the selected time.',
      );
    }
  }

  async findAll(actor: AuthenticatedUser, query: ListMeetingsQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 50;
    const skip = (page - 1) * limit;

    const where: Prisma.MeetingWhereInput = {
      archivedAt: null,
      ...(query.status ? { status: query.status } : {}),
      ...(query.from || query.to
        ? {
            scheduledStartAt: {
              ...(query.from ? { gte: new Date(query.from) } : {}),
              ...(query.to ? { lte: new Date(query.to) } : {}),
            },
          }
        : {}),
    };

    if (actor.role === UserRole.ADMIN) {
      if (query.curatorId) where.curatorId = query.curatorId;
      if (query.mentorId) where.mentorId = query.mentorId;
      if (query.hostRole === 'CURATOR') {
        where.curatorId = query.curatorId ?? { not: null };
      } else if (query.hostRole === 'MENTOR') {
        where.mentorId = query.mentorId ?? { not: null };
      }
      if (query.studentId) where.studentId = query.studentId;
    } else if (actor.role === UserRole.CURATOR) {
      if (!actor.curatorProfileId) {
        return buildPaginatedResponse([], 0, page, limit);
      }
      if (query.curatorId && query.curatorId !== actor.curatorProfileId) {
        throw new ForbiddenException(
          'Curators can only view their own meeting calendar.',
        );
      }
      if (query.hostRole === 'MENTOR' || query.mentorId) {
        return buildPaginatedResponse([], 0, page, limit);
      }
      where.curatorId = actor.curatorProfileId;
      if (query.studentId) {
        await this.ownershipService.assertCanReadStudent(actor, query.studentId);
        where.studentId = query.studentId;
      }
    } else if (actor.role === UserRole.MENTOR) {
      if (!actor.mentorProfileId) {
        return buildPaginatedResponse([], 0, page, limit);
      }
      if (query.mentorId && query.mentorId !== actor.mentorProfileId) {
        throw new ForbiddenException(
          'Mentors can only view their own meeting calendar.',
        );
      }
      if (query.hostRole === 'CURATOR' || query.curatorId) {
        return buildPaginatedResponse([], 0, page, limit);
      }
      where.mentorId = actor.mentorProfileId;
      if (query.studentId) {
        await this.ownershipService.assertCanReadStudent(actor, query.studentId);
        where.studentId = query.studentId;
      }
    } else if (actor.role === UserRole.STUDENT) {
      if (!actor.studentProfileId) {
        return buildPaginatedResponse([], 0, page, limit);
      }
      where.studentId = actor.studentProfileId;
      if (query.curatorId) where.curatorId = query.curatorId;
      if (query.mentorId) where.mentorId = query.mentorId;
      if (query.hostRole === 'CURATOR') {
        where.curatorId = query.curatorId ?? { not: null };
      } else if (query.hostRole === 'MENTOR') {
        where.mentorId = query.mentorId ?? { not: null };
      }
    } else {
      throw new ForbiddenException('Unsupported role.');
    }

    const [total, items] = await Promise.all([
      this.prisma.meeting.count({ where }),
      this.prisma.meeting.findMany({
        where,
        include: MEETING_INCLUDE,
        orderBy: [{ scheduledStartAt: 'asc' }, { id: 'asc' }],
        skip,
        take: limit,
      }),
    ]);

    return buildPaginatedResponse(items, total, page, limit);
  }

  async getAvailability(
    actor: AuthenticatedUser,
    query: GetAvailabilityQueryDto,
  ) {
    if (actor.role === UserRole.MENTOR) {
      if (!actor.mentorProfileId) {
        throw new ForbiddenException('Mentor profile is not linked.');
      }
      const mentor = await this.prisma.mentorProfile.findFirst({
        where: {
          id: actor.mentorProfileId,
          archivedAt: null,
          status: MentorStatus.ACTIVE,
        },
        include: { user: { select: SAFE_USER_SELECT } },
      });
      if (!mentor) {
        throw new NotFoundException('Active mentor profile not found.');
      }
      const windows = await this.getEffectiveMentorAvailabilityWindows(
        this.prisma,
        mentor.id,
      );
      const now = new Date();
      const horizon = new Date(now.getTime() + 60 * 24 * 60 * 60 * 1000);
      const busyMeetings = await this.prisma.meeting.findMany({
        where: {
          mentorId: mentor.id,
          archivedAt: null,
          status: { in: [MeetingStatus.SCHEDULED, MeetingStatus.RESCHEDULED] },
          scheduledEndAt: { gte: now },
          scheduledStartAt: { lte: horizon },
        },
        select: { scheduledStartAt: true, scheduledEndAt: true },
        orderBy: { scheduledStartAt: 'asc' },
      });
      return {
        curator: {
          id: mentor.id,
          fullName: mentor.user.fullName,
          timezone: mentor.user.timezone || 'UTC',
        },
        mentor: {
          id: mentor.id,
          fullName: mentor.user.fullName,
          timezone: mentor.user.timezone || 'UTC',
        },
        windows,
        busyIntervals: busyMeetings.map((m) => ({
          startAt: m.scheduledStartAt,
          endAt: m.scheduledEndAt,
        })),
      };
    }

    if (actor.role === UserRole.STUDENT) {
      if (!actor.studentProfileId) {
        throw new ForbiddenException('Student profile is not linked.');
      }
      const [assignedPrimary, assignedMentor] = await Promise.all([
        this.prisma.curatorStudentAssignment.findFirst({
          where: {
            studentId: actor.studentProfileId,
            isActive: true,
            assignmentRole: CuratorAssignmentRole.PRIMARY,
          },
          select: { curatorId: true },
        }),
        this.prisma.mentorStudentAssignment?.findFirst
          ? this.prisma.mentorStudentAssignment.findFirst({
              where: {
                studentId: actor.studentProfileId,
                isActive: true,
              },
              select: { mentorId: true },
            })
          : Promise.resolve(null),
      ]);

      if (
        query.curatorId &&
        (!assignedPrimary || query.curatorId !== assignedPrimary.curatorId)
      ) {
        throw new ForbiddenException(
          'Students can only view their assigned curator’s availability.',
        );
      }
      if (
        query.mentorId &&
        (!assignedMentor || query.mentorId !== assignedMentor.mentorId)
      ) {
        throw new ForbiddenException(
          'Students can only view their assigned mentor’s availability.',
        );
      }

      const now = new Date();
      const horizon = new Date(now.getTime() + 60 * 24 * 60 * 60 * 1000);

      const [curatorRecord, mentorRecord] = await Promise.all([
        assignedPrimary
          ? this.prisma.curatorProfile.findFirst({
              where: {
                id: assignedPrimary.curatorId,
                archivedAt: null,
                status: CuratorStatus.ACTIVE,
              },
              include: { user: { select: SAFE_USER_SELECT } },
            })
          : Promise.resolve(null),
        assignedMentor
          ? this.prisma.mentorProfile.findFirst({
              where: {
                id: assignedMentor.mentorId,
                archivedAt: null,
                status: MentorStatus.ACTIVE,
              },
              include: { user: { select: SAFE_USER_SELECT } },
            })
          : Promise.resolve(null),
      ]);

      const [
        curatorWindows,
        curatorBusyMeetings,
        mentorWindows,
        mentorBusyMeetings,
      ] = await Promise.all([
        curatorRecord
          ? this.getEffectiveAvailabilityWindows(this.prisma, curatorRecord.id)
          : Promise.resolve([]),
        curatorRecord
          ? this.prisma.meeting.findMany({
              where: {
                curatorId: curatorRecord.id,
                archivedAt: null,
                status: { in: [MeetingStatus.SCHEDULED, MeetingStatus.RESCHEDULED] },
                scheduledEndAt: { gte: now },
                scheduledStartAt: { lte: horizon },
              },
              select: { scheduledStartAt: true, scheduledEndAt: true },
              orderBy: { scheduledStartAt: 'asc' },
            })
          : Promise.resolve([]),
        mentorRecord
          ? this.getEffectiveMentorAvailabilityWindows(this.prisma, mentorRecord.id)
          : Promise.resolve([]),
        mentorRecord
          ? this.prisma.meeting.findMany({
              where: {
                mentorId: mentorRecord.id,
                archivedAt: null,
                status: { in: [MeetingStatus.SCHEDULED, MeetingStatus.RESCHEDULED] },
                scheduledEndAt: { gte: now },
                scheduledStartAt: { lte: horizon },
              },
              select: { scheduledStartAt: true, scheduledEndAt: true },
              orderBy: { scheduledStartAt: 'asc' },
            })
          : Promise.resolve([]),
      ]);

      const curatorBusyIntervals = curatorBusyMeetings.map((m) => ({
        startAt: m.scheduledStartAt,
        endAt: m.scheduledEndAt,
      }));
      const mentorBusyIntervals = mentorBusyMeetings.map((m) => ({
        startAt: m.scheduledStartAt,
        endAt: m.scheduledEndAt,
      }));

      const activeHostRole: 'CURATOR' | 'MENTOR' | null =
        query.hostRole === 'MENTOR' || query.mentorId
          ? mentorRecord
            ? 'MENTOR'
            : null
          : query.hostRole === 'CURATOR' || query.curatorId
            ? curatorRecord
              ? 'CURATOR'
              : null
            : curatorRecord
              ? 'CURATOR'
              : mentorRecord
                ? 'MENTOR'
                : null;

      return {
        activeHostRole,
        curator: curatorRecord
          ? {
              id: curatorRecord.id,
              fullName: curatorRecord.user.fullName,
              timezone: curatorRecord.user.timezone || 'UTC',
            }
          : null,
        mentor: mentorRecord
          ? {
              id: mentorRecord.id,
              fullName: mentorRecord.user.fullName,
              timezone: mentorRecord.user.timezone || 'UTC',
            }
          : null,
        windows:
          activeHostRole === 'MENTOR' ? mentorWindows : curatorWindows,
        busyIntervals:
          activeHostRole === 'MENTOR'
            ? mentorBusyIntervals
            : curatorBusyIntervals,
        curatorWindows,
        curatorBusyIntervals,
        mentorWindows,
        mentorBusyIntervals,
      };
    }

    if (actor.role === UserRole.ADMIN && query.mentorId) {
      const mentor = await this.prisma.mentorProfile.findFirst({
        where: {
          id: query.mentorId,
          archivedAt: null,
          status: MentorStatus.ACTIVE,
        },
        include: { user: { select: SAFE_USER_SELECT } },
      });
      if (!mentor) {
        throw new NotFoundException(`Active mentor "${query.mentorId}" not found.`);
      }
      const windows = await this.getEffectiveMentorAvailabilityWindows(
        this.prisma,
        mentor.id,
      );
      const now = new Date();
      const horizon = new Date(now.getTime() + 60 * 24 * 60 * 60 * 1000);
      const busyMeetings = await this.prisma.meeting.findMany({
        where: {
          mentorId: mentor.id,
          archivedAt: null,
          status: { in: [MeetingStatus.SCHEDULED, MeetingStatus.RESCHEDULED] },
          scheduledEndAt: { gte: now },
          scheduledStartAt: { lte: horizon },
        },
        select: { scheduledStartAt: true, scheduledEndAt: true },
        orderBy: { scheduledStartAt: 'asc' },
      });
      return {
        activeHostRole: 'MENTOR' as const,
        curator: null,
        mentor: {
          id: mentor.id,
          fullName: mentor.user.fullName,
          timezone: mentor.user.timezone || 'UTC',
        },
        windows,
        busyIntervals: busyMeetings.map((m) => ({
          startAt: m.scheduledStartAt,
          endAt: m.scheduledEndAt,
        })),
      };
    }

    let targetCuratorId = query.curatorId;
    if (actor.role === UserRole.CURATOR) {
      targetCuratorId = actor.curatorProfileId ?? undefined;
    }

    if (!targetCuratorId) {
      throw new BadRequestException('Curator ID is required.');
    }

    const curator = await this.prisma.curatorProfile.findFirst({
      where: {
        id: targetCuratorId,
        archivedAt: null,
        status: CuratorStatus.ACTIVE,
      },
      include: { user: { select: SAFE_USER_SELECT } },
    });
    if (!curator) {
      throw new NotFoundException(`Active curator "${targetCuratorId}" not found.`);
    }

    const windows = await this.getEffectiveAvailabilityWindows(
      this.prisma,
      curator.id,
    );

    const now = new Date();
    const horizon = new Date(now.getTime() + 60 * 24 * 60 * 60 * 1000);
    const busyMeetings = await this.prisma.meeting.findMany({
      where: {
        curatorId: curator.id,
        archivedAt: null,
        status: { in: [MeetingStatus.SCHEDULED, MeetingStatus.RESCHEDULED] },
        scheduledEndAt: { gte: now },
        scheduledStartAt: { lte: horizon },
      },
      select: { scheduledStartAt: true, scheduledEndAt: true },
      orderBy: { scheduledStartAt: 'asc' },
    });

    // Privacy-preserving busy intervals (no student names or meeting titles exposed)
    return {
      curator: {
        id: curator.id,
        fullName: curator.user.fullName,
        timezone: curator.user.timezone || 'UTC',
      },
      windows,
      busyIntervals: busyMeetings.map((m) => ({
        startAt: m.scheduledStartAt,
        endAt: m.scheduledEndAt,
      })),
    };
  }

  async updateAvailability(
    actor: AuthenticatedUser,
    dto: UpdateAvailabilityDto,
  ) {
    if (actor.role === UserRole.MENTOR) {
      if (!actor.mentorProfileId) {
        throw new ForbiddenException('Mentor profile is not linked.');
      }
      for (const slot of dto.slots) {
        if (slot.endMinute <= slot.startMinute) {
          throw new BadRequestException(
            'Availability end time must be later than start time.',
          );
        }
      }
      const mentorId = actor.mentorProfileId;
      await this.prisma.$transaction(async (tx) => {
        await tx.mentorAvailability.deleteMany({ where: { mentorId } });
        if (dto.slots.length > 0) {
          await tx.mentorAvailability.createMany({
            data: dto.slots.map((slot) => ({
              mentorId,
              dayOfWeek: slot.dayOfWeek,
              startMinute: slot.startMinute,
              endMinute: slot.endMinute,
              slotDurationMinutes: slot.slotDurationMinutes ?? 30,
              isActive: slot.isActive !== false,
            })),
          });
        }
      });
      return this.getAvailability(actor, {});
    }

    if (actor.role === UserRole.ADMIN && dto.mentorId) {
      for (const slot of dto.slots) {
        if (slot.endMinute <= slot.startMinute) {
          throw new BadRequestException(
            'Availability end time must be later than start time.',
          );
        }
      }
      const finalMentorId = dto.mentorId;
      return this.prisma.$transaction(async (tx) => {
        await tx.mentorAvailability.deleteMany({
          where: { mentorId: finalMentorId },
        });
        if (dto.slots.length > 0) {
          await tx.mentorAvailability.createMany({
            data: dto.slots.map((s) => ({
              mentorId: finalMentorId,
              dayOfWeek: s.dayOfWeek,
              startMinute: s.startMinute,
              endMinute: s.endMinute,
              slotDurationMinutes: s.slotDurationMinutes ?? 30,
              isActive: s.isActive ?? true,
            })),
          });
        }
        await tx.activityLog.create({
          data: {
            actorUserId: actor.id,
            mentorId: finalMentorId,
            category: 'meeting',
            actionType: 'MENTOR_AVAILABILITY_UPDATED',
            actionDescription: `${actor.fullName} updated mentor meeting availability windows (${dto.slots.length} slot(s))`,
            entityType: 'mentor_profile',
            entityId: finalMentorId,
          },
        });
        return tx.mentorAvailability.findMany({
          where: { mentorId: finalMentorId },
          orderBy: [{ dayOfWeek: 'asc' }, { startMinute: 'asc' }],
        });
      });
    }

    let targetCuratorId = dto.curatorId;
    if (actor.role === UserRole.CURATOR) {
      if (!actor.curatorProfileId) {
        throw new ForbiddenException('Curator profile is not linked.');
      }
      if (targetCuratorId && targetCuratorId !== actor.curatorProfileId) {
        throw new ForbiddenException(
          'Curators can only manage their own meeting availability.',
        );
      }
      targetCuratorId = actor.curatorProfileId;
    } else if (actor.role !== UserRole.ADMIN || !targetCuratorId) {
      throw new BadRequestException(
        'Curator ID is required to update meeting availability.',
      );
    }

    for (const slot of dto.slots) {
      if (slot.endMinute <= slot.startMinute) {
        throw new BadRequestException(
          'Availability end time must be later than start time.',
        );
      }
    }

    const finalCuratorId = targetCuratorId;
    return this.prisma.$transaction(async (tx) => {
      await tx.curatorAvailability.deleteMany({
        where: { curatorId: finalCuratorId },
      });

      if (dto.slots.length > 0) {
        await tx.curatorAvailability.createMany({
          data: dto.slots.map((s) => ({
            curatorId: finalCuratorId,
            dayOfWeek: s.dayOfWeek,
            startMinute: s.startMinute,
            endMinute: s.endMinute,
            slotDurationMinutes: s.slotDurationMinutes ?? 30,
            isActive: s.isActive ?? true,
          })),
        });
      }

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          curatorId: finalCuratorId,
          category: 'meeting',
          actionType: 'CURATOR_AVAILABILITY_UPDATED',
          actionDescription: `${actor.fullName} updated meeting availability windows (${dto.slots.length} slot(s))`,
          entityType: 'curator_profile',
          entityId: finalCuratorId,
        },
      });

      return tx.curatorAvailability.findMany({
        where: { curatorId: finalCuratorId },
        orderBy: [{ dayOfWeek: 'asc' }, { startMinute: 'asc' }],
      });
    });
  }

  private async createMentorMeetingInternal(
    actor: AuthenticatedUser,
    finalMentorId: string,
    finalStudentId: string,
    dto: CreateMeetingDto,
  ) {
    const durationMinutes = dto.durationMinutes ?? 30;
    const startAt = new Date(dto.scheduledStartAt);
    if (Number.isNaN(startAt.getTime())) {
      throw new BadRequestException('Invalid meeting start date/time.');
    }
    if (startAt.getTime() < Date.now() - 5 * 60 * 1000) {
      throw new BadRequestException('Meeting time must be in the future.');
    }
    const endAt = new Date(startAt.getTime() + durationMinutes * 60 * 1000);

    const meeting = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT id FROM mentor_profiles WHERE id = ${finalMentorId}::uuid FOR UPDATE`;

      const [mentor, student] = await Promise.all([
        tx.mentorProfile.findFirst({
          where: {
            id: finalMentorId,
            archivedAt: null,
            status: MentorStatus.ACTIVE,
          },
          include: { user: { select: SAFE_USER_SELECT } },
        }),
        tx.studentProfile.findFirst({
          where: { id: finalStudentId, archivedAt: null },
          include: { user: { select: SAFE_USER_SELECT } },
        }),
      ]);

      if (!mentor) {
        throw new NotFoundException(`Active mentor "${finalMentorId}" not found.`);
      }
      if (!student) {
        throw new NotFoundException(`Active student "${finalStudentId}" not found.`);
      }

      const windows = await this.getEffectiveMentorAvailabilityWindows(
        tx,
        finalMentorId,
      );
      this.assertTimeInsideAvailability(
        startAt,
        endAt,
        mentor.user.timezone || 'UTC',
        windows,
      );
      await this.assertNoMentorConflictTx(
        tx,
        finalMentorId,
        finalStudentId,
        startAt,
        endAt,
      );

      const created = await tx.meeting.create({
        data: {
          mentorId: finalMentorId,
          studentId: finalStudentId,
          createdById: actor.id,
          title: dto.title.trim(),
          topic: dto.topic?.trim() || null,
          notes: dto.notes?.trim() || null,
          meetingUrl: dto.meetingUrl?.trim() || null,
          scheduledStartAt: startAt,
          scheduledEndAt: endAt,
          durationMinutes,
          status: MeetingStatus.SCHEDULED,
        },
        include: MEETING_INCLUDE,
      });

      if (actor.role === UserRole.ADMIN || actor.role === UserRole.MENTOR) {
        await tx.studentProfile.update({
          where: { id: finalStudentId },
          data: { lastCuratorActivityAt: new Date() },
        });
      }

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId: finalStudentId,
          mentorId: finalMentorId,
          category: 'meeting',
          actionType: 'MEETING_BOOKED',
          actionDescription: `${actor.fullName} booked mentor meeting "${created.title}" (${startAt.toISOString()})`,
          entityType: 'meeting',
          entityId: created.id,
        },
      });

      return created;
    });

    const mentorUserId = meeting.mentor?.userId;
    const mentorUser = meeting.mentor?.user;
    if (actor.role === UserRole.STUDENT) {
      if (mentorUserId && mentorUser) {
        await this.notificationsService.dispatch({
          recipientUserId: mentorUserId,
          senderUserId: actor.id,
          eventType: NotificationEventType.MEETING_BOOKED,
          title: `New Mentor Meeting Booked: ${meeting.title}`,
          message: `${meeting.student.user.fullName} booked a ${meeting.durationMinutes}-min meeting with you on ${formatWhenForUser(meeting.scheduledStartAt, mentorUser.timezone)}.`,
          relatedEntityType: 'meeting',
          relatedEntityId: meeting.id,
          targetHref: '/mentor/meetings',
          adminHref: '/admin/meetings',
          dedupeKey: `meeting-booked:${meeting.id}:${mentorUserId}`,
          sendEmail: true,
        });
      }
    } else {
      await this.notificationsService.dispatch({
        recipientUserId: meeting.student.userId,
        senderUserId: actor.id,
        eventType: NotificationEventType.MEETING_BOOKED,
        title: `New Mentor Meeting Scheduled: ${meeting.title}`,
        message: `Mentor ${mentorUser?.fullName || actor.fullName} scheduled a ${meeting.durationMinutes}-min meeting with you on ${formatWhenForUser(meeting.scheduledStartAt, meeting.student.user.timezone)}.`,
        relatedEntityType: 'meeting',
        relatedEntityId: meeting.id,
        targetHref: '/student/meetings',
        adminHref: '/admin/meetings',
        dedupeKey: `meeting-booked:${meeting.id}:${meeting.student.userId}`,
        sendEmail: true,
      });
      if (actor.role === UserRole.ADMIN && mentorUserId && mentorUser) {
        await this.notificationsService.dispatch({
          recipientUserId: mentorUserId,
          senderUserId: actor.id,
          eventType: NotificationEventType.MEETING_BOOKED,
          title: `New Mentor Meeting Scheduled: ${meeting.title}`,
          message: `${actor.fullName} scheduled a ${meeting.durationMinutes}-min meeting with ${meeting.student.user.fullName} on ${formatWhenForUser(meeting.scheduledStartAt, mentorUser.timezone)}.`,
          relatedEntityType: 'meeting',
          relatedEntityId: meeting.id,
          targetHref: '/mentor/meetings',
          adminHref: '/admin/meetings',
          dedupeKey: `meeting-booked:${meeting.id}:${mentorUserId}`,
          sendEmail: true,
        });
      }
    }

    this.googleCalendar?.triggerNonBlockingSyncForUsers(
      [mentorUserId, meeting.student.userId].filter(
        (id): id is string => Boolean(id),
      ),
    );

    return meeting;
  }

  async createMeeting(actor: AuthenticatedUser, dto: CreateMeetingDto) {
    let studentId = dto.studentId;
    let curatorId = dto.curatorId;

    if (actor.role === UserRole.STUDENT) {
      if (!actor.studentProfileId) {
        throw new ForbiddenException('Student profile is not linked.');
      }
      if (studentId && studentId !== actor.studentProfileId) {
        throw new ForbiddenException(
          'Students can only book meetings for themselves.',
        );
      }
      studentId = actor.studentProfileId;

      const [primary, assignedMentor] = await Promise.all([
        this.prisma.curatorStudentAssignment.findFirst({
          where: {
            studentId,
            isActive: true,
            assignmentRole: CuratorAssignmentRole.PRIMARY,
          },
          select: { curatorId: true },
        }),
        this.prisma.mentorStudentAssignment?.findFirst
          ? this.prisma.mentorStudentAssignment.findFirst({
              where: {
                studentId,
                isActive: true,
              },
              select: { mentorId: true },
            })
          : Promise.resolve(null),
      ]);

      const wantsMentor =
        dto.hostRole === 'MENTOR' ||
        Boolean(dto.mentorId) ||
        (!dto.curatorId &&
          dto.hostRole !== 'CURATOR' &&
          !primary &&
          Boolean(assignedMentor));

      if (wantsMentor) {
        if (!assignedMentor) {
          throw new BadRequestException(
            'You do not have an assigned Mentor to book a meeting with.',
          );
        }
        if (dto.mentorId && dto.mentorId !== assignedMentor.mentorId) {
          throw new ForbiddenException(
            'Students can only book meetings with their assigned Mentor.',
          );
        }
        return this.createMentorMeetingInternal(
          actor,
          assignedMentor.mentorId,
          studentId,
          dto,
        );
      }

      if (!primary) {
        throw new BadRequestException(
          'You do not have an assigned Primary Curator or Mentor to book a meeting with.',
        );
      }
      if (curatorId && curatorId !== primary.curatorId) {
        throw new ForbiddenException(
          'Students can only book meetings with their assigned Primary Curator.',
        );
      }
      curatorId = primary.curatorId;
    } else if (actor.role === UserRole.CURATOR) {
      if (!actor.curatorProfileId) {
        throw new ForbiddenException('Curator profile is not linked.');
      }
      if (!studentId) {
        throw new BadRequestException('studentId is required.');
      }
      if (curatorId && curatorId !== actor.curatorProfileId) {
        throw new ForbiddenException(
          'Curators can only schedule meetings for themselves.',
        );
      }
      if (dto.mentorId || dto.hostRole === 'MENTOR') {
        throw new ForbiddenException(
          'Curators cannot book meetings on behalf of a Mentor.',
        );
      }
      curatorId = actor.curatorProfileId;
      await this.ownershipService.assertCanWriteStudent(actor, studentId, false);
    } else if (actor.role === UserRole.MENTOR) {
      if (!actor.mentorProfileId) {
        throw new ForbiddenException('Mentor profile is not linked.');
      }
      if (!studentId) {
        throw new BadRequestException('studentId is required.');
      }
      if (dto.curatorId || dto.hostRole === 'CURATOR') {
        throw new ForbiddenException(
          'Mentors cannot book meetings on behalf of a Curator.',
        );
      }
      if (dto.mentorId && dto.mentorId !== actor.mentorProfileId) {
        throw new ForbiddenException(
          'Mentors can only schedule meetings for themselves.',
        );
      }
      await this.ownershipService.assertCanWriteStudent(actor, studentId, false);
      return this.createMentorMeetingInternal(
        actor,
        actor.mentorProfileId,
        studentId,
        dto,
      );
    } else if (actor.role === UserRole.ADMIN) {
      if (!studentId) {
        throw new BadRequestException('studentId is required.');
      }
      if (dto.mentorId || dto.hostRole === 'MENTOR') {
        let targetMentorId = dto.mentorId;
        if (!targetMentorId) {
          const assignedMentor =
            await this.prisma.mentorStudentAssignment.findFirst({
              where: { studentId, isActive: true },
              select: { mentorId: true },
            });
          targetMentorId = assignedMentor?.mentorId;
        }
        if (!targetMentorId) {
          throw new BadRequestException(
            'mentorId is required or student must have an assigned Mentor.',
          );
        }
        return this.createMentorMeetingInternal(
          actor,
          targetMentorId,
          studentId,
          dto,
        );
      }
      if (!curatorId) {
        const primary = await this.prisma.curatorStudentAssignment.findFirst({
          where: {
            studentId,
            isActive: true,
            assignmentRole: CuratorAssignmentRole.PRIMARY,
          },
          select: { curatorId: true },
        });
        curatorId = primary?.curatorId;
      }
      if (!curatorId) {
        throw new BadRequestException('curatorId is required.');
      }
    } else {
      throw new ForbiddenException('Unsupported role.');
    }

    const durationMinutes = dto.durationMinutes ?? 30;
    const startAt = new Date(dto.scheduledStartAt);
    if (Number.isNaN(startAt.getTime())) {
      throw new BadRequestException('Invalid meeting start date/time.');
    }
    if (startAt.getTime() < Date.now() - 5 * 60 * 1000) {
      throw new BadRequestException('Meeting time must be in the future.');
    }
    const endAt = new Date(startAt.getTime() + durationMinutes * 60 * 1000);

    const finalStudentId = studentId!;
    const finalCuratorId = curatorId!;

    const meeting = await this.prisma.$transaction(async (tx) => {
      // Lock curator row to prevent simultaneous conflicting bookings
      await tx.$executeRaw`SELECT id FROM curator_profiles WHERE id = ${finalCuratorId}::uuid FOR UPDATE`;

      const [curator, student] = await Promise.all([
        tx.curatorProfile.findFirst({
          where: {
            id: finalCuratorId,
            archivedAt: null,
            status: CuratorStatus.ACTIVE,
          },
          include: { user: { select: SAFE_USER_SELECT } },
        }),
        tx.studentProfile.findFirst({
          where: { id: finalStudentId, archivedAt: null },
          include: { user: { select: SAFE_USER_SELECT } },
        }),
      ]);

      if (!curator) {
        throw new NotFoundException(
          `Active curator "${finalCuratorId}" not found.`,
        );
      }
      if (!student) {
        throw new NotFoundException(
          `Active student "${finalStudentId}" not found.`,
        );
      }

      const windows = await this.getEffectiveAvailabilityWindows(
        tx,
        finalCuratorId,
      );
      this.assertTimeInsideAvailability(
        startAt,
        endAt,
        curator.user.timezone || 'UTC',
        windows,
      );

      await this.assertNoConflictTx(
        tx,
        finalCuratorId,
        finalStudentId,
        startAt,
        endAt,
      );

      const created = await tx.meeting.create({
        data: {
          curatorId: finalCuratorId,
          studentId: finalStudentId,
          createdById: actor.id,
          title: dto.title.trim(),
          topic: dto.topic?.trim() || null,
          notes: dto.notes?.trim() || null,
          meetingUrl: dto.meetingUrl?.trim() || null,
          scheduledStartAt: startAt,
          scheduledEndAt: endAt,
          durationMinutes,
          status: MeetingStatus.SCHEDULED,
        },
        include: MEETING_INCLUDE,
      });

      if (
        actor.role === UserRole.ADMIN ||
        actor.role === UserRole.CURATOR ||
        actor.role === UserRole.MENTOR
      ) {
        await tx.studentProfile.update({
          where: { id: finalStudentId },
          data: { lastCuratorActivityAt: new Date() },
        });
      }

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId: finalStudentId,
          curatorId: finalCuratorId,
          category: 'meeting',
          actionType: 'MEETING_BOOKED',
          actionDescription: `${actor.fullName} booked meeting "${created.title}" (${startAt.toISOString()})`,
          entityType: 'meeting',
          entityId: created.id,
        },
      });

      return created;
    });

    // Notify counterparty (never duplicate)
    const hostUserId = meeting.curator?.userId ?? meeting.mentor?.userId;
    const hostUser = meeting.curator?.user ?? meeting.mentor?.user;
    if (actor.role === UserRole.STUDENT) {
      if (hostUserId && hostUser) {
        await this.notificationsService.dispatch({
          recipientUserId: hostUserId,
          senderUserId: actor.id,
          eventType: NotificationEventType.MEETING_BOOKED,
          title: `New Meeting Booked: ${meeting.title}`,
          message: `${meeting.student.user.fullName} booked a ${meeting.durationMinutes}-min meeting on ${formatWhenForUser(meeting.scheduledStartAt, hostUser.timezone)}.`,
          relatedEntityType: 'meeting',
          relatedEntityId: meeting.id,
          targetHref: meeting.mentor ? '/mentor/meetings' : '/curator/meetings',
          adminHref: '/admin/meetings',
          dedupeKey: `meeting-booked:${meeting.id}:${hostUserId}`,
          sendEmail: true,
        });
      }
    } else {
      await this.notificationsService.dispatch({
        recipientUserId: meeting.student.userId,
        senderUserId: actor.id,
        eventType: NotificationEventType.MEETING_BOOKED,
        title: `New Meeting Scheduled: ${meeting.title}`,
        message: `${hostUser?.fullName || actor.fullName} scheduled a ${meeting.durationMinutes}-min meeting with you on ${formatWhenForUser(meeting.scheduledStartAt, meeting.student.user.timezone)}.`,
        relatedEntityType: 'meeting',
        relatedEntityId: meeting.id,
        targetHref: '/student/meetings',
        adminHref: '/admin/meetings',
        dedupeKey: `meeting-booked:${meeting.id}:${meeting.student.userId}`,
        sendEmail: true,
      });
    }

    this.googleCalendar?.triggerNonBlockingSyncForUsers(
      [hostUserId, meeting.student.userId].filter((id): id is string => Boolean(id)),
    );

    return meeting;
  }

  private async assertCanAccessMeeting(
    actor: AuthenticatedUser,
    meetingId: string,
    requireWrite = false,
  ) {
    const meeting = await this.prisma.meeting.findFirst({
      where: { id: meetingId, archivedAt: null },
      include: MEETING_INCLUDE,
    });
    if (!meeting) {
      throw new NotFoundException(`Meeting "${meetingId}" not found.`);
    }

    if (actor.role === UserRole.ADMIN) return meeting;
    if (actor.role === UserRole.CURATOR) {
      if (meeting.curatorId !== actor.curatorProfileId) {
        throw new ForbiddenException(
          'You do not have permission to access or modify another curator’s meeting.',
        );
      }
      if (requireWrite) {
        await this.ownershipService.assertCanWriteStudent(
          actor,
          meeting.studentId,
          false,
        );
      }
      return meeting;
    }
    if (actor.role === UserRole.MENTOR) {
      if (meeting.mentorId !== actor.mentorProfileId) {
        throw new ForbiddenException(
          'You do not have permission to access or modify another mentor’s meeting.',
        );
      }
      if (requireWrite) {
        await this.ownershipService.assertCanWriteStudent(
          actor,
          meeting.studentId,
          false,
        );
      }
      return meeting;
    }
    if (actor.role === UserRole.STUDENT) {
      if (meeting.studentId !== actor.studentProfileId) {
        throw new ForbiddenException(
          'You do not have permission to access another student’s meeting.',
        );
      }
      return meeting;
    }

    throw new ForbiddenException('Unsupported role.');
  }

  async findOne(actor: AuthenticatedUser, meetingId: string) {
    return this.assertCanAccessMeeting(actor, meetingId, false);
  }

  async updateMeeting(
    actor: AuthenticatedUser,
    meetingId: string,
    dto: UpdateMeetingDto,
  ) {
    const existing = await this.assertCanAccessMeeting(actor, meetingId, true);

    if (existing.status === MeetingStatus.CANCELLED) {
      throw new ConflictException('Cancelled meetings cannot be modified.');
    }
    if (
      existing.status === MeetingStatus.COMPLETED &&
      actor.role !== UserRole.ADMIN
    ) {
      throw new ConflictException('Completed meetings cannot be modified.');
    }
    if (actor.role === UserRole.STUDENT && dto.status === MeetingStatus.COMPLETED) {
      throw new ForbiddenException('Students cannot mark a meeting completed.');
    }

    const nextDuration = dto.durationMinutes ?? existing.durationMinutes;
    const nextStart = dto.scheduledStartAt
      ? new Date(dto.scheduledStartAt)
      : existing.scheduledStartAt;
    if (Number.isNaN(nextStart.getTime())) {
      throw new BadRequestException('Invalid meeting start date/time.');
    }
    const timeChanged =
      nextStart.getTime() !== existing.scheduledStartAt.getTime() ||
      nextDuration !== existing.durationMinutes;
    if (timeChanged && nextStart.getTime() < Date.now() - 5 * 60 * 1000) {
      throw new BadRequestException('Rescheduled meeting time must be in the future.');
    }
    const nextEnd = new Date(nextStart.getTime() + nextDuration * 60 * 1000);

    const nextStatus =
      dto.status ??
      (timeChanged ? MeetingStatus.RESCHEDULED : existing.status);

    const updated = await this.prisma.$transaction(async (tx) => {
      if (timeChanged) {
        if (existing.curatorId && existing.curator) {
          await tx.$executeRaw`SELECT id FROM curator_profiles WHERE id = ${existing.curatorId}::uuid FOR UPDATE`;
          const windows = await this.getEffectiveAvailabilityWindows(
            tx,
            existing.curatorId,
          );
          this.assertTimeInsideAvailability(
            nextStart,
            nextEnd,
            existing.curator.user.timezone || 'UTC',
            windows,
          );
          await this.assertNoConflictTx(
            tx,
            existing.curatorId,
            existing.studentId,
            nextStart,
            nextEnd,
            existing.id,
          );
        } else if (existing.mentorId && existing.mentor) {
          await tx.$executeRaw`SELECT id FROM mentor_profiles WHERE id = ${existing.mentorId}::uuid FOR UPDATE`;
          const windows = await this.getEffectiveMentorAvailabilityWindows(
            tx,
            existing.mentorId,
          );
          this.assertTimeInsideAvailability(
            nextStart,
            nextEnd,
            existing.mentor.user.timezone || 'UTC',
            windows,
          );
          await this.assertNoMentorConflictTx(
            tx,
            existing.mentorId,
            existing.studentId,
            nextStart,
            nextEnd,
            existing.id,
          );
        }
      }

      const row = await tx.meeting.update({
        where: { id: existing.id },
        data: {
          ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
          ...(dto.topic !== undefined ? { topic: dto.topic.trim() || null } : {}),
          ...(dto.notes !== undefined ? { notes: dto.notes.trim() || null } : {}),
          ...(dto.meetingUrl !== undefined
            ? { meetingUrl: dto.meetingUrl.trim() || null }
            : {}),
          ...(timeChanged
            ? {
                scheduledStartAt: nextStart,
                scheduledEndAt: nextEnd,
                durationMinutes: nextDuration,
              }
            : {}),
          status: nextStatus,
        },
        include: MEETING_INCLUDE,
      });

      if (
        actor.role === UserRole.ADMIN ||
        actor.role === UserRole.CURATOR ||
        actor.role === UserRole.MENTOR
      ) {
        await tx.studentProfile.update({
          where: { id: existing.studentId },
          data: { lastCuratorActivityAt: new Date() },
        });
      }

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId: existing.studentId,
          curatorId: existing.curatorId,
          mentorId: existing.mentorId,
          category: 'meeting',
          actionType: 'MEETING_UPDATED',
          actionDescription: `${actor.fullName} updated meeting "${row.title}" (${row.status})`,
          entityType: 'meeting',
          entityId: row.id,
        },
      });

      return row;
    });

    const hostUserId = updated.curator?.userId ?? updated.mentor?.userId;
    const hostUser = updated.curator?.user ?? updated.mentor?.user;
    const hostHref = updated.mentor ? '/mentor/meetings' : '/curator/meetings';
    const recipientUserIds = (
      actor.role === UserRole.STUDENT
        ? [hostUserId]
        : actor.role === UserRole.CURATOR || actor.role === UserRole.MENTOR
          ? [updated.student.userId]
          : [updated.student.userId, hostUserId]
    ).filter((id): id is string => Boolean(id));

    for (const rid of recipientUserIds) {
      const targetUser =
        rid === hostUserId && hostUser ? hostUser : updated.student.user;
      const rolePrefix = updated.mentor ? 'Mentor' : 'Curator';
      await this.notificationsService.dispatch({
        recipientUserId: rid,
        senderUserId: actor.id,
        eventType: NotificationEventType.MEETING_UPDATED,
        title: `${rolePrefix} Meeting Updated: ${updated.title}`,
        message: `${actor.fullName} updated the meeting for ${formatWhenForUser(updated.scheduledStartAt, targetUser.timezone)} (${updated.status}).`,
        relatedEntityType: 'meeting',
        relatedEntityId: updated.id,
        targetHref: rid === hostUserId ? hostHref : '/student/meetings',
        adminHref: '/admin/meetings',
        dedupeKey: `meeting-updated:${updated.id}:${updated.updatedAt.getTime()}:${rid}`,
      });
    }

    this.googleCalendar?.triggerNonBlockingSyncForUsers(
      [hostUserId, updated.student.userId].filter((id): id is string => Boolean(id)),
    );

    return updated;
  }

  async cancelMeeting(
    actor: AuthenticatedUser,
    meetingId: string,
    dto: CancelMeetingDto,
  ) {
    const existing = await this.assertCanAccessMeeting(actor, meetingId, true);

    const now = new Date();
    const cancelled = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.meeting.updateMany({
        where: {
          id: existing.id,
          archivedAt: null,
          status: { notIn: [MeetingStatus.CANCELLED, MeetingStatus.COMPLETED] },
        },
        data: {
          status: MeetingStatus.CANCELLED,
          cancelledReason: dto.reason?.trim() || null,
          cancelledAt: now,
          cancelledById: actor.id,
        },
      });
      if (claimed.count !== 1) {
        throw new ConflictException(
          'This meeting is already cancelled or completed.',
        );
      }

      const row = await tx.meeting.findUniqueOrThrow({
        where: { id: existing.id },
        include: MEETING_INCLUDE,
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId: existing.studentId,
          curatorId: existing.curatorId,
          mentorId: existing.mentorId,
          category: 'meeting',
          actionType: 'MEETING_CANCELLED',
          actionDescription: `${actor.fullName} cancelled meeting "${existing.title}"`,
          entityType: 'meeting',
          entityId: existing.id,
        },
      });

      return row;
    });

    const hostUserId = cancelled.curator?.userId ?? cancelled.mentor?.userId;
    const hostHref = cancelled.mentor ? '/mentor/meetings' : '/curator/meetings';
    const recipientUserIds = (
      actor.role === UserRole.STUDENT
        ? [hostUserId]
        : actor.role === UserRole.CURATOR || actor.role === UserRole.MENTOR
          ? [cancelled.student.userId]
          : [cancelled.student.userId, hostUserId]
    ).filter((id): id is string => Boolean(id));

    for (const rid of recipientUserIds) {
      const rolePrefix = cancelled.mentor ? 'Mentor' : 'Curator';
      await this.notificationsService.dispatch({
        recipientUserId: rid,
        senderUserId: actor.id,
        eventType: NotificationEventType.MEETING_CANCELLED,
        title: `${rolePrefix} Meeting Cancelled: ${cancelled.title}`,
        message: cancelled.cancelledReason
          ? `Cancelled by ${actor.fullName}: ${cancelled.cancelledReason}`
          : `${actor.fullName} cancelled the meeting.`,
        relatedEntityType: 'meeting',
        relatedEntityId: cancelled.id,
        targetHref: rid === hostUserId ? hostHref : '/student/meetings',
        adminHref: '/admin/meetings',
        dedupeKey: `meeting-cancelled:${cancelled.id}:${rid}`,
      });
    }

    this.googleCalendar?.triggerNonBlockingSyncForUsers(
      [hostUserId, cancelled.student.userId].filter((id): id is string => Boolean(id)),
    );

    return cancelled;
  }
}
