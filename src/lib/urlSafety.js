/**
 * Frontend URL & navigation sanitization helpers to block javascript:, data:, vbscript:,
 * protocol-relative (//evil.com), and arbitrary open redirects.
 */

export function toSafeExternalUrl(raw) {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || /[\u0000-\u001F\u007F]/.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    if (!parsed.hostname || parsed.username || parsed.password) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function toSafeAppHref(raw, fallback = null) {
  if (typeof raw !== "string") return fallback;
  const trimmed = raw.trim();
  if (
    !trimmed ||
    trimmed.length > 500 ||
    /[\u0000-\u001F\u007F\\]/.test(trimmed)
  ) {
    return fallback;
  }
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) {
    return fallback;
  }
  if (!/^\/[a-zA-Z0-9/_=?&.%#-]*$/.test(trimmed)) {
    return fallback;
  }
  return trimmed;
}

export function toSafeDownloadUrl(raw) {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return toSafeAppHref(trimmed, null);
  }
  return toSafeExternalUrl(trimmed);
}
