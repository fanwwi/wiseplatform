import { createHash } from 'crypto';
import { BadRequestException } from '@nestjs/common';
import {
  ALLOWED_REMINDER_METHODS,
  CALENDAR_SYNC_CATEGORIES,
  CalendarReminderOverride,
  CalendarSyncCategory,
  DEFAULT_REMINDER_PREFERENCES,
  GOOGLE_CALENDAR_COLOR_BY_CATEGORY,
  GoogleReminderMethod,
  MAX_GOOGLE_REMINDER_MINUTES,
  MAX_GOOGLE_REMINDERS,
  ReminderPreferencesMap,
  SyncCandidateEvent,
} from './calendar-sync.types';

/**
 * Validates and normalizes an IANA timezone string safely (falls back to 'UTC').
 */
export function normalizeIanaTimezone(tz?: string | null): string {
  const candidate = (tz || '').trim();
  if (!candidate) return 'UTC';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: candidate }).format(new Date());
    return candidate;
  } catch {
    return 'UTC';
  }
}

/**
 * Formats a Date into YYYY-MM-DD in the given IANA timezone without fixed-offset math
 * (DST-safe and never hardcodes UTC+6).
 */
export function formatDateOnlyInTimezone(date: Date, timezone: string): string {
  const tz = normalizeIanaTimezone(timezone);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

/**
 * Adds `days` to a YYYY-MM-DD calendar date using pure UTC calendar math
 * (used for Google Calendar's exclusive all-day `end.date`).
 */
export function addDaysToDateOnly(dateOnly: string, days: number): string {
  const [y, m, d] = dateOnly.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + days));
  const yy = String(dt.getUTCFullYear()).padStart(4, '0');
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

/**
 * Heuristic to identify date-only deadlines (e.g. stored as 00:00:00.000Z or 23:59:00/59Z
 * when the UI only accepted a calendar date rather than an exact time).
 */
export function isDateOnlyTimestamp(date: Date): boolean {
  const h = date.getUTCHours();
  const m = date.getUTCMinutes();
  const s = date.getUTCSeconds();
  return h === 0 && m === 0 && s === 0;
}

/**
 * Builds start/end representation for either an all-day event (date-only) or a timed deadline/meeting.
 */
export function buildDeadlineTiming(
  dueAt: Date,
  timezone: string,
  options?: { forceAllDay?: boolean; durationMinutes?: number },
): {
  allDay: boolean;
  startValue: string;
  endValue: string;
  effectiveStartAt: Date;
} {
  const tz = normalizeIanaTimezone(timezone);
  const allDay = Boolean(options?.forceAllDay) || isDateOnlyTimestamp(dueAt);
  if (allDay) {
    // For date-only timestamps stored at UTC midnight, preserve the exact YYYY-MM-DD
    // without shifting across timezone boundaries into the previous/next day.
    const startDate = isDateOnlyTimestamp(dueAt)
      ? dueAt.toISOString().slice(0, 10)
      : formatDateOnlyInTimezone(dueAt, tz);
    return {
      allDay: true,
      startValue: startDate,
      endValue: addDaysToDateOnly(startDate, 1),
      effectiveStartAt: dueAt,
    };
  }

  const durationMs = (options?.durationMinutes ?? 60) * 60_000;
  const endDate = new Date(dueAt.getTime() + durationMs);
  return {
    allDay: false,
    startValue: dueAt.toISOString(),
    endValue: endDate.toISOString(),
    effectiveStartAt: dueAt,
  };
}

export function formatReadableDate(date: Date, timezone: string, allDay: boolean): string {
  const tz = normalizeIanaTimezone(timezone);
  if (allDay) {
    const dateStr = isDateOnlyTimestamp(date)
      ? date.toISOString().slice(0, 10)
      : formatDateOnlyInTimezone(date, tz);
    return dateStr;
  }
  return new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

/**
 * Truncates long event titles safely without emojis or leaking private text.
 */
export function formatEventTitle(prefix: string, rawTitle: string): string {
  const cleaned = String(rawTitle || '').replace(/\s+/g, ' ').trim();
  const combined = prefix ? `${prefix}: ${cleaned || 'WISE Event'}` : cleaned || 'WISE Event';
  return combined.length > 180 ? `${combined.slice(0, 177)}...` : combined;
}

/**
 * Clean, holiday-style top-banner title (no verbose prefix) so all-day events
 * remain immediately readable in Google Calendar's top day header.
 */
export function formatBannerTitle(rawTitle: string, fallback = 'WISE Event'): string {
  const cleaned = String(rawTitle || '').replace(/\s+/g, ' ').trim() || fallback;
  return cleaned.length > 130 ? `${cleaned.slice(0, 127)}...` : cleaned;
}

/**
 * Builds a privacy-safe WISE deep link using the configured frontend origin.
 */
export function buildWiseDeepLink(frontendOrigin: string, path: string): string {
  const base = (frontendOrigin || 'http://localhost:3000').replace(/\/+$/, '');
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  return `${base}${cleanPath}`;
}

/**
 * Validates and normalizes user-submitted Google Calendar reminder preferences.
 * Enforces official Google Calendar API limits (methods: popup|email, 0..40320 min, max 5).
 */
export function validateAndNormalizeReminderPreferences(
  input: unknown,
): ReminderPreferencesMap {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new BadRequestException('reminderPreferences must be an object.');
  }

  const raw = input as Record<string, unknown>;
  const validCategories = new Set<string>(CALENDAR_SYNC_CATEGORIES);
  const validMethods = new Set<string>(ALLOWED_REMINDER_METHODS);
  const normalized: ReminderPreferencesMap = {};

  for (const [category, overrides] of Object.entries(raw)) {
    if (!validCategories.has(category)) {
      throw new BadRequestException(
        `Unsupported reminder category "${category}".`,
      );
    }
    if (!Array.isArray(overrides)) {
      throw new BadRequestException(
        `Reminders for "${category}" must be an array.`,
      );
    }
    if (overrides.length > MAX_GOOGLE_REMINDERS) {
      throw new BadRequestException(
        `Google Calendar allows at most ${MAX_GOOGLE_REMINDERS} reminders per event (received ${overrides.length} for "${category}").`,
      );
    }

    const dedupe = new Set<string>();
    const cleanList: CalendarReminderOverride[] = [];

    for (const item of overrides) {
      if (!item || typeof item !== 'object') {
        throw new BadRequestException(
          `Invalid reminder entry in "${category}".`,
        );
      }
      const method = String((item as Record<string, unknown>).method || '')
        .trim()
        .toLowerCase();
      const minutes = Number((item as Record<string, unknown>).minutes);
      if (!validMethods.has(method)) {
        throw new BadRequestException(
          `Unsupported Google Calendar reminder method "${method}". Allowed: popup, email.`,
        );
      }
      if (
        !Number.isInteger(minutes) ||
        minutes < 0 ||
        minutes > MAX_GOOGLE_REMINDER_MINUTES
      ) {
        throw new BadRequestException(
          `Reminder minutes must be an integer between 0 and ${MAX_GOOGLE_REMINDER_MINUTES}.`,
        );
      }
      const key = `${method}:${minutes}`;
      if (!dedupe.has(key)) {
        dedupe.add(key);
        cleanList.push({ method: method as GoogleReminderMethod, minutes });
      }
    }

    normalized[category as CalendarSyncCategory] = cleanList;
  }

  return normalized;
}

export function mergeReminderPreferences(
  stored: unknown,
): Record<CalendarSyncCategory, CalendarReminderOverride[]> {
  const result: Record<CalendarSyncCategory, CalendarReminderOverride[]> = {
    assignments: [...DEFAULT_REMINDER_PREFERENCES.assignments],
    personalTasks: [...DEFAULT_REMINDER_PREFERENCES.personalTasks],
    studentRequests: [...DEFAULT_REMINDER_PREFERENCES.studentRequests],
    meetingFollowUps: [...DEFAULT_REMINDER_PREFERENCES.meetingFollowUps],
    meetings: [...DEFAULT_REMINDER_PREFERENCES.meetings],
    exams: [...DEFAULT_REMINDER_PREFERENCES.exams],
    applications: [...DEFAULT_REMINDER_PREFERENCES.applications],
    documents: [...DEFAULT_REMINDER_PREFERENCES.documents],
    goalsMilestones: [...DEFAULT_REMINDER_PREFERENCES.goalsMilestones],
    studentAssignments: [...DEFAULT_REMINDER_PREFERENCES.studentAssignments],
    studentDeadlines: [...DEFAULT_REMINDER_PREFERENCES.studentDeadlines],
    studentExams: [...DEFAULT_REMINDER_PREFERENCES.studentExams],
    studentApplications: [...DEFAULT_REMINDER_PREFERENCES.studentApplications],
    studentGoalsMilestones: [
      ...DEFAULT_REMINDER_PREFERENCES.studentGoalsMilestones,
    ],
  };

  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) {
    return result;
  }
  const raw = stored as Record<string, unknown>;
  for (const cat of CALENDAR_SYNC_CATEGORIES) {
    const entry = raw[cat];
    if (Array.isArray(entry)) {
      const valid = entry
        .filter(
          (item): item is CalendarReminderOverride =>
            Boolean(item) &&
            typeof item === 'object' &&
            (item.method === 'popup' || item.method === 'email') &&
            Number.isInteger(item.minutes) &&
            item.minutes >= 0 &&
            item.minutes <= MAX_GOOGLE_REMINDER_MINUTES,
        )
        .slice(0, MAX_GOOGLE_REMINDERS);
      result[cat] = valid;
    }
  }
  return result;
}

/**
 * Resolves native Google Calendar reminder overrides for a specific event.
 * - Suppresses reminders for events already in the past to avoid reminder storms.
 * - Filters out reminders whose fire time is already in the past, or short sub-day reminders on all-day events if requested.
 */
export function resolveRemindersForEvent(
  event: SyncCandidateEvent,
  reminderPrefs: Record<CalendarSyncCategory, CalendarReminderOverride[]>,
  now: Date = new Date(),
): { useDefault: false; overrides: CalendarReminderOverride[] } {
  const startMs = event.effectiveStartAt.getTime();
  // Never schedule reminders for past or inactive events
  if (!event.active || startMs <= now.getTime()) {
    return { useDefault: false, overrides: [] };
  }

  const configured =
    reminderPrefs[event.category] ?? DEFAULT_REMINDER_PREFERENCES[event.category] ?? [];

  const applicable = configured
    .filter((r) => {
      // For all-day events without exact time, keep >= 1 day reminders (or explicitly configured reminders)
      if (event.allDay && r.minutes < 60 && r.minutes > 0) {
        return false;
      }
      return true;
    })
    .slice(0, MAX_GOOGLE_REMINDERS);

  return {
    useDefault: false,
    overrides: applicable,
  };
}

/**
 * Constructs the official Google Calendar v3 event payload with native reminders,
 * private visibility, timezone/all-day semantics, and WISE extended properties.
 */
export function buildGoogleCalendarEventBody(
  event: SyncCandidateEvent,
  reminderPrefs: Record<CalendarSyncCategory, CalendarReminderOverride[]>,
  now: Date = new Date(),
) {
  const reminders = resolveRemindersForEvent(event, reminderPrefs, now);
  const start = event.allDay
    ? { date: event.startValue }
    : { dateTime: event.startValue, timeZone: event.timezone };
  const end = event.allDay
    ? { date: event.endValue }
    : { dateTime: event.endValue, timeZone: event.timezone };

  const colorId =
    event.colorId ?? GOOGLE_CALENDAR_COLOR_BY_CATEGORY[event.category];

  return {
    summary: event.summary,
    description: event.description,
    ...(event.location ? { location: event.location } : {}),
    ...(colorId ? { colorId } : {}),
    start,
    end,
    // Holiday-style all-day banners are marked "Free" (transparent) in Google Calendar's
    // top day bar, while timed meetings/calls block time as "Busy" (opaque).
    transparency: event.allDay ? 'transparent' : 'opaque',
    visibility: event.visibility ?? 'private',
    reminders,
    extendedProperties: {
      private: {
        wiseManaged: 'true',
        wiseSourceType: event.entityType,
        wiseSourceId: event.entityId,
        wiseEntityType: event.entityType,
        wiseEntityId: event.entityId,
        wiseEventPurpose: event.eventPurpose,
        wiseCategory: event.category,
      },
    },
  };
}

export function computeCalendarPayloadHash(body: Record<string, unknown>): string {
  return createHash('sha256').update(JSON.stringify(body)).digest('hex');
}
