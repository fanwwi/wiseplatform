"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  CalendarCheck,
  CalendarOff,
  CalendarPlus,
  CheckCircle2,
  Clock,
  Compass,
  Copy,
  Globe,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  UserCheck,
} from "lucide-react";

import styles from "../../../../app/admin/Admin.module.css";
import { Modal } from "../../../../app/admin/components/AdminUI";
import WiseSelect from "../../../common/WiseSelect";
import { useLanguage } from "../../../../i18n/LanguageContext";
import { formatDateTime } from "../../../../lib/formatters";
import { meetingsApi } from "../../../../lib/services/meetingsApi";
import {
  addDaysToDateKey,
  formatDateKeyFriendly,
  getTodayDateKeyInTimezone,
  getTimezoneOptions,
  minuteToTimeStr,
  timeStrToMinute,
} from "../../../../lib/timezoneUtils";
import localStyles from "./AvailabilityManager.module.css";

// Display Mon..Sun order (dayOfWeek 1,2,3,4,5,6,0)
const DISPLAY_DAYS = [
  { dayOfWeek: 1, en: "Monday", ru: "Понедельник" },
  { dayOfWeek: 2, en: "Tuesday", ru: "Вторник" },
  { dayOfWeek: 3, en: "Wednesday", ru: "Среда" },
  { dayOfWeek: 4, en: "Thursday", ru: "Четверг" },
  { dayOfWeek: 5, en: "Friday", ru: "Пятница" },
  { dayOfWeek: 6, en: "Saturday", ru: "Суббота" },
  { dayOfWeek: 0, en: "Sunday", ru: "Воскресенье" },
];

function groupWindowsByDay(windows = []) {
  const map = {};
  for (const d of DISPLAY_DAYS) {
    map[d.dayOfWeek] = [];
  }
  for (const w of windows) {
    if (w.isActive === false) continue;
    if (!map[w.dayOfWeek]) map[w.dayOfWeek] = [];
    map[w.dayOfWeek].push({
      key: `${w.dayOfWeek}-${w.startMinute}-${w.endMinute}-${Math.random().toString(36).slice(2, 7)}`,
      startTime: minuteToTimeStr(w.startMinute),
      endTime: minuteToTimeStr(w.endMinute),
      slotDurationMinutes: w.slotDurationMinutes || 30,
    });
  }
  return map;
}

export default function AvailabilityManager({
  hostRole = "CURATOR",
  curatorId,
  mentorId,
  isAdmin = false,
  onBack,
  onScheduleSaved,
  onOpenMeetingById,
}) {
  const { tr, locale } = useLanguage();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [exceptionBusy, setExceptionBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [hostInfo, setHostInfo] = useState(null);
  const [usingDefaultSchedule, setUsingDefaultSchedule] = useState(false);
  const [existingConflicts, setExistingConflicts] = useState([]);
  const [exceptions, setExceptions] = useState([]);

  // Weekly ranges state: { [dayOfWeek]: [{ key, startTime, endTime }] }
  const [dayRanges, setDayRanges] = useState(() => groupWindowsByDay([]));

  // Schedule config settings
  const [config, setConfig] = useState({
    timezone: "UTC",
    defaultSlotDurationMinutes: "30",
    bufferBeforeMinutes: "0",
    bufferAfterMinutes: "0",
    minAdvanceBookingMinutes: "60",
    maxBookingHorizonDays: "60",
  });

  // Exception creator form
  const [exceptionType, setExceptionType] = useState("BLOCKED_DATE");
  const [exDate, setExDate] = useState(() => getTodayDateKeyInTimezone("UTC"));
  const [exEndDate, setExEndDate] = useState("");
  const [exStartTime, setExStartTime] = useState("10:00");
  const [exEndTime, setExEndTime] = useState("12:00");
  const [exReason, setExReason] = useState("");
  const [exIsHoliday, setExIsHoliday] = useState(false);

  // Live preview slots from backend
  const [previewSlots, setPreviewSlots] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  // Conflict warning modal state (Section 6: Existing meetings protection)
  const [conflictModal, setConflictModal] = useState(null);
  // { message, affectedMeetings, pendingAction: () => Promise<void> }

  const [scheduleTick, setScheduleTick] = useState(0);
  const [previewTick, setPreviewTick] = useState(0);

  const tzOptions = useMemo(
    () => getTimezoneOptions([config.timezone, hostInfo?.timezone]),
    [config.timezone, hostInfo?.timezone],
  );

  const triggerReloadSchedule = useCallback(() => {
    setScheduleTick((t) => t + 1);
  }, []);

  const triggerReloadPreview = useCallback(() => {
    setPreviewTick((t) => t + 1);
  }, []);

  useEffect(() => {
    let active = true;
    meetingsApi
      .getAvailability({
        hostRole: isAdmin ? hostRole : undefined,
        curatorId: isAdmin && hostRole === "CURATOR" ? curatorId : undefined,
        mentorId: isAdmin && hostRole === "MENTOR" ? mentorId : undefined,
      })
      .then((res) => {
        if (!active) return;
        const host =
          res?.host || (hostRole === "MENTOR" ? res?.mentor : res?.curator) || null;
        setHostInfo(host);
        setUsingDefaultSchedule(Boolean(res?.config?.usingDefaultSchedule));
        setExistingConflicts(res?.existingConflicts || []);
        setExceptions(res?.exceptions || []);
        setDayRanges(groupWindowsByDay(res?.windows || []));

        const resolvedTz = res?.config?.timezone || host?.timezone || "UTC";
        setConfig({
          timezone: resolvedTz,
          defaultSlotDurationMinutes: String(
            res?.config?.defaultSlotDurationMinutes ?? 30,
          ),
          bufferBeforeMinutes: String(res?.config?.bufferBeforeMinutes ?? 0),
          bufferAfterMinutes: String(res?.config?.bufferAfterMinutes ?? 0),
          minAdvanceBookingMinutes: String(
            res?.config?.minAdvanceBookingMinutes ?? 60,
          ),
          maxBookingHorizonDays: String(res?.config?.maxBookingHorizonDays ?? 60),
        });
        setExDate((prev) => prev || getTodayDateKeyInTimezone(resolvedTz));
        setError("");
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : tr("Failed to load schedule.", "Не удалось загрузить расписание."),
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isAdmin, hostRole, curatorId, mentorId, scheduleTick, tr]);

  useEffect(() => {
    if (loading) return;
    let active = true;
    const tz = config.timezone || "UTC";
    const fromDate = getTodayDateKeyInTimezone(tz);
    const toDate = addDaysToDateKey(fromDate, 6);
    meetingsApi
      .getAvailableSlots({
        hostRole: isAdmin ? hostRole : undefined,
        curatorId: isAdmin && hostRole === "CURATOR" ? curatorId : undefined,
        mentorId: isAdmin && hostRole === "MENTOR" ? mentorId : undefined,
        fromDate,
        toDate,
        durationMinutes: Number(config.defaultSlotDurationMinutes || 30),
        timezone: tz,
      })
      .then((res) => {
        if (active) setPreviewSlots(res);
      })
      .catch(() => {
        if (active) setPreviewSlots(null);
      })
      .finally(() => {
        if (active) setPreviewLoading(false);
      });
    return () => {
      active = false;
    };
  }, [
    loading,
    isAdmin,
    hostRole,
    curatorId,
    mentorId,
    config.timezone,
    config.defaultSlotDurationMinutes,
    previewTick,
    scheduleTick,
  ]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(""), 5500);
    return () => clearTimeout(t);
  }, [notice]);

  function toggleDay(dayOfWeek) {
    setDayRanges((prev) => {
      const current = prev[dayOfWeek] || [];
      if (current.length > 0) {
        return { ...prev, [dayOfWeek]: [] };
      }
      return {
        ...prev,
        [dayOfWeek]: [
          {
            key: `new-${dayOfWeek}-${Date.now()}`,
            startTime: "09:00",
            endTime: "17:00",
            slotDurationMinutes: Number(config.defaultSlotDurationMinutes || 30),
          },
        ],
      };
    });
  }

  function addRangeToDay(dayOfWeek) {
    setDayRanges((prev) => {
      const current = prev[dayOfWeek] || [];
      let defaultStart = "09:00";
      let defaultEnd = "12:00";
      if (current.length > 0) {
        const lastEndMin = timeStrToMinute(current[current.length - 1].endTime);
        const nextStartMin = Math.min(22 * 60, Math.max(lastEndMin + 60, 14 * 60));
        const nextEndMin = Math.min(23 * 60 + 30, nextStartMin + 180);
        defaultStart = minuteToTimeStr(nextStartMin);
        defaultEnd = minuteToTimeStr(Math.max(nextStartMin + 30, nextEndMin));
      }
      return {
        ...prev,
        [dayOfWeek]: [
          ...current,
          {
            key: `range-${dayOfWeek}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            startTime: defaultStart,
            endTime: defaultEnd,
            slotDurationMinutes: Number(config.defaultSlotDurationMinutes || 30),
          },
        ],
      };
    });
  }

  function updateRange(dayOfWeek, rangeKey, field, value) {
    setDayRanges((prev) => ({
      ...prev,
      [dayOfWeek]: (prev[dayOfWeek] || []).map((r) =>
        r.key === rangeKey ? { ...r, [field]: value } : r,
      ),
    }));
  }

  function removeRange(dayOfWeek, rangeKey) {
    setDayRanges((prev) => ({
      ...prev,
      [dayOfWeek]: (prev[dayOfWeek] || []).filter((r) => r.key !== rangeKey),
    }));
  }

  function copyMondayToWeekdays() {
    setDayRanges((prev) => {
      const mon = prev[1] || [];
      const next = { ...prev };
      for (const dow of [2, 3, 4, 5]) {
        next[dow] = mon.map((r, i) => ({
          ...r,
          key: `copy-${dow}-${i}-${Date.now()}`,
        }));
      }
      return next;
    });
  }

  function buildSlotsPayload() {
    const slots = [];
    const defaultDur = Number(config.defaultSlotDurationMinutes || 30);
    for (const d of DISPLAY_DAYS) {
      const ranges = dayRanges[d.dayOfWeek] || [];
      for (const r of ranges) {
        const startMinute = timeStrToMinute(r.startTime);
        const endMinute = timeStrToMinute(r.endTime);
        if (endMinute <= startMinute) {
          throw new Error(
            tr(
              `End time must be after start time on ${d.en}.`,
              `Время окончания должно быть позже времени начала (${d.ru}).`,
            ),
          );
        }
        slots.push({
          dayOfWeek: d.dayOfWeek,
          startMinute,
          endMinute,
          slotDurationMinutes: defaultDur,
          isActive: true,
        });
      }
    }
    return slots;
  }

  async function saveWeeklySchedule(acknowledgeConflicts = false) {
    setError("");
    let slots;
    try {
      slots = buildSlotsPayload();
    } catch (validationErr) {
      setError(validationErr.message);
      return;
    }

    setSaving(true);
    try {
      const res = await meetingsApi.updateAvailability({
        hostRole: isAdmin ? hostRole : undefined,
        curatorId: isAdmin && hostRole === "CURATOR" ? curatorId : undefined,
        mentorId: isAdmin && hostRole === "MENTOR" ? mentorId : undefined,
        timezone: config.timezone,
        defaultSlotDurationMinutes: Number(config.defaultSlotDurationMinutes),
        bufferBeforeMinutes: Number(config.bufferBeforeMinutes),
        bufferAfterMinutes: Number(config.bufferAfterMinutes),
        minAdvanceBookingMinutes: Number(config.minAdvanceBookingMinutes),
        maxBookingHorizonDays: Number(config.maxBookingHorizonDays),
        slots,
        acknowledgeConflicts,
      });

      setConflictModal(null);
      setUsingDefaultSchedule(false);
      setExistingConflicts(res?.existingConflicts || []);
      setNotice(
        res?.preservedAffectedMeetings?.length > 0
          ? tr(
              `Availability saved. ${res.preservedAffectedMeetings.length} existing meeting(s) were preserved and remain scheduled.`,
              `Расписание сохранено. ${res.preservedAffectedMeetings.length} существующих встреч сохранены без изменений.`,
            )
          : tr(
              "Weekly availability and scheduling rules saved.",
              "Еженедельное расписание и параметры бронирования сохранены.",
            ),
      );
      setPreviewLoading(true);
      triggerReloadPreview();
      onScheduleSaved?.();
    } catch (err) {
      if (
        err?.status === 409 &&
        err?.code === "AVAILABILITY_MEETING_CONFLICT" &&
        Array.isArray(err?.details?.affectedMeetings)
      ) {
        setConflictModal({
          message: err.message,
          affectedMeetings: err.details.affectedMeetings,
          pendingAction: () => saveWeeklySchedule(true),
        });
      } else {
        setError(
          err instanceof Error
            ? err.message
            : tr("Failed to save availability.", "Не удалось сохранить расписание."),
        );
      }
    } finally {
      setSaving(false);
    }
  }

  async function submitException(acknowledgeConflicts = false) {
    setError("");
    if (!exDate) {
      setError(tr("Please select a date.", "Выберите дату."));
      return;
    }
    const payload = {
      hostRole: isAdmin ? hostRole : undefined,
      curatorId: isAdmin && hostRole === "CURATOR" ? curatorId : undefined,
      mentorId: isAdmin && hostRole === "MENTOR" ? mentorId : undefined,
      type: exceptionType,
      date: exDate,
      endDate:
        exceptionType === "BLOCKED_DATE" && exEndDate ? exEndDate : undefined,
      startMinute:
        exceptionType === "BLOCKED_DATE" ? undefined : timeStrToMinute(exStartTime),
      endMinute:
        exceptionType === "BLOCKED_DATE" ? undefined : timeStrToMinute(exEndTime),
      reason: exReason,
      isHoliday: exceptionType === "BLOCKED_DATE" ? exIsHoliday : false,
      acknowledgeConflicts,
    };

    if (
      exceptionType !== "BLOCKED_DATE" &&
      payload.endMinute <= payload.startMinute
    ) {
      setError(
        tr(
          "End time must be later than start time.",
          "Время окончания должно быть позже времени начала.",
        ),
      );
      return;
    }

    setExceptionBusy(true);
    try {
      const res = await meetingsApi.createAvailabilityException(payload);
      setConflictModal(null);
      setExReason("");
      setExEndDate("");
      setExIsHoliday(false);
      setNotice(
        res?.preservedAffectedMeetings?.length > 0
          ? tr(
              `Schedule exception added. ${res.preservedAffectedMeetings.length} existing meeting(s) remain scheduled.`,
              `Исключение добавлено. ${res.preservedAffectedMeetings.length} существующих встреч сохранены.`,
            )
          : tr("Schedule exception added.", "Исключение в расписании добавлено."),
      );
      triggerReloadSchedule();
      onScheduleSaved?.();
    } catch (err) {
      if (
        err?.status === 409 &&
        err?.code === "AVAILABILITY_MEETING_CONFLICT" &&
        Array.isArray(err?.details?.affectedMeetings)
      ) {
        setConflictModal({
          message: err.message,
          affectedMeetings: err.details.affectedMeetings,
          pendingAction: () => submitException(true),
        });
      } else {
        setError(
          err instanceof Error
            ? err.message
            : tr("Failed to add exception.", "Не удалось добавить исключение."),
        );
      }
    } finally {
      setExceptionBusy(false);
    }
  }

  async function removeException(exceptionId, acknowledgeConflicts = false) {
    setExceptionBusy(true);
    setError("");
    try {
      await meetingsApi.deleteAvailabilityException(exceptionId, {
        acknowledgeConflicts,
      });
      setConflictModal(null);
      setNotice(tr("Exception removed.", "Исключение удалено."));
      triggerReloadSchedule();
      onScheduleSaved?.();
    } catch (err) {
      if (
        err?.status === 409 &&
        err?.code === "AVAILABILITY_MEETING_CONFLICT" &&
        Array.isArray(err?.details?.affectedMeetings)
      ) {
        setConflictModal({
          message: err.message,
          affectedMeetings: err.details.affectedMeetings,
          pendingAction: () => removeException(exceptionId, true),
        });
      } else {
        setError(
          err instanceof Error
            ? err.message
            : tr("Failed to remove exception.", "Не удалось удалить исключение."),
        );
      }
    } finally {
      setExceptionBusy(false);
    }
  }

  if (loading) {
    return (
      <div className={styles.emptyState}>
        <Calendar size={26} />
        <h3>{tr("Loading availability schedule...", "Загрузка расписания...")}</h3>
      </div>
    );
  }

  const isMentorHost = hostRole === "MENTOR";

  return (
    <div className={localStyles.root}>
      {/* Top Header */}
      <div className={localStyles.topBar}>
        <div className={localStyles.topLeft}>
          {onBack && (
            <button
              type="button"
              className={styles.smallButton}
              onClick={onBack}
            >
              <ArrowLeft size={14} /> {tr("All Schedules", "Все расписания")}
            </button>
          )}
          <div>
            <div className={localStyles.titleRow}>
              <span
                className={`${localStyles.roleBadge} ${
                  isMentorHost
                    ? localStyles.roleBadgeMentor
                    : localStyles.roleBadgeCurator
                }`}
              >
                {isMentorHost ? <Compass size={12} /> : <UserCheck size={12} />}
                {isMentorHost
                  ? tr("Mentor Schedule", "Расписание ментора")
                  : tr("Curator Schedule", "Расписание куратора")}
              </span>
              <h2 className={localStyles.title}>
                {hostInfo?.fullName ||
                  (isMentorHost
                    ? tr("My Mentor Availability", "Моя доступность (Ментор)")
                    : tr("My Curator Availability", "Моя доступность (Куратор)"))}
              </h2>
            </div>
            <p className={localStyles.subtitle}>
              {tr(
                "Configure recurring weekly working hours, multiple time ranges per day, blocked dates/holidays, and temporary availability.",
                "Настройте еженедельные рабочие часы, несколько интервалов в день, заблокированные даты и временную доступность.",
              )}
            </p>
          </div>
        </div>

        <button
          type="button"
          className={styles.primaryButton}
          disabled={saving}
          onClick={() => void saveWeeklySchedule(false)}
        >
          <Save size={15} />
          {saving
            ? tr("Saving...", "Сохранение...")
            : tr("Save Weekly Schedule", "Сохранить расписание")}
        </button>
      </div>

      {usingDefaultSchedule && (
        <div className={localStyles.infoBanner}>
          {tr(
            "Default weekday hours (Mon–Fri, 09:00–17:00) are currently active. Customize your exact working hours and click Save Weekly Schedule.",
            "Сейчас действуют стандартные часы (Пн–Пт, 09:00–17:00). Настройте своё расписание и нажмите «Сохранить расписание».",
          )}
        </div>
      )}

      {existingConflicts.length > 0 && (
        <div className={localStyles.warningBanner}>
          <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            <strong>
              {tr(
                `${existingConflicts.length} upcoming meeting(s) fall outside your current availability`,
                `${existingConflicts.length} предстоящих встреч выходят за пределы текущего расписания`,
              )}
            </strong>
            <div className={localStyles.conflictMiniList}>
              {existingConflicts.map((c) => (
                <div key={c.id} className={localStyles.conflictMiniRow}>
                  <span>
                    <strong>{c.title}</strong> ({c.studentName}) —{" "}
                    {formatDateTime(c.scheduledStartAt, locale, config.timezone)} ·{" "}
                    {c.reason}
                  </span>
                  {onOpenMeetingById && (
                    <button
                      type="button"
                      className={styles.smallButton}
                      onClick={() => onOpenMeetingById(c.id)}
                    >
                      {tr("Open Meeting", "Открыть")}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {notice && (
        <div role="status" className={localStyles.noticeBanner}>
          {notice}
        </div>
      )}
      {error && (
        <div role="alert" className={localStyles.errorBanner}>
          {error}
        </div>
      )}

      {/* Timezone & Booking Constraints */}
      <section className={localStyles.card}>
        <div className={localStyles.cardHead}>
          <h3>
            <Globe size={15} /> {tr("Time Zone & Booking Rules", "Часовой пояс и правила бронирования")}
          </h3>
        </div>
        <div className={localStyles.rulesGrid}>
          <div className={styles.formField}>
            <label>{tr("Schedule Time Zone", "Часовой пояс расписания")}</label>
            <WiseSelect
              value={config.timezone}
              onChange={(v) => setConfig((p) => ({ ...p, timezone: v }))}
              options={tzOptions}
            />
          </div>

          <div className={styles.formField}>
            <label>{tr("Default Slot Length", "Длительность слота")}</label>
            <WiseSelect
              value={config.defaultSlotDurationMinutes}
              onChange={(v) =>
                setConfig((p) => ({ ...p, defaultSlotDurationMinutes: v }))
              }
              options={[
                { value: "15", label: tr("15 min", "15 мин") },
                { value: "30", label: tr("30 min", "30 мин") },
                { value: "45", label: tr("45 min", "45 мин") },
                { value: "60", label: tr("60 min", "60 мин") },
              ]}
            />
          </div>

          <div className={styles.formField}>
            <label>{tr("Buffer Before Meeting", "Буфер до встречи")}</label>
            <WiseSelect
              value={config.bufferBeforeMinutes}
              onChange={(v) =>
                setConfig((p) => ({ ...p, bufferBeforeMinutes: v }))
              }
              options={[
                { value: "0", label: tr("None (0 min)", "Нет (0 мин)") },
                { value: "5", label: tr("5 min", "5 мин") },
                { value: "10", label: tr("10 min", "10 мин") },
                { value: "15", label: tr("15 min", "15 мин") },
                { value: "30", label: tr("30 min", "30 мин") },
              ]}
            />
          </div>

          <div className={styles.formField}>
            <label>{tr("Buffer After Meeting", "Буфер после встречи")}</label>
            <WiseSelect
              value={config.bufferAfterMinutes}
              onChange={(v) =>
                setConfig((p) => ({ ...p, bufferAfterMinutes: v }))
              }
              options={[
                { value: "0", label: tr("None (0 min)", "Нет (0 мин)") },
                { value: "5", label: tr("5 min", "5 мин") },
                { value: "10", label: tr("10 min", "10 мин") },
                { value: "15", label: tr("15 min", "15 мин") },
                { value: "30", label: tr("30 min", "30 мин") },
              ]}
            />
          </div>

          <div className={styles.formField}>
            <label>{tr("Minimum Advance Notice", "Мин. время до записи")}</label>
            <WiseSelect
              value={config.minAdvanceBookingMinutes}
              onChange={(v) =>
                setConfig((p) => ({ ...p, minAdvanceBookingMinutes: v }))
              }
              options={[
                { value: "0", label: tr("No minimum", "Без ограничений") },
                { value: "30", label: tr("30 minutes", "30 минут") },
                { value: "60", label: tr("1 hour", "1 час") },
                { value: "120", label: tr("2 hours", "2 часа") },
                { value: "240", label: tr("4 hours", "4 часа") },
                { value: "720", label: tr("12 hours", "12 часов") },
                { value: "1440", label: tr("24 hours", "24 часа") },
                { value: "2880", label: tr("48 hours", "48 часов") },
              ]}
            />
          </div>

          <div className={styles.formField}>
            <label>{tr("Max Booking Horizon", "Горизонт планирования")}</label>
            <WiseSelect
              value={config.maxBookingHorizonDays}
              onChange={(v) =>
                setConfig((p) => ({ ...p, maxBookingHorizonDays: v }))
              }
              options={[
                { value: "7", label: tr("7 days ahead", "7 дней вперёд") },
                { value: "14", label: tr("14 days ahead", "14 дней вперёд") },
                { value: "30", label: tr("30 days ahead", "30 дней вперёд") },
                { value: "60", label: tr("60 days ahead", "60 дней вперёд") },
                { value: "90", label: tr("90 days ahead", "90 дней вперёд") },
                { value: "120", label: tr("120 days ahead", "120 дней вперёд") },
              ]}
            />
          </div>
        </div>
      </section>

      {/* Main Two-Column Grid: Weekly Schedule + Exceptions */}
      <div className={localStyles.twoCol}>
        {/* Recurring Weekly Schedule */}
        <section className={localStyles.card}>
          <div className={localStyles.cardHead}>
            <h3>
              <Clock size={15} /> {tr("Recurring Weekly Hours", "Еженедельное расписание")}
            </h3>
            <button
              type="button"
              className={styles.smallButton}
              onClick={copyMondayToWeekdays}
            >
              <Copy size={12} /> {tr("Copy Mon to Mon–Fri", "Копировать Пн на Пн–Пт")}
            </button>
          </div>

          <div className={localStyles.daysList}>
            {DISPLAY_DAYS.map((day) => {
              const ranges = dayRanges[day.dayOfWeek] || [];
              const isAvailable = ranges.length > 0;
              return (
                <div
                  key={day.dayOfWeek}
                  className={`${localStyles.dayRow} ${
                    !isAvailable ? localStyles.dayRowOff : ""
                  }`}
                >
                  <div className={localStyles.dayHead}>
                    <label className={localStyles.dayToggle}>
                      <input
                        type="checkbox"
                        checked={isAvailable}
                        onChange={() => toggleDay(day.dayOfWeek)}
                      />
                      <span>{tr(day.en, day.ru)}</span>
                    </label>

                    <button
                      type="button"
                      className={styles.smallButton}
                      onClick={() => addRangeToDay(day.dayOfWeek)}
                    >
                      <Plus size={12} /> {tr("Add Range", "Интервал")}
                    </button>
                  </div>

                  {!isAvailable ? (
                    <div className={localStyles.unavailableLabel}>
                      {tr("Unavailable", "Недоступно")}
                    </div>
                  ) : (
                    <div className={localStyles.rangesStack}>
                      {ranges.map((r) => (
                        <div key={r.key} className={localStyles.rangeItem}>
                          <input
                            type="time"
                            value={r.startTime}
                            aria-label={`${day.en} start`}
                            onChange={(e) =>
                              updateRange(
                                day.dayOfWeek,
                                r.key,
                                "startTime",
                                e.target.value,
                              )
                            }
                          />
                          <span className={localStyles.dash}>–</span>
                          <input
                            type="time"
                            value={r.endTime}
                            aria-label={`${day.en} end`}
                            onChange={(e) =>
                              updateRange(
                                day.dayOfWeek,
                                r.key,
                                "endTime",
                                e.target.value,
                              )
                            }
                          />
                          <button
                            type="button"
                            className={localStyles.removeBtn}
                            onClick={() => removeRange(day.dayOfWeek, r.key)}
                            title={tr("Remove range", "Удалить интервал")}
                            aria-label={tr("Remove range", "Удалить интервал")}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Blocked Dates, Holidays, Blocked Ranges & Temporary Availability */}
        <section className={localStyles.card}>
          <div className={localStyles.cardHead}>
            <h3>
              <CalendarOff size={15} />{" "}
              {tr("Blocked Dates & Special Overrides", "Блокировки дат и особые часы")}
            </h3>
          </div>

          <div className={localStyles.exTypeTabs}>
            {[
              {
                id: "BLOCKED_DATE",
                en: "Block Date / Holiday",
                ru: "Выходной / Праздник",
                icon: CalendarOff,
              },
              {
                id: "BLOCKED_RANGE",
                en: "Block Time Range",
                ru: "Закрыть часы",
                icon: Clock,
              },
              {
                id: "TEMPORARY_AVAILABILITY",
                en: "Temporary Hours",
                ru: "Временные часы",
                icon: CalendarPlus,
              },
            ].map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  className={`${localStyles.exTypeBtn} ${
                    exceptionType === tab.id ? localStyles.exTypeBtnActive : ""
                  }`}
                  onClick={() => setExceptionType(tab.id)}
                >
                  <Icon size={13} /> {tr(tab.en, tab.ru)}
                </button>
              );
            })}
          </div>

          <div className={localStyles.exForm}>
            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>
                  {exceptionType === "BLOCKED_DATE"
                    ? tr("Start Date *", "Дата начала *")
                    : tr("Date *", "Дата *")}
                </label>
                <input
                  type="date"
                  value={exDate}
                  onChange={(e) => setExDate(e.target.value)}
                />
              </div>

              {exceptionType === "BLOCKED_DATE" ? (
                <div className={styles.formField}>
                  <label>{tr("End Date (optional)", "Дата окончания (опц.)")}</label>
                  <input
                    type="date"
                    min={exDate}
                    value={exEndDate}
                    onChange={(e) => setExEndDate(e.target.value)}
                  />
                </div>
              ) : (
                <>
                  <div className={styles.formField}>
                    <label>{tr("Start Time *", "Начало *")}</label>
                    <input
                      type="time"
                      value={exStartTime}
                      onChange={(e) => setExStartTime(e.target.value)}
                    />
                  </div>
                  <div className={styles.formField}>
                    <label>{tr("End Time *", "Конец *")}</label>
                    <input
                      type="time"
                      value={exEndTime}
                      onChange={(e) => setExEndTime(e.target.value)}
                    />
                  </div>
                </>
              )}
            </div>

            <div className={styles.formField}>
              <label>{tr("Reason / Label (optional)", "Причина / заметка (опц.)")}</label>
              <input
                value={exReason}
                onChange={(e) => setExReason(e.target.value)}
                placeholder={
                  exceptionType === "TEMPORARY_AVAILABILITY"
                    ? tr("e.g., Extra Pre-Deadline Office Hours", "Напр., Доп. часы перед дедлайном")
                    : tr("e.g., National Holiday, Day Off, Personal Appointment", "Напр., Праздник, отпуск, личная встреча")
                }
              />
            </div>

            {exceptionType === "BLOCKED_DATE" && (
              <label className={localStyles.holidayCheck}>
                <input
                  type="checkbox"
                  checked={exIsHoliday}
                  onChange={(e) => setExIsHoliday(e.target.checked)}
                />
                <span>{tr("Mark as Holiday / Official Day Off", "Отметить как праздник / выходной")}</span>
              </label>
            )}

            <button
              type="button"
              className={styles.secondaryButton}
              disabled={exceptionBusy}
              onClick={() => void submitException(false)}
              style={{ alignSelf: "flex-start" }}
            >
              <Plus size={14} />
              {exceptionBusy
                ? tr("Adding...", "Добавление...")
                : exceptionType === "BLOCKED_DATE"
                  ? tr("Block Date(s)", "Заблокировать дату")
                  : exceptionType === "BLOCKED_RANGE"
                    ? tr("Block Time Range", "Заблокировать интервал")
                    : tr("Add Temporary Availability", "Добавить временные часы")}
            </button>
          </div>

          {/* Existing Exceptions List */}
          <div className={localStyles.exceptionsList}>
            <div className={localStyles.exceptionsListHead}>
              <span>
                {tr("Configured Exceptions", "Активные исключения")} ({exceptions.length})
              </span>
            </div>

            {exceptions.length === 0 ? (
              <div className={localStyles.emptySmall}>
                {tr(
                  "No blocked dates or temporary availability overrides configured.",
                  "Нет заблокированных дат или временных исключений.",
                )}
              </div>
            ) : (
              exceptions.map((ex) => {
                const isTemp = ex.type === "TEMPORARY_AVAILABILITY";
                const isRange = ex.type === "BLOCKED_RANGE";
                return (
                  <div key={ex.id} className={localStyles.exceptionRow}>
                    <div className={localStyles.exceptionInfo}>
                      <div className={localStyles.exceptionTop}>
                        <span
                          className={`${localStyles.exBadge} ${
                            isTemp
                              ? localStyles.exBadgeTemp
                              : isRange
                                ? localStyles.exBadgeRange
                                : localStyles.exBadgeBlocked
                          }`}
                        >
                          {isTemp
                            ? tr("Temporary Hours", "Временные часы")
                            : isRange
                              ? tr("Blocked Range", "Закрытые часы")
                              : ex.isHoliday
                                ? tr("Holiday / Day Off", "Праздник / Выходной")
                                : tr("Blocked Date", "Дата закрыта")}
                        </span>
                        <strong>
                          {formatDateKeyFriendly(ex.date, locale)}
                          {ex.endDate && ex.endDate !== ex.date
                            ? ` – ${formatDateKeyFriendly(ex.endDate, locale)}`
                            : ""}
                        </strong>
                        {typeof ex.startMinute === "number" &&
                          typeof ex.endMinute === "number" && (
                            <span className={localStyles.exTimeRange}>
                              {minuteToTimeStr(ex.startMinute)}–
                              {minuteToTimeStr(ex.endMinute)}
                            </span>
                          )}
                      </div>
                      {ex.reason && (
                        <div className={localStyles.exReason}>{ex.reason}</div>
                      )}
                    </div>
                    <button
                      type="button"
                      className={localStyles.removeBtn}
                      disabled={exceptionBusy}
                      onClick={() => void removeException(ex.id, false)}
                      title={tr("Remove exception", "Удалить")}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>

      {/* Live Availability Preview (next 7 days from backend) */}
      <section className={localStyles.card}>
        <div className={localStyles.cardHead}>
          <h3>
            <CalendarCheck size={15} />{" "}
            {tr("Live Student Availability Preview (Next 7 Days)", "Предпросмотр слотов для студентов (7 дней)")}
          </h3>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span className={localStyles.tzPill}>
              <Globe size={11} /> {config.timezone}
            </span>
            <button
              type="button"
              className={styles.smallButton}
              disabled={previewLoading}
              onClick={() => {
                setPreviewLoading(true);
                triggerReloadPreview();
              }}
            >
              <RefreshCw size={12} /> {tr("Refresh Preview", "Обновить")}
            </button>
          </div>
        </div>

        {previewLoading ? (
          <div className={localStyles.emptySmall}>
            {tr("Computing live preview...", "Расчёт доступных слотов...")}
          </div>
        ) : !previewSlots || (previewSlots.dates || []).length === 0 ? (
          <div className={localStyles.emptySmall}>
            {tr("No preview data available.", "Нет данных предпросмотра.")}
          </div>
        ) : (
          <div className={localStyles.previewGrid}>
            {previewSlots.dates.map((d) => {
              const daySlots = (previewSlots.slots || []).filter(
                (s) => s.date === d.date,
              );
              return (
                <div key={d.date} className={localStyles.previewDayCard}>
                  <div className={localStyles.previewDayHead}>
                    <strong>{formatDateKeyFriendly(d.date, locale)}</strong>
                    <span
                      className={`${localStyles.previewStatus} ${
                        d.status === "AVAILABLE"
                          ? localStyles.previewAvail
                          : d.status === "BLOCKED"
                            ? localStyles.previewBlocked
                            : localStyles.previewMuted
                      }`}
                    >
                      {d.status === "AVAILABLE"
                        ? `${d.availableCount} ${tr("slots", "сл.")}`
                        : d.status === "BLOCKED"
                          ? tr("Blocked", "Закрыто")
                          : d.status === "ALL_BOOKED"
                            ? tr("Booked", "Занято")
                            : tr("Off", "Вых.")}
                    </span>
                  </div>
                  {daySlots.length === 0 ? (
                    <div className={localStyles.previewNone}>
                      {d.blockedReason || tr("No open slots", "Нет слотов")}
                    </div>
                  ) : (
                    <div className={localStyles.previewSlotTags}>
                      {daySlots.slice(0, 6).map((s) => (
                        <span key={s.id} className={localStyles.previewSlotTag}>
                          <CheckCircle2 size={10} /> {s.startTime}
                        </span>
                      ))}
                      {daySlots.length > 6 && (
                        <span className={localStyles.previewMore}>
                          +{daySlots.length - 6}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Conflict Confirmation Modal (Protects Existing Meetings) */}
      {conflictModal && (
        <Modal
          title={tr("Existing Meetings Affected", "Затронуты существующие встречи")}
          subtitle={tr(
            "Existing meetings will NOT be cancelled or modified automatically.",
            "Существующие встречи НЕ будут отменены или изменены автоматически.",
          )}
          onClose={() => setConflictModal(null)}
          maxWidth={600}
        >
          <div className={localStyles.conflictModalBody}>
            <div className={localStyles.warningBanner}>
              <AlertTriangle size={18} style={{ flexShrink: 0 }} />
              <span>{conflictModal.message}</span>
            </div>

            <div className={localStyles.affectedList}>
              {conflictModal.affectedMeetings.map((m) => (
                <div key={m.id} className={localStyles.affectedItem}>
                  <div>
                    <strong>{m.title}</strong>
                    <div className={localStyles.affectedMeta}>
                      {m.studentName}
                      {m.studentEmail ? ` (${m.studentEmail})` : ""} ·{" "}
                      {formatDateTime(m.scheduledStartAt, locale, config.timezone)} (
                      {m.durationMinutes} {tr("min", "мин")})
                    </div>
                    <div className={localStyles.affectedReason}>{m.reason}</div>
                  </div>
                  {onOpenMeetingById && (
                    <button
                      type="button"
                      className={styles.smallButton}
                      onClick={() => {
                        setConflictModal(null);
                        onOpenMeetingById(m.id);
                      }}
                    >
                      {tr("Reschedule / View", "Перенести")}
                    </button>
                  )}
                </div>
              ))}
            </div>

            <p className={localStyles.conflictNote}>
              {tr(
                "You can save your new schedule while keeping these existing meetings intact, then reschedule or contact the affected students through the Meetings calendar.",
                "Вы можете сохранить новое расписание, оставив эти встречи в силе, а затем перенести их или связаться со студентами через календарь встреч.",
              )}
            </p>

            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setConflictModal(null)}
              >
                {tr("Cancel Change", "Отменить изменение")}
              </button>
              <button
                type="button"
                className={styles.primaryButton}
                disabled={saving || exceptionBusy}
                onClick={() => void conflictModal.pendingAction()}
              >
                {tr(
                  "Save Schedule & Keep Existing Meetings",
                  "Сохранить расписание и оставить встречи",
                )}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
