import {
  detectBrowserTimezone,
  getTimezoneOffsetLabel,
  isValidTimezone,
} from "./timezoneUtils.js";

/**
 * Resolves the active display/input timezone for deadline selection and display.
 * Prefers the authenticated user's saved timezone when valid, falling back to browser timezone or UTC.
 */
export function getEffectiveTimezone(preferredTimezone) {
  if (preferredTimezone && isValidTimezone(preferredTimezone)) {
    return preferredTimezone;
  }
  return detectBrowserTimezone();
}

function getZonedDateTimeParts(date, timeZone) {
  const safeTz = getEffectiveTimezone(timeZone);
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: safeTz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (type) => parts.find((p) => p.type === type)?.value || "00";
  const year = Number(get("year"));
  const month = Number(get("month"));
  const day = Number(get("day"));
  const hour = Number(get("hour")) % 24;
  const minute = Number(get("minute"));
  return { year, month, day, hour, minute };
}

function getOffsetMinutesAt(utcDate, timeZone) {
  const safeTz = getEffectiveTimezone(timeZone);
  if (safeTz === "UTC") return 0;
  const parts = getZonedDateTimeParts(utcDate, safeTz);
  const wallAsUtcMs = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    0,
    0,
  );
  const flooredUtcMs = Math.floor(utcDate.getTime() / 60_000) * 60_000;
  return Math.round((wallAsUtcMs - flooredUtcMs) / 60_000);
}

/**
 * Converts a UTC ISO timestamp (or YYYY-MM-DD date string) into a YYYY-MM-DDTHH:mm
 * value formatted in `timeZone` for `<input type="datetime-local">`.
 */
export function isoToDateTimeLocal(value, timeZone) {
  if (!value) return "";
  const raw = String(value).trim();
  if (!raw) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return `${raw}T23:59`;
  }
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(raw)) {
    return raw;
  }
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return "";
  const p = getZonedDateTimeParts(date, timeZone);
  const yyyy = String(p.year).padStart(4, "0");
  const mm = String(p.month).padStart(2, "0");
  const dd = String(p.day).padStart(2, "0");
  const hh = String(p.hour).padStart(2, "0");
  const mi = String(p.minute).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}T${hh}:${mi}`;
}

/**
 * Converts a `<input type="datetime-local">` value (`YYYY-MM-DDTHH:mm`) or date (`YYYY-MM-DD`)
 * interpreted in the specified IANA `timeZone` into an exact UTC ISO-8601 timestamp.
 */
export function dateTimeLocalToIso(value, timeZone) {
  if (!value) return undefined;
  const raw = String(value).trim();
  if (!raw) return undefined;
  if (/[zZ]$|[+-]\d{2}:?\d{2}$/.test(raw)) {
    const parsed = new Date(raw);
    return Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString();
  }

  let datePart = raw;
  let timePart = "23:59";
  if (raw.includes("T")) {
    const [d, t] = raw.split("T");
    datePart = d;
    timePart = (t || "23:59").slice(0, 5);
  }
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(datePart);
  const timeMatch = /^(\d{2}):(\d{2})$/.exec(timePart);
  if (!dateMatch || !timeMatch) {
    const fallback = new Date(raw);
    return Number.isNaN(fallback.getTime()) ? undefined : fallback.toISOString();
  }

  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  const hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);

  const safeTz = getEffectiveTimezone(timeZone);
  const wallAsUtcMs = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  if (safeTz === "UTC") {
    return new Date(wallAsUtcMs).toISOString();
  }

  let guessMs = wallAsUtcMs;
  for (let i = 0; i < 4; i++) {
    const offsetMin = getOffsetMinutesAt(new Date(guessMs), safeTz);
    const nextMs = wallAsUtcMs - offsetMin * 60_000;
    if (nextMs === guessMs) break;
    guessMs = nextMs;
  }
  return new Date(guessMs).toISOString();
}

/**
 * Returns a default `YYYY-MM-DDTHH:mm` deadline `daysAhead` from now in `timeZone`.
 */
export function defaultDateTimePlusDays(daysAhead = 7, timeZone, hour = 23, minute = 59) {
  const target = new Date(Date.now() + Number(daysAhead) * 86_400_000);
  const p = getZonedDateTimeParts(target, timeZone);
  const yyyy = String(p.year).padStart(4, "0");
  const mm = String(p.month).padStart(2, "0");
  const dd = String(p.day).padStart(2, "0");
  const hh = String(hour).padStart(2, "0");
  const mi = String(minute).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}T${hh}:${mi}`;
}

/**
 * Formats an assignment deadline with date, time, and optional timezone abbreviation.
 */
export function formatDeadlineDateTime(
  isoValue,
  { locale = "en", timeZone, showTimezone = true } = {},
) {
  if (!isoValue) return "—";
  const date = new Date(isoValue);
  if (Number.isNaN(date.getTime())) return String(isoValue);
  const safeTz = getEffectiveTimezone(timeZone);
  const intlLocale = locale === "ru" ? "ru-RU" : "en-US";
  try {
    const formatted = new Intl.DateTimeFormat(intlLocale, {
      timeZone: safeTz,
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(date);
    if (!showTimezone) return formatted;
    const offset = getTimezoneOffsetLabel(safeTz);
    return offset ? `${formatted} (${offset})` : formatted;
  } catch {
    return date.toISOString().slice(0, 16).replace("T", " ");
  }
}

/**
 * Formats a creation or updated date cleanly in the viewer's timezone.
 */
export function formatDateTimeCompact(
  isoValue,
  { locale = "en", timeZone } = {},
) {
  if (!isoValue) return "—";
  const date = new Date(isoValue);
  if (Number.isNaN(date.getTime())) return String(isoValue);
  const safeTz = getEffectiveTimezone(timeZone);
  const intlLocale = locale === "ru" ? "ru-RU" : "en-US";
  try {
    return new Intl.DateTimeFormat(intlLocale, {
      timeZone: safeTz,
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

const NON_OVERDUE_STATUSES = new Set([
  "APPROVED",
  "NOT_ACCEPTED",
  "SUBMITTED",
  "UNDER_REVIEW",
  "REQUIRES_CHECK",
]);

/**
 * Computes visual deadline urgency (overdue vs upcoming within 72h).
 * Never mutates or rejects assignments when overdue.
 */
export function getDeadlineUrgency(assignment, nowMs = Date.now(), upcomingWindowHours = 72) {
  const rawStatus = String(assignment?.rawStatus || assignment?.status || "").toUpperCase();
  const iso = assignment?.currentDeadlineAt || assignment?.deadlineAt || assignment?.deadline;
  const deadlineMs = iso ? new Date(iso).getTime() : NaN;

  const isClosed = rawStatus === "APPROVED" || rawStatus === "NOT_ACCEPTED";
  const isSubmittedForReview =
    rawStatus === "SUBMITTED" ||
    rawStatus === "UNDER_REVIEW" ||
    rawStatus === "REQUIRES_CHECK";

  const actualSubmittedMs = assignment?.actualSubmittedAt
    ? new Date(assignment.actualSubmittedAt).getTime()
    : NaN;
  const revisionAfterOnTimeSubmission =
    rawStatus === "REVISION_REQUIRED" &&
    Number.isFinite(actualSubmittedMs) &&
    Number.isFinite(deadlineMs) &&
    actualSubmittedMs <= deadlineMs;

  const isOverdue =
    NON_OVERDUE_STATUSES.has(rawStatus) || revisionAfterOnTimeSubmission
      ? false
      : Number.isFinite(deadlineMs) && deadlineMs >= nowMs
        ? false
        : Boolean(assignment?.isOverdue) ||
          rawStatus === "OVERDUE" ||
          (Number.isFinite(deadlineMs) && deadlineMs < nowMs);

  const hoursRemaining = Number.isFinite(deadlineMs)
    ? (deadlineMs - nowMs) / 3_600_000
    : null;

  const isUpcoming =
    !isOverdue &&
    !isClosed &&
    !isSubmittedForReview &&
    hoursRemaining !== null &&
    hoursRemaining > 0 &&
    hoursRemaining <= upcomingWindowHours;

  return {
    isOverdue,
    isUpcoming,
    isClosed,
    isSubmittedForReview,
    hoursRemaining,
  };
}
