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
  if (typeof value === "string" && value.includes("T")) return value;
  return `${value}${endOfDay ? "T23:59:59.000Z" : "T00:00:00.000Z"}`;
}

export function defaultDatePlusDays(days = 7) {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}
