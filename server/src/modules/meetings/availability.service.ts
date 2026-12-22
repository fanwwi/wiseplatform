import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AvailabilityExceptionType,
  AvailabilityHostRole,
  CuratorAssignmentRole,
  CuratorStatus,
  MeetingStatus,
  MentorStatus,
  Prisma,
  UserRole,
} from '@prisma/client';
import { SAFE_USER_SELECT } from '../../common/constants/prisma-selects';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { PrismaService } from '../../prisma/prisma.service';
import {
  addDaysToDateKey,
  diffDateKeysInDays,
  formatMinuteToHHMM,
  formatUtcSlotInTimezone,
  getDayOfWeekFromDateKey,
  getZonedDateParts,
  isValidDateKey,
  isValidIanaTimezone,
  mergeMinuteIntervals,
  MinuteInterval,
  normalizeTimezone,
  subtractMinuteIntervals,
  zonedDateTimeToUtc,
} from './availability-time.util';
import {
  AdminAvailabilityOverviewQueryDto,
  CreateAvailabilityExceptionDto,
  GetAvailableSlotsQueryDto,
  PreviewAvailabilityConflictsDto,
} from './dto/availability.dto';
import {
  GetAvailabilityQueryDto,
  UpdateAvailabilityDto,
} from './dto/meetings.dto';

export interface WeeklyAvailabilityWindow {
  id?: string;
  dayOfWeek: number;
  startMinute: number;
  endMinute: number;
  slotDurationMinutes: number;
  isActive: boolean;
}

export interface ScheduleConfigView {
  timezone: string;
  defaultSlotDurationMinutes: number;
  bufferBeforeMinutes: number;
  bufferAfterMinutes: number;
  minAdvanceBookingMinutes: number;
  maxBookingHorizonDays: number;
  isConfigured: boolean;
  usingDefaultSchedule: boolean;
}

export interface AvailabilityExceptionView {
  id: string;
  hostRole: AvailabilityHostRole;
  type: AvailabilityExceptionType;
  date: string;
  endDate: string | null;
  startMinute: number | null;
  endMinute: number | null;
  slotDurationMinutes: number | null;
  reason: string | null;
  isHoliday: boolean;
  createdAt?: Date;
}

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

export interface HostScheduleState {
  host: HostProfileSummary;
  config: ScheduleConfigView;
  windows: WeeklyAvailabilityWindow[];
  exceptions: AvailabilityExceptionView[];
}

export interface ComputedBookableSlot {
  id: string;
  hostRole: AvailabilityHostRole;
  hostId: string;
  hostName: string;
  startAt: string;
  endAt: string;
  durationMinutes: number;
  date: string;
  endDate: string;
  startTime: string;
  endTime: string;
  timezone: string;
  hostDate: string;
  hostStartTime: string;
  hostEndTime: string;
  hostTimezone: string;
  available: true;
}

export type DateAvailabilityStatus =
  | 'AVAILABLE'
  | 'ALL_BOOKED'
  | 'BLOCKED'
  | 'UNAVAILABLE'
  | 'OUTSIDE_HORIZON';

export interface DateAvailabilitySummary {
  date: string;
  availableCount: number;
  totalWindowSlots: number;
  status: DateAvailabilityStatus;
  blockedReason: string | null;
}

export type SlotsEmptyReason =
  | 'NO_AVAILABILITY_CONFIGURED'
  | 'DATE_BLOCKED'
  | 'ALL_SLOTS_BOOKED'
  | 'NO_AVAILABLE_SLOTS'
  | 'OUTSIDE_HORIZON'
  | 'HOST_INACTIVE'
  | 'UNASSIGNED'
  | null;

export interface HostSlotsResponse {
  host: HostProfileSummary | null;
  viewerTimezone: string;
  durationMinutes: number;
  fromDate: string;
  toDate: string;
  constraints: ScheduleConfigView | null;
  dates: DateAvailabilitySummary[];
  slots: ComputedBookableSlot[];
  emptyReason: SlotsEmptyReason;
}

export interface AffectedMeetingInfo {
  id: string;
  title: string;
  scheduledStartAt: Date;
  scheduledEndAt: Date;
  durationMinutes: number;
  status: MeetingStatus;
  studentId: string;
  studentName: string;
  studentEmail: string;
  reason: string;
}

export const DEFAULT_AVAILABILITY_WINDOWS: WeeklyAvailabilityWindow[] = [
  1, 2, 3, 4, 5,
].map((dayOfWeek) => ({
  dayOfWeek,
  startMinute: 9 * 60,
  endMinute: 17 * 60,
  slotDurationMinutes: 30,
  isActive: true,
}));

const DEFAULT_MIN_ADVANCE_MINUTES = 60;
const DEFAULT_MAX_HORIZON_DAYS = 60;
const MAX_SLOT_RANGE_DAYS = 45;

@Injectable()
export class AvailabilityService {
  constructor(private readonly prisma: PrismaService) {}

  // =========================================================================
  // ROLE-AWARE HOST RESOLUTION & OWNERSHIP GUARD
  // =========================================================================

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
          'Curators cannot access or modify a Mentor’s availability schedule.',
        );
      }
      if (params.curatorId && params.curatorId !== actor.curatorProfileId) {
        throw new ForbiddenException(
          'Curators can only manage their own availability schedule.',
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
          'Mentors cannot access or modify a Curator’s availability schedule.',
        );
      }
      if (params.mentorId && params.mentorId !== actor.mentorProfileId) {
        throw new ForbiddenException(
          'Mentors can only manage their own availability schedule.',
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
      if (params.mentorId || params.hostRole === 'MENTOR') {
        if (!params.mentorId) {
          throw new BadRequestException(
            'mentorId is required to manage a Mentor schedule.',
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
      'You do not have permission to manage availability schedules.',
    );
  }

  // =========================================================================
  // SCHEDULE STATE LOADING (SHARED CURATOR & MENTOR)
  // =========================================================================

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
          ...(requireActive ? { status: CuratorStatus.ACTIVE } : {}),
        },
        include: { user: { select: SAFE_USER_SELECT } },
      });
      if (!curator) return null;
      return {
        hostRole: AvailabilityHostRole.CURATOR,
        id: curator.id,
        userId: curator.userId,
        fullName: curator.user.fullName,
        email: curator.user.email ?? '',
        timezone: normalizeTimezone(curator.user.timezone, 'UTC'),
        status: curator.status,
        isActive: curator.status === CuratorStatus.ACTIVE && !curator.archivedAt,
      };
    }

    const mentor = await tx.mentorProfile.findFirst({
      where: {
        id: profileId,
        archivedAt: null,
        ...(requireActive ? { status: MentorStatus.ACTIVE } : {}),
      },
      include: { user: { select: SAFE_USER_SELECT } },
    });
    if (!mentor) return null;
    return {
      hostRole: AvailabilityHostRole.MENTOR,
      id: mentor.id,
      userId: mentor.userId,
      fullName: mentor.user.fullName,
      email: mentor.user.email ?? '',
      timezone: normalizeTimezone(mentor.user.timezone, 'UTC'),
      status: mentor.status,
      isActive: mentor.status === MentorStatus.ACTIVE && !mentor.archivedAt,
    };
  }

  async loadHostScheduleState(
    tx: Prisma.TransactionClient | PrismaService,
    hostRole: AvailabilityHostRole,
    profileId: string,
    options?: { requireActive?: boolean; fromDateKey?: string },
  ): Promise<HostScheduleState> {
    const host = await this.loadHostProfile(
      tx,
      hostRole,
      profileId,
      options?.requireActive ?? false,
    );
    if (!host) {
      throw new NotFoundException(
        `${hostRole === AvailabilityHostRole.MENTOR ? 'Mentor' : 'Curator'} "${profileId}" not found.`,
      );
    }

    const isMentor = hostRole === AvailabilityHostRole.MENTOR;
    const [rawWindows, rawConfig, rawExceptions] = await Promise.all([
      isMentor
        ? tx.mentorAvailability?.findMany
          ? tx.mentorAvailability.findMany({
              where: { mentorId: profileId },
              orderBy: [{ dayOfWeek: 'asc' }, { startMinute: 'asc' }],
            })
          : Promise.resolve([])
        : tx.curatorAvailability?.findMany
          ? tx.curatorAvailability.findMany({
              where: { curatorId: profileId },
              orderBy: [{ dayOfWeek: 'asc' }, { startMinute: 'asc' }],
            })
          : Promise.resolve([]),
      tx.availabilityScheduleConfig?.findUnique
        ? tx.availabilityScheduleConfig.findUnique({
            where: isMentor ? { mentorId: profileId } : { curatorId: profileId },
          })
        : Promise.resolve(null),
      tx.availabilityException?.findMany
        ? tx.availabilityException.findMany({
            where: {
              ...(isMentor ? { mentorId: profileId } : { curatorId: profileId }),
              ...(options?.fromDateKey
                ? {
                    OR: [
                      { date: { gte: options.fromDateKey } },
                      { endDate: { gte: options.fromDateKey } },
                    ],
                  }
                : {}),
            },
            orderBy: [{ date: 'asc' }, { startMinute: 'asc' }],
          })
        : Promise.resolve([]),
    ]);

    const explicitlyConfigured =
      Boolean(rawConfig?.isConfigured) || rawWindows.length > 0;
    const usingDefaultSchedule = !explicitlyConfigured && rawExceptions.length === 0;

    const windows: WeeklyAvailabilityWindow[] = usingDefaultSchedule
      ? DEFAULT_AVAILABILITY_WINDOWS.map((w) => ({ ...w }))
      : rawWindows.map((w: any) => ({
          id: w.id,
          dayOfWeek: w.dayOfWeek,
          startMinute: w.startMinute,
          endMinute: w.endMinute,
          slotDurationMinutes: w.slotDurationMinutes ?? 30,
          isActive: w.isActive !== false,
        }));

    const effectiveTimezone = normalizeTimezone(
      rawConfig?.timezone || host.timezone,
      'UTC',
    );

    const config: ScheduleConfigView = {
      timezone: effectiveTimezone,
      defaultSlotDurationMinutes: rawConfig?.defaultSlotDurationMinutes ?? 30,
      bufferBeforeMinutes: rawConfig?.bufferBeforeMinutes ?? 0,
      bufferAfterMinutes: rawConfig?.bufferAfterMinutes ?? 0,
      minAdvanceBookingMinutes:
        rawConfig?.minAdvanceBookingMinutes ?? DEFAULT_MIN_ADVANCE_MINUTES,
      maxBookingHorizonDays:
        rawConfig?.maxBookingHorizonDays ?? DEFAULT_MAX_HORIZON_DAYS,
      isConfigured: explicitlyConfigured,
      usingDefaultSchedule,
    };

    const exceptions: AvailabilityExceptionView[] = rawExceptions.map((ex: any) => ({
      id: ex.id,
      hostRole: ex.hostRole,
      type: ex.type,
      date: ex.date,
      endDate: ex.endDate ?? null,
      startMinute: ex.startMinute ?? null,
      endMinute: ex.endMinute ?? null,
      slotDurationMinutes: ex.slotDurationMinutes ?? null,
      reason: ex.reason ?? null,
      isHoliday: Boolean(ex.isHoliday),
      createdAt: ex.createdAt,
    }));

    return {
      host: { ...host, timezone: effectiveTimezone },
      config,
      windows,
      exceptions,
    };
  }

  // =========================================================================
  // PURE EFFECTIVE AVAILABILITY & SLOT CALCULATION ENGINE (SINGLE SOURCE OF TRUTH)
  // =========================================================================

  computeEffectiveDayAvailability(
    hostDateKey: string,
    windows: WeeklyAvailabilityWindow[],
    exceptions: AvailabilityExceptionView[],
  ): {
    isBlocked: boolean;
    blockedReason: string | null;
    intervals: MinuteInterval[];
  } {
    // 1. Check full-day BLOCKED_DATE / Holiday exceptions
    const blockingDay = exceptions.find(
      (ex) =>
        ex.type === AvailabilityExceptionType.BLOCKED_DATE &&
        hostDateKey >= ex.date &&
        hostDateKey <= (ex.endDate || ex.date),
    );
    if (blockingDay) {
      return {
        isBlocked: true,
        blockedReason:
          blockingDay.reason ||
          (blockingDay.isHoliday ? 'Holiday / Day Off' : 'Date blocked'),
        intervals: [],
      };
    }

    // 2. Recurring weekly windows for this day of week
    const dayOfWeek = getDayOfWeekFromDateKey(hostDateKey);
    const weeklyIntervals: MinuteInterval[] = windows
      .filter((w) => w.isActive && w.dayOfWeek === dayOfWeek && w.endMinute > w.startMinute)
      .map((w) => ({
        startMinute: w.startMinute,
        endMinute: w.endMinute,
        slotDurationMinutes: w.slotDurationMinutes,
      }));

    // 3. Add any TEMPORARY_AVAILABILITY ranges for this specific date
    const tempIntervals: MinuteInterval[] = exceptions
      .filter(
        (ex) =>
          ex.type === AvailabilityExceptionType.TEMPORARY_AVAILABILITY &&
          ex.date === hostDateKey &&
          typeof ex.startMinute === 'number' &&
          typeof ex.endMinute === 'number' &&
          ex.endMinute > ex.startMinute,
      )
      .map((ex) => ({
        startMinute: ex.startMinute!,
        endMinute: ex.endMinute!,
        slotDurationMinutes: ex.slotDurationMinutes ?? undefined,
      }));

    const combinedAvailable = mergeMinuteIntervals([
      ...weeklyIntervals,
      ...tempIntervals,
    ]);

    if (combinedAvailable.length === 0) {
      return {
        isBlocked: false,
        blockedReason: null,
        intervals: [],
      };
    }

    // 4. Subtract any BLOCKED_RANGE exceptions for this specific date
    const blockedRanges: MinuteInterval[] = exceptions
      .filter(
        (ex) =>
          ex.type === AvailabilityExceptionType.BLOCKED_RANGE &&
          ex.date === hostDateKey &&
          typeof ex.startMinute === 'number' &&
          typeof ex.endMinute === 'number' &&
          ex.endMinute > ex.startMinute,
      )
      .map((ex) => ({
        startMinute: ex.startMinute!,
        endMinute: ex.endMinute!,
      }));

    const effective = subtractMinuteIntervals(combinedAvailable, blockedRanges);

    return {
      isBlocked: false,
      blockedReason:
        effective.length === 0 && blockedRanges.length > 0
          ? exceptions.find(
              (ex) =>
                ex.type === AvailabilityExceptionType.BLOCKED_RANGE &&
                ex.date === hostDateKey &&
                ex.reason,
            )?.reason || 'Blocked time range'
          : null,
      intervals: effective,
    };
  }

  /**
   * Evaluates whether a specific UTC interval [startAt, endAt) fits inside a host's
   * effective availability rules (weekly windows + temporary availability - blocked dates/ranges).
   */
  checkIntervalInsideSchedule(
    startAt: Date,
    endAt: Date,
    state: Pick<HostScheduleState, 'host' | 'config' | 'windows' | 'exceptions'>,
  ): { ok: true } | { ok: false; code: string; reason: string } {
    const hostTz = normalizeTimezone(state.config.timezone || state.host.timezone, 'UTC');
    const roleLabel =
      state.host.hostRole === AvailabilityHostRole.MENTOR ? 'mentor' : 'curator';

    const startParts = getZonedDateParts(startAt, hostTz);
    const endParts = getZonedDateParts(endAt, hostTz);

    const endMinuteEffective =
      endParts.dateKey !== startParts.dateKey &&
      endParts.minuteOfDay === 0 &&
      endParts.dateKey === addDaysToDateKey(startParts.dateKey, 1)
        ? 1440
        : endParts.minuteOfDay;

    if (
      startParts.dateKey !== endParts.dateKey &&
      !(endMinuteEffective === 1440)
    ) {
      return {
        ok: false,
        code: 'SPANS_MIDNIGHT',
        reason: `Meetings cannot span across midnight in the ${roleLabel}’s timezone (${hostTz}).`,
      };
    }

    const dayEval = this.computeEffectiveDayAvailability(
      startParts.dateKey,
      state.windows,
      state.exceptions,
    );

    if (dayEval.isBlocked) {
      return {
        ok: false,
        code: 'DATE_BLOCKED',
        reason: dayEval.blockedReason
          ? `This date is blocked (${dayEval.blockedReason}).`
          : `The ${roleLabel} is unavailable on ${startParts.dateKey}.`,
      };
    }

    if (dayEval.intervals.length === 0) {
      const hasAnyActive =
        state.windows.some((w) => w.isActive) ||
        state.exceptions.some(
          (e) => e.type === AvailabilityExceptionType.TEMPORARY_AVAILABILITY,
        );
      if (!hasAnyActive) {
        return {
          ok: false,
          code: 'NO_AVAILABILITY_CONFIGURED',
          reason: `This ${roleLabel} currently has no available meeting hours configured.`,
        };
      }
      return {
        ok: false,
        code: 'OUTSIDE_AVAILABILITY',
        reason: `Selected time is outside the ${roleLabel}’s allowed availability window.`,
      };
    }

    const matchingInterval = dayEval.intervals.find(
      (iv) =>
        startParts.minuteOfDay >= iv.startMinute &&
        endMinuteEffective <= iv.endMinute,
    );

    if (!matchingInterval) {
      return {
        ok: false,
        code: 'OUTSIDE_AVAILABILITY',
        reason: `Selected time is outside the ${roleLabel}’s allowed availability window.`,
      };
    }

    return { ok: true };
  }

  /**
   * Computes all genuinely bookable slots for a host over [fromDate, toDate] in viewerTimezone.
   * Uses the EXACT same rules enforced by validateBookingSlotTx.
   */
  async computeBookableSlotsForHost(
    state: HostScheduleState,
    options: {
      fromDate: string;
      toDate: string;
      durationMinutes: number;
      viewerTimezone: string;
      studentId?: string | null;
      excludeMeetingId?: string | null;
      now?: Date;
    },
  ): Promise<HostSlotsResponse> {
    const now = options.now ?? new Date();
    const viewerTz = normalizeTimezone(options.viewerTimezone, 'UTC');
    const hostTz = normalizeTimezone(state.config.timezone || state.host.timezone, 'UTC');
    const durationMinutes = options.durationMinutes;
    const durationMs = durationMinutes * 60_000;

    if (!state.host.isActive) {
      return {
        host: state.host,
        viewerTimezone: viewerTz,
        durationMinutes,
        fromDate: options.fromDate,
        toDate: options.toDate,
        constraints: state.config,
        dates: [],
        slots: [],
        emptyReason: 'HOST_INACTIVE',
      };
    }

    const hasAnyConfiguredWindows =
      state.windows.some((w) => w.isActive) ||
      state.exceptions.some(
        (e) => e.type === AvailabilityExceptionType.TEMPORARY_AVAILABILITY,
      );

    // Scan +-1 day in host timezone so timezone offsets never clip boundary slots
    const scanStartDate = addDaysToDateKey(options.fromDate, -1);
    const scanEndDate = addDaysToDateKey(options.toDate, 1);

    const scanStartUtc =
      zonedDateTimeToUtc(scanStartDate, 0, hostTz, { strict: false }) ??
      new Date(now.getTime() - 2 * 86_400_000);
    const scanEndUtc =
      zonedDateTimeToUtc(addDaysToDateKey(scanEndDate, 1), 0, hostTz, {
        strict: false,
      }) ?? new Date(now.getTime() + (MAX_SLOT_RANGE_DAYS + 3) * 86_400_000);

    const totalBufferMs =
      (state.config.bufferBeforeMinutes + state.config.bufferAfterMinutes) *
      60_000;

    const queryStartUtc = new Date(scanStartUtc.getTime() - totalBufferMs - 86_400_000);
    const queryEndUtc = new Date(scanEndUtc.getTime() + totalBufferMs + 86_400_000);

    const isMentor = state.host.hostRole === AvailabilityHostRole.MENTOR;
    const [hostMeetings, studentMeetings] = await Promise.all([
      this.prisma.meeting.findMany({
        where: {
          ...(isMentor ? { mentorId: state.host.id } : { curatorId: state.host.id }),
          archivedAt: null,
          status: { in: [MeetingStatus.SCHEDULED, MeetingStatus.RESCHEDULED] },
          ...(options.excludeMeetingId
            ? { id: { not: options.excludeMeetingId } }
            : {}),
          scheduledEndAt: { gt: queryStartUtc },
          scheduledStartAt: { lt: queryEndUtc },
        },
        select: { scheduledStartAt: true, scheduledEndAt: true },
        orderBy: { scheduledStartAt: 'asc' },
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
              scheduledEndAt: { gt: queryStartUtc },
              scheduledStartAt: { lt: queryEndUtc },
            },
            select: { scheduledStartAt: true, scheduledEndAt: true },
            orderBy: { scheduledStartAt: 'asc' },
          })
        : Promise.resolve([]),
    ]);

    const minAllowedStartMs =
      now.getTime() + state.config.minAdvanceBookingMinutes * 60_000;
    const maxAllowedEndMs =
      now.getTime() + state.config.maxBookingHorizonDays * 86_400_000;

    // Prepare per-viewer-date tracking
    const dateRangeDays = Math.min(
      MAX_SLOT_RANGE_DAYS,
      Math.max(0, diffDateKeysInDays(options.fromDate, options.toDate)),
    );
    const dateSummaryMap = new Map<
      string,
      {
        availableCount: number;
        totalWindowSlots: number;
        blockedReason: string | null;
        isBlocked: boolean;
        outsideHorizonOnly: boolean;
        hadCandidateInHorizon: boolean;
      }
    >();

    for (let offset = 0; offset <= dateRangeDays; offset++) {
      const dk = addDaysToDateKey(options.fromDate, offset);
      dateSummaryMap.set(dk, {
        availableCount: 0,
        totalWindowSlots: 0,
        blockedReason: null,
        isBlocked: false,
        outsideHorizonOnly: false,
        hadCandidateInHorizon: false,
      });
    }

    const slots: ComputedBookableSlot[] = [];
    const seenStartIso = new Set<string>();

    const totalScanDays = diffDateKeysInDays(scanStartDate, scanEndDate);
    for (let dOffset = 0; dOffset <= totalScanDays; dOffset++) {
      const hostDateKey = addDaysToDateKey(scanStartDate, dOffset);
      const dayEval = this.computeEffectiveDayAvailability(
        hostDateKey,
        state.windows,
        state.exceptions,
      );

      // Record blocked metadata for viewer date if same dateKey exists
      if (dayEval.isBlocked && dateSummaryMap.has(hostDateKey)) {
        const entry = dateSummaryMap.get(hostDateKey)!;
        entry.isBlocked = true;
        entry.blockedReason = dayEval.blockedReason;
      }

      if (dayEval.isBlocked || dayEval.intervals.length === 0) {
        continue;
      }

      for (const iv of dayEval.intervals) {
        const stepMinutes = Math.min(
          60,
          Math.max(
            15,
            iv.slotDurationMinutes ?? state.config.defaultSlotDurationMinutes ?? 30,
          ),
        );

        const ivStartUtc = zonedDateTimeToUtc(hostDateKey, iv.startMinute, hostTz, {
          strict: false,
        });
        const ivEndUtc = zonedDateTimeToUtc(hostDateKey, iv.endMinute, hostTz, {
          strict: false,
        });
        if (!ivStartUtc || !ivEndUtc || ivEndUtc.getTime() <= ivStartUtc.getTime()) {
          continue;
        }

        // Step in host wall-clock minutes first, converting each candidate to UTC strictly
        // to avoid generating non-existent DST spring-forward slots
        for (
          let m = iv.startMinute;
          m + durationMinutes <= iv.endMinute;
          m += stepMinutes
        ) {
          const slotStartUtc = zonedDateTimeToUtc(hostDateKey, m, hostTz, {
            strict: true,
          });
          if (!slotStartUtc) {
            // Non-existent DST spring-forward local time — skip cleanly
            continue;
          }
          const slotEndUtc = new Date(slotStartUtc.getTime() + durationMs);
          if (slotEndUtc.getTime() > ivEndUtc.getTime()) {
            continue;
          }

          // Double-check end wall-clock stays within effective schedule (guards DST transitions)
          const scheduleCheck = this.checkIntervalInsideSchedule(
            slotStartUtc,
            slotEndUtc,
            state,
          );
          if (!scheduleCheck.ok) {
            continue;
          }

          const startIso = slotStartUtc.toISOString();
          if (seenStartIso.has(startIso)) {
            continue;
          }

          const viewerFmt = formatUtcSlotInTimezone(slotStartUtc, slotEndUtc, viewerTz);
          if (
            viewerFmt.date < options.fromDate ||
            viewerFmt.date > options.toDate
          ) {
            continue;
          }

          const summary = dateSummaryMap.get(viewerFmt.date);
          const startMs = slotStartUtc.getTime();
          const endMs = slotEndUtc.getTime();

          if (endMs > maxAllowedEndMs) {
            if (summary) summary.outsideHorizonOnly = true;
            continue;
          }
          if (summary) summary.hadCandidateInHorizon = true;

          if (startMs < minAllowedStartMs) {
            continue;
          }

          if (summary) {
            summary.totalWindowSlots += 1;
          }

          // Check host conflict (including buffer time)
          const hostConflict = hostMeetings.some((mtg) => {
            const mStart = mtg.scheduledStartAt.getTime();
            const mEnd = mtg.scheduledEndAt.getTime();
            return (
              startMs < mEnd + totalBufferMs && endMs + totalBufferMs > mStart
            );
          });
          if (hostConflict) {
            continue;
          }

          // Check student conflict
          const studentConflict = studentMeetings.some((mtg) => {
            const mStart = mtg.scheduledStartAt.getTime();
            const mEnd = mtg.scheduledEndAt.getTime();
            return startMs < mEnd && endMs > mStart;
          });
          if (studentConflict) {
            continue;
          }

          seenStartIso.add(startIso);
          if (summary) {
            summary.availableCount += 1;
          }

          const hostFmt = formatUtcSlotInTimezone(slotStartUtc, slotEndUtc, hostTz);
          slots.push({
            id: `${state.host.hostRole}:${state.host.id}:${startIso}:${durationMinutes}`,
            hostRole: state.host.hostRole,
            hostId: state.host.id,
            hostName: state.host.fullName,
            startAt: startIso,
            endAt: slotEndUtc.toISOString(),
            durationMinutes,
            date: viewerFmt.date,
            endDate: viewerFmt.endDate,
            startTime: viewerFmt.startTime,
            endTime: viewerFmt.endTime,
            timezone: viewerFmt.timezone,
            hostDate: hostFmt.date,
            hostStartTime: hostFmt.startTime,
            hostEndTime: hostFmt.endTime,
            hostTimezone: hostFmt.timezone,
            available: true,
          });
        }
      }
    }

    slots.sort((a, b) => a.startAt.localeCompare(b.startAt));

    const dates: DateAvailabilitySummary[] = [];
    for (const [date, info] of dateSummaryMap.entries()) {
      let status: DateAvailabilityStatus;
      if (info.availableCount > 0) {
        status = 'AVAILABLE';
      } else if (info.isBlocked) {
        status = 'BLOCKED';
      } else if (info.totalWindowSlots > 0) {
        status = 'ALL_BOOKED';
      } else if (info.outsideHorizonOnly && !info.hadCandidateInHorizon) {
        status = 'OUTSIDE_HORIZON';
      } else {
        status = 'UNAVAILABLE';
      }
      dates.push({
        date,
        availableCount: info.availableCount,
        totalWindowSlots: info.totalWindowSlots,
        status,
        blockedReason: info.blockedReason,
      });
    }

    let emptyReason: SlotsEmptyReason = null;
    if (slots.length === 0) {
      if (!hasAnyConfiguredWindows) {
        emptyReason = 'NO_AVAILABILITY_CONFIGURED';
      } else if (dates.length > 0 && dates.every((d) => d.status === 'BLOCKED')) {
        emptyReason = 'DATE_BLOCKED';
      } else if (dates.some((d) => d.status === 'ALL_BOOKED')) {
        emptyReason = 'ALL_SLOTS_BOOKED';
      } else if (dates.length > 0 && dates.every((d) => d.status === 'OUTSIDE_HORIZON')) {
        emptyReason = 'OUTSIDE_HORIZON';
      } else {
        emptyReason = 'NO_AVAILABLE_SLOTS';
      }
    }

    return {
      host: state.host,
      viewerTimezone: viewerTz,
      durationMinutes,
      fromDate: options.fromDate,
      toDate: options.toDate,
      constraints: state.config,
      dates,
      slots,
      emptyReason,
    };
  }

  // =========================================================================
  // TRANSACTIONAL BOOKING VALIDATION (FINAL SERVER-SIDE GATE)
  // =========================================================================

  async validateBookingSlotTx(
    tx: Prisma.TransactionClient,
    params: {
      hostRole: AvailabilityHostRole;
      hostId: string;
      studentId: string;
      startAt: Date;
      endAt: Date;
      excludeMeetingId?: string;
      now?: Date;
    },
  ): Promise<HostScheduleState> {
    const now = params.now ?? new Date();
    const state = await this.loadHostScheduleState(
      tx,
      params.hostRole,
      params.hostId,
      { requireActive: true },
    );

    const roleLabel =
      params.hostRole === AvailabilityHostRole.MENTOR ? 'Mentor' : 'Curator';

    // 1. Minimum advance booking notice & horizon
    const minAllowedStartMs =
      now.getTime() + state.config.minAdvanceBookingMinutes * 60_000;
    if (params.startAt.getTime() < minAllowedStartMs - 60_000) {
      if (state.config.minAdvanceBookingMinutes > 0) {
        throw new BadRequestException(
          `Meetings with this ${roleLabel.toLowerCase()} must be booked at least ${state.config.minAdvanceBookingMinutes} minutes in advance.`,
        );
      }
      throw new BadRequestException('Meeting time must be in the future.');
    }

    const maxAllowedEndMs =
      now.getTime() + state.config.maxBookingHorizonDays * 86_400_000;
    if (params.endAt.getTime() > maxAllowedEndMs) {
      throw new BadRequestException(
        `Meetings cannot be booked more than ${state.config.maxBookingHorizonDays} days in advance.`,
      );
    }

    // 2. Inside effective availability (weekly + temporary - blocked dates/ranges)
    const scheduleCheck = this.checkIntervalInsideSchedule(
      params.startAt,
      params.endAt,
      state,
    );
    if (!scheduleCheck.ok) {
      throw new BadRequestException(scheduleCheck.reason);
    }

    // 3. Direct overlap check for BOTH host and student (across Curator & Mentor meetings)
    const isMentor = params.hostRole === AvailabilityHostRole.MENTOR;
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
          { scheduledStartAt: { lt: params.endAt } },
          { scheduledEndAt: { gt: params.startAt } },
        ],
      },
      select: {
        id: true,
        curatorId: true,
        mentorId: true,
        studentId: true,
      },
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

    // 4. Host buffer time check (only when bufferBefore/bufferAfter is configured)
    const totalBufferMs =
      (state.config.bufferBeforeMinutes + state.config.bufferAfterMinutes) *
      60_000;
    if (totalBufferMs > 0) {
      const bufferedStart = new Date(params.startAt.getTime() - totalBufferMs);
      const bufferedEnd = new Date(params.endAt.getTime() + totalBufferMs);
      const bufferConflict = await tx.meeting.findFirst({
        where: {
          archivedAt: null,
          status: { in: [MeetingStatus.SCHEDULED, MeetingStatus.RESCHEDULED] },
          ...(params.excludeMeetingId
            ? { id: { not: params.excludeMeetingId } }
            : {}),
          ...(isMentor
            ? { mentorId: params.hostId }
            : { curatorId: params.hostId }),
          AND: [
            { scheduledStartAt: { lt: bufferedEnd } },
            { scheduledEndAt: { gt: bufferedStart } },
          ],
        },
        select: { id: true },
      });

      if (bufferConflict) {
        throw new ConflictException(
          `${roleLabel} requires a buffer between meetings; this slot is too close to another meeting.`,
        );
      }
    }

    return state;
  }

  // =========================================================================
  // EXISTING MEETINGS CONFLICT DETECTION ON SCHEDULE CHANGES
  // =========================================================================

  async findAffectedMeetingsForProposedSchedule(
    tx: Prisma.TransactionClient | PrismaService,
    proposedState: HostScheduleState,
    now = new Date(),
  ): Promise<AffectedMeetingInfo[]> {
    const isMentor = proposedState.host.hostRole === AvailabilityHostRole.MENTOR;
    const upcomingMeetings = await tx.meeting.findMany({
      where: {
        ...(isMentor
          ? { mentorId: proposedState.host.id }
          : { curatorId: proposedState.host.id }),
        archivedAt: null,
        status: { in: [MeetingStatus.SCHEDULED, MeetingStatus.RESCHEDULED] },
        scheduledEndAt: { gt: now },
      },
      include: {
        student: {
          select: {
            id: true,
            user: { select: SAFE_USER_SELECT },
          },
        },
      },
      orderBy: { scheduledStartAt: 'asc' },
    });

    const affected: AffectedMeetingInfo[] = [];
    for (const mtg of upcomingMeetings) {
      const check = this.checkIntervalInsideSchedule(
        mtg.scheduledStartAt,
        mtg.scheduledEndAt,
        proposedState,
      );
      if (!check.ok) {
        affected.push({
          id: mtg.id,
          title: mtg.title,
          scheduledStartAt: mtg.scheduledStartAt,
          scheduledEndAt: mtg.scheduledEndAt,
          durationMinutes: mtg.durationMinutes,
          status: mtg.status,
          studentId: mtg.studentId,
          studentName: mtg.student?.user?.fullName || 'Student',
          studentEmail: mtg.student?.user?.email || '',
          reason: check.reason,
        });
      }
    }

    return affected;
  }

  private validateWeeklySlotsInput(
    slots: Array<{
      dayOfWeek: number;
      startMinute: number;
      endMinute: number;
      slotDurationMinutes?: number;
      isActive?: boolean;
    }>,
  ) {
    const activeByDay = new Map<number, Array<{ startMinute: number; endMinute: number }>>();
    for (const slot of slots) {
      if (slot.endMinute <= slot.startMinute) {
        throw new BadRequestException(
          'Availability end time must be later than start time.',
        );
      }
      if (slot.isActive !== false) {
        const list = activeByDay.get(slot.dayOfWeek) ?? [];
        list.push({ startMinute: slot.startMinute, endMinute: slot.endMinute });
        activeByDay.set(slot.dayOfWeek, list);
      }
    }

    for (const [, ranges] of activeByDay.entries()) {
      const sorted = [...ranges].sort((a, b) => a.startMinute - b.startMinute);
      for (let i = 1; i < sorted.length; i++) {
        if (sorted[i].startMinute < sorted[i - 1].endMinute) {
          throw new BadRequestException(
            `Overlapping time ranges (${formatMinuteToHHMM(sorted[i - 1].startMinute)}–${formatMinuteToHHMM(sorted[i - 1].endMinute)} and ${formatMinuteToHHMM(sorted[i].startMinute)}–${formatMinuteToHHMM(sorted[i].endMinute)}) are not allowed on the same day.`,
          );
        }
      }
    }
  }

  private validateExceptionInput(dto: CreateAvailabilityExceptionDto) {
    if (!isValidDateKey(dto.date)) {
      throw new BadRequestException('Invalid date format. Expected YYYY-MM-DD.');
    }
    if (dto.type === AvailabilityExceptionType.BLOCKED_DATE) {
      if (dto.endDate) {
        if (!isValidDateKey(dto.endDate)) {
          throw new BadRequestException('Invalid endDate format. Expected YYYY-MM-DD.');
        }
        if (dto.endDate < dto.date) {
          throw new BadRequestException('endDate cannot be earlier than date.');
        }
        if (diffDateKeysInDays(dto.date, dto.endDate) > 60) {
          throw new BadRequestException('A single blocked date range cannot exceed 60 days.');
        }
      }
      return;
    }

    // BLOCKED_RANGE or TEMPORARY_AVAILABILITY
    if (dto.startMinute === undefined || dto.endMinute === undefined) {
      throw new BadRequestException(
        'startMinute and endMinute are required for time-range exceptions.',
      );
    }
    if (dto.endMinute <= dto.startMinute) {
      throw new BadRequestException('End time must be later than start time.');
    }
  }

  // =========================================================================
  // PUBLIC SERVICE OPERATIONS (CALLED BY CONTROLLERS & MEETINGS SERVICE)
  // =========================================================================

  async getAvailability(
    actor: AuthenticatedUser,
    query: GetAvailabilityQueryDto,
  ) {
    const now = new Date();
    const horizon = new Date(now.getTime() + 60 * 24 * 60 * 60 * 1000);
    const todayKey = getZonedDateParts(now, 'UTC').dateKey;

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

      const [curatorState, mentorState] = await Promise.all([
        assignedPrimary
          ? this.loadHostScheduleState(
              this.prisma,
              AvailabilityHostRole.CURATOR,
              assignedPrimary.curatorId,
              { requireActive: true, fromDateKey: addDaysToDateKey(todayKey, -1) },
            ).catch(() => null)
          : Promise.resolve(null),
        assignedMentor
          ? this.loadHostScheduleState(
              this.prisma,
              AvailabilityHostRole.MENTOR,
              assignedMentor.mentorId,
              { requireActive: true, fromDateKey: addDaysToDateKey(todayKey, -1) },
            ).catch(() => null)
          : Promise.resolve(null),
      ]);

      const [curatorBusyMeetings, mentorBusyMeetings] = await Promise.all([
        curatorState
          ? this.prisma.meeting.findMany({
              where: {
                curatorId: curatorState.host.id,
                archivedAt: null,
                status: { in: [MeetingStatus.SCHEDULED, MeetingStatus.RESCHEDULED] },
                scheduledEndAt: { gte: now },
                scheduledStartAt: { lte: horizon },
              },
              select: { scheduledStartAt: true, scheduledEndAt: true },
              orderBy: { scheduledStartAt: 'asc' },
            })
          : Promise.resolve([]),
        mentorState
          ? this.prisma.meeting.findMany({
              where: {
                mentorId: mentorState.host.id,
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
          ? mentorState
            ? 'MENTOR'
            : null
          : query.hostRole === 'CURATOR' || query.curatorId
            ? curatorState
              ? 'CURATOR'
              : null
            : curatorState
              ? 'CURATOR'
              : mentorState
                ? 'MENTOR'
                : null;

      return {
        activeHostRole,
        curator: curatorState
          ? {
              id: curatorState.host.id,
              fullName: curatorState.host.fullName,
              timezone: curatorState.config.timezone,
            }
          : null,
        mentor: mentorState
          ? {
              id: mentorState.host.id,
              fullName: mentorState.host.fullName,
              timezone: mentorState.config.timezone,
            }
          : null,
        config:
          activeHostRole === 'MENTOR'
            ? mentorState?.config ?? null
            : curatorState?.config ?? null,
        curatorConfig: curatorState?.config ?? null,
        mentorConfig: mentorState?.config ?? null,
        windows:
          activeHostRole === 'MENTOR'
            ? mentorState?.windows ?? []
            : curatorState?.windows ?? [],
        busyIntervals:
          activeHostRole === 'MENTOR'
            ? mentorBusyIntervals
            : curatorBusyIntervals,
        exceptions:
          activeHostRole === 'MENTOR'
            ? mentorState?.exceptions ?? []
            : curatorState?.exceptions ?? [],
        curatorWindows: curatorState?.windows ?? [],
        curatorBusyIntervals,
        curatorExceptions: curatorState?.exceptions ?? [],
        mentorWindows: mentorState?.windows ?? [],
        mentorBusyIntervals,
        mentorExceptions: mentorState?.exceptions ?? [],
      };
    }

    // CURATOR, MENTOR, or ADMIN reading a host schedule
    const target = this.resolveEditableHostTarget(actor, {
      hostRole: query.hostRole,
      curatorId: query.curatorId,
      mentorId: query.mentorId,
    });

    const state = await this.loadHostScheduleState(
      this.prisma,
      target.hostRole,
      target.profileId,
      { requireActive: actor.role !== UserRole.ADMIN },
    );

    const isMentor = target.hostRole === AvailabilityHostRole.MENTOR;
    const busyMeetings = await this.prisma.meeting.findMany({
      where: {
        ...(isMentor ? { mentorId: state.host.id } : { curatorId: state.host.id }),
        archivedAt: null,
        status: { in: [MeetingStatus.SCHEDULED, MeetingStatus.RESCHEDULED] },
        scheduledEndAt: { gte: now },
        scheduledStartAt: { lte: horizon },
      },
      select: { scheduledStartAt: true, scheduledEndAt: true },
      orderBy: { scheduledStartAt: 'asc' },
    });

    const hostInfo = {
      id: state.host.id,
      fullName: state.host.fullName,
      timezone: state.config.timezone,
    };

    const existingConflicts = await this.findAffectedMeetingsForProposedSchedule(
      this.prisma,
      state,
      now,
    );

    return {
      activeHostRole: target.hostRole,
      host: state.host,
      curator: isMentor ? (actor.role === UserRole.MENTOR ? hostInfo : null) : hostInfo,
      mentor: isMentor ? hostInfo : null,
      config: state.config,
      windows: state.windows,
      exceptions: state.exceptions,
      busyIntervals: busyMeetings.map((m) => ({
        startAt: m.scheduledStartAt,
        endAt: m.scheduledEndAt,
      })),
      existingConflicts,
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
    const todayInViewer = getZonedDateParts(now, viewerTimezone).dateKey;

    const fromDate = query.date || query.fromDate || todayInViewer;
    const toDate =
      query.date ||
      query.toDate ||
      addDaysToDateKey(fromDate, 13);

    if (!isValidDateKey(fromDate) || !isValidDateKey(toDate)) {
      throw new BadRequestException('fromDate and toDate must be valid YYYY-MM-DD dates.');
    }
    if (toDate < fromDate) {
      throw new BadRequestException('toDate cannot be earlier than fromDate.');
    }
    if (diffDateKeysInDays(fromDate, toDate) > MAX_SLOT_RANGE_DAYS) {
      throw new BadRequestException(
        `Date range cannot exceed ${MAX_SLOT_RANGE_DAYS} days.`,
      );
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

      const buildUnassignedResponse = (
        durationMinutes: number,
      ): HostSlotsResponse => ({
        host: null,
        viewerTimezone,
        durationMinutes,
        fromDate,
        toDate,
        constraints: null,
        dates: [],
        slots: [],
        emptyReason: 'UNASSIGNED',
      });

      const computeRoleSlots = async (
        hostRole: AvailabilityHostRole,
        profileId: string | null | undefined,
      ): Promise<HostSlotsResponse> => {
        if (!profileId) {
          return buildUnassignedResponse(query.durationMinutes ?? 30);
        }
        try {
          const state = await this.loadHostScheduleState(
            this.prisma,
            hostRole,
            profileId,
            { requireActive: false },
          );
          const dur =
            query.durationMinutes ?? state.config.defaultSlotDurationMinutes ?? 30;
          return this.computeBookableSlotsForHost(state, {
            fromDate,
            toDate,
            durationMinutes: dur,
            viewerTimezone,
            studentId: actor.studentProfileId,
            excludeMeetingId: query.excludeMeetingId,
            now,
          });
        } catch {
          return buildUnassignedResponse(query.durationMinutes ?? 30);
        }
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
          ? computeRoleSlots(
              AvailabilityHostRole.CURATOR,
              assignedPrimary?.curatorId,
            )
          : Promise.resolve(null),
        wantMentor
          ? computeRoleSlots(
              AvailabilityHostRole.MENTOR,
              assignedMentor?.mentorId,
            )
          : Promise.resolve(null),
      ]);

      const primary =
        query.hostRole === 'MENTOR' || query.mentorId
          ? mentorSlots
          : curatorSlots ?? mentorSlots;

      return {
        viewerTimezone,
        fromDate,
        toDate,
        host: primary?.host ?? null,
        durationMinutes: primary?.durationMinutes ?? query.durationMinutes ?? 30,
        constraints: primary?.constraints ?? null,
        dates: primary?.dates ?? [],
        slots: primary?.slots ?? [],
        emptyReason: primary?.emptyReason ?? 'UNASSIGNED',
        curatorSlots,
        mentorSlots,
      };
    }

    // CURATOR, MENTOR, or ADMIN requesting slots for a host (preview or booking for a student)
    const target = this.resolveEditableHostTarget(actor, {
      hostRole: query.hostRole,
      curatorId: query.curatorId,
      mentorId: query.mentorId,
    });

    const state = await this.loadHostScheduleState(
      this.prisma,
      target.hostRole,
      target.profileId,
      { requireActive: false },
    );
    const dur =
      query.durationMinutes ?? state.config.defaultSlotDurationMinutes ?? 30;

    return this.computeBookableSlotsForHost(state, {
      fromDate,
      toDate,
      durationMinutes: dur,
      viewerTimezone,
      studentId: query.studentId ?? null,
      excludeMeetingId: query.excludeMeetingId ?? null,
      now,
    });
  }

  async previewConflicts(
    actor: AuthenticatedUser,
    dto: PreviewAvailabilityConflictsDto,
  ) {
    const target = this.resolveEditableHostTarget(actor, {
      hostRole: dto.hostRole,
      curatorId: dto.curatorId,
      mentorId: dto.mentorId,
    });

    const currentState = await this.loadHostScheduleState(
      this.prisma,
      target.hostRole,
      target.profileId,
      { requireActive: false },
    );

    let nextTimezone = currentState.config.timezone;
    if (dto.timezone !== undefined) {
      if (!isValidIanaTimezone(dto.timezone)) {
        throw new BadRequestException(`Invalid IANA timezone "${dto.timezone}".`);
      }
      nextTimezone = dto.timezone.trim();
    }

    let nextWindows = currentState.windows;
    if (dto.slots !== undefined) {
      this.validateWeeklySlotsInput(dto.slots);
      nextWindows = dto.slots.map((s) => ({
        dayOfWeek: s.dayOfWeek,
        startMinute: s.startMinute,
        endMinute: s.endMinute,
        slotDurationMinutes: s.slotDurationMinutes ?? 30,
        isActive: s.isActive !== false,
      }));
    }

    let nextExceptions = [...currentState.exceptions];
    if (dto.removeExceptionId) {
      nextExceptions = nextExceptions.filter(
        (ex) => ex.id !== dto.removeExceptionId,
      );
    }
    if (dto.addException) {
      this.validateExceptionInput(dto.addException);
      nextExceptions.push({
        id: 'preview-new',
        hostRole: target.hostRole,
        type: dto.addException.type,
        date: dto.addException.date,
        endDate:
          dto.addException.type === AvailabilityExceptionType.BLOCKED_DATE
            ? dto.addException.endDate || null
            : null,
        startMinute:
          dto.addException.type === AvailabilityExceptionType.BLOCKED_DATE
            ? null
            : dto.addException.startMinute ?? null,
        endMinute:
          dto.addException.type === AvailabilityExceptionType.BLOCKED_DATE
            ? null
            : dto.addException.endMinute ?? null,
        slotDurationMinutes: dto.addException.slotDurationMinutes ?? null,
        reason: dto.addException.reason ?? null,
        isHoliday: Boolean(dto.addException.isHoliday),
      });
    }

    const proposedState: HostScheduleState = {
      ...currentState,
      host: { ...currentState.host, timezone: nextTimezone },
      config: {
        ...currentState.config,
        timezone: nextTimezone,
        isConfigured: true,
        usingDefaultSchedule: false,
      },
      windows: nextWindows,
      exceptions: nextExceptions,
    };

    const affectedMeetings = await this.findAffectedMeetingsForProposedSchedule(
      this.prisma,
      proposedState,
    );

    return {
      hasConflicts: affectedMeetings.length > 0,
      affectedMeetings,
    };
  }

  async updateAvailability(
    actor: AuthenticatedUser,
    dto: UpdateAvailabilityDto,
  ) {
    const target = this.resolveEditableHostTarget(actor, {
      hostRole: dto.hostRole,
      curatorId: dto.curatorId,
      mentorId: dto.mentorId,
    });

    this.validateWeeklySlotsInput(dto.slots);

    if (dto.timezone !== undefined && !isValidIanaTimezone(dto.timezone)) {
      throw new BadRequestException(`Invalid IANA timezone "${dto.timezone}".`);
    }

    const isMentor = target.hostRole === AvailabilityHostRole.MENTOR;

    const result = await this.prisma.$transaction(async (tx) => {
      const currentState = await this.loadHostScheduleState(
        tx,
        target.hostRole,
        target.profileId,
        { requireActive: false },
      );

      const nextTimezone = dto.timezone
        ? dto.timezone.trim()
        : currentState.config.timezone;

      const nextConfig: ScheduleConfigView = {
        timezone: nextTimezone,
        defaultSlotDurationMinutes:
          dto.defaultSlotDurationMinutes ??
          currentState.config.defaultSlotDurationMinutes,
        bufferBeforeMinutes:
          dto.bufferBeforeMinutes ?? currentState.config.bufferBeforeMinutes,
        bufferAfterMinutes:
          dto.bufferAfterMinutes ?? currentState.config.bufferAfterMinutes,
        minAdvanceBookingMinutes:
          dto.minAdvanceBookingMinutes ??
          currentState.config.minAdvanceBookingMinutes,
        maxBookingHorizonDays:
          dto.maxBookingHorizonDays ??
          currentState.config.maxBookingHorizonDays,
        isConfigured: true,
        usingDefaultSchedule: false,
      };

      const nextWindows: WeeklyAvailabilityWindow[] = dto.slots.map((s) => ({
        dayOfWeek: s.dayOfWeek,
        startMinute: s.startMinute,
        endMinute: s.endMinute,
        slotDurationMinutes:
          s.slotDurationMinutes ?? nextConfig.defaultSlotDurationMinutes,
        isActive: s.isActive !== false,
      }));

      // Protect existing meetings: NEVER delete or cancel them; require explicit acknowledgement on conflict!
      const proposedState: HostScheduleState = {
        ...currentState,
        host: { ...currentState.host, timezone: nextTimezone },
        config: nextConfig,
        windows: nextWindows,
      };
      const affectedMeetings = await this.findAffectedMeetingsForProposedSchedule(
        tx,
        proposedState,
      );

      if (affectedMeetings.length > 0 && !dto.acknowledgeConflicts) {
        throw new ConflictException({
          code: 'AVAILABILITY_MEETING_CONFLICT',
          message:
            'This availability change conflicts with existing scheduled meetings. Existing meetings will not be cancelled automatically. Review the affected meetings and confirm to save.',
          affectedMeetings,
        });
      }

      if (isMentor) {
        await tx.mentorAvailability.deleteMany({
          where: { mentorId: target.profileId },
        });
        if (nextWindows.length > 0) {
          await tx.mentorAvailability.createMany({
            data: nextWindows.map((s) => ({
              mentorId: target.profileId,
              dayOfWeek: s.dayOfWeek,
              startMinute: s.startMinute,
              endMinute: s.endMinute,
              slotDurationMinutes: s.slotDurationMinutes,
              isActive: s.isActive,
            })),
          });
        }
      } else {
        await tx.curatorAvailability.deleteMany({
          where: { curatorId: target.profileId },
        });
        if (nextWindows.length > 0) {
          await tx.curatorAvailability.createMany({
            data: nextWindows.map((s) => ({
              curatorId: target.profileId,
              dayOfWeek: s.dayOfWeek,
              startMinute: s.startMinute,
              endMinute: s.endMinute,
              slotDurationMinutes: s.slotDurationMinutes,
              isActive: s.isActive,
            })),
          });
        }
      }

      // Upsert schedule configuration
      if (tx.availabilityScheduleConfig?.upsert) {
        await tx.availabilityScheduleConfig.upsert({
          where: isMentor
            ? { mentorId: target.profileId }
            : { curatorId: target.profileId },
          create: {
            hostRole: target.hostRole,
            curatorId: isMentor ? null : target.profileId,
            mentorId: isMentor ? target.profileId : null,
            timezone: nextConfig.timezone,
            defaultSlotDurationMinutes: nextConfig.defaultSlotDurationMinutes,
            bufferBeforeMinutes: nextConfig.bufferBeforeMinutes,
            bufferAfterMinutes: nextConfig.bufferAfterMinutes,
            minAdvanceBookingMinutes: nextConfig.minAdvanceBookingMinutes,
            maxBookingHorizonDays: nextConfig.maxBookingHorizonDays,
            isConfigured: true,
          },
          update: {
            timezone: nextConfig.timezone,
            defaultSlotDurationMinutes: nextConfig.defaultSlotDurationMinutes,
            bufferBeforeMinutes: nextConfig.bufferBeforeMinutes,
            bufferAfterMinutes: nextConfig.bufferAfterMinutes,
            minAdvanceBookingMinutes: nextConfig.minAdvanceBookingMinutes,
            maxBookingHorizonDays: nextConfig.maxBookingHorizonDays,
            isConfigured: true,
          },
        });
      }

      // Keep user's configured timezone in sync when explicitly updated
      if (dto.timezone && tx.user?.update) {
        await tx.user.update({
          where: { id: currentState.host.userId },
          data: { timezone: nextConfig.timezone },
        });
      }

      if (tx.activityLog?.create) {
        await tx.activityLog.create({
          data: {
            actorUserId: actor.id,
            curatorId: isMentor ? null : target.profileId,
            mentorId: isMentor ? target.profileId : null,
            category: 'meeting',
            actionType: isMentor
              ? 'MENTOR_AVAILABILITY_UPDATED'
              : 'CURATOR_AVAILABILITY_UPDATED',
            actionDescription: `${actor.fullName} updated ${isMentor ? 'mentor' : 'curator'} meeting availability (${nextWindows.length} range(s), tz: ${nextConfig.timezone})`,
            entityType: isMentor ? 'mentor_profile' : 'curator_profile',
            entityId: target.profileId,
          },
        });
      }

      return { affectedMeetings };
    });

    const refreshed = await this.getAvailability(actor, {
      hostRole: target.hostRole,
      curatorId: isMentor ? undefined : target.profileId,
      mentorId: isMentor ? target.profileId : undefined,
    });

    return {
      ...refreshed,
      preservedAffectedMeetings: result.affectedMeetings,
    };
  }

  async createException(
    actor: AuthenticatedUser,
    dto: CreateAvailabilityExceptionDto,
  ) {
    const target = this.resolveEditableHostTarget(actor, {
      hostRole: dto.hostRole,
      curatorId: dto.curatorId,
      mentorId: dto.mentorId,
    });

    this.validateExceptionInput(dto);

    const isMentor = target.hostRole === AvailabilityHostRole.MENTOR;

    const { exception, affectedMeetings } = await this.prisma.$transaction(
      async (tx) => {
        const currentState = await this.loadHostScheduleState(
          tx,
          target.hostRole,
          target.profileId,
          { requireActive: false },
        );

        const candidateException: AvailabilityExceptionView = {
          id: 'new',
          hostRole: target.hostRole,
          type: dto.type,
          date: dto.date,
          endDate:
            dto.type === AvailabilityExceptionType.BLOCKED_DATE
              ? dto.endDate || null
              : null,
          startMinute:
            dto.type === AvailabilityExceptionType.BLOCKED_DATE
              ? null
              : dto.startMinute ?? null,
          endMinute:
            dto.type === AvailabilityExceptionType.BLOCKED_DATE
              ? null
              : dto.endMinute ?? null,
          slotDurationMinutes:
            dto.type === AvailabilityExceptionType.TEMPORARY_AVAILABILITY
              ? dto.slotDurationMinutes ?? null
              : null,
          reason: dto.reason?.trim() || null,
          isHoliday:
            dto.type === AvailabilityExceptionType.BLOCKED_DATE
              ? Boolean(dto.isHoliday)
              : false,
        };

        const proposedState: HostScheduleState = {
          ...currentState,
          exceptions: [...currentState.exceptions, candidateException],
        };

        const conflicts =
          dto.type === AvailabilityExceptionType.TEMPORARY_AVAILABILITY
            ? []
            : await this.findAffectedMeetingsForProposedSchedule(
                tx,
                proposedState,
              );

        if (conflicts.length > 0 && !dto.acknowledgeConflicts) {
          throw new ConflictException({
            code: 'AVAILABILITY_MEETING_CONFLICT',
            message:
              'Blocking this date or time range conflicts with existing scheduled meetings. Existing meetings will not be cancelled automatically. Review the affected meetings and confirm to continue.',
            affectedMeetings: conflicts,
          });
        }

        const created = await tx.availabilityException.create({
          data: {
            hostRole: target.hostRole,
            curatorId: isMentor ? null : target.profileId,
            mentorId: isMentor ? target.profileId : null,
            type: candidateException.type,
            date: candidateException.date,
            endDate: candidateException.endDate,
            startMinute: candidateException.startMinute,
            endMinute: candidateException.endMinute,
            slotDurationMinutes: candidateException.slotDurationMinutes,
            reason: candidateException.reason,
            isHoliday: candidateException.isHoliday,
            createdById: actor.id,
          },
        });

        if (tx.activityLog?.create) {
          await tx.activityLog.create({
            data: {
              actorUserId: actor.id,
              curatorId: isMentor ? null : target.profileId,
              mentorId: isMentor ? target.profileId : null,
              category: 'meeting',
              actionType: 'AVAILABILITY_EXCEPTION_CREATED',
              actionDescription: `${actor.fullName} added ${dto.type} on ${dto.date}${dto.endDate ? `..${dto.endDate}` : ''}`,
              entityType: 'availability_exception',
              entityId: created.id,
            },
          });
        }

        return { exception: created, affectedMeetings: conflicts };
      },
    );

    return {
      exception,
      preservedAffectedMeetings: affectedMeetings,
    };
  }

  async deleteException(
    actor: AuthenticatedUser,
    exceptionId: string,
    acknowledgeConflicts = false,
  ) {
    const existing = await this.prisma.availabilityException.findUnique({
      where: { id: exceptionId },
    });
    if (!existing) {
      throw new NotFoundException(
        `Availability exception "${exceptionId}" not found.`,
      );
    }

    // Enforce strict role-aware ownership
    this.resolveEditableHostTarget(actor, {
      hostRole: existing.hostRole,
      curatorId: existing.curatorId,
      mentorId: existing.mentorId,
    });

    const profileId =
      existing.hostRole === AvailabilityHostRole.MENTOR
        ? existing.mentorId!
        : existing.curatorId!;

    const affectedMeetings = await this.prisma.$transaction(async (tx) => {
      let conflicts: AffectedMeetingInfo[] = [];

      // Removing TEMPORARY_AVAILABILITY could orphan an existing meeting booked in that window
      if (existing.type === AvailabilityExceptionType.TEMPORARY_AVAILABILITY) {
        const currentState = await this.loadHostScheduleState(
          tx,
          existing.hostRole,
          profileId,
          { requireActive: false },
        );
        const proposedState: HostScheduleState = {
          ...currentState,
          exceptions: currentState.exceptions.filter(
            (ex) => ex.id !== exceptionId,
          ),
        };
        conflicts = await this.findAffectedMeetingsForProposedSchedule(
          tx,
          proposedState,
        );
        if (conflicts.length > 0 && !acknowledgeConflicts) {
          throw new ConflictException({
            code: 'AVAILABILITY_MEETING_CONFLICT',
            message:
              'Removing this temporary availability conflicts with existing scheduled meetings. Existing meetings will not be cancelled automatically.',
            affectedMeetings: conflicts,
          });
        }
      }

      await tx.availabilityException.delete({ where: { id: exceptionId } });

      if (tx.activityLog?.create) {
        await tx.activityLog.create({
          data: {
            actorUserId: actor.id,
            curatorId: existing.curatorId,
            mentorId: existing.mentorId,
            category: 'meeting',
            actionType: 'AVAILABILITY_EXCEPTION_DELETED',
            actionDescription: `${actor.fullName} removed ${existing.type} on ${existing.date}`,
            entityType: 'availability_exception',
            entityId: exceptionId,
          },
        });
      }

      return conflicts;
    });

    return {
      deletedId: exceptionId,
      preservedAffectedMeetings: affectedMeetings,
    };
  }

  // =========================================================================
  // ADMIN OVERVIEW (CURATORS & MENTORS SEPARATED WITH CONFLICT DETECTION)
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
    const todayKey = getZonedDateParts(now, 'UTC').dateKey;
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
      profileId: string,
    ) => {
      const state = await this.loadHostScheduleState(
        this.prisma,
        hostRole,
        profileId,
        { requireActive: false, fromDateKey: addDaysToDateKey(todayKey, -1) },
      );

      const isMentor = hostRole === AvailabilityHostRole.MENTOR;
      const upcomingMeetings = await this.prisma.meeting.findMany({
        where: {
          ...(isMentor ? { mentorId: profileId } : { curatorId: profileId }),
          archivedAt: null,
          status: { in: [MeetingStatus.SCHEDULED, MeetingStatus.RESCHEDULED] },
          scheduledEndAt: { gt: now },
        },
        include: {
          student: { select: { id: true, user: { select: SAFE_USER_SELECT } } },
        },
        orderBy: { scheduledStartAt: 'asc' },
        take: 25,
      });

      // Detect schedule conflicts: meetings outside availability / on blocked dates OR overlapping meetings
      const conflicts: Array<{
        meetingId: string;
        title: string;
        scheduledStartAt: Date;
        scheduledEndAt: Date;
        studentName: string;
        type: 'OUTSIDE_AVAILABILITY' | 'OVERLAP';
        reason: string;
      }> = [];

      for (let i = 0; i < upcomingMeetings.length; i++) {
        const mtg = upcomingMeetings[i];
        const check = this.checkIntervalInsideSchedule(
          mtg.scheduledStartAt,
          mtg.scheduledEndAt,
          state,
        );
        if (!check.ok) {
          conflicts.push({
            meetingId: mtg.id,
            title: mtg.title,
            scheduledStartAt: mtg.scheduledStartAt,
            scheduledEndAt: mtg.scheduledEndAt,
            studentName: mtg.student?.user?.fullName || 'Student',
            type: 'OUTSIDE_AVAILABILITY',
            reason: check.reason,
          });
        }
        // Check overlap with next meeting
        if (i + 1 < upcomingMeetings.length) {
          const nextMtg = upcomingMeetings[i + 1];
          if (nextMtg.scheduledStartAt < mtg.scheduledEndAt) {
            conflicts.push({
              meetingId: nextMtg.id,
              title: nextMtg.title,
              scheduledStartAt: nextMtg.scheduledStartAt,
              scheduledEndAt: nextMtg.scheduledEndAt,
              studentName: nextMtg.student?.user?.fullName || 'Student',
              type: 'OVERLAP',
              reason: `Overlaps with "${mtg.title}"`,
            });
          }
        }
      }

      return {
        host: state.host,
        config: state.config,
        windows: state.windows,
        exceptions: state.exceptions,
        blockedDatesCount: state.exceptions.filter(
          (e) =>
            e.type === AvailabilityExceptionType.BLOCKED_DATE ||
            e.type === AvailabilityExceptionType.BLOCKED_RANGE,
        ).length,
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
        conflicts,
        hasConflicts: conflicts.length > 0,
      };
    };

    const filteredCurators = curatorProfiles.filter((c) =>
      filterBySearch(c.user.fullName, c.user.email ?? ''),
    );
    const filteredMentors = mentorProfiles.filter((m) =>
      filterBySearch(m.user.fullName, m.user.email ?? ''),
    );

    const [curators, mentors] = await Promise.all([
      Promise.all(
        filteredCurators.map((c) =>
          buildHostOverview(AvailabilityHostRole.CURATOR, c.id),
        ),
      ),
      Promise.all(
        filteredMentors.map((m) =>
          buildHostOverview(AvailabilityHostRole.MENTOR, m.id),
        ),
      ),
    ]);

    return {
      summary: {
        totalCurators: curators.length,
        totalMentors: mentors.length,
        totalConflicts:
          curators.reduce((sum, c) => sum + c.conflicts.length, 0) +
          mentors.reduce((sum, m) => sum + m.conflicts.length, 0),
        curatorsWithConflicts: curators.filter((c) => c.hasConflicts).length,
        mentorsWithConflicts: mentors.filter((m) => m.hasConflicts).length,
      },
      curators,
      mentors,
    };
  }
}
