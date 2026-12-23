"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Calendar,
  CalendarDays,
  CalendarOff,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Clock,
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
import { getTimezoneOptions } from "../../../../lib/timezoneUtils";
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

function buildDefaultWeeklySchedule() {
  return {
    "1": { enabled: true, startTime: "10:00", endTime: "14:00", breaks: [] },
    "2": { enabled: true, startTime: "15:00", endTime: "18:00", breaks: [] },
    "3": { enabled: false, startTime: "10:00", endTime: "14:00", breaks: [] },
    "4": { enabled: true, startTime: "10:00", endTime: "14:00", breaks: [] },
    "5": { enabled: true, startTime: "12:00", endTime: "16:00", breaks: [] },
    "6": { enabled: false, startTime: "10:00", endTime: "14:00", breaks: [] },
    "0": { enabled: false, startTime: "10:00", endTime: "14:00", breaks: [] },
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
    if (!entry) {
      merged[key] = { ...defaults[key], enabled: false };
    } else {
      merged[key] = {
        enabled: Boolean(entry.enabled),
        startTime: entry.startTime || "10:00",
        endTime: entry.endTime || "14:00",
        breaks: Array.isArray(entry.breaks) ? entry.breaks : [],
      };
    }
  }
  return merged;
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
  hostTimezone = "UTC",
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
  const [timezone, setTimezone] = useState(hostTimezone || "UTC");
  const [slotDurationMinutes, setSlotDurationMinutes] = useState(60);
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
  const [preview, setPreview] = useState(null);

  const tzOptions = useMemo(
    () => getTimezoneOptions([timezone, hostTimezone, "Asia/Bishkek", "UTC"], lang),
    [hostTimezone, lang, timezone],
  );

  const applyMonthlyResponse = useCallback(
    (res) => {
      if (res?.schedule?.timezone) {
        setTimezone(res.schedule.timezone);
      } else if (res?.timezone) {
        setTimezone(res.timezone);
      }
      if (res?.schedule?.slotDurationMinutes) {
        setSlotDurationMinutes(Number(res.schedule.slotDurationMinutes));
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
    if (month === 12) {
      setYear((y) => y + 1);
      setMonth(1);
    } else {
      setMonth((m) => m + 1);
    }
  };

  const updateWeekday = (key, patch) => {
    setPreview(null);
    setWeeklySchedule((prev) => ({
      ...prev,
      [key]: { ...prev[key], ...patch },
    }));
  };

  const addBreakToWeekday = (key) => {
    setPreview(null);
    setWeeklySchedule((prev) => ({
      ...prev,
      [key]: {
        ...prev[key],
        breaks: [
          ...(prev[key].breaks || []),
          { startTime: "12:00", endTime: "13:00" },
        ],
      },
    }));
  };

  const updateWeekdayBreak = (key, idx, field, value) => {
    setPreview(null);
    setWeeklySchedule((prev) => {
      const nextBreaks = [...(prev[key].breaks || [])];
      nextBreaks[idx] = { ...nextBreaks[idx], [field]: value };
      return {
        ...prev,
        [key]: { ...prev[key], breaks: nextBreaks },
      };
    });
  };

  const removeWeekdayBreak = (key, idx) => {
    setPreview(null);
    setWeeklySchedule((prev) => ({
      ...prev,
      [key]: {
        ...prev[key],
        breaks: (prev[key].breaks || []).filter((_, i) => i !== idx),
      },
    }));
  };

  const buildPayload = () => ({
    hostRole: isAdmin ? hostRole : undefined,
    curatorId: isAdmin && hostRole === "CURATOR" ? curatorId : undefined,
    mentorId: isAdmin && hostRole === "MENTOR" ? mentorId : undefined,
    year,
    month,
    timezone,
    slotDurationMinutes,
    weeklySchedule,
    unavailableDates,
    replaceUnbookedFutureSlots,
  });

  const handlePreview = async () => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await meetingsApi.previewMonthlyAvailability(buildPayload());
      setPreview(res);
    } catch (err) {
      setError(
        err?.message ||
          tr("Failed to preview generated slots.", "Не удалось построить предпросмотр слотов."),
      );
    } finally {
      setBusy(false);
    }
  };

  const handleGenerate = async () => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await meetingsApi.generateMonthlyAvailability(buildPayload());
      setPreview(null);
      applyMonthlyResponse(res);
      const s = res?.generationSummary || {};
      setNotice(
        tr(
          `Generated ${s.createdCount ?? 0} slot(s) for ${getMonthName(year, month, lang)}. Preserved ${s.preservedBookedCount ?? 0} booked meeting(s), skipped ${s.skippedDuplicatesCount ?? 0} duplicate(s).`,
          `Создано слотов: ${s.createdCount ?? 0} (${getMonthName(year, month, lang)}). Сохранено забронированных встреч: ${s.preservedBookedCount ?? 0}, пропущено дубликатов: ${s.skippedDuplicatesCount ?? 0}.`,
        ),
      );
      onMutated?.();
    } catch (err) {
      setError(
        err?.message ||
          tr("Failed to generate monthly availability.", "Не удалось сгенерировать расписание на месяц."),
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
              `Отметка недоступности снята с ${dateKey}. Нажмите «Сгенерировать расписание» или «Добавить слот», чтобы опубликовать слоты.`,
            ),
      );
    } catch (err) {
      setError(
        err?.message ||
          tr("Failed to update date availability.", "Не удалось обновить статус даты."),
      );
    } finally {
      setBusy(false);
    }
  };

  // Build Mon-first calendar leading blank cells cleanly using UTC date math (no off-by-one-day bugs)
  const leadingEmptyDays = useMemo(() => {
    const firstDow = new Date(Date.UTC(year, month - 1, 1)).getUTCDay(); // 0=Sun..6=Sat
    return (firstDow + 6) % 7; // Mon=0 .. Sun=6
  }, [month, year]);

  const selectedDayInfo = useMemo(
    () => daysSummary.find((d) => d.date === selectedDate) || null,
    [daysSummary, selectedDate],
  );

  const selectedDaySlots = useMemo(
    () =>
      monthSlots.filter(
        (s) => (s.hostDate || s.date) === selectedDate,
      ),
    [monthSlots, selectedDate],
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

          <label className={styles.inlineField}>
            <Clock size={13} />
            <select
              className={styles.select}
              value={slotDurationMinutes}
              onChange={(e) => {
                setSlotDurationMinutes(Number(e.target.value));
                setPreview(null);
              }}
              aria-label={tr("Slot duration", "Длительность слота")}
            >
              <option value={30}>30 {tr("min slots", "мин")}</option>
              <option value={45}>45 {tr("min slots", "мин")}</option>
              <option value={60}>60 {tr("min slots", "мин")}</option>
              <option value={90}>90 {tr("min slots", "мин")}</option>
            </select>
          </label>
        </div>
      </div>

      {notice && <div className={styles.noticeOk}>{notice}</div>}
      {error && <div className={styles.noticeErr}>{error}</div>}

      <div className={styles.splitGrid}>
        {/* Left: Weekly Availability Configuration + Preview + Generate */}
        <section className={styles.card}>
          <div className={styles.cardHeader}>
            <div>
              <h3 className={styles.cardTitle}>
                <CalendarDays size={15} />
                {tr("Monthly Availability", "Ежемесячная доступность")}
              </h3>
              <p className={styles.cardSub}>
                {tr(
                  `Configure your weekly schedule for ${monthHeading}, preview slots, then generate explicitly for this month.`,
                  `Настройте недельное расписание на ${monthHeading}, просмотрите слоты и сгенерируйте их на этот месяц.`,
                )}
              </p>
            </div>
          </div>

          <div className={styles.weekdayList}>
            {WEEKDAYS_MON_FIRST.map((day) => {
              const rule = weeklySchedule[day.key] || {
                enabled: false,
                startTime: "10:00",
                endTime: "14:00",
                breaks: [],
              };
              return (
                <div
                  key={day.key}
                  className={`${styles.weekdayRow} ${
                    rule.enabled ? styles.weekdayRowEnabled : ""
                  }`}
                >
                  <div className={styles.weekdayTop}>
                    <label className={styles.weekdayCheck}>
                      <input
                        type="checkbox"
                        checked={Boolean(rule.enabled)}
                        onChange={(e) =>
                          updateWeekday(day.key, { enabled: e.target.checked })
                        }
                      />
                      <span>{tr(day.en, day.ru)}</span>
                    </label>

                    {rule.enabled ? (
                      <div className={styles.timePair}>
                        <input
                          type="time"
                          className={styles.timeInput}
                          value={rule.startTime}
                          onChange={(e) =>
                            updateWeekday(day.key, { startTime: e.target.value })
                          }
                        />
                        <span>–</span>
                        <input
                          type="time"
                          className={styles.timeInput}
                          value={rule.endTime}
                          onChange={(e) =>
                            updateWeekday(day.key, { endTime: e.target.value })
                          }
                        />
                        <button
                          type="button"
                          className={adminStyles.smallButton}
                          onClick={() => addBreakToWeekday(day.key)}
                          title={tr("Add break", "Добавить перерыв")}
                        >
                          + {tr("Break", "Перерыв")}
                        </button>
                      </div>
                    ) : (
                      <span className={styles.unavailableTag}>
                        {tr("Unavailable", "Недоступно")}
                      </span>
                    )}
                  </div>

                  {rule.enabled &&
                    Array.isArray(rule.breaks) &&
                    rule.breaks.map((brk, idx) => (
                      <div key={idx} className={styles.breakRow}>
                        <span>{tr("Break:", "Перерыв:")}</span>
                        <input
                          type="time"
                          className={styles.timeInput}
                          value={brk.startTime}
                          onChange={(e) =>
                            updateWeekdayBreak(
                              day.key,
                              idx,
                              "startTime",
                              e.target.value,
                            )
                          }
                        />
                        <span>–</span>
                        <input
                          type="time"
                          className={styles.timeInput}
                          value={brk.endTime}
                          onChange={(e) =>
                            updateWeekdayBreak(
                              day.key,
                              idx,
                              "endTime",
                              e.target.value,
                            )
                          }
                        />
                        <button
                          type="button"
                          className={adminStyles.smallButton}
                          onClick={() => removeWeekdayBreak(day.key, idx)}
                        >
                          <X size={12} />
                        </button>
                      </div>
                    ))}
                </div>
              );
            })}
          </div>

          <div className={styles.actionStack}>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 7, fontSize: 12.5 }}>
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
                disabled={busy}
                onClick={() => void handlePreview()}
              >
                <Eye size={14} /> {tr("Preview Slots", "Предпросмотр")}
              </button>
              <button
                type="button"
                className={adminStyles.primaryButton}
                disabled={busy}
                onClick={() => void handleGenerate()}
              >
                <CalendarPlus size={14} />{" "}
                {busy
                  ? tr("Generating...", "Генерация...")
                  : tr("Generate Availability for This Month", "Сгенерировать на этот месяц")}
              </button>
            </div>
          </div>

          {preview && (
            <div className={styles.previewBox}>
              <div className={styles.cardHeader}>
                <strong style={{ fontSize: 13 }}>
                  {tr("Preview Before Saving", "Предпросмотр перед сохранением")}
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
                  {tr("New slots:", "Новых слотов:")} {preview.summary?.toCreateCount ?? 0}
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
                  <span>
                    {tr("Booked conflicts skipped:", "Конфликтов с бронями:")}{" "}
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
              {Array.isArray(preview.previewSlots) && preview.previewSlots.length > 0 ? (
                <div className={styles.previewList}>
                  {preview.previewSlots.slice(0, 40).map((s, idx) => (
                    <div key={idx}>
                      {s.date} · {s.startTime}–{s.endTime} ({s.timezone})
                    </div>
                  ))}
                  {preview.previewSlots.length > 40 && (
                    <div style={{ color: "var(--wise-muted)" }}>
                      + {preview.previewSlots.length - 40} {tr("more slots...", "ещё слотов...")}
                    </div>
                  )}
                </div>
              ) : (
                <div style={{ fontSize: 12.5 }}>
                  {tr(
                    "No new slots to add for the selected schedule (all matching future slots already exist or dates are unavailable).",
                    "Нет новых слотов для добавления (все подходящие слоты уже существуют или даты недоступны).",
                  )}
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
                      {day.availableCount > 0 && (
                        <span className={styles.pillAvail}>
                          {day.availableCount} {tr("avail", "своб")}
                        </span>
                      )}
                      {day.bookedCount > 0 && (
                        <span className={styles.pillBooked}>
                          {day.bookedCount} {tr("booked", "бронь")}
                        </span>
                      )}
                      {day.isUnavailable &&
                        day.availableCount === 0 &&
                        day.bookedCount === 0 && (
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
                <p style={{ margin: 0, fontSize: 12.5, color: "var(--wise-muted)" }}>
                  {tr(
                    "No slots on this date.",
                    "На эту дату слотов нет.",
                  )}
                </p>
              ) : (
                <div className={styles.slotList}>
                  {selectedDaySlots.map((slot) => {
                    const isBookedSlot = slot.status === "BOOKED";
                    const isInactiveSlot =
                      slot.status === "EXPIRED" || slot.status === "CANCELLED";
                    return (
                    <div key={slot.id} className={styles.slotRow}>
                      <div>
                        <strong>
                          {slot.hostStartTime || slot.startTime}–
                          {slot.hostEndTime || slot.endTime}
                        </strong>{" "}
                        <span style={{ color: "var(--wise-muted)" }}>
                          ({slot.durationMinutes} {tr("min", "мин")} ·{" "}
                          {slot.hostTimezone || slot.timezone})
                        </span>
                        {isInactiveSlot && (
                          <span
                            style={{
                              marginLeft: 6,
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
                        {isBookedSlot && (
                          <div style={{ fontSize: 12, color: "var(--wise-danger-text)" }}>
                            {tr("Booked:", "Бронь:")}{" "}
                            {slot.meeting
                              ? `${slot.meeting.studentName} — ${slot.meeting.title}`
                              : tr("Reserved meeting", "Забронированная встреча")}
                          </div>
                        )}
                      </div>

                      <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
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
                                  ? tr("Cannot edit expired or cancelled slot", "Нельзя изменить истекший или отменённый слот")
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
