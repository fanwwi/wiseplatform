export function getInitials(name = "") {
  return String(name || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase() || "W";
}

function isLikelyTimezone(val) {
  return (
    typeof val === "string" &&
    (val === "UTC" || val.includes("/"))
  );
}

export function formatShortDate(value, locale = "en", timeZone) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  const resolvedLocale = isLikelyTimezone(locale) ? "en" : locale;
  const resolvedTz = timeZone || (isLikelyTimezone(locale) ? locale : undefined);
  try {
    return new Intl.DateTimeFormat(resolvedLocale === "ru" ? "ru-RU" : "en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
      ...(resolvedTz ? { timeZone: resolvedTz } : {}),
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export function formatDateTime(value, locale = "en", timeZone) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  const resolvedLocale = isLikelyTimezone(locale) ? "en" : locale;
  const resolvedTz = timeZone || (isLikelyTimezone(locale) ? locale : undefined);
  try {
    return new Intl.DateTimeFormat(resolvedLocale === "ru" ? "ru-RU" : "en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      ...(resolvedTz ? { timeZone: resolvedTz } : {}),
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 16).replace("T", " ");
  }
}

export function formatFileSize(bytes) {
  const num = Number(bytes || 0);
  if (!Number.isFinite(num) || num <= 0) return "0 B";
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  return `${(num / (1024 * 1024)).toFixed(1)} MB`;
}
