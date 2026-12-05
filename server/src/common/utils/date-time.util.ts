/**
 * UTC & explicit timezone utilities.
 * All timestamps persisted in PostgreSQL are stored in UTC (`timestamptz`).
 */
export function isValidIanaTimezone(timezone: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: timezone });
    return true;
  } catch {
    return false;
  }
}

export function computeDaysLateUtc(
  deadlineUtc: Date,
  referenceUtc: Date = new Date(),
): number {
  const diffMs = referenceUtc.getTime() - deadlineUtc.getTime();
  if (diffMs <= 0) return 0;
  return Math.ceil(diffMs / (1000 * 60 * 60 * 24));
}

export function parseDurationToMs(duration: string): number {
  const match = duration.trim().match(/^(\d+)([smhd])$/i);
  if (!match) {
    throw new Error(
      `Unsupported duration format "${duration}". Expected formats like 15m, 1h, 7d, 30s.`,
    );
  }

  const value = Number(match[1]);
  const unit = match[2].toLowerCase();

  switch (unit) {
    case 's':
      return value * 1000;
    case 'm':
      return value * 60 * 1000;
    case 'h':
      return value * 60 * 60 * 1000;
    case 'd':
      return value * 24 * 60 * 60 * 1000;
    default:
      throw new Error(`Unsupported duration unit "${unit}".`);
  }
}
