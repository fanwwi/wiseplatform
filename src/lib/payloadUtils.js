/**
 * Shared request payload and date normalization utilities for API services.
 */

export function cleanPayload(obj, { preserveEmptyString = false } = {}) {
  const cleaned = {};
  for (const [key, value] of Object.entries(obj || {})) {
    if (value === undefined) continue;
    if (!preserveEmptyString && value === "") continue;
    cleaned[key] = value;
  }
  return cleaned;
}

export function toIsoDate(value, endOfDay = true) {
  if (!value) return undefined;
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return undefined;
    if (trimmed.includes("T")) {
      // Already has explicit timezone offset (Z or +HH:MM / -HH:MM)
      if (/[zZ]$|[+-]\d{2}:?\d{2}$/.test(trimmed)) {
        return trimmed;
      }
      // datetime-local value without offset -> convert local wall-clock time to UTC ISO
      const parsed = new Date(trimmed);
      if (!Number.isNaN(parsed.getTime())) {
        return parsed.toISOString();
      }
      return `${trimmed}:00.000Z`;
    }
    return `${trimmed}${endOfDay ? "T23:59:59.000Z" : "T00:00:00.000Z"}`;
  }
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString();
  }
  return undefined;
}

export function defaultDatePlusDays(days = 7) {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}
