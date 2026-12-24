import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  AvailabilityHostRole,
  AvailabilitySlotStatus,
  CuratorStatus,
  MeetingStatus,
  MentorStatus,
  Prisma,
  UserRole,
} from '@prisma/client';
import { SAFE_USER_SELECT } from '../../common/constants/prisma-selects';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { OwnershipService } from '../../common/services/ownership.service';
import { PrismaService } from '../../prisma/prisma.service';
import {
  formatMinuteToHHMM,
  formatUtcSlotInTimezone,
  getDayOfWeekFromDateKey,
  getZonedDateParts,
  isValidDateKey,
  isValidIanaTimezone,
  mergeMinuteIntervals,
  normalizeTimezone,
  subtractMinuteIntervals,
  zonedDateTimeToUtc,
} from './availability-time.util';
import {
  AdminAvailabilityOverviewQueryDto,
  CreateManualSlotDto,
  GenerateMonthlyAvailabilityDto,
  GetAvailableSlotsQueryDto,
  GetMonthlyAvailabilityQueryDto,
  ListManagedSlotsQueryDto,
  MonthlyWeekdayRuleInput,
  ToggleUnavailableDateDto,
  UpdateManualSlotDto,
} from './dto/availability.dto';
import { GetAvailabilityQueryDto } from './dto/meetings.dto';

export interface HostProfileSummary {
  hostRole: AvailabilityHostRole;
  id: string;
  userId: string;
  fullName: string;
  email: string;
  timezone: string;
  status: string;
  isActive: boolean;
}

export interface SerializedManualSlot {
  id: string;
  ownerId: string;
  ownerRole: AvailabilityHostRole;
  hostRole: AvailabilityHostRole;
  hostId: string;
  hostName: string;
  date: string;
  endDate: string;
  startTime: string;
  endTime: string;
  timezone: string;
  hostDate: string;
  hostStartTime: string;
  hostEndTime: string;
  hostTimezone: string;
  startAt: string;
  endAt: string;
  durationMinutes: number;
  description: string | null;
  status: AvailabilitySlotStatus;
  available: boolean;
  bookedByMe?: boolean;
  conflictWithOwnMeeting?: boolean;
  meetingId: string | null;
  meeting: {
    id: string;
    title: string;
    status: MeetingStatus;
    scheduledStartAt: string;
    scheduledEndAt: string;
    durationMinutes: number;
    studentId: string;
    studentName: string;
    studentEmail: string;
  } | null;
  createdAt: string;
  updatedAt: string;
}

export type SlotsEmptyReason =
  | 'NO_SLOTS_PUBLISHED'
  | 'ALL_SLOTS_BOOKED'
  | 'NO_AVAILABLE_SLOTS'
  | 'HOST_INACTIVE'
  | 'UNASSIGNED'
  | null;

const SLOT_WITH_RELATIONS = {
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
  meeting: {
    select: {
      id: true,
      title: true,
      status: true,
      scheduledStartAt: true,
      scheduledEndAt: true,
      durationMinutes: true,
      studentId: true,
      student: {
        select: {
          id: true,
          user: { select: SAFE_USER_SELECT },
        },
      },
    },
  },
} satisfies Prisma.AvailabilitySlotInclude;

const MIN_SLOT_MINUTES = 15;
const MAX_SLOT_MINUTES = 480;

function parseTimeToMinutes(timeStr: string): number {
  const [h, m] = timeStr.split(':').map(Number);
  return h * 60 + m;
}

@Injectable()
export class AvailabilityService {
  private readonly ownership: OwnershipService;

  constructor(
    private readonly prisma: PrismaService,
    @Optional() ownershipService?: OwnershipService,
  ) {
    this.ownership =
      ownershipService &&
      typeof ownershipService.resolveAssignedCuratorForStudent === 'function'
        ? ownershipService
        : new OwnershipService(prisma);
  }

  // =========================================================================
  // STRICT ROLE-AWARE OWNERSHIP RESOLUTION (NEVER TRUST CLIENT ownerId/ownerRole)
  // =========================================================================

  /**
   * Resolves the authenticated Curator or Mentor profile ID strictly from the
   * authenticated user session (with DB lookup by userId only when needed),
   * never confusing userId with curatorProfileId/mentorProfileId.
   */
  private async hydrateActorHostProfileId(
    actor: AuthenticatedUser,
  ): Promise<AuthenticatedUser> {
    if (actor.role === UserRole.CURATOR && !actor.curatorProfileId) {
      if (this.prisma.curatorProfile?.findFirst) {
        const profile = await this.prisma.curatorProfile.findFirst({
          where: { userId: actor.id, archivedAt: null },
          select: { id: true, status: true },
        });
        if (profile) {
          return {
            ...actor,
            curatorProfileId: profile.id,
            curatorStatus: profile.status,
          };
        }
      }
    }
    if (actor.role === UserRole.MENTOR && !actor.mentorProfileId) {
      if (this.prisma.mentorProfile?.findFirst) {
        const profile = await this.prisma.mentorProfile.findFirst({
          where: { userId: actor.id, archivedAt: null },
          select: { id: true, status: true },
        });
        if (profile) {
          return {
            ...actor,
            mentorProfileId: profile.id,
            mentorStatus: profile.status,
          };
        }
      }
    }
    return actor;
  }

  resolveEditableHostTarget(
    actor: AuthenticatedUser,
    params: {
      hostRole?: 'CURATOR' | 'MENTOR' | null;
      curatorId?: string | null;
      mentorId?: string | null;
    },
  ): { hostRole: AvailabilityHostRole; profileId: string } {
    if (actor.role === UserRole.CURATOR) {
      if (!actor.curatorProfileId) {
        throw new ForbiddenException('Curator profile is not linked.');
      }
      if (params.mentorId || params.hostRole === 'MENTOR') {
        throw new ForbiddenException(
          'Curators cannot view or modify a Mentor’s availability slots.',
        );
      }
      if (params.curatorId && params.curatorId !== actor.curatorProfileId) {
        throw new ForbiddenException(
          'Curators can only manage their own availability slots.',
        );
      }
      return {
        hostRole: AvailabilityHostRole.CURATOR,
        profileId: actor.curatorProfileId,
      };
    }

    if (actor.role === UserRole.MENTOR) {
      if (!actor.mentorProfileId) {
        throw new ForbiddenException('Mentor profile is not linked.');
      }
      if (params.curatorId || params.hostRole === 'CURATOR') {
        throw new ForbiddenException(
          'Mentors cannot view or modify a Curator’s availability slots.',
        );
      }
      if (params.mentorId && params.mentorId !== actor.mentorProfileId) {
        throw new ForbiddenException(
          'Mentors can only manage their own availability slots.',
        );
      }
      return {
        hostRole: AvailabilityHostRole.MENTOR,
        profileId: actor.mentorProfileId,
      };
    }

    if (actor.role === UserRole.ADMIN) {
      if (params.curatorId && params.mentorId) {
        throw new BadRequestException(
          'Provide either curatorId or mentorId, not both.',
        );
      }
      if (params.hostRole === 'CURATOR' && params.mentorId) {
        throw new BadRequestException(
          'hostRole CURATOR cannot be combined with mentorId.',
        );
      }
      if (params.hostRole === 'MENTOR' && params.curatorId) {
        throw new BadRequestException(
          'hostRole MENTOR cannot be combined with curatorId.',
        );
      }
      if (params.mentorId || params.hostRole === 'MENTOR') {
        if (!params.mentorId) {
          throw new BadRequestException(
            'mentorId is required to manage a Mentor’s availability slots.',
          );
        }
        return {
          hostRole: AvailabilityHostRole.MENTOR,
          profileId: params.mentorId,
        };
      }
      if (params.curatorId) {
        return {
          hostRole: AvailabilityHostRole.CURATOR,
          profileId: params.curatorId,
        };
      }
      throw new BadRequestException(
        'curatorId or mentorId is required for Admin availability operations.',
      );
    }

    throw new ForbiddenException(
      'You do not have permission to manage availability slots.',
    );
  }

  async loadHostProfile(
    tx: Prisma.TransactionClient | PrismaService,
    hostRole: AvailabilityHostRole,
    profileId: string,
    requireActive = false,
  ): Promise<HostProfileSummary | null> {
    if (hostRole === AvailabilityHostRole.CURATOR) {
      const curator = await tx.curatorProfile.findFirst({
        where: {
          id: profileId,
          archivedAt: null,
          ...(requireActive
            ? {
                status: {
                  notIn: [CuratorStatus.INACTIVE, CuratorStatus.PENDING],
                },
              }
            : {}),
        },
        include: { user: { select: SAFE_USER_SELECT } },
      });
      if (!curator) return null;
      const userIsActive = curator.user.isActive !== false;
      const isActive =
        !curator.archivedAt &&
        userIsActive &&
        curator.status !== CuratorStatus.INACTIVE &&
        curator.status !== CuratorStatus.PENDING;
      if (requireActive && !isActive) return null;
      return {
        hostRole: AvailabilityHostRole.CURATOR,
        id: curator.id,
        userId: curator.userId,
        fullName: curator.user.fullName,
        email: curator.user.email ?? '',
        timezone: normalizeTimezone(curator.user.timezone, 'UTC'),
        status: curator.status,
        isActive,
      };
    }

    const mentor = await tx.mentorProfile.findFirst({
      where: {
        id: profileId,
        archivedAt: null,
        ...(requireActive
          ? {
              status: {
                notIn: [MentorStatus.INACTIVE, MentorStatus.PENDING],
              },
            }
          : {}),
      },
      include: { user: { select: SAFE_USER_SELECT } },
    });
    if (!mentor) return null;
    const userIsActive = mentor.user.isActive !== false;
    const isActive =
      !mentor.archivedAt &&
      userIsActive &&
      mentor.status !== MentorStatus.INACTIVE &&
      mentor.status !== MentorStatus.PENDING;
    if (requireActive && !isActive) return null;
    return {
      hostRole: AvailabilityHostRole.MENTOR,
      id: mentor.id,
      userId: mentor.userId,
      fullName: mentor.user.fullName,
      email: mentor.user.email ?? '',
      timezone: normalizeTimezone(mentor.user.timezone, 'UTC'),
      status: mentor.status,
      isActive,
    };
  }

  /**
   * Delegates to OwnershipService — one authoritative source of truth
   * shared across Student Profile, Meetings Availability, and Booking.
   */
  async findAssignedCuratorForStudent(
    studentId: string,
  ): Promise<{ curatorId: string } | null> {
    const resolved =
      await this.ownership.resolveAssignedCuratorForStudent(studentId);
    return resolved ? { curatorId: resolved.curatorId } : null;
  }

  /**
   * Delegates to OwnershipService — one authoritative source of truth
   * shared across Student Profile, Meetings Availability, and Booking.
   */
  async findAssignedMentorForStudent(
    studentId: string,
  ): Promise<{ mentorId: string } | null> {
    return this.ownership.resolveAssignedMentorForStudent(studentId);
  }

  // =========================================================================
  // EFFECTIVE STATUS & SERIALIZATION
  // =========================================================================

  computeEffectiveStatus(
    slot: { status: AvailabilitySlotStatus; startAt: Date; endAt: Date },
    now = new Date(),
  ): AvailabilitySlotStatus {
    if (
      slot.status === AvailabilitySlotStatus.AVAILABLE &&
      slot.startAt.getTime() <= now.getTime()
    ) {
      return AvailabilitySlotStatus.EXPIRED;
    }
    return slot.status;
  }

  private async markExpiredSlots(
    tx: Prisma.TransactionClient | PrismaService,
    ownerWhere?: { ownerRole?: AvailabilityHostRole; ownerId?: string },
    now = new Date(),
  ): Promise<void> {
    if (!tx.availabilitySlot?.updateMany) return;
    await tx.availabilitySlot.updateMany({
      where: {
        ...(ownerWhere?.ownerRole ? { ownerRole: ownerWhere.ownerRole } : {}),
        ...(ownerWhere?.ownerId ? { ownerId: ownerWhere.ownerId } : {}),
        status: AvailabilitySlotStatus.AVAILABLE,
        startAt: { lte: now },
      },
      data: {
        status: AvailabilitySlotStatus.EXPIRED,
      },
    });
  }

  serializeSlot(
    raw: any,
    viewerTimezone: string,
    hostOverride?: { fullName?: string; timezone?: string },
    now = new Date(),
  ): SerializedManualSlot {
    const hostTz = normalizeTimezone(
      raw.timezone ||
        hostOverride?.timezone ||
        raw.curator?.user?.timezone ||
        raw.mentor?.user?.timezone,
      'UTC',
    );
    const safeViewerTz = normalizeTimezone(viewerTimezone, hostTz);
    const effectiveStatus = this.computeEffectiveStatus(raw, now);

    const viewerFmt = formatUtcSlotInTimezone(raw.startAt, raw.endAt, safeViewerTz);
    const hostFmt = formatUtcSlotInTimezone(raw.startAt, raw.endAt, hostTz);
    const hostName =
      hostOverride?.fullName ||
      raw.curator?.user?.fullName ||
      raw.mentor?.user?.fullName ||
      '';

    return {
      id: raw.id,
      ownerId: raw.ownerId,
      ownerRole: raw.ownerRole,
      hostRole: raw.ownerRole,
      hostId: raw.ownerId,
      hostName,
      date: viewerFmt.date,
      endDate: viewerFmt.endDate,
      startTime: viewerFmt.startTime,
      endTime: viewerFmt.endTime,
      timezone: viewerFmt.timezone,
      hostDate: raw.date || hostFmt.date,
      hostStartTime: hostFmt.startTime,
      hostEndTime: hostFmt.endTime,
      hostTimezone: hostFmt.timezone,
      startAt: raw.startAt.toISOString(),
      endAt: raw.endAt.toISOString(),
      durationMinutes: raw.durationMinutes,
      description: raw.description ?? null,
      status: effectiveStatus,
      available: effectiveStatus === AvailabilitySlotStatus.AVAILABLE,
      meetingId: raw.meetingId ?? null,
      meeting: raw.meeting
        ? {
            id: raw.meeting.id,
            title: raw.meeting.title,
            status: raw.meeting.status,
            scheduledStartAt: raw.meeting.scheduledStartAt.toISOString(),
            scheduledEndAt: raw.meeting.scheduledEndAt.toISOString(),
            durationMinutes: raw.meeting.durationMinutes,
            studentId: raw.meeting.studentId,
            studentName: raw.meeting.student?.user?.fullName || 'Student',
            studentEmail: raw.meeting.student?.user?.email || '',
          }
        : null,
      createdAt: raw.createdAt ? raw.createdAt.toISOString() : new Date().toISOString(),
      updatedAt: raw.updatedAt ? raw.updatedAt.toISOString() : new Date().toISOString(),
    };
  }

  private resolveSlotTimestamps(
    input: {
      date?: string;
      startTime?: string;
      endTime?: string;
      startAt?: string;
      endAt?: string;
      durationMinutes?: number;
      timezone?: string;
    },
    defaultTimezone: string,
    fallback?: {
      date: string;
      startAt: Date;
      endAt: Date;
      durationMinutes: number;
      timezone: string;
    },
  ): {
    startAt: Date;
    endAt: Date;
    date: string;
    durationMinutes: number;
    timezone: string;
  } {
    const rawTz = input.timezone ?? fallback?.timezone ?? defaultTimezone;
    if (input.timezone && !isValidIanaTimezone(input.timezone)) {
      throw new BadRequestException(`Invalid IANA timezone "${input.timezone}".`);
    }
    const timezone = normalizeTimezone(rawTz, 'UTC');

    let startAt: Date;
    let endAt: Date;
    let dateKey: string;

    if (input.startAt) {
      startAt = new Date(input.startAt);
      if (Number.isNaN(startAt.getTime())) {
        throw new BadRequestException('Invalid startAt timestamp.');
      }
      if (input.endAt) {
        endAt = new Date(input.endAt);
        if (Number.isNaN(endAt.getTime())) {
          throw new BadRequestException('Invalid endAt timestamp.');
        }
      } else if (input.durationMinutes) {
        endAt = new Date(startAt.getTime() + input.durationMinutes * 60_000);
      } else if (fallback) {
        endAt = new Date(
          startAt.getTime() + (fallback.endAt.getTime() - fallback.startAt.getTime()),
        );
      } else {
        throw new BadRequestException(
          'Either endAt or durationMinutes must be provided with startAt.',
        );
      }
      dateKey = input.date || getZonedDateParts(startAt, timezone).dateKey;
    } else if (input.date || input.startTime || input.endTime) {
      const effectiveDate = input.date || fallback?.date;
      if (!effectiveDate || !isValidDateKey(effectiveDate)) {
        throw new BadRequestException('A valid date (YYYY-MM-DD) is required.');
      }
      const fallbackStartParts = fallback
        ? getZonedDateParts(fallback.startAt, timezone)
        : null;
      const fallbackEndParts = fallback
        ? getZonedDateParts(fallback.endAt, timezone)
        : null;

      const startMin = input.startTime
        ? parseTimeToMinutes(input.startTime)
        : fallbackStartParts?.minuteOfDay;
      if (startMin === undefined) {
        throw new BadRequestException('startTime (HH:mm) is required.');
      }

      const resolvedStart = zonedDateTimeToUtc(effectiveDate, startMin, timezone, {
        strict: true,
      });
      if (!resolvedStart) {
        throw new BadRequestException(
          `The selected start time does not exist on ${effectiveDate} in ${timezone} (DST transition).`,
        );
      }
      startAt = resolvedStart;

      if (input.endTime) {
        const endMin = parseTimeToMinutes(input.endTime);
        if (endMin <= startMin) {
          throw new BadRequestException(
            'End time must be later than start time.',
          );
        }
        const resolvedEnd = zonedDateTimeToUtc(effectiveDate, endMin, timezone, {
          strict: true,
        });
        if (!resolvedEnd) {
          throw new BadRequestException(
            `The selected end time does not exist on ${effectiveDate} in ${timezone} (DST transition).`,
          );
        }
        endAt = resolvedEnd;
      } else if (input.durationMinutes) {
        endAt = new Date(startAt.getTime() + input.durationMinutes * 60_000);
      } else if (fallbackEndParts) {
        const endMin = fallbackEndParts.minuteOfDay;
        if (endMin <= startMin) {
          throw new BadRequestException(
            'End time must be later than start time.',
          );
        }
        const resolvedEnd = zonedDateTimeToUtc(effectiveDate, endMin, timezone, {
          strict: true,
        });
        if (!resolvedEnd) {
          throw new BadRequestException(
            `The selected end time does not exist on ${effectiveDate} in ${timezone}.`,
          );
        }
        endAt = resolvedEnd;
      } else {
        throw new BadRequestException(
          'Either endTime or durationMinutes is required.',
        );
      }
      dateKey = effectiveDate;
    } else if (fallback) {
      startAt = fallback.startAt;
      endAt = fallback.endAt;
      dateKey = fallback.date;
    } else {
      throw new BadRequestException(
        'Provide date + startTime + endTime (or startAt + endAt) to create a slot.',
      );
    }

    if (endAt.getTime() <= startAt.getTime()) {
      throw new BadRequestException('Start time must be earlier than end time.');
    }

    const spanMinutes = Math.round((endAt.getTime() - startAt.getTime()) / 60_000);
    if (spanMinutes < MIN_SLOT_MINUTES) {
      throw new BadRequestException(
        `Slot duration must be at least ${MIN_SLOT_MINUTES} minutes.`,
      );
    }
    if (spanMinutes > MAX_SLOT_MINUTES) {
      throw new BadRequestException(
        `A single manual slot cannot exceed ${MAX_SLOT_MINUTES / 60} hours.`,
      );
    }

    const durationMinutes = input.durationMinutes ?? spanMinutes;
    if (durationMinutes < MIN_SLOT_MINUTES || durationMinutes > spanMinutes) {
      throw new BadRequestException(
        `Meeting duration (${durationMinutes} min) must be between ${MIN_SLOT_MINUTES} and ${spanMinutes} minutes.`,
      );
    }

    return { startAt, endAt, date: dateKey, durationMinutes, timezone };
  }

  // =========================================================================
  // MANUAL SLOT CRUD (CREATE, EDIT, DELETE, LIST)
  // =========================================================================

  async createSlot(actor: AuthenticatedUser, dto: CreateManualSlotDto) {
    const hydratedActor = await this.hydrateActorHostProfileId(actor);
    const target = this.resolveEditableHostTarget(hydratedActor, {
      hostRole: dto.hostRole,
      curatorId: dto.curatorId,
      mentorId: dto.mentorId,
    });

    const isMentor = target.hostRole === AvailabilityHostRole.MENTOR;
    const now = new Date();

    const created = await this.prisma.$transaction(async (tx) => {
      if (isMentor) {
        await tx.$executeRaw`SELECT id FROM mentor_profiles WHERE id = ${target.profileId}::uuid FOR UPDATE`;
      } else {
        await tx.$executeRaw`SELECT id FROM curator_profiles WHERE id = ${target.profileId}::uuid FOR UPDATE`;
      }

      const host = await this.loadHostProfile(
        tx,
        target.hostRole,
        target.profileId,
        actor.role !== UserRole.ADMIN,
      );
      if (!host) {
        throw new NotFoundException(
          `${isMentor ? 'Mentor' : 'Curator'} "${target.profileId}" not found or inactive.`,
        );
      }

      const resolved = this.resolveSlotTimestamps(dto, host.timezone);
      if (resolved.startAt.getTime() <= now.getTime()) {
        throw new BadRequestException(
          'Cannot create an availability slot in the past.',
        );
      }

      // Check overlapping active slots (AVAILABLE or BOOKED) for the same owner
      const overlappingSlot = await tx.availabilitySlot.findFirst({
        where: {
          ownerRole: target.hostRole,
          ownerId: target.profileId,
          status: {
            in: [AvailabilitySlotStatus.AVAILABLE, AvailabilitySlotStatus.BOOKED],
          },
          startAt: { lt: resolved.endAt },
          endAt: { gt: resolved.startAt },
        },
        select: { id: true, startAt: true, endAt: true, status: true },
      });

      if (overlappingSlot) {
        throw new ConflictException(
          'This time overlaps with an existing availability slot on your schedule.',
        );
      }

      // Also prevent publishing an "Available" slot on top of an existing active meeting
      const overlappingMeeting = await tx.meeting.findFirst({
        where: {
          archivedAt: null,
          status: { in: [MeetingStatus.SCHEDULED, MeetingStatus.RESCHEDULED] },
          ...(isMentor
            ? { mentorId: target.profileId }
            : { curatorId: target.profileId }),
          AND: [
            { scheduledStartAt: { lt: resolved.endAt } },
            { scheduledEndAt: { gt: resolved.startAt } },
          ],
        },
        select: { id: true, title: true },
      });

      if (overlappingMeeting) {
        throw new ConflictException(
          `This time overlaps with an already scheduled meeting ("${overlappingMeeting.title}").`,
        );
      }

      const row = await tx.availabilitySlot.create({
        data: {
          ownerId: target.profileId,
          ownerRole: target.hostRole,
          curatorId: isMentor ? null : target.profileId,
          mentorId: isMentor ? target.profileId : null,
          date: resolved.date,
          startAt: resolved.startAt,
          endAt: resolved.endAt,
          durationMinutes: resolved.durationMinutes,
          timezone: resolved.timezone,
          description: dto.description?.trim() || null,
          status: AvailabilitySlotStatus.AVAILABLE,
          createdById: actor.id,
        },
        include: SLOT_WITH_RELATIONS,
      });

      if (tx.activityLog?.create) {
        await tx.activityLog.create({
          data: {
            actorUserId: actor.id,
            curatorId: isMentor ? null : target.profileId,
            mentorId: isMentor ? target.profileId : null,
            category: 'meeting',
            actionType: 'AVAILABILITY_SLOT_CREATED',
            actionDescription: `${actor.fullName} published manual ${isMentor ? 'mentor' : 'curator'} slot on ${resolved.date} (${resolved.startAt.toISOString()})`,
            entityType: 'availability_slot',
            entityId: row.id,
          },
        });
      }

      return { row, host };
    });

    return this.serializeSlot(
      created.row,
      dto.timezone || created.host.timezone,
      created.host,
      now,
    );
  }

  async updateSlot(
    actor: AuthenticatedUser,
    slotId: string,
    dto: UpdateManualSlotDto,
  ) {
    const existing = await this.prisma.availabilitySlot.findUnique({
      where: { id: slotId },
      include: SLOT_WITH_RELATIONS,
    });
    if (!existing) {
      throw new NotFoundException(`Availability slot "${slotId}" not found.`);
    }

    // Strict role-aware ownership guard
    const hydratedActor = await this.hydrateActorHostProfileId(actor);
    this.resolveEditableHostTarget(hydratedActor, {
      hostRole: existing.ownerRole,
      curatorId: existing.curatorId,
      mentorId: existing.mentorId,
    });

    const now = new Date();
    const isMentor = existing.ownerRole === AvailabilityHostRole.MENTOR;

    const updated = await this.prisma.$transaction(async (tx) => {
      if (isMentor) {
        await tx.$executeRaw`SELECT id FROM mentor_profiles WHERE id = ${existing.ownerId}::uuid FOR UPDATE`;
      } else {
        await tx.$executeRaw`SELECT id FROM curator_profiles WHERE id = ${existing.ownerId}::uuid FOR UPDATE`;
      }

      const fresh = tx.availabilitySlot?.findUnique
        ? await tx.availabilitySlot.findUnique({
            where: { id: existing.id },
            include: SLOT_WITH_RELATIONS,
          })
        : existing;
      if (!fresh) {
        throw new NotFoundException(`Availability slot "${slotId}" not found.`);
      }

      const isBooked =
        fresh.status === AvailabilitySlotStatus.BOOKED ||
        Boolean(fresh.meetingId) ||
        (fresh.meeting &&
          (fresh.meeting.status === MeetingStatus.SCHEDULED ||
            fresh.meeting.status === MeetingStatus.RESCHEDULED));

      if (isBooked) {
        const serialized = this.serializeSlot(fresh, fresh.timezone, undefined, now);
        throw new ConflictException({
          code: 'SLOT_BOOKED',
          message:
            'This slot is already booked. To change or remove it, please reschedule or cancel the associated meeting.',
          slot: serialized,
          meeting: serialized.meeting,
        });
      }

      const resolved = this.resolveSlotTimestamps(dto, fresh.timezone, {
        date: fresh.date,
        startAt: fresh.startAt,
        endAt: fresh.endAt,
        durationMinutes: fresh.durationMinutes,
        timezone: fresh.timezone,
      });

      const nextStatus = dto.status ?? AvailabilitySlotStatus.AVAILABLE;
      if (
        nextStatus !== AvailabilitySlotStatus.AVAILABLE &&
        nextStatus !== AvailabilitySlotStatus.CANCELLED
      ) {
        throw new BadRequestException(
          'Slot status can only be set to AVAILABLE or CANCELLED manually.',
        );
      }

      if (
        nextStatus === AvailabilitySlotStatus.AVAILABLE &&
        resolved.startAt.getTime() <= now.getTime()
      ) {
        throw new BadRequestException(
          'An available slot must be scheduled in the future.',
        );
      }

      if (nextStatus === AvailabilitySlotStatus.AVAILABLE) {
        const overlappingSlot = await tx.availabilitySlot.findFirst({
          where: {
            id: { not: existing.id },
            ownerRole: existing.ownerRole,
            ownerId: existing.ownerId,
            status: {
              in: [
                AvailabilitySlotStatus.AVAILABLE,
                AvailabilitySlotStatus.BOOKED,
              ],
            },
            startAt: { lt: resolved.endAt },
            endAt: { gt: resolved.startAt },
          },
          select: { id: true },
        });
        if (overlappingSlot) {
          throw new ConflictException(
            'Updated time overlaps with another existing availability slot.',
          );
        }

        const overlappingMeeting = await tx.meeting.findFirst({
          where: {
            archivedAt: null,
            status: { in: [MeetingStatus.SCHEDULED, MeetingStatus.RESCHEDULED] },
            ...(isMentor
              ? { mentorId: existing.ownerId }
              : { curatorId: existing.ownerId }),
            AND: [
              { scheduledStartAt: { lt: resolved.endAt } },
              { scheduledEndAt: { gt: resolved.startAt } },
            ],
          },
          select: { id: true, title: true },
        });
        if (overlappingMeeting) {
          throw new ConflictException(
            `Updated time overlaps with an existing scheduled meeting ("${overlappingMeeting.title}").`,
          );
        }
      }

      const row = await tx.availabilitySlot.update({
        where: { id: existing.id },
        data: {
          date: resolved.date,
          startAt: resolved.startAt,
          endAt: resolved.endAt,
          durationMinutes: resolved.durationMinutes,
          timezone: resolved.timezone,
          ...(dto.description !== undefined
            ? { description: dto.description.trim() || null }
            : {}),
          status: nextStatus,
        },
        include: SLOT_WITH_RELATIONS,
      });

      if (tx.activityLog?.create) {
        await tx.activityLog.create({
          data: {
            actorUserId: actor.id,
            curatorId: existing.curatorId,
            mentorId: existing.mentorId,
            category: 'meeting',
            actionType: 'AVAILABILITY_SLOT_UPDATED',
            actionDescription: `${actor.fullName} updated manual slot ${existing.id} (${resolved.date}, status: ${nextStatus})`,
            entityType: 'availability_slot',
            entityId: existing.id,
          },
        });
      }

      return row;
    });

    return this.serializeSlot(updated, dto.timezone || updated.timezone, undefined, now);
  }

  async deleteSlot(actor: AuthenticatedUser, slotId: string) {
    const existing = await this.prisma.availabilitySlot.findUnique({
      where: { id: slotId },
      include: SLOT_WITH_RELATIONS,
    });
    if (!existing) {
      throw new NotFoundException(`Availability slot "${slotId}" not found.`);
    }

    // Strict role-aware ownership guard
    const hydratedActor = await this.hydrateActorHostProfileId(actor);
    this.resolveEditableHostTarget(hydratedActor, {
      hostRole: existing.ownerRole,
      curatorId: existing.curatorId,
      mentorId: existing.mentorId,
    });

    const now = new Date();
    const isMentor = existing.ownerRole === AvailabilityHostRole.MENTOR;

    await this.prisma.$transaction(async (tx) => {
      if (isMentor) {
        await tx.$executeRaw`SELECT id FROM mentor_profiles WHERE id = ${existing.ownerId}::uuid FOR UPDATE`;
      } else {
        await tx.$executeRaw`SELECT id FROM curator_profiles WHERE id = ${existing.ownerId}::uuid FOR UPDATE`;
      }

      const fresh = tx.availabilitySlot?.findUnique
        ? await tx.availabilitySlot.findUnique({
            where: { id: existing.id },
            include: SLOT_WITH_RELATIONS,
          })
        : existing;
      if (!fresh) {
        throw new NotFoundException(`Availability slot "${slotId}" not found.`);
      }

      const isBooked =
        fresh.status === AvailabilitySlotStatus.BOOKED ||
        Boolean(fresh.meetingId) ||
        (fresh.meeting &&
          (fresh.meeting.status === MeetingStatus.SCHEDULED ||
            fresh.meeting.status === MeetingStatus.RESCHEDULED));

      if (isBooked) {
        const serialized = this.serializeSlot(fresh, fresh.timezone, undefined, now);
        throw new ConflictException({
          code: 'SLOT_BOOKED',
          message:
            'Booked slots cannot be deleted directly. Please reschedule or cancel the associated meeting first.',
          slot: serialized,
          meeting: serialized.meeting,
        });
      }

      await tx.availabilitySlot.delete({ where: { id: fresh.id } });

      if (tx.activityLog?.create) {
        await tx.activityLog.create({
          data: {
            actorUserId: actor.id,
            curatorId: fresh.curatorId,
            mentorId: fresh.mentorId,
            category: 'meeting',
            actionType: 'AVAILABILITY_SLOT_DELETED',
            actionDescription: `${actor.fullName} deleted unbooked slot on ${fresh.date}`,
            entityType: 'availability_slot',
            entityId: fresh.id,
          },
        });
      }
    });

    return { deletedId: existing.id };
  }

  async listManagedSlots(
    actor: AuthenticatedUser,
    query: ListManagedSlotsQueryDto,
  ) {
    const hydratedActor = await this.hydrateActorHostProfileId(actor);
    const target = this.resolveEditableHostTarget(hydratedActor, {
      hostRole: query.hostRole,
      curatorId: query.curatorId,
      mentorId: query.mentorId,
    });

    const now = new Date();
    await this.markExpiredSlots(
      this.prisma,
      { ownerRole: target.hostRole, ownerId: target.profileId },
      now,
    );

    const host = await this.loadHostProfile(
      this.prisma,
      target.hostRole,
      target.profileId,
      false,
    );
    if (!host) {
      throw new NotFoundException(
        `${target.hostRole === AvailabilityHostRole.MENTOR ? 'Mentor' : 'Curator'} "${target.profileId}" not found.`,
      );
    }

    const viewerTimezone = normalizeTimezone(
      query.timezone || actor.timezone || host.timezone,
      host.timezone,
    );

    const rawSlots = await this.prisma.availabilitySlot.findMany({
      where: {
        ownerRole: target.hostRole,
        ownerId: target.profileId,
      },
      include: SLOT_WITH_RELATIONS,
      orderBy: [{ startAt: 'asc' }],
    });

    const allSerialized = rawSlots.map((s) =>
      this.serializeSlot(s, viewerTimezone, host, now),
    );

    const counts = {
      total: allSerialized.length,
      available: allSerialized.filter(
        (s) => s.status === AvailabilitySlotStatus.AVAILABLE,
      ).length,
      booked: allSerialized.filter(
        (s) => s.status === AvailabilitySlotStatus.BOOKED,
      ).length,
      cancelled: allSerialized.filter(
        (s) => s.status === AvailabilitySlotStatus.CANCELLED,
      ).length,
      expired: allSerialized.filter(
        (s) => s.status === AvailabilitySlotStatus.EXPIRED,
      ).length,
    };

    const statusFilter = query.status && query.status !== 'ALL' ? query.status : null;
    const includePast = Boolean(query.includePast) || statusFilter === 'EXPIRED' || statusFilter === 'CANCELLED';

    const filtered = allSerialized.filter((s) => {
      if (statusFilter && s.status !== statusFilter) return false;
      if (query.date && s.date !== query.date && s.hostDate !== query.date) {
        return false;
      }
      if (query.fromDate && s.date < query.fromDate) return false;
      if (query.toDate && s.date > query.toDate) return false;
      if (
        !includePast &&
        !query.date &&
        new Date(s.endAt).getTime() < now.getTime() &&
        s.status === AvailabilitySlotStatus.EXPIRED
      ) {
        return false;
      }
      return true;
    });

    return {
      host,
      viewerTimezone,
      counts,
      slots: filtered,
    };
  }

  // =========================================================================
  // STUDENT & BOOKING AVAILABLE SLOTS (EXPLICITLY PUBLISHED SLOTS ONLY!)
  // =========================================================================

  private async loadPublishedSlotsForHost(
    hostRole: AvailabilityHostRole,
    profileId: string,
    options: {
      viewerTimezone: string;
      date?: string;
      fromDate?: string;
      toDate?: string;
      studentId?: string | null;
      excludeMeetingId?: string | null;
      privacySafe?: boolean;
      now: Date;
    },
  ) {
    const host = await this.loadHostProfile(this.prisma, hostRole, profileId, false);
    if (!host) {
      return {
        host: null,
        viewerTimezone: options.viewerTimezone,
        availableCount: 0,
        bookedCount: 0,
        totalCount: 0,
        dates: [],
        slots: [] as SerializedManualSlot[],
        emptyReason: 'UNASSIGNED' as SlotsEmptyReason,
      };
    }

    if (!host.isActive) {
      return {
        host,
        viewerTimezone: options.viewerTimezone,
        availableCount: 0,
        bookedCount: 0,
        totalCount: 0,
        dates: [],
        slots: [] as SerializedManualSlot[],
        emptyReason: 'HOST_INACTIVE' as SlotsEmptyReason,
      };
    }

    await this.markExpiredSlots(
      this.prisma,
      { ownerRole: hostRole, ownerId: profileId },
      options.now,
    );

    const isMentor = hostRole === AvailabilityHostRole.MENTOR;
    const [allFutureHostSlots, hostMeetings, studentMeetings] = await Promise.all([
      this.prisma.availabilitySlot.findMany({
        where: {
          ownerRole: hostRole,
          ownerId: profileId,
          startAt: { gt: options.now },
          status: {
            in: [AvailabilitySlotStatus.AVAILABLE, AvailabilitySlotStatus.BOOKED],
          },
        },
        include: SLOT_WITH_RELATIONS,
        orderBy: [{ startAt: 'asc' }],
      }),
      this.prisma.meeting.findMany({
        where: {
          ...(isMentor ? { mentorId: profileId } : { curatorId: profileId }),
          archivedAt: null,
          status: { in: [MeetingStatus.SCHEDULED, MeetingStatus.RESCHEDULED] },
          ...(options.excludeMeetingId
            ? { id: { not: options.excludeMeetingId } }
            : {}),
          scheduledEndAt: { gt: options.now },
        },
        select: { scheduledStartAt: true, scheduledEndAt: true },
      }),
      options.studentId
        ? this.prisma.meeting.findMany({
            where: {
              studentId: options.studentId,
              archivedAt: null,
              status: { in: [MeetingStatus.SCHEDULED, MeetingStatus.RESCHEDULED] },
              ...(options.excludeMeetingId
                ? { id: { not: options.excludeMeetingId } }
                : {}),
              scheduledEndAt: { gt: options.now },
            },
            select: { scheduledStartAt: true, scheduledEndAt: true },
          })
        : Promise.resolve([]),
    ]);

    const visibleSlots: SerializedManualSlot[] = [];

    for (const raw of allFutureHostSlots) {
      const serialized = this.serializeSlot(
        raw,
        options.viewerTimezone,
        host,
        options.now,
      );

      // Date range filtering in viewer timezone
      if (options.date && serialized.date !== options.date) continue;
      if (options.fromDate && serialized.date < options.fromDate) continue;
      if (options.toDate && serialized.date > options.toDate) continue;

      if (
        serialized.status !== AvailabilitySlotStatus.AVAILABLE &&
        serialized.status !== AvailabilitySlotStatus.BOOKED
      ) {
        continue;
      }

      const isOwnBooking = Boolean(
        options.studentId &&
          raw.meeting &&
          raw.meeting.studentId === options.studentId,
      );

      // Privacy-safe sanitization for student view: NEVER leak other students' meeting details/notes/names
      const baseSlot: SerializedManualSlot = options.privacySafe
        ? {
            ...serialized,
            meeting: null,
            meetingId: isOwnBooking ? serialized.meetingId : null,
            bookedByMe: isOwnBooking,
          }
        : {
            ...serialized,
            bookedByMe: isOwnBooking,
          };

      if (baseSlot.status === AvailabilitySlotStatus.BOOKED) {
        visibleSlots.push({
          ...baseSlot,
          status: AvailabilitySlotStatus.BOOKED,
          available: false,
        });
        continue;
      }

      const sStart = raw.startAt.getTime();
      const sEnd = raw.endAt.getTime();
      const hostBusy = hostMeetings.some(
        (m) => m.scheduledStartAt.getTime() < sEnd && m.scheduledEndAt.getTime() > sStart,
      );
      if (hostBusy) {
        visibleSlots.push({
          ...baseSlot,
          status: AvailabilitySlotStatus.BOOKED,
          available: false,
        });
        continue;
      }

      const studentBusy = studentMeetings.some(
        (m) => m.scheduledStartAt.getTime() < sEnd && m.scheduledEndAt.getTime() > sStart,
      );
      if (studentBusy) {
        visibleSlots.push({
          ...baseSlot,
          available: false,
          conflictWithOwnMeeting: true,
        });
        continue;
      }

      visibleSlots.push({
        ...baseSlot,
        status: AvailabilitySlotStatus.AVAILABLE,
        available: true,
      });
    }

    // Group distinct dates with available & booked counts
    const dateMap = new Map<string, { availableCount: number; bookedCount: number }>();
    let availableCount = 0;
    let bookedCount = 0;

    for (const s of visibleSlots) {
      const entry = dateMap.get(s.date) ?? { availableCount: 0, bookedCount: 0 };
      if (s.available) {
        entry.availableCount += 1;
        availableCount += 1;
      } else {
        entry.bookedCount += 1;
        bookedCount += 1;
      }
      dateMap.set(s.date, entry);
    }

    const dates = Array.from(dateMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, counts]) => ({
        date,
        availableCount: counts.availableCount,
        bookedCount: counts.bookedCount,
        totalCount: counts.availableCount + counts.bookedCount,
        status:
          counts.availableCount > 0
            ? ('AVAILABLE' as const)
            : ('ALL_BOOKED' as const),
      }));

    let emptyReason: SlotsEmptyReason = null;
    if (visibleSlots.length === 0) {
      emptyReason =
        allFutureHostSlots.length === 0
          ? 'NO_SLOTS_PUBLISHED'
          : 'NO_AVAILABLE_SLOTS';
    } else if (availableCount === 0) {
      emptyReason = 'ALL_SLOTS_BOOKED';
    }

    return {
      host,
      viewerTimezone: options.viewerTimezone,
      availableCount,
      bookedCount,
      totalCount: visibleSlots.length,
      dates,
      slots: visibleSlots,
      emptyReason,
    };
  }

  async getAvailableSlots(
    actor: AuthenticatedUser,
    query: GetAvailableSlotsQueryDto,
  ) {
    const now = new Date();
    const viewerTimezone = normalizeTimezone(
      query.timezone || actor.timezone,
      'UTC',
    );

    if (query.date && !isValidDateKey(query.date)) {
      throw new BadRequestException('Invalid date format. Expected YYYY-MM-DD.');
    }
    if (query.fromDate && !isValidDateKey(query.fromDate)) {
      throw new BadRequestException('Invalid fromDate format.');
    }
    if (query.toDate && !isValidDateKey(query.toDate)) {
      throw new BadRequestException('Invalid toDate format.');
    }
    if (query.fromDate && query.toDate && query.toDate < query.fromDate) {
      throw new BadRequestException('toDate cannot be earlier than fromDate.');
    }

    if (actor.role === UserRole.STUDENT) {
      const [studentProfile] =
        !actor.studentProfileId && this.prisma.studentProfile?.findFirst
          ? [
              await this.prisma.studentProfile.findFirst({
                where: { userId: actor.id, archivedAt: null },
                select: { id: true },
              }),
            ]
          : [null];
      const studentProfileId = actor.studentProfileId || studentProfile?.id || null;
      if (!studentProfileId) {
        throw new ForbiddenException('Student profile is not linked.');
      }

      const [assignedPrimary, assignedMentor] = await Promise.all([
        this.findAssignedCuratorForStudent(studentProfileId),
        this.findAssignedMentorForStudent(studentProfileId),
      ]);

      if (
        query.curatorId &&
        (!assignedPrimary || query.curatorId !== assignedPrimary.curatorId)
      ) {
        throw new ForbiddenException(
          'Students can only view available slots of their assigned Curator.',
        );
      }
      if (
        query.mentorId &&
        (!assignedMentor || query.mentorId !== assignedMentor.mentorId)
      ) {
        throw new ForbiddenException(
          'Students can only view available slots of their assigned Mentor.',
        );
      }

      const unassignedResponse = {
        host: null,
        viewerTimezone,
        availableCount: 0,
        bookedCount: 0,
        totalCount: 0,
        dates: [],
        slots: [] as SerializedManualSlot[],
        emptyReason: 'UNASSIGNED' as SlotsEmptyReason,
      };

      const wantCurator =
        !query.hostRole && !query.mentorId
          ? true
          : query.hostRole === 'CURATOR' || Boolean(query.curatorId);
      const wantMentor =
        !query.hostRole && !query.curatorId
          ? true
          : query.hostRole === 'MENTOR' || Boolean(query.mentorId);

      const [curatorSlots, mentorSlots] = await Promise.all([
        wantCurator
          ? assignedPrimary
            ? this.loadPublishedSlotsForHost(
                AvailabilityHostRole.CURATOR,
                assignedPrimary.curatorId,
                {
                  viewerTimezone,
                  date: query.date,
                  fromDate: query.fromDate,
                  toDate: query.toDate,
                  studentId: studentProfileId,
                  excludeMeetingId: query.excludeMeetingId,
                  privacySafe: true,
                  now,
                },
              )
            : Promise.resolve(unassignedResponse)
          : Promise.resolve(null),
        wantMentor
          ? assignedMentor
            ? this.loadPublishedSlotsForHost(
                AvailabilityHostRole.MENTOR,
                assignedMentor.mentorId,
                {
                  viewerTimezone,
                  date: query.date,
                  fromDate: query.fromDate,
                  toDate: query.toDate,
                  studentId: studentProfileId,
                  excludeMeetingId: query.excludeMeetingId,
                  privacySafe: true,
                  now,
                },
              )
            : Promise.resolve(unassignedResponse)
          : Promise.resolve(null),
      ]);

      const primary =
        query.hostRole === 'MENTOR' || query.mentorId
          ? mentorSlots
          : curatorSlots ?? mentorSlots;

      return {
        viewerTimezone,
        host: primary?.host ? { ...primary.host } : null,
        dates: primary?.dates ? primary.dates.map((d) => ({ ...d })) : [],
        slots: primary?.slots ? primary.slots.map((s) => ({ ...s })) : [],
        emptyReason: primary?.emptyReason ?? 'UNASSIGNED',
        curatorSlots,
        mentorSlots,
      };
    }

    // CURATOR, MENTOR, or ADMIN requesting published available slots for booking/rescheduling
    const hydratedActor = await this.hydrateActorHostProfileId(actor);
    const target = this.resolveEditableHostTarget(hydratedActor, {
      hostRole: query.hostRole,
      curatorId: query.curatorId,
      mentorId: query.mentorId,
    });

    return this.loadPublishedSlotsForHost(
      target.hostRole,
      target.profileId,
      {
        viewerTimezone,
        date: query.date,
        fromDate: query.fromDate,
        toDate: query.toDate,
        studentId: query.studentId ?? null,
        excludeMeetingId: query.excludeMeetingId ?? null,
        privacySafe: false,
        now,
      },
    );
  }

  async getAvailability(
    actor: AuthenticatedUser,
    query: GetAvailabilityQueryDto,
  ) {
    const slotsRes: any = await this.getAvailableSlots(actor, {
      curatorId: query.curatorId,
      mentorId: query.mentorId,
      hostRole: query.hostRole,
      date: query.date,
    });

    if (actor.role === UserRole.STUDENT) {
      return {
        activeHostRole:
          query.hostRole ||
          (slotsRes.curatorSlots?.host
            ? 'CURATOR'
            : slotsRes.mentorSlots?.host
              ? 'MENTOR'
              : null),
        curator: slotsRes.curatorSlots?.host
          ? { ...slotsRes.curatorSlots.host }
          : null,
        mentor: slotsRes.mentorSlots?.host
          ? { ...slotsRes.mentorSlots.host }
          : null,
        curatorSlots: slotsRes.curatorSlots?.slots
          ? slotsRes.curatorSlots.slots.map((s: SerializedManualSlot) => ({ ...s }))
          : [],
        mentorSlots: slotsRes.mentorSlots?.slots
          ? slotsRes.mentorSlots.slots.map((s: SerializedManualSlot) => ({ ...s }))
          : [],
        slots: slotsRes.slots
          ? slotsRes.slots.map((s: SerializedManualSlot) => ({ ...s }))
          : [],
      };
    }

    return {
      activeHostRole: slotsRes.host?.hostRole ?? null,
      host: slotsRes.host ? { ...slotsRes.host } : null,
      curator:
        slotsRes.host?.hostRole === AvailabilityHostRole.CURATOR
          ? { ...slotsRes.host }
          : null,
      mentor:
        slotsRes.host?.hostRole === AvailabilityHostRole.MENTOR
          ? { ...slotsRes.host }
          : null,
      slots: slotsRes.slots
        ? slotsRes.slots.map((s: SerializedManualSlot) => ({ ...s }))
        : [],
    };
  }

  // =========================================================================
  // TRANSACTIONAL BOOKING VALIDATION & SLOT STATE TRANSITIONS
  // =========================================================================

  /**
   * Validates that a booking targets an explicitly published, unbooked, non-expired
   * AvailabilitySlot belonging to the host and has zero host/student conflicts.
   * Must be called inside a row-locked Prisma transaction.
   */
  async validateAndResolveBookingSlotTx(
    tx: Prisma.TransactionClient,
    params: {
      hostRole: AvailabilityHostRole;
      hostId: string;
      studentId: string;
      slotId?: string;
      scheduledStartAt?: Date;
      durationMinutes?: number;
      excludeMeetingId?: string;
      now?: Date;
    },
  ): Promise<{
    slot: any;
    startAt: Date;
    endAt: Date;
    durationMinutes: number;
  }> {
    const now = params.now ?? new Date();
    const isMentor = params.hostRole === AvailabilityHostRole.MENTOR;
    const roleLabel = isMentor ? 'Mentor' : 'Curator';

    const host = await this.loadHostProfile(tx, params.hostRole, params.hostId, true);
    if (!host) {
      throw new NotFoundException(
        `Active ${roleLabel.toLowerCase()} "${params.hostId}" not found.`,
      );
    }

    let slot: any = null;
    if (params.slotId) {
      slot = await tx.availabilitySlot.findUnique({
        where: { id: params.slotId },
      });
      if (
        !slot ||
        slot.ownerRole !== params.hostRole ||
        slot.ownerId !== params.hostId
      ) {
        throw new BadRequestException(
          `Selected availability slot does not belong to this ${roleLabel.toLowerCase()} or does not exist.`,
        );
      }
    } else if (params.scheduledStartAt) {
      const reqStart = params.scheduledStartAt;
      const reqEnd = params.durationMinutes
        ? new Date(reqStart.getTime() + params.durationMinutes * 60_000)
        : undefined;
      slot = await tx.availabilitySlot.findFirst({
        where: {
          ownerRole: params.hostRole,
          ownerId: params.hostId,
          startAt: { lte: reqStart },
          endAt: { gte: reqEnd ?? reqStart },
          status: {
            in: [
              AvailabilitySlotStatus.AVAILABLE,
              AvailabilitySlotStatus.BOOKED,
              AvailabilitySlotStatus.EXPIRED,
              AvailabilitySlotStatus.CANCELLED,
            ],
          },
        },
        orderBy: [{ status: 'asc' }, { startAt: 'asc' }],
      });
      if (!slot) {
        throw new BadRequestException(
          `No published availability slot exists for this ${roleLabel.toLowerCase()} at the selected time.`,
        );
      }
    } else {
      throw new BadRequestException(
        'Either slotId or scheduledStartAt must be provided.',
      );
    }

    // Strict slot status checks
    if (slot.status === AvailabilitySlotStatus.BOOKED) {
      throw new ConflictException('This slot has already been booked.');
    }
    if (slot.status === AvailabilitySlotStatus.CANCELLED) {
      throw new BadRequestException(
        'This availability slot has been cancelled and cannot be booked.',
      );
    }
    if (
      slot.status === AvailabilitySlotStatus.EXPIRED ||
      slot.startAt.getTime() <= now.getTime()
    ) {
      throw new BadRequestException(
        'This availability slot has expired and cannot be booked.',
      );
    }

    const startAt = params.scheduledStartAt ?? slot.startAt;
    const durationMinutes = params.durationMinutes ?? slot.durationMinutes;
    const endAt = new Date(startAt.getTime() + durationMinutes * 60_000);

    if (
      startAt.getTime() < slot.startAt.getTime() ||
      endAt.getTime() > slot.endAt.getTime()
    ) {
      throw new BadRequestException(
        'Requested meeting time falls outside the published availability slot.',
      );
    }

    // Direct overlap check across active meetings for both host and student
    const directOverlap = await tx.meeting.findFirst({
      where: {
        archivedAt: null,
        status: { in: [MeetingStatus.SCHEDULED, MeetingStatus.RESCHEDULED] },
        ...(params.excludeMeetingId
          ? { id: { not: params.excludeMeetingId } }
          : {}),
        OR: [
          isMentor ? { mentorId: params.hostId } : { curatorId: params.hostId },
          { studentId: params.studentId },
        ],
        AND: [
          { scheduledStartAt: { lt: endAt } },
          { scheduledEndAt: { gt: startAt } },
        ],
      },
      select: { id: true, curatorId: true, mentorId: true, studentId: true },
    });

    if (directOverlap) {
      const isHostOverlap = isMentor
        ? directOverlap.mentorId === params.hostId
        : directOverlap.curatorId === params.hostId;
      if (isHostOverlap) {
        throw new ConflictException(
          `${roleLabel} already has a conflicting meeting at the selected time.`,
        );
      }
      throw new ConflictException(
        'Student already has a conflicting meeting at the selected time.',
      );
    }

    return { slot, startAt, endAt, durationMinutes };
  }

  async claimSlotForMeetingTx(
    tx: Prisma.TransactionClient,
    slotId: string,
    meetingId: string,
  ): Promise<void> {
    const claimed = await tx.availabilitySlot.updateMany({
      where: {
        id: slotId,
        status: AvailabilitySlotStatus.AVAILABLE,
        meetingId: null,
      },
      data: {
        status: AvailabilitySlotStatus.BOOKED,
        meetingId,
      },
    });
    if (claimed.count !== 1) {
      throw new ConflictException('This slot has already been booked.');
    }
  }

  /**
   * Restores a booked slot to AVAILABLE upon meeting cancellation/reschedule
   * ONLY if the slot still exists, is BOOKED (not cancelled/deleted), and is still in the future.
   */
  async releaseSlotForMeetingTx(
    tx: Prisma.TransactionClient,
    meetingId: string,
    now = new Date(),
  ): Promise<void> {
    if (!tx.availabilitySlot?.findUnique) return;
    const slot = await tx.availabilitySlot.findUnique({
      where: { meetingId },
    });
    if (!slot) return;
    if (slot.status !== AvailabilitySlotStatus.BOOKED) return;

    let nextStatus: AvailabilitySlotStatus =
      slot.startAt.getTime() > now.getTime()
        ? AvailabilitySlotStatus.AVAILABLE
        : AvailabilitySlotStatus.EXPIRED;

    // Respect monthly unavailable dates: do not reopen a cancelled meeting's slot on an unavailable day
    if (
      nextStatus === AvailabilitySlotStatus.AVAILABLE &&
      tx.monthlyAvailabilitySchedule?.findUnique &&
      typeof slot.date === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(slot.date)
    ) {
      const [yStr, mStr] = slot.date.split('-');
      const schedule = await tx.monthlyAvailabilitySchedule.findUnique({
        where: {
          ownerRole_ownerId_year_month: {
            ownerRole: slot.ownerRole,
            ownerId: slot.ownerId,
            year: Number(yStr),
            month: Number(mStr),
          },
        },
        select: { unavailableDates: true },
      });
      if (
        Array.isArray(schedule?.unavailableDates) &&
        (schedule.unavailableDates as string[]).includes(slot.date)
      ) {
        nextStatus = AvailabilitySlotStatus.CANCELLED;
      }
    }

    await tx.availabilitySlot.update({
      where: { id: slot.id },
      data: {
        status: nextStatus,
        meetingId: null,
      },
    });
  }

  // =========================================================================
  // ADMIN OVERVIEW (CURATORS & MENTORS SEPARATED, MANUAL SLOTS ONLY)
  // =========================================================================

  async getAdminOverview(
    actor: AuthenticatedUser,
    query: AdminAvailabilityOverviewQueryDto,
  ) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException(
        'Only administrators can view the platform-wide availability overview.',
      );
    }

    const now = new Date();
    await this.markExpiredSlots(this.prisma, undefined, now);

    const roleFilter = query.hostRole ?? 'ALL';
    const search = (query.search || '').trim().toLowerCase();
    const includeCurators = roleFilter === 'ALL' || roleFilter === 'CURATOR';
    const includeMentors = roleFilter === 'ALL' || roleFilter === 'MENTOR';

    const [curatorProfiles, mentorProfiles] = await Promise.all([
      includeCurators
        ? this.prisma.curatorProfile.findMany({
            where: { archivedAt: null },
            include: { user: { select: SAFE_USER_SELECT } },
            orderBy: { user: { fullName: 'asc' } },
          })
        : Promise.resolve([]),
      includeMentors
        ? this.prisma.mentorProfile.findMany({
            where: { archivedAt: null },
            include: { user: { select: SAFE_USER_SELECT } },
            orderBy: { user: { fullName: 'asc' } },
          })
        : Promise.resolve([]),
    ]);

    const filterBySearch = (fullName: string, email: string) => {
      if (!search) return true;
      return `${fullName} ${email}`.toLowerCase().includes(search);
    };

    const buildHostOverview = async (
      hostRole: AvailabilityHostRole,
      profile: any,
    ) => {
      const host: HostProfileSummary = {
        hostRole,
        id: profile.id,
        userId: profile.userId,
        fullName: profile.user.fullName,
        email: profile.user.email ?? '',
        timezone: normalizeTimezone(profile.user.timezone, 'UTC'),
        status: profile.status,
        isActive:
          !profile.archivedAt &&
          profile.user.isActive !== false &&
          (hostRole === AvailabilityHostRole.MENTOR
            ? profile.status !== MentorStatus.INACTIVE &&
              profile.status !== MentorStatus.PENDING
            : profile.status !== CuratorStatus.INACTIVE &&
              profile.status !== CuratorStatus.PENDING),
      };

      const isMentor = hostRole === AvailabilityHostRole.MENTOR;
      const [rawSlots, upcomingMeetings] = await Promise.all([
        this.prisma.availabilitySlot.findMany({
          where: { ownerRole: hostRole, ownerId: profile.id },
          include: SLOT_WITH_RELATIONS,
          orderBy: [{ startAt: 'asc' }],
        }),
        this.prisma.meeting.findMany({
          where: {
            ...(isMentor ? { mentorId: profile.id } : { curatorId: profile.id }),
            archivedAt: null,
            status: { in: [MeetingStatus.SCHEDULED, MeetingStatus.RESCHEDULED] },
            scheduledEndAt: { gt: now },
          },
          include: {
            student: { select: { id: true, user: { select: SAFE_USER_SELECT } } },
          },
          orderBy: { scheduledStartAt: 'asc' },
          take: 25,
        }),
      ]);

      const slots = rawSlots.map((s) =>
        this.serializeSlot(s, host.timezone, host, now),
      );
      const upcomingSlots = slots.filter(
        (s) =>
          s.status === AvailabilitySlotStatus.AVAILABLE ||
          (s.status === AvailabilitySlotStatus.BOOKED &&
            new Date(s.endAt).getTime() > now.getTime()),
      );

      return {
        host,
        counts: {
          total: slots.length,
          available: slots.filter((s) => s.status === AvailabilitySlotStatus.AVAILABLE).length,
          booked: slots.filter((s) => s.status === AvailabilitySlotStatus.BOOKED).length,
          cancelled: slots.filter((s) => s.status === AvailabilitySlotStatus.CANCELLED).length,
          expired: slots.filter((s) => s.status === AvailabilitySlotStatus.EXPIRED).length,
        },
        upcomingSlots: upcomingSlots.slice(0, 12),
        upcomingMeetingsCount: upcomingMeetings.length,
        upcomingMeetings: upcomingMeetings.map((m) => ({
          id: m.id,
          title: m.title,
          scheduledStartAt: m.scheduledStartAt,
          scheduledEndAt: m.scheduledEndAt,
          durationMinutes: m.durationMinutes,
          status: m.status,
          studentId: m.studentId,
          studentName: m.student?.user?.fullName || 'Student',
          studentEmail: m.student?.user?.email || '',
        })),
      };
    };

    const [curators, mentors] = await Promise.all([
      Promise.all(
        curatorProfiles
          .filter((c) => filterBySearch(c.user.fullName, c.user.email ?? ''))
          .map((c) => buildHostOverview(AvailabilityHostRole.CURATOR, c)),
      ),
      Promise.all(
        mentorProfiles
          .filter((m) => filterBySearch(m.user.fullName, m.user.email ?? ''))
          .map((m) => buildHostOverview(AvailabilityHostRole.MENTOR, m)),
      ),
    ]);

    return {
      summary: {
        totalCurators: curators.length,
        totalMentors: mentors.length,
        totalAvailableSlots:
          curators.reduce((sum, c) => sum + c.counts.available, 0) +
          mentors.reduce((sum, m) => sum + m.counts.available, 0),
        totalBookedSlots:
          curators.reduce((sum, c) => sum + c.counts.booked, 0) +
          mentors.reduce((sum, m) => sum + m.counts.booked, 0),
      },
      curators,
      mentors,
    };
  }

  // =========================================================================
  // MONTHLY AVAILABILITY SCHEDULING (EXPLICIT PER-MONTH GENERATION)
  // =========================================================================

  private getMonthPrefix(year: number, month: number): string {
    return `${year}-${String(month).padStart(2, '0')}`;
  }

  private getDaysInMonth(year: number, month: number): number {
    return new Date(Date.UTC(year, month, 0)).getUTCDate();
  }

  private buildMonthDateKeys(year: number, month: number): string[] {
    const days = this.getDaysInMonth(year, month);
    const prefix = this.getMonthPrefix(year, month);
    const keys: string[] = [];
    for (let d = 1; d <= days; d++) {
      keys.push(`${prefix}-${String(d).padStart(2, '0')}`);
    }
    return keys;
  }

  private validateTimeHHMM(
    raw: string | undefined,
    label: string,
    allowEndOfDay = false,
  ): number {
    const trimmed = typeof raw === 'string' ? raw.trim() : '';
    if (allowEndOfDay && trimmed === '24:00') {
      return 1440;
    }
    if (!trimmed || !/^([01]\d|2[0-3]):[0-5]\d$/.test(trimmed)) {
      throw new BadRequestException(
        `${label} must be in valid 24-hour HH:mm format.`,
      );
    }
    return parseTimeToMinutes(trimmed);
  }

  private static readonly WEEKDAY_NAMES = [
    'Sunday',
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
    'Saturday',
  ];

  private normalizeMonthlyWeeklyRules(
    rawSchedule: Record<string, MonthlyWeekdayRuleInput>,
    generationMode?: 'INTERVALS' | 'SUBDIVIDE',
  ): Record<
    string,
    {
      enabled: boolean;
      startTime: string;
      endTime: string;
      breaks: Array<{ startTime: string; endTime: string }>;
      ranges: Array<{ startTime: string; endTime: string }>;
      usesExplicitIntervals: boolean;
    }
  > {
    if (!rawSchedule || typeof rawSchedule !== 'object') {
      throw new BadRequestException('weeklySchedule must be an object.');
    }

    const normalized: Record<
      string,
      {
        enabled: boolean;
        startTime: string;
        endTime: string;
        breaks: Array<{ startTime: string; endTime: string }>;
        ranges: Array<{ startTime: string; endTime: string }>;
        usesExplicitIntervals: boolean;
      }
    > = {};

    for (let day = 0; day <= 6; day++) {
      const key = String(day);
      const dayLabel = AvailabilityService.WEEKDAY_NAMES[day] || `Weekday ${day}`;
      const rule = rawSchedule[key];
      if (!rule || !rule.enabled) {
        normalized[key] = {
          enabled: false,
          startTime:
            rule?.startTime && /^([01]\d|2[0-3]):[0-5]\d$/.test(rule.startTime)
              ? rule.startTime
              : '09:00',
          endTime:
            rule?.endTime && /^([01]\d|2[0-3]):[0-5]\d$/.test(rule.endTime)
              ? rule.endTime
              : '11:00',
          breaks: [],
          ranges: [],
          usesExplicitIntervals: generationMode === 'INTERVALS',
        };
        continue;
      }

      const explicitArray = Array.isArray(rule.slots)
        ? rule.slots
        : Array.isArray(rule.ranges)
          ? rule.ranges
          : null;
      const usesExplicitIntervals =
        generationMode === 'INTERVALS' ||
        (generationMode !== 'SUBDIVIDE' && explicitArray !== null);

      const rawRanges =
        explicitArray !== null
          ? explicitArray
          : [
              {
                startTime: rule.startTime ?? '',
                endTime: rule.endTime ?? '',
              },
            ];

      if (rawRanges.length === 0) {
        throw new BadRequestException(
          `${dayLabel}: add at least one time slot or mark the day as unavailable.`,
        );
      }

      if (rawRanges.length > 20) {
        throw new BadRequestException(
          `${dayLabel}: maximum of 20 time slots allowed.`,
        );
      }

      const parsedRanges: Array<{
        startTime: string;
        endTime: string;
        startMin: number;
        endMin: number;
      }> = [];
      for (let i = 0; i < rawRanges.length; i++) {
        const r = rawRanges[i];
        if (!r || typeof r !== 'object') {
          throw new BadRequestException(
            `${dayLabel} slot #${i + 1}: each time slot must specify startTime and endTime.`,
          );
        }
        const sMin = this.validateTimeHHMM(
          r.startTime,
          `${dayLabel} slot #${i + 1} startTime`,
        );
        const eMin = this.validateTimeHHMM(
          r.endTime,
          `${dayLabel} slot #${i + 1} endTime`,
          true,
        );
        if (eMin <= sMin) {
          throw new BadRequestException(
            `${dayLabel} slot #${i + 1}: endTime (${r.endTime}) must be later than startTime (${r.startTime}).`,
          );
        }
        const spanMin = eMin - sMin;
        if (usesExplicitIntervals) {
          if (spanMin < MIN_SLOT_MINUTES) {
            throw new BadRequestException(
              `${dayLabel} slot #${i + 1} (${r.startTime}–${r.endTime}): duration must be at least ${MIN_SLOT_MINUTES} minutes.`,
            );
          }
          if (spanMin > MAX_SLOT_MINUTES) {
            throw new BadRequestException(
              `${dayLabel} slot #${i + 1} (${r.startTime}–${r.endTime}): a single availability slot cannot exceed ${MAX_SLOT_MINUTES / 60} hours.`,
            );
          }
        }
        parsedRanges.push({
          startTime: r.startTime.trim(),
          endTime: r.endTime.trim(),
          startMin: sMin,
          endMin: eMin,
        });
      }

      // Preserve chronological order of intervals and reject overlapping intervals on the same day
      // (Adjacent intervals where prev.endMin === curr.startMin are valid and kept separate)
      parsedRanges.sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);
      if (usesExplicitIntervals) {
        for (let i = 1; i < parsedRanges.length; i++) {
          const prev = parsedRanges[i - 1];
          const curr = parsedRanges[i];
          if (curr.startMin < prev.endMin) {
            throw new BadRequestException(
              `${dayLabel}: intervals ${prev.startTime}–${prev.endTime} and ${curr.startTime}–${curr.endTime} overlap.`,
            );
          }
        }
      }

      const cleanRanges = parsedRanges.map((r) => ({
        startTime: r.startTime,
        endTime: r.endTime,
      }));

      const cleanBreaks: Array<{ startTime: string; endTime: string }> = [];
      if (!usesExplicitIntervals && Array.isArray(rule.breaks)) {
        if (rule.breaks.length > 20) {
          throw new BadRequestException(
            `${dayLabel}: maximum of 20 breaks allowed.`,
          );
        }
        for (const b of rule.breaks) {
          if (!b || typeof b !== 'object') continue;
          if (!b.startTime && !b.endTime) continue;
          const bStart = this.validateTimeHHMM(
            b.startTime,
            `${dayLabel} break startTime`,
          );
          const bEnd = this.validateTimeHHMM(
            b.endTime,
            `${dayLabel} break endTime`,
          );
          if (bEnd <= bStart) {
            throw new BadRequestException(
              `${dayLabel}: break endTime (${b.endTime}) must be after break startTime (${b.startTime}).`,
            );
          }
          cleanBreaks.push({ startTime: b.startTime, endTime: b.endTime });
        }
      }

      normalized[key] = {
        enabled: true,
        startTime: cleanRanges[0].startTime,
        endTime: cleanRanges[cleanRanges.length - 1].endTime,
        breaks: cleanBreaks,
        ranges: cleanRanges,
        usesExplicitIntervals,
      };
    }

    return normalized;
  }

  private normalizeUnavailableDatesForMonth(
    rawDates: string[] | undefined,
    year: number,
    month: number,
  ): string[] {
    if (!Array.isArray(rawDates)) return [];
    const prefix = `${this.getMonthPrefix(year, month)}-`;
    const set = new Set<string>();
    for (const raw of rawDates) {
      const cleaned = String(raw ?? '').trim();
      if (!isValidDateKey(cleaned)) {
        throw new BadRequestException(`Invalid unavailable date "${cleaned}".`);
      }
      if (cleaned.startsWith(prefix)) {
        set.add(cleaned);
      }
    }
    return Array.from(set).sort();
  }

  private async computeMonthlySlotPlan(
    db: Prisma.TransactionClient | PrismaService,
    host: HostProfileSummary,
    dto: GenerateMonthlyAvailabilityDto,
    now: Date,
  ) {
    if (!isValidIanaTimezone(dto.timezone)) {
      throw new BadRequestException(
        `Invalid IANA timezone "${dto.timezone}". Use a valid identifier such as Asia/Bishkek or UTC.`,
      );
    }
    const timezone = dto.timezone.trim();
    const slotDuration = dto.slotDurationMinutes ?? 60;
    if (slotDuration < MIN_SLOT_MINUTES || slotDuration > 240) {
      throw new BadRequestException(
        'slotDurationMinutes must be between 15 and 240 minutes.',
      );
    }

    const weeklyRules = this.normalizeMonthlyWeeklyRules(
      dto.weeklySchedule,
      dto.generationMode,
    );
    const unavailableDates = this.normalizeUnavailableDatesForMonth(
      dto.unavailableDates,
      dto.year,
      dto.month,
    );
    const unavailableSet = new Set(unavailableDates);
    const monthPrefix = this.getMonthPrefix(dto.year, dto.month);
    const dateKeys = this.buildMonthDateKeys(dto.year, dto.month);
    const replaceUnbookedFuture = Boolean(dto.replaceUnbookedFutureSlots);

    const isMentor = host.hostRole === AvailabilityHostRole.MENTOR;

    // Fetch all slots belonging to this host that could overlap the month (using wide UTC window)
    const monthStartApprox = new Date(
      Date.UTC(dto.year, dto.month - 1, 1) - 48 * 3600_000,
    );
    const monthEndApprox = new Date(
      Date.UTC(dto.year, dto.month, 1) + 48 * 3600_000,
    );

    const [existingSlots, activeMeetings] = await Promise.all([
      db.availabilitySlot.findMany({
        where: {
          ownerRole: host.hostRole,
          ownerId: host.id,
          OR: [
            { date: { startsWith: `${monthPrefix}-` } },
            {
              startAt: { lt: monthEndApprox },
              endAt: { gt: monthStartApprox },
            },
          ],
        },
        orderBy: [{ startAt: 'asc' }],
      }),
      db.meeting.findMany({
        where: {
          ...(isMentor ? { mentorId: host.id } : { curatorId: host.id }),
          archivedAt: null,
          status: { in: [MeetingStatus.SCHEDULED, MeetingStatus.RESCHEDULED] },
          scheduledStartAt: { lt: monthEndApprox },
          scheduledEndAt: { gt: monthStartApprox },
        },
        select: {
          id: true,
          title: true,
          scheduledStartAt: true,
          scheduledEndAt: true,
        },
      }),
    ]);

    // Identify which unbooked future slots in this month would be replaced if replaceUnbookedFuture is true
    const removableSlotIds = new Set<string>();
    if (replaceUnbookedFuture) {
      for (const s of existingSlots) {
        if (
          s.status === AvailabilitySlotStatus.AVAILABLE &&
          !s.meetingId &&
          s.date.startsWith(`${monthPrefix}-`) &&
          s.startAt.getTime() > now.getTime()
        ) {
          removableSlotIds.add(s.id);
        }
      }
    }

    const keptSlots = existingSlots.filter(
      (s) =>
        !removableSlotIds.has(s.id) &&
        (s.status === AvailabilitySlotStatus.BOOKED ||
          (s.status === AvailabilitySlotStatus.AVAILABLE &&
            s.startAt.getTime() > now.getTime())),
    );
    const preservedBookedCount = existingSlots.filter(
      (s) =>
        s.status === AvailabilitySlotStatus.BOOKED &&
        s.date.startsWith(`${monthPrefix}-`),
    ).length;

    const toCreate: Array<{
      date: string;
      startTime: string;
      endTime: string;
      startAt: Date;
      endAt: Date;
      durationMinutes: number;
      timezone: string;
      description: string | null;
    }> = [];
    const skippedDuplicates: Array<{
      date: string;
      startTime: string;
      endTime: string;
    }> = [];
    const skippedBookedConflicts: Array<{
      date: string;
      startTime: string;
      endTime: string;
      reason: string;
      conflictingMeetingId: string | null;
      conflictingMeetingTitle: string | null;
    }> = [];
    const skippedOverlaps: Array<{
      date: string;
      startTime: string;
      endTime: string;
    }> = [];
    let skippedPastCount = 0;

    const scheduleCandidateSlot = (
      dateKey: string,
      startMin: number,
      endMin: number,
      strictExpectedDuration?: number,
    ) => {
      const startTime = formatMinuteToHHMM(startMin);
      const endTime = formatMinuteToHHMM(endMin);

      const startUtc = zonedDateTimeToUtc(dateKey, startMin, timezone, {
        strict: true,
      });
      const endUtc = zonedDateTimeToUtc(dateKey, endMin, timezone, {
        strict: true,
      });
      if (!startUtc || !endUtc || endUtc.getTime() <= startUtc.getTime()) {
        // Skip non-existent DST spring-forward wall times cleanly
        return;
      }

      const actualDurationMinutes = Math.round(
        (endUtc.getTime() - startUtc.getTime()) / 60_000,
      );
      if (
        strictExpectedDuration !== undefined &&
        actualDurationMinutes !== strictExpectedDuration
      ) {
        // Skip legacy subdivided slots distorted across a DST transition
        return;
      }
      if (
        actualDurationMinutes < MIN_SLOT_MINUTES ||
        actualDurationMinutes > MAX_SLOT_MINUTES
      ) {
        return;
      }

      if (startUtc.getTime() <= now.getTime()) {
        skippedPastCount += 1;
        return;
      }

      // Check against active booked meetings & booked slots first (never overwrite or overlap a booking)
      const conflictingMeeting = activeMeetings.find(
        (m) =>
          m.scheduledStartAt.getTime() < endUtc.getTime() &&
          m.scheduledEndAt.getTime() > startUtc.getTime(),
      );
      const conflictingBookedSlot = keptSlots.find(
        (s) =>
          s.status === AvailabilitySlotStatus.BOOKED &&
          s.startAt.getTime() < endUtc.getTime() &&
          s.endAt.getTime() > startUtc.getTime(),
      );
      if (conflictingMeeting || conflictingBookedSlot) {
        skippedBookedConflicts.push({
          date: dateKey,
          startTime,
          endTime,
          reason: conflictingMeeting
            ? `Conflicts with booked meeting "${conflictingMeeting.title}" — existing booking preserved.`
            : 'Conflicts with an existing booked availability slot — existing booking preserved.',
          conflictingMeetingId:
            conflictingMeeting?.id ?? conflictingBookedSlot?.meetingId ?? null,
          conflictingMeetingTitle: conflictingMeeting?.title ?? null,
        });
        return;
      }

      // Check exact duplicate against kept AVAILABLE slots (idempotent repeated generation)
      const exactDuplicate = keptSlots.some(
        (s) =>
          s.startAt.getTime() === startUtc.getTime() &&
          s.endAt.getTime() === endUtc.getTime(),
      );
      if (exactDuplicate) {
        skippedDuplicates.push({ date: dateKey, startTime, endTime });
        return;
      }

      // Check partial overlap against kept AVAILABLE slots or already-planned slots
      const overlapsAvailable =
        keptSlots.some(
          (s) =>
            s.startAt.getTime() < endUtc.getTime() &&
            s.endAt.getTime() > startUtc.getTime(),
        ) ||
        toCreate.some(
          (s) =>
            s.startAt.getTime() < endUtc.getTime() &&
            s.endAt.getTime() > startUtc.getTime(),
        );
      if (overlapsAvailable) {
        skippedOverlaps.push({ date: dateKey, startTime, endTime });
        return;
      }

      toCreate.push({
        date: dateKey,
        startTime,
        endTime,
        startAt: startUtc,
        endAt: endUtc,
        durationMinutes: actualDurationMinutes,
        timezone,
        description: dto.description?.trim() || null,
      });
    };

    for (const dateKey of dateKeys) {
      if (unavailableSet.has(dateKey)) continue;
      const dow = getDayOfWeekFromDateKey(dateKey);
      const dayRule = weeklyRules[String(dow)];
      if (!dayRule || !dayRule.enabled) continue;

      if (dayRule.usesExplicitIntervals) {
        // Multi-slot direct interval mode: generate EVERY configured interval as its own independent slot
        // in exact chronological order, without merging adjacent intervals or subdividing.
        for (const range of dayRule.ranges) {
          const startMin = parseTimeToMinutes(range.startTime);
          const endMin =
            range.endTime === '24:00' ? 1440 : parseTimeToMinutes(range.endTime);
          scheduleCandidateSlot(dateKey, startMin, endMin);
        }
      } else {
        // Legacy single-window + breaks + fixed slotDurationMinutes subdivision mode
        const baseIntervals = mergeMinuteIntervals(
          dayRule.ranges.map((r) => ({
            startMinute: parseTimeToMinutes(r.startTime),
            endMinute:
              r.endTime === '24:00' ? 1440 : parseTimeToMinutes(r.endTime),
          })),
        );
        const breakIntervals = dayRule.breaks.map((b) => ({
          startMinute: parseTimeToMinutes(b.startTime),
          endMinute: parseTimeToMinutes(b.endTime),
        }));
        const effectiveIntervals = subtractMinuteIntervals(
          baseIntervals,
          breakIntervals,
        );

        for (const interval of effectiveIntervals) {
          for (
            let cur = interval.startMinute;
            cur + slotDuration <= interval.endMinute;
            cur += slotDuration
          ) {
            scheduleCandidateSlot(dateKey, cur, cur + slotDuration, slotDuration);
          }
        }
      }
    }

    return {
      timezone,
      slotDurationMinutes: slotDuration,
      weeklyRules,
      unavailableDates,
      removableSlotIds: Array.from(removableSlotIds),
      preservedBookedCount,
      toCreate,
      skippedDuplicates,
      skippedBookedConflicts,
      skippedOverlaps,
      skippedPastCount,
    };
  }

  async getMonthlyAvailability(
    actor: AuthenticatedUser,
    query: GetMonthlyAvailabilityQueryDto,
  ) {
    const hydrated = await this.hydrateActorHostProfileId(actor);
    const target = this.resolveEditableHostTarget(hydrated, {
      hostRole: query.hostRole,
      curatorId: query.curatorId,
      mentorId: query.mentorId,
    });
    const host = await this.loadHostProfile(
      this.prisma,
      target.hostRole,
      target.profileId,
    );
    if (!host) {
      throw new NotFoundException('Host profile not found.');
    }
    const now = new Date();
    const monthPrefix = this.getMonthPrefix(query.year, query.month);

    await this.markExpiredSlots(
      this.prisma,
      { ownerRole: target.hostRole, ownerId: target.profileId },
      now,
    );

    const [savedSchedule, rawSlots] = await Promise.all([
      this.prisma.monthlyAvailabilitySchedule?.findUnique
        ? this.prisma.monthlyAvailabilitySchedule.findUnique({
            where: {
              ownerRole_ownerId_year_month: {
                ownerRole: target.hostRole,
                ownerId: target.profileId,
                year: query.year,
                month: query.month,
              },
            },
          })
        : Promise.resolve(null),
      this.prisma.availabilitySlot.findMany({
        where: {
          ownerRole: target.hostRole,
          ownerId: target.profileId,
          date: { startsWith: `${monthPrefix}-` },
        },
        include: SLOT_WITH_RELATIONS,
        orderBy: [{ startAt: 'asc' }],
      }),
    ]);

    const scheduleTimezone = normalizeTimezone(
      query.timezone || savedSchedule?.timezone || host.timezone,
      'UTC',
    );
    const serializedSlots = rawSlots.map((s) =>
      this.serializeSlot(s, scheduleTimezone, host, now),
    );

    const unavailableDates: string[] = Array.isArray(savedSchedule?.unavailableDates)
      ? (savedSchedule.unavailableDates as string[]).filter((d) =>
          typeof d === 'string' && d.startsWith(`${monthPrefix}-`),
        )
      : [];
    const unavailableSet = new Set(unavailableDates);

    const dateKeys = this.buildMonthDateKeys(query.year, query.month);
    const daysSummary = dateKeys.map((dateKey) => {
      const daySlots = serializedSlots.filter((s) => (s.hostDate || s.date) === dateKey);
      const availableCount = daySlots.filter(
        (s) => s.status === AvailabilitySlotStatus.AVAILABLE,
      ).length;
      const bookedCount = daySlots.filter(
        (s) => s.status === AvailabilitySlotStatus.BOOKED,
      ).length;
      return {
        date: dateKey,
        dayOfWeek: getDayOfWeekFromDateKey(dateKey),
        isUnavailable: unavailableSet.has(dateKey),
        availableCount,
        bookedCount,
        totalSlots: daySlots.length,
      };
    });

    return {
      host,
      year: query.year,
      month: query.month,
      timezone: scheduleTimezone,
      schedule: savedSchedule
        ? {
            id: savedSchedule.id,
            year: savedSchedule.year,
            month: savedSchedule.month,
            timezone: savedSchedule.timezone,
            slotDurationMinutes: savedSchedule.slotDurationMinutes,
            weeklySchedule: savedSchedule.weeklyRules,
            unavailableDates,
            lastGeneratedAt: savedSchedule.lastGeneratedAt,
            updatedAt: savedSchedule.updatedAt,
          }
        : {
            id: null,
            year: query.year,
            month: query.month,
            timezone: scheduleTimezone,
            slotDurationMinutes: 60,
            weeklySchedule: null,
            unavailableDates,
            lastGeneratedAt: null,
            updatedAt: null,
          },
      counts: {
        total: serializedSlots.length,
        available: serializedSlots.filter(
          (s) => s.status === AvailabilitySlotStatus.AVAILABLE,
        ).length,
        booked: serializedSlots.filter(
          (s) => s.status === AvailabilitySlotStatus.BOOKED,
        ).length,
        unavailableDays: unavailableDates.length,
      },
      daysSummary,
      slots: serializedSlots,
    };
  }

  async previewMonthlyAvailability(
    actor: AuthenticatedUser,
    dto: GenerateMonthlyAvailabilityDto,
  ) {
    const hydrated = await this.hydrateActorHostProfileId(actor);
    const target = this.resolveEditableHostTarget(hydrated, {
      hostRole: dto.hostRole,
      curatorId: dto.curatorId,
      mentorId: dto.mentorId,
    });
    const host = await this.loadHostProfile(
      this.prisma,
      target.hostRole,
      target.profileId,
    );
    if (!host) {
      throw new NotFoundException('Host profile not found.');
    }
    const now = new Date();

    const plan = await this.computeMonthlySlotPlan(this.prisma, host, dto, now);

    return {
      host,
      year: dto.year,
      month: dto.month,
      timezone: plan.timezone,
      slotDurationMinutes: plan.slotDurationMinutes,
      summary: {
        toCreateCount: plan.toCreate.length,
        willRemoveUnbookedCount: plan.removableSlotIds.length,
        preservedBookedCount: plan.preservedBookedCount,
        skippedDuplicatesCount: plan.skippedDuplicates.length,
        skippedBookedConflictsCount: plan.skippedBookedConflicts.length,
        skippedOverlapsCount: plan.skippedOverlaps.length,
        skippedPastCount: plan.skippedPastCount,
      },
      previewSlots: plan.toCreate.map((s) => ({
        date: s.date,
        startTime: s.startTime,
        endTime: s.endTime,
        startAt: s.startAt.toISOString(),
        endAt: s.endAt.toISOString(),
        durationMinutes: s.durationMinutes,
        timezone: s.timezone,
      })),
      skippedDuplicates: plan.skippedDuplicates,
      skippedBookedConflicts: plan.skippedBookedConflicts,
      skippedOverlaps: plan.skippedOverlaps,
    };
  }

  async generateMonthlyAvailability(
    actor: AuthenticatedUser,
    dto: GenerateMonthlyAvailabilityDto,
  ) {
    const hydrated = await this.hydrateActorHostProfileId(actor);
    const target = this.resolveEditableHostTarget(hydrated, {
      hostRole: dto.hostRole,
      curatorId: dto.curatorId,
      mentorId: dto.mentorId,
    });
    const isMentor = target.hostRole === AvailabilityHostRole.MENTOR;
    const now = new Date();

    const result = await this.prisma.$transaction(async (tx) => {
      if (isMentor) {
        await tx.$executeRaw`SELECT id FROM mentor_profiles WHERE id = ${target.profileId}::uuid FOR UPDATE`;
      } else {
        await tx.$executeRaw`SELECT id FROM curator_profiles WHERE id = ${target.profileId}::uuid FOR UPDATE`;
      }

      const host = await this.loadHostProfile(
        tx,
        target.hostRole,
        target.profileId,
        actor.role !== UserRole.ADMIN,
      );
      if (!host) {
        throw new NotFoundException('Host profile not found.');
      }

      await this.markExpiredSlots(
        tx,
        { ownerRole: target.hostRole, ownerId: target.profileId },
        now,
      );

      const plan = await this.computeMonthlySlotPlan(tx, host, dto, now);

      let removedUnbookedCount = 0;
      if (plan.removableSlotIds.length > 0) {
        const deleted = await tx.availabilitySlot.deleteMany({
          where: {
            id: { in: plan.removableSlotIds },
            status: AvailabilitySlotStatus.AVAILABLE,
            meetingId: null,
          },
        });
        removedUnbookedCount = deleted.count;
      }

      if (plan.toCreate.length > 0) {
        await tx.availabilitySlot.createMany({
          data: plan.toCreate.map((slot) => ({
            ownerId: target.profileId,
            ownerRole: target.hostRole,
            curatorId: isMentor ? null : target.profileId,
            mentorId: isMentor ? target.profileId : null,
            date: slot.date,
            startAt: slot.startAt,
            endAt: slot.endAt,
            durationMinutes: slot.durationMinutes,
            timezone: slot.timezone,
            description: slot.description,
            status: AvailabilitySlotStatus.AVAILABLE,
            createdById: actor.id,
          })),
        });
      }

      const savedSchedule = tx.monthlyAvailabilitySchedule?.upsert
        ? await tx.monthlyAvailabilitySchedule.upsert({
            where: {
              ownerRole_ownerId_year_month: {
                ownerRole: target.hostRole,
                ownerId: target.profileId,
                year: dto.year,
                month: dto.month,
              },
            },
            create: {
              ownerId: target.profileId,
              ownerRole: target.hostRole,
              curatorId: isMentor ? null : target.profileId,
              mentorId: isMentor ? target.profileId : null,
              year: dto.year,
              month: dto.month,
              timezone: plan.timezone,
              slotDurationMinutes: plan.slotDurationMinutes,
              weeklyRules: plan.weeklyRules as unknown as Prisma.InputJsonValue,
              unavailableDates: plan.unavailableDates as unknown as Prisma.InputJsonValue,
              lastGeneratedAt: now,
              updatedById: actor.id,
            },
            update: {
              timezone: plan.timezone,
              slotDurationMinutes: plan.slotDurationMinutes,
              weeklyRules: plan.weeklyRules as unknown as Prisma.InputJsonValue,
              unavailableDates: plan.unavailableDates as unknown as Prisma.InputJsonValue,
              lastGeneratedAt: now,
              updatedById: actor.id,
            },
          })
        : null;

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          curatorId: isMentor ? null : target.profileId,
          mentorId: isMentor ? target.profileId : null,
          category: 'meeting',
          actionType: 'MONTHLY_AVAILABILITY_GENERATED',
          actionDescription: `${actor.fullName} generated ${plan.toCreate.length} availability slot(s) for ${this.getMonthPrefix(dto.year, dto.month)} (${plan.timezone})`,
          entityType: 'monthly_availability_schedule',
          entityId: savedSchedule?.id ?? target.profileId,
          metadata: {
            year: dto.year,
            month: dto.month,
            timezone: plan.timezone,
            createdCount: plan.toCreate.length,
            removedUnbookedCount,
            preservedBookedCount: plan.preservedBookedCount,
            skippedDuplicatesCount: plan.skippedDuplicates.length,
            skippedBookedConflictsCount: plan.skippedBookedConflicts.length,
          },
        },
      });

      return {
        plan,
        removedUnbookedCount,
        savedSchedule,
      };
    });

    const monthly = await this.getMonthlyAvailability(actor, {
      year: dto.year,
      month: dto.month,
      hostRole: dto.hostRole,
      curatorId: dto.curatorId,
      mentorId: dto.mentorId,
      timezone: result.plan.timezone,
    });

    return {
      ...monthly,
      generationSummary: {
        createdCount: result.plan.toCreate.length,
        removedUnbookedCount: result.removedUnbookedCount,
        preservedBookedCount: result.plan.preservedBookedCount,
        skippedDuplicatesCount: result.plan.skippedDuplicates.length,
        skippedBookedConflictsCount: result.plan.skippedBookedConflicts.length,
        skippedOverlapsCount: result.plan.skippedOverlaps.length,
        skippedPastCount: result.plan.skippedPastCount,
      },
      skippedBookedConflicts: result.plan.skippedBookedConflicts,
    };
  }

  async toggleMonthlyUnavailableDate(
    actor: AuthenticatedUser,
    dto: ToggleUnavailableDateDto,
  ) {
    const hydrated = await this.hydrateActorHostProfileId(actor);
    const target = this.resolveEditableHostTarget(hydrated, {
      hostRole: dto.hostRole,
      curatorId: dto.curatorId,
      mentorId: dto.mentorId,
    });
    const host = await this.loadHostProfile(
      this.prisma,
      target.hostRole,
      target.profileId,
    );
    if (!host) {
      throw new NotFoundException('Host profile not found.');
    }
    if (!isValidDateKey(dto.date)) {
      throw new BadRequestException('Invalid date format. Expected YYYY-MM-DD.');
    }

    const [yearStr, monthStr] = dto.date.split('-');
    const year = Number(yearStr);
    const month = Number(monthStr);
    if (year < 2020 || year > 2100 || month < 1 || month > 12) {
      throw new BadRequestException(
        'Date must be between 2020-01-01 and 2100-12-31.',
      );
    }
    const isMentor = target.hostRole === AvailabilityHostRole.MENTOR;
    const now = new Date();
    const tz = normalizeTimezone(dto.timezone || host.timezone, 'UTC');

    return this.prisma.$transaction(async (tx) => {
      if (isMentor) {
        await tx.$executeRaw`SELECT id FROM mentor_profiles WHERE id = ${target.profileId}::uuid FOR UPDATE`;
      } else {
        await tx.$executeRaw`SELECT id FROM curator_profiles WHERE id = ${target.profileId}::uuid FOR UPDATE`;
      }

      let removedUnbookedCount = 0;
      if (dto.unavailable) {
        const deleted = await tx.availabilitySlot.deleteMany({
          where: {
            ownerRole: target.hostRole,
            ownerId: target.profileId,
            date: dto.date,
            status: AvailabilitySlotStatus.AVAILABLE,
            meetingId: null,
            startAt: { gt: now },
          },
        });
        removedUnbookedCount = deleted.count;
      }

      const preservedBookedCount = await tx.availabilitySlot.count({
        where: {
          ownerRole: target.hostRole,
          ownerId: target.profileId,
          date: dto.date,
          status: AvailabilitySlotStatus.BOOKED,
        },
      });

      const existingSchedule = tx.monthlyAvailabilitySchedule?.findUnique
        ? await tx.monthlyAvailabilitySchedule.findUnique({
            where: {
              ownerRole_ownerId_year_month: {
                ownerRole: target.hostRole,
                ownerId: target.profileId,
                year,
                month,
              },
            },
          })
        : null;

      const currentDates = new Set<string>(
        Array.isArray(existingSchedule?.unavailableDates)
          ? (existingSchedule.unavailableDates as string[])
          : [],
      );
      if (dto.unavailable) currentDates.add(dto.date);
      else currentDates.delete(dto.date);
      const nextUnavailableDates = Array.from(currentDates).sort();

      if (tx.monthlyAvailabilitySchedule?.upsert) {
        await tx.monthlyAvailabilitySchedule.upsert({
          where: {
            ownerRole_ownerId_year_month: {
              ownerRole: target.hostRole,
              ownerId: target.profileId,
              year,
              month,
            },
          },
          create: {
            ownerId: target.profileId,
            ownerRole: target.hostRole,
            curatorId: isMentor ? null : target.profileId,
            mentorId: isMentor ? target.profileId : null,
            year,
            month,
            timezone: tz,
            slotDurationMinutes: 60,
            weeklyRules: {} as Prisma.InputJsonValue,
            unavailableDates: nextUnavailableDates as unknown as Prisma.InputJsonValue,
            updatedById: actor.id,
          },
          update: {
            unavailableDates: nextUnavailableDates as unknown as Prisma.InputJsonValue,
            updatedById: actor.id,
          },
        });
      }

      return {
        date: dto.date,
        unavailable: dto.unavailable,
        removedUnbookedCount,
        preservedBookedCount,
        unavailableDates: nextUnavailableDates,
      };
    });
  }
}
