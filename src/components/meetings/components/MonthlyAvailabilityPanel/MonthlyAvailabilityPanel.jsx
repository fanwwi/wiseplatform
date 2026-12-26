"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Calendar,
  CalendarDays,
  CalendarOff,
  CalendarPlus,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  Globe,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import adminStyles from "../../../../app/admin/Admin.module.css";
import { useLanguage } from "../../../../i18n/LanguageContext";
import { meetingsApi } from "../../../../lib/services/meetingsApi";
import {
  DEFAULT_TIMEZONE,
  getTimezoneOptions,
  resolveDefaultTimezone,
} from "../../../../lib/timezoneUtils";
import styles from "./MonthlyAvailabilityPanel.module.css";

const WEEKDAYS_MON_FIRST = [
  { key: "1", en: "Monday", ru: "Понедельник", shortEn: "Mon", shortRu: "Пн" },
  { key: "2", en: "Tuesday", ru: "Вторник", shortEn: "Tue", shortRu: "Вт" },
  { key: "3", en: "Wednesday", ru: "Среда", shortEn: "Wed", shortRu: "Ср" },
  { key: "4", en: "Thursday", ru: "Четверг", shortEn: "Thu", shortRu: "Чт" },
  { key: "5", en: "Friday", ru: "Пятница", shortEn: "Fri", shortRu: "Пт" },
  { key: "6", en: "Saturday", ru: "Суббота", shortEn: "Sat", shortRu: "Сб" },
  { key: "0", en: "Sunday", ru: "Воскресенье", shortEn: "Sun", shortRu: "Вс" },
];

const TIME_HHMM_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const MIN_SLOT_MINUTES = 15;
const MAX_SLOT_MINUTES = 480;

let slotUidSeq = 1;
function makeSlotId() {
  return `slot-${Date.now()}-${slotUidSeq++}`;
}

function parseTimeMin(str) {
  if (!str) return null;
  if (str === "24:00") return 1440;
  if (!TIME_HHMM_RE.test(str)) return null;
  const [h, m] = str.split(":").map(Number);
  return h * 60 + m;
}

function formatMinToHHMM(min) {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(min)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/**
 * Legacy helper: converts an older `{ startTime, endTime, breaks }` rule
 * into independent non-overlapping intervals so previously saved schedules migrate cleanly.
 */
function convertLegacyRuleToRanges(entry) {
  const startMin = parseTimeMin(entry?.startTime || "09:00");
  const endMin = parseTimeMin(entry?.endTime || "11:00");
  if (startMin === null || endMin === null || endMin <= startMin) {
    return [{ id: makeSlotId(), startTime: "09:00", endTime: "11:00" }];
  }
  const rawBreaks = Array.isArray(entry?.breaks) ? entry.breaks : [];
  let segments = [{ s: startMin, e: endMin }];
  for (const brk of rawBreaks) {
    const bs = parseTimeMin(brk?.startTime);
    const be = parseTimeMin(brk?.endTime);
    if (bs === null || be === null || be <= bs) continue;
    const next = [];
    for (const seg of segments) {
      if (be <= seg.s || bs >= seg.e) {
        next.push(seg);
      } else {
        if (bs > seg.s) next.push({ s: seg.s, e: bs });
        if (be < seg.e) next.push({ s: be, e: seg.e });
      }
    }
    segments = next;
  }
  if (segments.length === 0) {
    return [{ id: makeSlotId(), startTime: "09:00", endTime: "11:00" }];
  }
  return segments.map((seg) => ({
    id: makeSlotId(),
    startTime: formatMinToHHMM(seg.s),
    endTime: formatMinToHHMM(seg.e),
  }));
}

function buildDefaultWeeklySchedule() {
  return {
    "1": {
      enabled: true,
      ranges: [{ id: makeSlotId(), startTime: "09:00", endTime: "11:00" }],
    },
    "2": {
      enabled: true,
      ranges: [{ id: makeSlotId(), startTime: "14:00", endTime: "16:00" }],
    },
    "3": {
      enabled: false,
      ranges: [],
    },
    "4": {
      enabled: true,
      ranges: [{ id: makeSlotId(), startTime: "10:00", endTime: "12:00" }],
    },
    "5": {
      enabled: true,
      ranges: [{ id: makeSlotId(), startTime: "12:00", endTime: "14:00" }],
    },
    "6": {
      enabled: false,
      ranges: [],
    },
    "0": {
      enabled: false,
      ranges: [],
    },
  };
}

function normalizeLoadedWeeklySchedule(raw) {
  const defaults = buildDefaultWeeklySchedule();
  if (!raw || typeof raw !== "object" || Object.keys(raw).length === 0) {
    return defaults;
  }
  const merged = {};
  for (let d = 0; d <= 6; d++) {
    const key = String(d);
    const entry = raw[key];
    if (!entry || !entry.enabled) {
      merged[key] = { enabled: false, ranges: [] };
      continue;
    }
    const rawList = Array.isArray(entry.slots)
      ? entry.slots
      : Array.isArray(entry.ranges)
        ? entry.ranges
        : null;
    if (rawList && rawList.length > 0) {
      merged[key] = {
        enabled: true,
        ranges: rawList.map((r) => ({
          id: makeSlotId(),
          startTime: r?.startTime || "09:00",
          endTime: r?.endTime || "11:00",
        })),
      };
    } else {
      merged[key] = {
        enabled: true,
        ranges: convertLegacyRuleToRanges(entry),
      };
    }
  }
  return merged;
}

/**
 * Validates all enabled weekdays and intervals:
 * - At least 1 interval per enabled day
 * - End time strictly later than start time
 * - Duration between 15 min and 8 hours
 * - No overlapping intervals on the same day (adjacent intervals ARE valid!)
 */
export function validateMonthlyWeeklySchedule(weeklySchedule, tr) {
  const slotErrors = {}; // { `${dayKey}:${slotId}`: string }
  const dayErrors = {}; // { [dayKey]: string }
  const allMessages = [];

  for (const day of WEEKDAYS_MON_FIRST) {
    const rule = weeklySchedule[day.key];
    if (!rule || !rule.enabled) continue;
    const ranges = Array.isArray(rule.ranges) ? rule.ranges : [];
    const dayName = tr(day.en, day.ru);

    if (ranges.length === 0) {
      const msg = tr(
        `${dayName}: add at least one time slot or uncheck the day.`,
        `${dayName}: добавьте хотя бы один интервал или снимите галочку.`,
      );
      dayErrors[day.key] = msg;
      allMessages.push(msg);
      continue;
    }

    const parsed = [];
    for (let idx = 0; idx < ranges.length; idx++) {
      const slot = ranges[idx];
      const errKey = `${day.key}:${slot.id}`;
      const sMin = parseTimeMin(slot.startTime);
      const eMin = parseTimeMin(slot.endTime);

      if (sMin === null || eMin === null) {
        const msg = tr(
          "Enter valid start and end times (HH:mm).",
          "Укажите корректное время начала и окончания (ЧЧ:мм).",
        );
        slotErrors[errKey] = msg;
        allMessages.push(`${dayName} #${idx + 1}: ${msg}`);
        continue;
      }

      if (eMin <= sMin) {
        const msg = tr(
          "End time must be later than start time.",
          "Время окончания должно быть позже времени начала.",
        );
        slotErrors[errKey] = msg;
        allMessages.push(`${dayName} #${idx + 1}: ${msg}`);
        continue;
      }

      const span = eMin - sMin;
      if (span < MIN_SLOT_MINUTES) {
        const msg = tr(
          `Minimum slot duration is ${MIN_SLOT_MINUTES} minutes.`,
          `Минимальная длительность слота — ${MIN_SLOT_MINUTES} минут.`,
        );
        slotErrors[errKey] = msg;
        allMessages.push(`${dayName} #${idx + 1}: ${msg}`);
        continue;
      }

      if (span > MAX_SLOT_MINUTES) {
        const msg = tr(
          `Maximum single slot duration is ${MAX_SLOT_MINUTES / 60} hours.`,
          `Максимальная длительность одного слота — ${MAX_SLOT_MINUTES / 60} ч.`,
        );
        slotErrors[errKey] = msg;
        allMessages.push(`${dayName} #${idx + 1}: ${msg}`);
        continue;
      }

      parsed.push({ slot, idx, sMin, eMin, errKey });
    }

    // Check pairwise overlaps (strictly overlapping: a.sMin < b.eMin && b.sMin < a.eMin).
    // Adjacent intervals (a.eMin === b.sMin) are valid and allowed!
    for (let i = 0; i < parsed.length; i++) {
      for (let j = i + 1; j < parsed.length; j++) {
        const a = parsed[i];
        const b = parsed[j];
        if (a.sMin < b.eMin && b.sMin < a.eMin) {
          const msg = tr(
            `Overlaps with ${b.slot.startTime}–${b.slot.endTime}.`,
            `Пересекается с ${b.slot.startTime}–${b.slot.endTime}.`,
          );
          const msgB = tr(
            `Overlaps with ${a.slot.startTime}–${a.slot.endTime}.`,
            `Пересекается с ${a.slot.startTime}–${a.slot.endTime}.`,
          );
          if (!slotErrors[a.errKey]) slotErrors[a.errKey] = msg;
          if (!slotErrors[b.errKey]) slotErrors[b.errKey] = msgB;
          allMessages.push(
            tr(
              `${dayName}: intervals ${a.slot.startTime}–${a.slot.endTime} and ${b.slot.startTime}–${b.slot.endTime} overlap.`,
              `${dayName}: интервалы ${a.slot.startTime}–${a.slot.endTime} и ${b.slot.startTime}–${b.slot.endTime} пересекаются.`,
            ),
          );
        }
      }
    }
  }

  return {
    isValid: allMessages.length === 0,
    slotErrors,
    dayErrors,
    messages: allMessages,
  };
}

function getNextSuggestedInterval(existingRanges) {
  if (!Array.isArray(existingRanges) || existingRanges.length === 0) {
    return { id: makeSlotId(), startTime: "09:00", endTime: "11:00" };
  }
  let maxEnd = 0;
  for (const r of existingRanges) {
    const eMin = parseTimeMin(r.endTime);
    if (eMin !== null && eMin > maxEnd) maxEnd = eMin;
  }
  // Prefer a 1-hour gap after the latest slot; if too late in the day, make adjacent or fit cleanly
  let nextStart = maxEnd + 60;
  if (nextStart + 120 > 23 * 60) {
    nextStart = maxEnd;
  }
  if (nextStart + 60 > 23 * 60 + 45) {
    nextStart = Math.max(0, 22 * 60);
  }
  const nextEnd = Math.min(23 * 60 + 30, nextStart + 120);
  const safeStart = Math.min(nextStart, Math.max(0, nextEnd - 60));
  return {
    id: makeSlotId(),
    startTime: formatMinToHHMM(safeStart),
    endTime: formatMinToHHMM(nextEnd),
  };
}

function getMonthName(year, month, lang) {
  try {
    return new Intl.DateTimeFormat(lang === "ru" ? "ru-RU" : "en-US", {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    }).format(new Date(Date.UTC(year, month - 1, 15)));
  } catch {
    return `${year}-${String(month).padStart(2, "0")}`;
  }
}

export default function MonthlyAvailabilityPanel({
  hostRole = "CURATOR",
  curatorId,
  mentorId,
  isAdmin = false,
  hostTimezone = DEFAULT_TIMEZONE,
  reloadKey = 0,
  onAddSlotForDate,
  onEditSlot,
  onDeleteSlot,
  onOpenMeetingById,
  onMutated,
}) {
  const { tr, lang } = useLanguage();
  const initialDate = useMemo(() => new Date(), []);
  const [year, setYear] = useState(initialDate.getFullYear());
  const [month, setMonth] = useState(initialDate.getMonth() + 1); // 1..12
  const [timezone, setTimezone] = useState(() =>
    resolveDefaultTimezone(hostTimezone),
  );
  const [weeklySchedule, setWeeklySchedule] = useState(buildDefaultWeeklySchedule);
  const [unavailableDates, setUnavailableDates] = useState([]);
  const [replaceUnbookedFutureSlots, setReplaceUnbookedFutureSlots] = useState(false);

  const [daysSummary, setDaysSummary] = useState([]);
  const [monthSlots, setMonthSlots] = useState([]);
  const [monthCounts, setMonthCounts] = useState({
    total: 0,
    available: 0,
    booked: 0,
    unavailableDays: 0,
  });
  const [selectedDate, setSelectedDate] = useState(null);

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [lastConflicts, setLastConflicts] = useState([]);
  const [preview, setPreview] = useState(null);

  const tzOptions = useMemo(
    () => getTimezoneOptions([timezone], lang),
    [lang, timezone],
  );

  const validation = useMemo(
    () => validateMonthlyWeeklySchedule(weeklySchedule, tr),
    [weeklySchedule, tr],
  );

  const applyMonthlyResponse = useCallback(
    (res) => {
      if (res?.schedule?.timezone) {
        setTimezone(resolveDefaultTimezone(res.schedule.timezone));
      } else if (res?.timezone) {
        setTimezone(resolveDefaultTimezone(res.timezone));
      }
      if (
        res?.schedule?.weeklySchedule &&
        Object.keys(res.schedule.weeklySchedule).length > 0
      ) {
        setWeeklySchedule(
          normalizeLoadedWeeklySchedule(res.schedule.weeklySchedule),
        );
      }
      setUnavailableDates(
        Array.isArray(res?.schedule?.unavailableDates)
          ? res.schedule.unavailableDates
          : [],
      );
      setDaysSummary(Array.isArray(res?.daysSummary) ? res.daysSummary : []);
      setMonthSlots(Array.isArray(res?.slots) ? res.slots : []);
      setMonthCounts(
        res?.counts || { total: 0, available: 0, booked: 0, unavailableDays: 0 },
      );
      setSelectedDate((prev) => {
        const prefix = `${year}-${String(month).padStart(2, "0")}-`;
        if (prev && prev.startsWith(prefix)) return prev;
        return `${prefix}01`;
      });
    },
    [month, year],
  );

  const loadMonthly = useCallback(async () => {
    setLoading(true);
    setError("");
    setPreview(null);
    try {
      const res = await meetingsApi.getMonthlyAvailability({
        year,
        month,
        hostRole: isAdmin ? hostRole : undefined,
        curatorId: isAdmin && hostRole === "CURATOR" ? curatorId : undefined,
        mentorId: isAdmin && hostRole === "MENTOR" ? mentorId : undefined,
      });
      applyMonthlyResponse(res);
    } catch (err) {
      setError(
        err?.message ||
          tr(
            "Failed to load monthly availability.",
            "Не удалось загрузить расписание на месяц.",
          ),
      );
    } finally {
      setLoading(false);
    }
  }, [applyMonthlyResponse, curatorId, hostRole, isAdmin, mentorId, month, tr, year]);

  useEffect(() => {
    let active = true;
    meetingsApi
      .getMonthlyAvailability({
        year,
        month,
        hostRole: isAdmin ? hostRole : undefined,
        curatorId: isAdmin && hostRole === "CURATOR" ? curatorId : undefined,
        mentorId: isAdmin && hostRole === "MENTOR" ? mentorId : undefined,
      })
      .then((res) => {
        if (!active) return;
        setPreview(null);
        setError("");
        applyMonthlyResponse(res);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err?.message ||
            tr(
              "Failed to load monthly availability.",
              "Не удалось загрузить расписание на месяц.",
            ),
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [applyMonthlyResponse, curatorId, hostRole, isAdmin, mentorId, month, reloadKey, tr, year]);

  const goPrevMonth = () => {
    setLoading(true);
    setPreview(null);
    setLastConflicts([]);
    if (month === 1) {
      setYear((y) => y - 1);
      setMonth(12);
    } else {
      setMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    setLoading(true);
    setPreview(null);
    setLastConflicts([]);
    if (month === 12) {
      setYear((y) => y + 1);
      setMonth(1);
    } else {
      setMonth((m) => m + 1);
    }
  };

  const toggleWeekdayEnabled = (key, enabled) => {
    setPreview(null);
    setWeeklySchedule((prev) => {
      const current = prev[key] || { enabled: false, ranges: [] };
      if (!enabled) {
        return {
          ...prev,
          [key]: { ...current, enabled: false },
        };
      }
      const nextRanges =
        Array.isArray(current.ranges) && current.ranges.length > 0
          ? current.ranges
          : [{ id: makeSlotId(), startTime: "09:00", endTime: "11:00" }];
      return {
        ...prev,
        [key]: { enabled: true, ranges: nextRanges },
      };
    });
  };

  const addTimeSlotToWeekday = (key) => {
    setPreview(null);
    setWeeklySchedule((prev) => {
      const current = prev[key] || { enabled: true, ranges: [] };
      const existing = Array.isArray(current.ranges) ? current.ranges : [];
      if (existing.length >= 20) return prev;
      return {
        ...prev,
        [key]: {
          enabled: true,
          ranges: [...existing, getNextSuggestedInterval(existing)],
        },
      };
    });
  };

  const updateWeekdaySlot = (key, slotId, field, value) => {
    setPreview(null);
    setWeeklySchedule((prev) => {
      const current = prev[key] || { enabled: true, ranges: [] };
      return {
        ...prev,
        [key]: {
          ...current,
          ranges: (current.ranges || []).map((slot) =>
            slot.id === slotId ? { ...slot, [field]: value } : slot,
          ),
        },
      };
    });
  };

  const removeWeekdaySlot = (key, slotId) => {
    setPreview(null);
    setWeeklySchedule((prev) => {
      const current = prev[key] || { enabled: true, ranges: [] };
      const remaining = (current.ranges || []).filter((s) => s.id !== slotId);
      return {
        ...prev,
        [key]: {
          enabled: remaining.length > 0 ? current.enabled : false,
          ranges: remaining,
        },
      };
    });
  };

  const buildPayload = () => {
    const cleanSchedule = {};
    for (let d = 0; d <= 6; d++) {
      const key = String(d);
      const entry = weeklySchedule[key];
      if (!entry || !entry.enabled || !Array.isArray(entry.ranges) || entry.ranges.length === 0) {
        cleanSchedule[key] = { enabled: false, ranges: [] };
      } else {
        cleanSchedule[key] = {
          enabled: true,
          ranges: entry.ranges.map((r) => ({
            startTime: r.startTime,
            endTime: r.endTime,
          })),
        };
      }
    }

    return {
      hostRole: isAdmin ? hostRole : undefined,
      curatorId: isAdmin && hostRole === "CURATOR" ? curatorId : undefined,
      mentorId: isAdmin && hostRole === "MENTOR" ? mentorId : undefined,
      year,
      month,
      timezone,
      generationMode: "INTERVALS",
      weeklySchedule: cleanSchedule,
      unavailableDates,
      replaceUnbookedFutureSlots,
    };
  };

  const handlePreview = async () => {
    if (!validation.isValid) {
      setError(
        tr(
          "Please fix the highlighted time interval errors before previewing.",
          "Исправьте выделенные ошибки в интервалах времени перед предпросмотром.",
        ),
      );
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    setLastConflicts([]);
    try {
      const res = await meetingsApi.previewMonthlyAvailability(buildPayload());
      setPreview(res);
    } catch (err) {
      setError(
        err?.message ||
          tr(
            "Failed to preview generated slots.",
            "Не удалось построить предпросмотр слотов.",
          ),
      );
    } finally {
      setBusy(false);
    }
  };

  const handleGenerate = async () => {
    if (!validation.isValid) {
      setError(
        tr(
          "Please fix the highlighted time interval errors before generating availability.",
          "Исправьте выделенные ошибки в интервалах времени перед генерацией расписания.",
        ),
      );
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    setLastConflicts([]);
    try {
      const res = await meetingsApi.generateMonthlyAvailability(buildPayload());
      setPreview(null);
      applyMonthlyResponse(res);
      const s = res?.generationSummary || {};
      const conflicts = Array.isArray(res?.skippedBookedConflicts)
        ? res.skippedBookedConflicts
        : [];
      setLastConflicts(conflicts);
      setNotice(
        tr(
          `Generated ${s.createdCount ?? 0} availability slot(s) for ${getMonthName(year, month, lang)}. Preserved ${s.preservedBookedCount ?? 0} booked meeting(s), skipped ${s.skippedDuplicatesCount ?? 0} duplicate(s).`,
          `Создано слотов: ${s.createdCount ?? 0} (${getMonthName(year, month, lang)}). Сохранено броней: ${s.preservedBookedCount ?? 0}, пропущено дубликатов: ${s.skippedDuplicatesCount ?? 0}.`,
        ),
      );
      onMutated?.();
    } catch (err) {
      setError(
        err?.message ||
          tr(
            "Failed to generate monthly availability.",
            "Не удалось сгенерировать расписание на месяц.",
          ),
      );
    } finally {
      setBusy(false);
    }
  };

  const handleToggleDateUnavailable = async (dateKey, makeUnavailable) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await meetingsApi.toggleMonthlyUnavailableDate({
        hostRole: isAdmin ? hostRole : undefined,
        curatorId: isAdmin && hostRole === "CURATOR" ? curatorId : undefined,
        mentorId: isAdmin && hostRole === "MENTOR" ? mentorId : undefined,
        date: dateKey,
        unavailable: makeUnavailable,
        timezone,
      });
      await loadMonthly();
      onMutated?.();
      setNotice(
        makeUnavailable
          ? tr(
              `Marked ${dateKey} as unavailable. Removed ${res.removedUnbookedCount ?? 0} unbooked slot(s); preserved ${res.preservedBookedCount ?? 0} booked meeting(s).`,
              `Дата ${dateKey} отмечена как недоступная. Удалено свободных слотов: ${res.removedUnbookedCount ?? 0}, сохранено броней: ${res.preservedBookedCount ?? 0}.`,
            )
          : tr(
              `Removed unavailable flag on ${dateKey}. Click "Generate Availability" or "Add Slot" to publish slots for this day.`,
              `Отметка недоступности снята с ${dateKey}. Нажмите «Сгенерировать на этот месяц» или «Добавить слот», чтобы опубликовать слоты.`,
            ),
      );
    } catch (err) {
      setError(
        err?.message ||
          tr(
            "Failed to update date availability.",
            "Не удалось обновить статус даты.",
          ),
      );
    } finally {
      setBusy(false);
    }
  };

  // Group preview slots by date so EVERY date and EVERY interval is shown clearly (no silent truncation)
  const previewGroupedByDate = useMemo(() => {
    if (!preview || !Array.isArray(preview.previewSlots)) return [];
    const map = new Map();
    for (const slot of preview.previewSlots) {
      if (!map.has(slot.date)) map.set(slot.date, []);
      map.get(slot.date).push(slot);
    }
    return Array.from(map.entries()).map(([date, items]) => ({
      date,
      items,
    }));
  }, [preview]);

  // Index monthSlots by date for fast calendar cell rendering of all intervals
  const slotsByDate = useMemo(() => {
    const map = new Map();
    for (const s of monthSlots) {
      const key = s.hostDate || s.date;
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(s);
    }
    return map;
  }, [monthSlots]);

  // Build Mon-first calendar leading blank cells cleanly using UTC date math
  const leadingEmptyDays = useMemo(() => {
    const firstDow = new Date(Date.UTC(year, month - 1, 1)).getUTCDay(); // 0=Sun..6=Sat
    return (firstDow + 6) % 7; // Mon=0 .. Sun=6
  }, [month, year]);

  const selectedDayInfo = useMemo(
    () => daysSummary.find((d) => d.date === selectedDate) || null,
    [daysSummary, selectedDate],
  );

  const selectedDaySlots = useMemo(
    () => slotsByDate.get(selectedDate) || [],
    [slotsByDate, selectedDate],
  );

  const monthHeading = getMonthName(year, month, lang);

  return (
    <div className={styles.root}>
      <div className={styles.topControls}>
        <div className={styles.monthNav}>
          <button
            type="button"
            className={adminStyles.smallButton}
            onClick={goPrevMonth}
            aria-label={tr("Previous month", "Предыдущий месяц")}
          >
            <ChevronLeft size={15} />
          </button>
          <span className={styles.monthLabel}>{monthHeading}</span>
          <button
            type="button"
            className={adminStyles.smallButton}
            onClick={goNextMonth}
            aria-label={tr("Next month", "Следующий месяц")}
          >
            <ChevronRight size={15} />
          </button>
        </div>

        <div className={styles.configBar}>
          <label className={styles.inlineField}>
            <Globe size={13} />
            <select
              className={styles.select}
              value={timezone}
              onChange={(e) => {
                setTimezone(e.target.value);
                setPreview(null);
              }}
              aria-label={tr("Timezone", "Часовой пояс")}
            >
              {tzOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {notice && <div className={styles.noticeOk}>{notice}</div>}
      {error && <div className={styles.noticeErr}>{error}</div>}

      {lastConflicts.length > 0 && (
        <div className={styles.conflictBox} role="status">
          <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700 }}>
            <AlertTriangle size={14} />
            {tr(
              `${lastConflicts.length} interval(s) conflicted with existing booked meetings (bookings preserved intact):`,
              `Интервалов с конфликтом против существующих броней: ${lastConflicts.length} (брони полностью сохранены):`,
            )}
          </div>
          {lastConflicts.map((c, idx) => (
            <div key={idx}>
              • {c.date} · {c.startTime}–{c.endTime} — {c.reason}
            </div>
          ))}
        </div>
      )}

      <div className={styles.splitGrid}>
        {/* Left: Multi-Slot Weekly Availability Configuration + Preview + Generate */}
        <section className={styles.card}>
          <div className={styles.cardHeader}>
            <div>
              <h3 className={styles.cardTitle}>
                <CalendarDays size={15} />
                {tr("Monthly Availability", "Ежемесячная доступность")}
              </h3>
              <p className={styles.cardSub}>
                {tr(
                  `Add one or more independent time slots for each weekday in ${monthHeading}. Each configured interval generates its own independently bookable slot.`,
                  `Добавьте один или несколько независимых интервалов для каждого дня недели на ${monthHeading}. Каждый интервал создаёт отдельный слот для бронирования.`,
                )}
              </p>
            </div>
          </div>

          <div className={styles.weekdayList}>
            {WEEKDAYS_MON_FIRST.map((day) => {
              const rule = weeklySchedule[day.key] || {
                enabled: false,
                ranges: [],
              };
              const ranges = Array.isArray(rule.ranges) ? rule.ranges : [];
              const hasDayErr =
                Boolean(validation.dayErrors[day.key]) ||
                ranges.some((r) => Boolean(validation.slotErrors[`${day.key}:${r.id}`]));

              return (
                <div
                  key={day.key}
                  className={`${styles.weekdayRow} ${
                    rule.enabled ? styles.weekdayRowEnabled : ""
                  } ${hasDayErr ? styles.weekdayRowInvalid : ""}`}
                >
                  <div className={styles.weekdayTop}>
                    <label className={styles.weekdayCheck}>
                      <input
                        type="checkbox"
                        checked={Boolean(rule.enabled)}
                        onChange={(e) =>
                          toggleWeekdayEnabled(day.key, e.target.checked)
                        }
                      />
                      <span>{tr(day.en, day.ru)}</span>
                    </label>

                    {rule.enabled ? (
                      <span className={styles.slotCountTag}>
                        {ranges.length}{" "}
                        {ranges.length === 1
                          ? tr("slot", "слот")
                          : tr("slots", "слотов")}
                      </span>
                    ) : (
                      <span className={styles.unavailableTag}>
                        {tr("Unavailable", "Недоступно")}
                      </span>
                    )}
                  </div>

                  {rule.enabled && (
                    <div className={styles.intervalsStack}>
                      {validation.dayErrors[day.key] && (
                        <div className={styles.intervalError}>
                          <AlertTriangle size={12} />
                          <span>{validation.dayErrors[day.key]}</span>
                        </div>
                      )}

                      {ranges.map((slot, idx) => {
                        const slotErr = validation.slotErrors[`${day.key}:${slot.id}`];
                        return (
                          <div
                            key={slot.id}
                            className={`${styles.intervalCard} ${
                              slotErr ? styles.intervalCardInvalid : ""
                            }`}
                          >
                            <div className={styles.intervalRow}>
                              <span className={styles.intervalBadge}>
                                {tr(`Time Slot ${idx + 1}`, `Слот ${idx + 1}`)}
                              </span>

                              <div className={styles.timePair}>
                                <label className={styles.timeFieldLabel}>
                                  <span>{tr("Start", "Начало")}</span>
                                  <input
                                    type="time"
                                    aria-label={`${tr(day.en, day.ru)} ${tr("Slot", "Слот")} ${idx + 1} ${tr("Start", "Начало")}`}
                                    className={`${styles.timeInput} ${
                                      slotErr ? styles.timeInputInvalid : ""
                                    }`}
                                    value={slot.startTime}
                                    onChange={(e) =>
                                      updateWeekdaySlot(
                                        day.key,
                                        slot.id,
                                        "startTime",
                                        e.target.value,
                                      )
                                    }
                                  />
                                </label>
                                <span>–</span>
                                <label className={styles.timeFieldLabel}>
                                  <span>{tr("End", "Конец")}</span>
                                  <input
                                    type="time"
                                    aria-label={`${tr(day.en, day.ru)} ${tr("Slot", "Слот")} ${idx + 1} ${tr("End", "Конец")}`}
                                    className={`${styles.timeInput} ${
                                      slotErr ? styles.timeInputInvalid : ""
                                    }`}
                                    value={slot.endTime}
                                    onChange={(e) =>
                                      updateWeekdaySlot(
                                        day.key,
                                        slot.id,
                                        "endTime",
                                        e.target.value,
                                      )
                                    }
                                  />
                                </label>
                              </div>

                              <button
                                type="button"
                                className={adminStyles.smallButton}
                                style={{ color: "var(--wise-danger-text)" }}
                                onClick={() => removeWeekdaySlot(day.key, slot.id)}
                                title={tr("Remove time slot", "Удалить интервал")}
                              >
                                <X size={12} /> {tr("Remove", "Удалить")}
                              </button>
                            </div>

                            {slotErr && (
                              <div className={styles.intervalError}>
                                <AlertTriangle size={12} />
                                <span>{slotErr}</span>
                              </div>
                            )}
                          </div>
                        );
                      })}

                      <button
                        type="button"
                        className={styles.addSlotBtn}
                        onClick={() => addTimeSlotToWeekday(day.key)}
                      >
                        <Plus size={13} /> {tr("Add Time Slot", "Добавить интервал")}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {!validation.isValid && (
            <div className={styles.validationSummary} role="alert">
              <strong>
                {tr(
                  "Fix schedule validation issues before generating:",
                  "Исправьте ошибки в расписании перед генерацией:",
                )}
              </strong>
              {validation.messages.slice(0, 6).map((m, idx) => (
                <div key={idx}>• {m}</div>
              ))}
            </div>
          )}

          <div className={styles.actionStack}>
            <label
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 7,
                fontSize: 12.5,
              }}
            >
              <input
                type="checkbox"
                checked={replaceUnbookedFutureSlots}
                onChange={(e) => {
                  setReplaceUnbookedFutureSlots(e.target.checked);
                  setPreview(null);
                }}
              />
              {tr(
                "Regenerate future unbooked slots for this month (booked meetings are NEVER touched)",
                "Перегенерировать будущие свободные слоты месяца (брони НИКОГДА не затрагиваются)",
              )}
            </label>

            <div className={styles.actionBtns}>
              <button
                type="button"
                className={adminStyles.secondaryButton}
                disabled={busy || !validation.isValid}
                onClick={() => void handlePreview()}
              >
                <Eye size={14} /> {tr("Preview Slots", "Предпросмотр")}
              </button>
              <button
                type="button"
                className={adminStyles.primaryButton}
                disabled={busy || !validation.isValid}
                onClick={() => void handleGenerate()}
              >
                <CalendarPlus size={14} />{" "}
                {busy
                  ? tr("Generating...", "Генерация...")
                  : tr(
                      "Generate Availability for This Month",
                      "Сгенерировать на этот месяц",
                    )}
              </button>
            </div>
          </div>

          {preview && (
            <div className={styles.previewBox}>
              <div className={styles.cardHeader}>
                <strong style={{ fontSize: 13 }}>
                  {tr(
                    `Preview Before Saving (${preview.summary?.toCreateCount ?? 0} slot(s) across ${previewGroupedByDate.length} date(s))`,
                    `Предпросмотр перед сохранением (слотов: ${preview.summary?.toCreateCount ?? 0} на ${previewGroupedByDate.length} дат)`,
                  )}
                </strong>
                <button
                  type="button"
                  className={adminStyles.smallButton}
                  onClick={() => setPreview(null)}
                >
                  <X size={12} />
                </button>
              </div>
              <div className={styles.previewSummary}>
                <span>
                  {tr("New slots:", "Новых слотов:")}{" "}
                  {preview.summary?.toCreateCount ?? 0}
                </span>
                <span>
                  {tr("Duplicates skipped:", "Дубликатов пропущено:")}{" "}
                  {preview.summary?.skippedDuplicatesCount ?? 0}
                </span>
                <span>
                  {tr("Booked preserved:", "Броней сохранено:")}{" "}
                  {preview.summary?.preservedBookedCount ?? 0}
                </span>
                {(preview.summary?.willRemoveUnbookedCount ?? 0) > 0 && (
                  <span>
                    {tr("Unbooked replaced:", "Свободных заменено:")}{" "}
                    {preview.summary.willRemoveUnbookedCount}
                  </span>
                )}
                {(preview.summary?.skippedBookedConflictsCount ?? 0) > 0 && (
                  <span style={{ color: "var(--wise-danger-text)" }}>
                    {tr("Booked conflicts preserved:", "Конфликтов с бронями:")}{" "}
                    {preview.summary.skippedBookedConflictsCount}
                  </span>
                )}
                {(preview.summary?.skippedOverlapsCount ?? 0) > 0 && (
                  <span>
                    {tr("Overlaps skipped:", "Пересечений пропущено:")}{" "}
                    {preview.summary.skippedOverlapsCount}
                  </span>
                )}
                {(preview.summary?.skippedPastCount ?? 0) > 0 && (
                  <span>
                    {tr("Past skipped:", "Прошедших пропущено:")}{" "}
                    {preview.summary.skippedPastCount}
                  </span>
                )}
              </div>

              {Array.isArray(preview.skippedBookedConflicts) &&
                preview.skippedBookedConflicts.length > 0 && (
                  <div className={styles.conflictBox}>
                    <strong>
                      {tr(
                        "Booked meeting conflicts (existing bookings will NOT be modified):",
                        "Конфликты с бронями (существующие встречи НЕ будут изменены):",
                      )}
                    </strong>
                    {preview.skippedBookedConflicts.map((c, idx) => (
                      <div key={idx}>
                        • {c.date} · {c.startTime}–{c.endTime} — {c.reason}
                      </div>
                    ))}
                  </div>
                )}

              {previewGroupedByDate.length > 0 ? (
                <div className={styles.previewGroupedList}>
                  {previewGroupedByDate.map((group) => (
                    <div key={group.date} className={styles.previewDateGroup}>
                      <div className={styles.previewDateHeader}>
                        {group.date} ({group.items.length}{" "}
                        {group.items.length === 1
                          ? tr("slot", "слот")
                          : tr("slots", "слотов")}
                        )
                      </div>
                      <div className={styles.previewChipsRow}>
                        {group.items.map((s, idx) => (
                          <span key={idx} className={styles.previewIntervalChip}>
                            {s.startTime}–{s.endTime}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div style={{ fontSize: 12.5 }}>
                  {tr(
                    "No new slots to add for the selected schedule (all matching future slots already exist or dates are unavailable).",
                    "Нет новых слотов для добавления (все подходящие слоты уже существуют или даты недоступны).",
                  )}
                </div>
              )}

              {(preview.summary?.toCreateCount ?? 0) > 0 && (
                <div style={{ display: "flex", justifyContent: "flex-end" }}>
                  <button
                    type="button"
                    className={adminStyles.primaryButton}
                    disabled={busy}
                    onClick={() => void handleGenerate()}
                  >
                    <CheckCircle2 size={14} />{" "}
                    {tr("Confirm & Save All Valid Slots", "Подтвердить и сохранить все слоты")}
                  </button>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Right: Monthly Calendar & Day Inspector */}
        <section className={styles.card}>
          <div className={styles.cardHeader}>
            <div>
              <h3 className={styles.cardTitle}>
                <Calendar size={15} />
                {monthHeading}
              </h3>
              <p className={styles.cardSub}>
                {tr(
                  `${monthCounts.available} available · ${monthCounts.booked} booked · ${monthCounts.unavailableDays} unavailable day(s)`,
                  `Свободно: ${monthCounts.available} · Забронировано: ${monthCounts.booked} · Выходных: ${monthCounts.unavailableDays}`,
                )}
              </p>
            </div>
          </div>

          <div className={styles.calendarHead}>
            {WEEKDAYS_MON_FIRST.map((w) => (
              <div key={w.key}>{tr(w.shortEn, w.shortRu)}</div>
            ))}
          </div>

          {loading ? (
            <p style={{ fontSize: 13, color: "var(--wise-muted)" }}>
              {tr("Loading calendar...", "Загрузка календаря...")}
            </p>
          ) : (
            <div className={styles.calendarGrid}>
              {Array.from({ length: leadingEmptyDays }).map((_, i) => (
                <div key={`pad-${i}`} className={styles.dayCellEmpty} />
              ))}
              {daysSummary.map((day) => {
                const dayNum = Number(day.date.split("-")[2]);
                const isSelected = selectedDate === day.date;
                const daySlots = (slotsByDate.get(day.date) || []).filter(
                  (s) => s.status === "AVAILABLE" || s.status === "BOOKED",
                );
                const visibleChips = daySlots.slice(0, 3);
                const hiddenCount = Math.max(0, daySlots.length - visibleChips.length);

                return (
                  <button
                    key={day.date}
                    type="button"
                    onClick={() => setSelectedDate(day.date)}
                    className={`${styles.dayCell} ${
                      isSelected ? styles.dayCellSelected : ""
                    } ${day.isUnavailable ? styles.dayCellUnavailable : ""}`}
                  >
                    <div className={styles.dayNumberRow}>
                      <span>{dayNum}</span>
                      {day.isUnavailable && <CalendarOff size={11} />}
                    </div>
                    <div className={styles.dayBadges}>
                      {visibleChips.map((slot) => (
                        <span
                          key={slot.id}
                          className={
                            slot.status === "BOOKED"
                              ? styles.slotChipBooked
                              : styles.slotChipAvail
                          }
                          title={`${slot.hostStartTime || slot.startTime}–${slot.hostEndTime || slot.endTime} (${slot.status})`}
                        >
                          {slot.hostStartTime || slot.startTime}–
                          {slot.hostEndTime || slot.endTime}
                        </span>
                      ))}
                      {hiddenCount > 0 && (
                        <span className={styles.slotChipMore}>
                          +{hiddenCount} {tr("more", "ещё")}
                        </span>
                      )}
                      {day.isUnavailable && daySlots.length === 0 && (
                        <span className={styles.pillOff}>
                          {tr("Off", "Вых")}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* Selected Day Inspector */}
          {selectedDate && (
            <div className={styles.dayInspector}>
              <div className={styles.cardHeader}>
                <div>
                  <strong style={{ fontSize: 13.5, color: "var(--wise-navy)" }}>
                    {selectedDate}
                  </strong>
                  {selectedDayInfo?.isUnavailable && (
                    <span
                      style={{
                        marginLeft: 8,
                        fontSize: 11.5,
                        color: "var(--wise-muted)",
                      }}
                    >
                      ({tr("Marked unavailable", "Отмечено недоступным")})
                    </span>
                  )}
                </div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className={adminStyles.smallButton}
                    disabled={busy}
                    onClick={() => onAddSlotForDate?.(selectedDate)}
                  >
                    <Plus size={12} /> {tr("Add Slot", "Добавить слот")}
                  </button>
                  <button
                    type="button"
                    className={adminStyles.smallButton}
                    disabled={busy}
                    onClick={() =>
                      void handleToggleDateUnavailable(
                        selectedDate,
                        !selectedDayInfo?.isUnavailable,
                      )
                    }
                  >
                    <CalendarOff size={12} />{" "}
                    {selectedDayInfo?.isUnavailable
                      ? tr("Mark Available", "Сделать доступным")
                      : tr("Mark Unavailable", "Отметить недоступным")}
                  </button>
                </div>
              </div>

              {selectedDaySlots.length === 0 ? (
                <p
                  style={{
                    margin: 0,
                    fontSize: 12.5,
                    color: "var(--wise-muted)",
                  }}
                >
                  {tr("No slots on this date.", "На эту дату слотов нет.")}
                </p>
              ) : (
                <div className={styles.slotList}>
                  {selectedDaySlots.map((slot) => {
                    const isBookedSlot = slot.status === "BOOKED";
                    const isAvailableSlot = slot.status === "AVAILABLE";
                    const isInactiveSlot =
                      slot.status === "EXPIRED" || slot.status === "CANCELLED";
                    return (
                      <div key={slot.id} className={styles.slotRow}>
                        <div>
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 7,
                              flexWrap: "wrap",
                            }}
                          >
                            <strong>
                              {slot.hostStartTime || slot.startTime}–
                              {slot.hostEndTime || slot.endTime}
                            </strong>
                            {isAvailableSlot && (
                              <span className={styles.pillAvail}>
                                {tr("Available", "Свободно")}
                              </span>
                            )}
                            {isBookedSlot && (
                              <span className={styles.pillBooked}>
                                {tr("Booked", "Забронировано")}
                              </span>
                            )}
                            {isInactiveSlot && (
                              <span
                                style={{
                                  fontSize: 11,
                                  color: "var(--wise-muted)",
                                  fontWeight: 600,
                                }}
                              >
                                [
                                {slot.status === "EXPIRED"
                                  ? tr("Expired", "Истёк")
                                  : tr("Cancelled", "Отменён")}
                                ]
                              </span>
                            )}
                            <span style={{ color: "var(--wise-muted)", fontSize: 12 }}>
                              ({slot.durationMinutes} {tr("min", "мин")} ·{" "}
                              {slot.hostTimezone || slot.timezone})
                            </span>
                          </div>
                          {isBookedSlot && (
                            <div
                              style={{
                                fontSize: 12,
                                color: "var(--wise-danger-text)",
                                marginTop: 2,
                              }}
                            >
                              {tr("Meeting:", "Встреча:")}{" "}
                              {slot.meeting
                                ? `${slot.meeting.studentName} — ${slot.meeting.title}`
                                : tr("Reserved meeting", "Забронированная встреча")}
                            </div>
                          )}
                        </div>

                        <div
                          style={{
                            display: "flex",
                            gap: 6,
                            alignItems: "center",
                          }}
                        >
                          {isBookedSlot ? (
                            slot.meeting ? (
                              <button
                                type="button"
                                className={adminStyles.smallButton}
                                onClick={() => onOpenMeetingById?.(slot.meeting.id)}
                              >
                                {tr("View Meeting", "Открыть встречу")}
                              </button>
                            ) : null
                          ) : (
                            <>
                              <button
                                type="button"
                                className={adminStyles.smallButton}
                                disabled={isInactiveSlot}
                                title={
                                  isInactiveSlot
                                    ? tr(
                                        "Cannot edit expired or cancelled slot",
                                        "Нельзя изменить истекший или отменённый слот",
                                      )
                                    : tr("Edit slot", "Редактировать слот")
                                }
                                onClick={() => onEditSlot?.(slot)}
                              >
                                <Pencil size={12} />
                              </button>
                              <button
                                type="button"
                                className={adminStyles.smallButton}
                                style={{ color: "var(--wise-danger-text)" }}
                                onClick={() => onDeleteSlot?.(slot)}
                              >
                                <Trash2 size={12} />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
