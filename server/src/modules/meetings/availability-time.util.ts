export interface ZonedDateParts {
  year: number;
  month: number;
  day: number;
  dayOfWeek: number; // 0 = Sun .. 6 = Sat
  hour: number;
  minute: number;
  minuteOfDay: number;
  dateKey: string; // YYYY-MM-DD
}

export interface MinuteInterval {
  startMinute: number;
  endMinute: number;
  slotDurationMinutes?: number;
}

const DATE_KEY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const WEEKDAY_MAP: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

export function isValidDateKey(value: unknown): value is string {
  if (typeof value !== 'string' || !DATE_KEY_REGEX.test(value)) {
    return false;
  }
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function isValidIanaTimezone(tz: unknown): tz is string {
  if (typeof tz !== 'string' || !tz.trim()) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz.trim() }).format(new Date(0));
    return true;
  } catch {
    return false;
  }
}

export function normalizeTimezone(
  tz?: string | null,
  fallback = 'UTC',
): string {
  const trimmed = typeof tz === 'string' ? tz.trim() : '';
  if (trimmed && isValidIanaTimezone(trimmed)) {
    return trimmed;
  }
  if (isValidIanaTimezone(fallback)) {
    return fallback;
  }
  return 'UTC';
}

export function formatMinuteToHHMM(minute: number): string {
  const clamped = Math.max(0, Math.min(1440, Math.round(minute)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function addDaysToDateKey(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function diffDateKeysInDays(fromDateKey: string, toDateKey: string): number {
  const [y1, m1, d1] = fromDateKey.split('-').map(Number);
  const [y2, m2, d2] = toDateKey.split('-').map(Number);
  const ms1 = Date.UTC(y1, m1 - 1, d1);
  const ms2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((ms2 - ms1) / 86_400_000);
}

export function getDayOfWeekFromDateKey(dateKey: string): number {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function getZonedDateParts(date: Date, timezone: string): ZonedDateParts {
  const safeTz = normalizeTimezone(timezone, 'UTC');
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone: safeTz,
    weekday: 'short',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const parts = dtf.formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value || '';
  const year = Number(get('year'));
  const month = Number(get('month'));
  const day = Number(get('day'));
  const hour = Number(get('hour')) % 24;
  const minute = Number(get('minute'));
  const weekdayStr = get('weekday');

  return {
    year,
    month,
    day,
    dayOfWeek: WEEKDAY_MAP[weekdayStr] ?? date.getUTCDay(),
    hour,
    minute,
    minuteOfDay: hour * 60 + minute,
    dateKey: `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
  };
}

/**
 * Returns the UTC offset in minutes for `timezone` at UTC instant `utcDate`.
 * Positive for zones east of UTC (e.g., Asia/Bishkek = +360),
 * negative for zones west of UTC (e.g., America/New_York = -300 or -240).
 */
export function getTimezoneOffsetMinutesAt(utcDate: Date, timezone: string): number {
  const safeTz = normalizeTimezone(timezone, 'UTC');
  if (safeTz === 'UTC') return 0;
  const parts = getZonedDateParts(utcDate, safeTz);
  const asUtcMs = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    0,
    0,
  );
  const flooredUtcMs = Math.floor(utcDate.getTime() / 60_000) * 60_000;
  return Math.round((asUtcMs - flooredUtcMs) / 60_000);
}

/**
 * Converts a wall-clock local date + minuteOfDay in an IANA `timezone`
 * into an exact UTC `Date`, properly handling DST transitions.
 *
 * - Supports minuteOfDay = 1440 (midnight end-of-day -> next date 00:00).
 * - If a spring-forward DST gap makes the exact local wall-clock time non-existent,
 *   returns `null` when `strict = true`, or shifts forward to the next valid instant when `strict = false`.
 */
export function zonedDateTimeToUtc(
  dateKey: string,
  minuteOfDay: number,
  timezone: string,
  options?: { strict?: boolean },
): Date | null {
  const safeTz = normalizeTimezone(timezone, 'UTC');
  let targetDateKey = dateKey;
  let targetMinute = minuteOfDay;

  if (targetMinute === 1440) {
    targetDateKey = addDaysToDateKey(dateKey, 1);
    targetMinute = 0;
  }

  const [y, m, d] = targetDateKey.split('-').map(Number);
  const hour = Math.floor(targetMinute / 60);
  const minute = targetMinute % 60;

  // Wall-clock timestamp treated as if UTC
  const wallAsUtcMs = Date.UTC(y, m - 1, d, hour, minute, 0, 0);

  if (safeTz === 'UTC') {
    return new Date(wallAsUtcMs);
  }

  // Iterative fixed-point offset resolution (converges in 2-3 steps even across DST boundaries)
  let guessMs = wallAsUtcMs;
  for (let i = 0; i < 4; i++) {
    const offsetMin = getTimezoneOffsetMinutesAt(new Date(guessMs), safeTz);
    const nextMs = wallAsUtcMs - offsetMin * 60_000;
    if (nextMs === guessMs) break;
    guessMs = nextMs;
  }

  const candidate = new Date(guessMs);
  const verified = getZonedDateParts(candidate, safeTz);
  if (
    verified.dateKey === targetDateKey &&
    verified.minuteOfDay === targetMinute
  ) {
    // Check fall-back ambiguity: if 1 hour earlier ALSO maps to the same wall clock,
    // pick the earlier (DST) occurrence deterministically so slots never jump backwards.
    const earlierCandidate = new Date(guessMs - 60 * 60_000);
    const earlierVerified = getZonedDateParts(earlierCandidate, safeTz);
    if (
      earlierVerified.dateKey === targetDateKey &&
      earlierVerified.minuteOfDay === targetMinute
    ) {
      return earlierCandidate;
    }
    return candidate;
  }

  // Spring-forward DST gap: wall-clock time doesn't exist in this timezone on this date.
  if (options?.strict) {
    return null;
  }

  // Advance minute-by-minute (up to 120 min) to find the first valid instant after the DST jump
  const offsetBefore = getTimezoneOffsetMinutesAt(
    new Date(wallAsUtcMs - 3 * 3600_000),
    safeTz,
  );
  const offsetAfter = getTimezoneOffsetMinutesAt(
    new Date(wallAsUtcMs + 3 * 3600_000),
    safeTz,
  );
  const shiftMin = Math.max(0, offsetAfter - offsetBefore);
  return new Date(wallAsUtcMs - offsetAfter * 60_000 + shiftMin * 60_000);
}

/**
 * Merges overlapping or contiguous intervals, preserving the smallest slotDurationMinutes
 * when two intervals merge.
 */
export function mergeMinuteIntervals(intervals: MinuteInterval[]): MinuteInterval[] {
  const valid = intervals
    .filter((i) => i.endMinute > i.startMinute)
    .map((i) => ({
      startMinute: Math.max(0, Math.min(1440, i.startMinute)),
      endMinute: Math.max(0, Math.min(1440, i.endMinute)),
      slotDurationMinutes: i.slotDurationMinutes,
    }))
    .sort((a, b) => a.startMinute - b.startMinute || a.endMinute - b.endMinute);

  if (valid.length === 0) return [];

  const merged: MinuteInterval[] = [{ ...valid[0] }];
  for (let idx = 1; idx < valid.length; idx++) {
    const cur = valid[idx];
    const last = merged[merged.length - 1];
    if (cur.startMinute <= last.endMinute) {
      last.endMinute = Math.max(last.endMinute, cur.endMinute);
      if (cur.slotDurationMinutes && last.slotDurationMinutes) {
        last.slotDurationMinutes = Math.min(
          last.slotDurationMinutes,
          cur.slotDurationMinutes,
        );
      } else if (cur.slotDurationMinutes) {
        last.slotDurationMinutes = cur.slotDurationMinutes;
      }
    } else {
      merged.push({ ...cur });
    }
  }
  return merged;
}

/**
 * Subtracts blocked minute intervals from available minute intervals.
 */
export function subtractMinuteIntervals(
  available: MinuteInterval[],
  blocked: MinuteInterval[],
): MinuteInterval[] {
  let result = mergeMinuteIntervals(available);
  const cleanBlocked = mergeMinuteIntervals(blocked);
  if (cleanBlocked.length === 0 || result.length === 0) return result;

  for (const blk of cleanBlocked) {
    const next: MinuteInterval[] = [];
    for (const seg of result) {
      if (blk.endMinute <= seg.startMinute || blk.startMinute >= seg.endMinute) {
        next.push(seg);
      } else {
        if (blk.startMinute > seg.startMinute) {
          next.push({
            startMinute: seg.startMinute,
            endMinute: blk.startMinute,
            slotDurationMinutes: seg.slotDurationMinutes,
          });
        }
        if (blk.endMinute < seg.endMinute) {
          next.push({
            startMinute: blk.endMinute,
            endMinute: seg.endMinute,
            slotDurationMinutes: seg.slotDurationMinutes,
          });
        }
      }
    }
    result = next;
  }

  return result;
}

export function formatUtcSlotInTimezone(
  startUtc: Date,
  endUtc: Date,
  timezone: string,
): {
  date: string;
  endDate: string;
  startTime: string;
  endTime: string;
  timezone: string;
} {
  const safeTz = normalizeTimezone(timezone, 'UTC');
  const startParts = getZonedDateParts(startUtc, safeTz);
  const endParts = getZonedDateParts(endUtc, safeTz);
  return {
    date: startParts.dateKey,
    endDate: endParts.dateKey,
    startTime: formatMinuteToHHMM(startParts.minuteOfDay),
    endTime: formatMinuteToHHMM(endParts.minuteOfDay),
    timezone: safeTz,
  };
}
