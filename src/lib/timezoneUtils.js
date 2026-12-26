export const DEFAULT_TIMEZONE = "Asia/Bishkek";

export const CURATED_TIMEZONES = [
  // Central Asia
  {
    value: "Asia/Bishkek",
    en: "Kyrgyzstan — Bishkek",
    ru: "Кыргызстан — Бишкек",
    subEn: "Bishkek, Kyrgyzstan · UTC+6 · Asia/Bishkek",
    subRu: "Бишкек, Кыргызстан · UTC+6 · Asia/Bishkek",
    shortEn: "Bishkek",
    shortRu: "Бишкек",
  },
  {
    value: "Asia/Almaty",
    en: "Kazakhstan — Almaty, Astana",
    ru: "Казахстан — Алматы, Астана",
    subEn: "Almaty, Astana, Shymkent · Asia/Almaty",
    subRu: "Алматы, Астана, Шымкент · Asia/Almaty",
    shortEn: "Almaty / Astana",
    shortRu: "Алматы / Астана",
  },
  {
    value: "Asia/Tashkent",
    en: "Uzbekistan — Tashkent",
    ru: "Узбекистан — Ташкент",
    subEn: "Tashkent, Samarkand · Asia/Tashkent",
    subRu: "Ташкент, Самарканд · Asia/Tashkent",
    shortEn: "Tashkent",
    shortRu: "Ташкент",
  },
  // United States — Major States & Cities
  {
    value: "America/New_York",
    en: "USA Eastern — New York, Massachusetts (Boston), Ohio, Washington DC",
    ru: "США (Восточное, ET) — Нью-Йорк, Массачусетс (Бостон), Огайо, Вашингтон DC",
    subEn: "New York, Boston (MA), Columbus (OH), Washington DC, Miami, Philadelphia, Atlanta",
    subRu: "Нью-Йорк, Бостон (Массачусетс), Колумбус (Огайо), Вашингтон DC, Майами, Филадельфия, Атланта",
    shortEn: "US Eastern (NY/MA/OH)",
    shortRu: "США ET (Нью-Йорк/MA/Огайо)",
  },
  {
    value: "America/Chicago",
    en: "USA Central — Chicago, Illinois, Dallas, Houston",
    ru: "США (Центральное, CT) — Чикаго, Иллинойс, Даллас, Хьюстон",
    subEn: "Chicago (Illinois), Dallas, Houston, Austin, Minneapolis · America/Chicago",
    subRu: "Чикаго (Иллинойс), Даллас, Хьюстон, Остин, Миннеаполис · America/Chicago",
    shortEn: "US Central (Chicago/IL)",
    shortRu: "США CT (Чикаго/Иллинойс)",
  },
  {
    value: "America/Denver",
    en: "USA Mountain — Denver, Salt Lake City",
    ru: "США (Горное, MT) — Денвер, Солт-Лейк-Сити",
    subEn: "Denver (Colorado), Salt Lake City (Utah) · America/Denver",
    subRu: "Денвер (Колорадо), Солт-Лейк-Сити (Юта) · America/Denver",
    shortEn: "US Mountain (Denver)",
    shortRu: "США MT (Денвер)",
  },
  {
    value: "America/Phoenix",
    en: "USA Arizona — Phoenix",
    ru: "США (Аризона) — Финикс",
    subEn: "Phoenix, Tucson (AZ, no DST) · America/Phoenix",
    subRu: "Финикс, Тусон (Аризона, без перехода на летнее время)",
    shortEn: "Arizona (Phoenix)",
    shortRu: "Аризона (Финикс)",
  },
  {
    value: "America/Los_Angeles",
    en: "USA Pacific — Los Angeles, San Francisco, Seattle",
    ru: "США (Тихоокеанское, PT) — Лос-Анджелес, Сан-Франциско, Сиэтл",
    subEn: "Los Angeles, San Francisco, San Diego (CA), Seattle (WA), Las Vegas",
    subRu: "Лос-Анджелес, Сан-Франциско, Сан-Диего (Калифорния), Сиэтл, Лас-Вегас",
    shortEn: "US Pacific (LA/SF/Seattle)",
    shortRu: "США PT (ЛА/СФ/Сиэтл)",
  },
];

const CURATED_BY_VALUE = new Map(CURATED_TIMEZONES.map((t) => [t.value, t]));

export const COMMON_TIMEZONES = CURATED_TIMEZONES.map((t) => t.value);

const LEGACY_DEFAULT_TZ_SET = new Set(["UTC", "Etc/UTC", "GMT", "Etc/GMT"]);

export function isValidTimezone(tz) {
  if (!tz || typeof tz !== "string") return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz }).format(new Date(0));
    return true;
  } catch {
    return false;
  }
}

export function detectBrowserTimezone() {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && isValidTimezone(tz)) return tz;
  } catch {
    // ignore
  }
  return DEFAULT_TIMEZONE;
}

/**
 * Resolves the effective timezone for meetings and account defaults.
 * Legacy unset or UTC values fall back to Kyrgyzstan — Bishkek (Asia/Bishkek, UTC+6).
 */
export function resolveDefaultTimezone(preferredTimezone) {
  const trimmed =
    typeof preferredTimezone === "string" ? preferredTimezone.trim() : "";
  if (!trimmed || LEGACY_DEFAULT_TZ_SET.has(trimmed)) {
    return DEFAULT_TIMEZONE;
  }
  return isValidTimezone(trimmed) ? trimmed : DEFAULT_TIMEZONE;
}

export function getTimezoneOffsetLabel(tz) {
  const target = tz || DEFAULT_TIMEZONE;
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: target,
      timeZoneName: "shortOffset",
    }).formatToParts(new Date());
    return parts.find((p) => p.type === "timeZoneName")?.value || "";
  } catch {
    return "";
  }
}

export function formatTimezoneLabel(tz, locale = "en") {
  const target = tz || DEFAULT_TIMEZONE;
  const offset = getTimezoneOffsetLabel(target);
  const meta = CURATED_BY_VALUE.get(target);
  if (meta) {
    const base = locale === "ru" ? meta.ru : meta.en;
    return offset ? `${base} (${offset})` : base;
  }
  return offset ? `${target} (${offset})` : target;
}

export function formatShortTimezoneLabel(tz, locale = "en") {
  const target = tz || DEFAULT_TIMEZONE;
  const offset = getTimezoneOffsetLabel(target);
  const meta = CURATED_BY_VALUE.get(target);
  if (meta) {
    const base = locale === "ru" ? meta.shortRu : meta.shortEn;
    return offset ? `${base} (${offset})` : base;
  }
  return offset ? `${target} (${offset})` : target;
}

export function getTimezoneOptions(extraTimezones = [], locale = "en") {
  const seen = new Set();
  const list = [];

  for (const item of CURATED_TIMEZONES) {
    seen.add(item.value);
    const offset = getTimezoneOffsetLabel(item.value);
    const base = locale === "ru" ? item.ru : item.en;
    list.push({
      value: item.value,
      label: offset ? `${base} (${offset})` : base,
      sublabel: locale === "ru" ? item.subRu : item.subEn,
    });
  }

  for (const tz of extraTimezones) {
    const trimmed = typeof tz === "string" ? tz.trim() : "";
    if (
      trimmed &&
      !LEGACY_DEFAULT_TZ_SET.has(trimmed) &&
      isValidTimezone(trimmed) &&
      !seen.has(trimmed)
    ) {
      seen.add(trimmed);
      list.push({
        value: trimmed,
        label: formatTimezoneLabel(trimmed, locale),
        sublabel: trimmed,
      });
    }
  }

  return list;
}

export function minuteToTimeStr(min) {
  const safe = Math.max(0, Math.min(1440, Number(min) || 0));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function timeStrToMinute(str) {
  const [h, m] = String(str || "09:00").split(":").map(Number);
  if (!Number.isFinite(h)) return 9 * 60;
  return Math.max(0, Math.min(1440, h * 60 + (Number.isFinite(m) ? m : 0)));
}

export function getTodayDateKeyInTimezone(tz) {
  const safeTz = isValidTimezone(tz) ? tz : DEFAULT_TIMEZONE;
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: safeTz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date());
    const get = (type) => parts.find((p) => p.type === type)?.value || "";
    return `${get("year")}-${get("month")}-${get("day")}`;
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

export function addDaysToDateKey(dateKey, days) {
  const [y, m, d] = String(dateKey).split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}

export function formatDateKeyFriendly(dateKey, locale = "en") {
  if (!dateKey) return "";
  const [y, m, d] = String(dateKey).split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  try {
    return new Intl.DateTimeFormat(locale === "ru" ? "ru-RU" : "en-US", {
      timeZone: "UTC",
      weekday: "short",
      month: "short",
      day: "numeric",
    }).format(dt);
  } catch {
    return dateKey;
  }
}

export function formatDateKeyFull(dateKey, locale = "en") {
  if (!dateKey) return "";
  const [y, m, d] = String(dateKey).split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  try {
    return new Intl.DateTimeFormat(locale === "ru" ? "ru-RU" : "en-US", {
      timeZone: "UTC",
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
    }).format(dt);
  } catch {
    return dateKey;
  }
}
