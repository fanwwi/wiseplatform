"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Calendar,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  List,
  Pencil,
  Plus,
  RefreshCw,
  Settings2,
  Video,
  XCircle,
} from "lucide-react";

import styles from "../../app/admin/Admin.module.css";
import { ConfirmDialog, Modal, StatusBadge } from "../../app/admin/components/AdminUI";
import WiseSelect from "../common/WiseSelect";
import GoogleCalendarConnectCard from "./GoogleCalendarConnectCard";
import { useAuth } from "../../app/providers/AuthProvider";
import { useLanguage } from "../../i18n/LanguageContext";
import { formatDateTime } from "../../lib/formatters";
import { curatorsApi } from "../../lib/services/curatorsApi";
import { meetingsApi } from "../../lib/services/meetingsApi";
import { studentsApi } from "../../lib/services/studentsApi";

const WEEKDAY_NAMES_EN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const WEEKDAY_NAMES_RU = ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"];

function minuteToTimeStr(min) {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function timeStrToMinute(str) {
  const [h, m] = String(str || "09:00").split(":").map(Number);
  return (Number.isFinite(h) ? h : 9) * 60 + (Number.isFinite(m) ? m : 0);
}

function formatMeetingChipTime(iso, tz) {
  if (!iso) return "";
  try {
    return new Intl.DateTimeFormat(undefined, {
      timeZone: tz || undefined,
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(new Date(iso));
  } catch {
    return "";
  }
}

function getDateInputDefault(daysAhead = 1) {
  const d = new Date(Date.now() + daysAhead * 86400000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * Shared live Meetings Workspace for ADMIN, CURATOR, and STUDENT.
 * Reuses the Deadlines calendar & list design system.
 */
export default function MeetingsWorkspace({ role = "STUDENT" }) {
  const { user } = useAuth();
  const { tr, locale } = useLanguage();
  const userTz = user?.timezone || undefined;

  const isAdmin = role === "ADMIN";
  const isCurator = role === "CURATOR";
  const isStudent = role === "STUDENT";

  const [viewMode, setViewMode] = useState("calendar"); // "calendar" | "list"
  const [meetings, setMeetings] = useState([]);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [curatorFilter, setCuratorFilter] = useState("");
  const [curators, setCurators] = useState([]);
  const [students, setStudents] = useState([]);
  const [availabilityInfo, setAvailabilityInfo] = useState(null);

  const [monthCursor, setMonthCursor] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reloadTick, setReloadTick] = useState(0);

  // Booking / Edit modal
  const [showBookModal, setShowBookModal] = useState(false);
  const [editingMeeting, setEditingMeeting] = useState(null);
  const [modalError, setModalError] = useState("");
  const [bookForm, setBookForm] = useState({
    curatorId: "",
    studentId: "",
    title: "",
    topic: "",
    date: getDateInputDefault(1),
    startTime: "10:00",
    durationMinutes: "30",
    meetingUrl: "",
    notes: "",
  });

  // Meeting Details modal
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [detailMeeting, setDetailMeeting] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelReason, setCancelReason] = useState("");

  // Curator availability editor
  const [showAvailModal, setShowAvailModal] = useState(false);
  const [availRows, setAvailRows] = useState(() =>
    WEEKDAY_NAMES_EN.map((_, day) => ({
      dayOfWeek: day,
      isActive: day >= 1 && day <= 5,
      startTime: "09:00",
      endTime: "17:00",
      slotDurationMinutes: 30,
    })),
  );

  const reload = useCallback(() => {
    setLoading(true);
    setReloadTick((t) => t + 1);
  }, []);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(""), 5500);
    return () => clearTimeout(t);
  }, [notice]);

  // Load reference lists & availability
  useEffect(() => {
    let active = true;
    async function loadRefs() {
      try {
        if (isAdmin) {
          const [curRes, stuRes] = await Promise.all([
            curatorsApi.list({ limit: 100, status: "ACTIVE" }),
            studentsApi.list({ limit: 100, status: "ACTIVE" }),
          ]);
          if (!active) return;
          const activeCurs = (curRes.data || []).filter((c) => c.rawStatus === "ACTIVE");
          setCurators(activeCurs);
          setStudents(stuRes.data || []);
        } else if (isCurator) {
          const [stuRes, availRes] = await Promise.all([
            curatorsApi.getMyStudents({ limit: 100 }),
            meetingsApi.getAvailability().catch(() => null),
          ]);
          if (!active) return;
          const primaries = (stuRes.data || [])
            .filter((r) => r.assignmentRole === "PRIMARY" && r.student)
            .map((r) => r.student);
          setStudents(primaries);
          if (availRes) setAvailabilityInfo(availRes);
        } else if (isStudent) {
          const availRes = await meetingsApi.getAvailability().catch(() => null);
          if (!active) return;
          setAvailabilityInfo(availRes);
        }
      } catch {
        // non-blocking
      }
    }
    void loadRefs();
    return () => {
      active = false;
    };
  }, [isAdmin, isCurator, isStudent, reloadTick]);

  // Admin: also load selected curator's availability when viewing their calendar or booking
  useEffect(() => {
    if (!isAdmin) return;
    const targetCurId = bookForm.curatorId || curatorFilter;
    if (!targetCurId) return;
    let active = true;
    meetingsApi
      .getAvailability({ curatorId: targetCurId })
      .then((res) => {
        if (active) setAvailabilityInfo(res);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isAdmin, curatorFilter, bookForm.curatorId]);

  useEffect(() => {
    let active = true;
    meetingsApi
      .list({
        limit: 100,
        curatorId: isAdmin && curatorFilter ? curatorFilter : undefined,
        status: statusFilter !== "ALL" ? statusFilter : undefined,
      })
      .then((res) => {
        if (!active) return;
        setMeetings(res.data || []);
        setError("");
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : tr("Failed to load meetings.", "Не удалось загрузить встречи."),
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isAdmin, curatorFilter, statusFilter, reloadTick, tr]);

  const calendarDays = useMemo(() => {
    const year = monthCursor.getFullYear();
    const month = monthCursor.getMonth();
    const firstDayOfWeek = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells = [];
    for (let i = 0; i < firstDayOfWeek; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${year}-${String(month + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      cells.push({
        day: d,
        iso,
        meetings: meetings.filter((m) => m.localDateKey === iso),
      });
    }
    return cells;
  }, [monthCursor, meetings]);

  const monthTitle = monthCursor.toLocaleDateString(
    locale === "ru" ? "ru-RU" : "en-US",
    { month: "long", year: "numeric" },
  );

  const summary = useMemo(() => {
    const active = meetings.filter(
      (m) => m.rawStatus === "SCHEDULED" || m.rawStatus === "RESCHEDULED",
    ).length;
    const completed = meetings.filter((m) => m.rawStatus === "COMPLETED").length;
    const cancelled = meetings.filter((m) => m.rawStatus === "CANCELLED").length;
    return { total: meetings.length, active, completed, cancelled };
  }, [meetings]);

  // Compute selectable open time slots for the selected date from curator's availability + busy intervals
  const suggestedSlots = useMemo(() => {
    if (!bookForm.date || !availabilityInfo?.windows) return [];
    const selectedDay = new Date(`${bookForm.date}T12:00:00`).getDay();
    const dayWindows = (availabilityInfo.windows || []).filter(
      (w) => w.isActive && w.dayOfWeek === selectedDay,
    );
    if (dayWindows.length === 0) return [];
    const duration = Number(bookForm.durationMinutes || 30);
    const busyList = (availabilityInfo.busyIntervals || []).map((b) => ({
      start: new Date(b.startAt).getTime(),
      end: new Date(b.endAt).getTime(),
    }));
    const slots = [];
    for (const w of dayWindows) {
      const step = Math.min(60, Math.max(15, w.slotDurationMinutes || 30));
      for (let m = w.startMinute; m + duration <= w.endMinute; m += step) {
        const hhmm = minuteToTimeStr(m);
        const candidateStart = new Date(`${bookForm.date}T${hhmm}:00`).getTime();
        const candidateEnd = candidateStart + duration * 60000;
        const collides = busyList.some(
          (b) => b.start < candidateEnd && b.end > candidateStart,
        );
        if (!collides && candidateStart > nowMs - 60000) {
          slots.push(hhmm);
        }
      }
    }
    return slots.slice(0, 24);
  }, [bookForm.date, bookForm.durationMinutes, availabilityInfo, nowMs]);

  const openNewBooking = (presetDate) => {
    setNowMs(Date.now());
    setEditingMeeting(null);
    setModalError("");
    setBookForm({
      curatorId: curatorFilter || curators[0]?.id || "",
      studentId: students[0]?.id || "",
      title: "",
      topic: "",
      date: presetDate || getDateInputDefault(1),
      startTime: "10:00",
      durationMinutes: "30",
      meetingUrl: "",
      notes: "",
    });
    setShowBookModal(true);
  };

  const openEditMeetingModal = (mtg) => {
    const startObj = mtg.scheduledStartAt ? new Date(mtg.scheduledStartAt) : new Date();
    const localDate = `${startObj.getFullYear()}-${String(startObj.getMonth() + 1).padStart(2, "0")}-${String(startObj.getDate()).padStart(2, "0")}`;
    const localTime = `${String(startObj.getHours()).padStart(2, "0")}:${String(startObj.getMinutes()).padStart(2, "0")}`;
    setEditingMeeting(mtg);
    setModalError("");
    setBookForm({
      curatorId: mtg.curatorId || "",
      studentId: mtg.studentId || "",
      title: mtg.title || "",
      topic: mtg.topic || "",
      date: localDate,
      startTime: localTime,
      durationMinutes: String(mtg.durationMinutes || 30),
      meetingUrl: mtg.meetingUrl || "",
      notes: mtg.notes || "",
    });
    setDetailMeeting(null);
    setShowBookModal(true);
  };

  const openAvailabilityModal = () => {
    const windows = availabilityInfo?.windows || [];
    setAvailRows(
      WEEKDAY_NAMES_EN.map((_, day) => {
        const found = windows.find((w) => w.dayOfWeek === day);
        return {
          dayOfWeek: day,
          isActive: Boolean(found?.isActive),
          startTime: found ? minuteToTimeStr(found.startMinute) : "09:00",
          endTime: found ? minuteToTimeStr(found.endMinute) : "17:00",
          slotDurationMinutes: found?.slotDurationMinutes || 30,
        };
      }),
    );
    setModalError("");
    setShowAvailModal(true);
  };

  const handleSaveBooking = async (e) => {
    e.preventDefault();
    if (!bookForm.title.trim() || !bookForm.date || !bookForm.startTime) return;
    const localIso = new Date(`${bookForm.date}T${bookForm.startTime}:00`).toISOString();
    setBusy(true);
    setModalError("");
    try {
      if (editingMeeting) {
        await meetingsApi.update(editingMeeting.id, {
          title: bookForm.title,
          topic: bookForm.topic,
          notes: bookForm.notes,
          meetingUrl: bookForm.meetingUrl,
          scheduledStartAt: localIso,
          durationMinutes: Number(bookForm.durationMinutes || 30),
        });
        setNotice(tr("Meeting updated.", "Встреча обновлена."));
      } else {
        await meetingsApi.create({
          curatorId: isAdmin ? bookForm.curatorId || undefined : undefined,
          studentId: !isStudent ? bookForm.studentId : undefined,
          title: bookForm.title,
          topic: bookForm.topic,
          notes: bookForm.notes,
          meetingUrl: bookForm.meetingUrl,
          scheduledStartAt: localIso,
          durationMinutes: Number(bookForm.durationMinutes || 30),
        });
        setNotice(tr("Meeting booked successfully.", "Встреча успешно забронирована."));
      }
      setShowBookModal(false);
      reload();
    } catch (err) {
      setModalError(
        err instanceof Error
          ? err.message
          : tr("Unable to save meeting.", "Не удалось сохранить встречу."),
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSaveAvailability = async (e) => {
    e.preventDefault();
    setBusy(true);
    setModalError("");
    try {
      const slots = availRows
        .filter((r) => r.isActive)
        .map((r) => ({
          dayOfWeek: r.dayOfWeek,
          startMinute: timeStrToMinute(r.startTime),
          endMinute: timeStrToMinute(r.endTime),
          slotDurationMinutes: Number(r.slotDurationMinutes || 30),
          isActive: true,
        }));
      await meetingsApi.updateAvailability({
        curatorId: isAdmin ? curatorFilter || undefined : undefined,
        slots,
      });
      setShowAvailModal(false);
      setNotice(tr("Meeting availability updated.", "Расписание доступности обновлено."));
      reload();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmCancel = async () => {
    if (!cancelTarget) return;
    setBusy(true);
    try {
      await meetingsApi.cancel(cancelTarget.id, cancelReason);
      setCancelTarget(null);
      setCancelReason("");
      setDetailMeeting(null);
      setNotice(tr("Meeting cancelled.", "Встреча отменена."));
      reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleMarkCompleted = async (mtg) => {
    setBusy(true);
    try {
      await meetingsApi.update(mtg.id, { status: "COMPLETED" });
      setDetailMeeting(null);
      setNotice(tr("Meeting marked completed.", "Встреча отмечена как проведённая."));
      reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <section className={styles.pageHeader}>
        <div>
          <div className={styles.eyebrow}>
            <span className={styles.eyebrowDot} />
            {tr("MEETINGS & CALENDAR", "ВСТРЕЧИ И КАЛЕНДАРЬ")}
          </div>
          <h1>{tr("Meetings", "Встречи")}</h1>
          <p>
            {isStudent
              ? tr(
                  "View your assigned curator's availability, book 1:1 sessions, and manage upcoming meetings.",
                  "Просматривайте свободные слоты куратора, бронируйте консультации и управляйте встречами.",
                )
              : isCurator
                ? tr(
                    "Manage your meeting calendar with assigned students and configure your booking hours.",
                    "Управляйте календарём встреч со студентами и настраивайте часы доступности.",
                  )
                : tr(
                    "Inspect curator schedules platform-wide, book consultations, and oversee mentoring activity.",
                    "Просматривайте расписание кураторов и управляйте встречами на платформе.",
                  )}
          </p>
        </div>

        <div className={styles.headerActions}>
          <div style={{ display: "inline-flex", border: "1px solid var(--wise-border)", borderRadius: 10, overflow: "hidden" }}>
            <button
              type="button"
              onClick={() => setViewMode("calendar")}
              style={{
                padding: "8px 12px",
                border: 0,
                cursor: "pointer",
                background: viewMode === "calendar" ? "var(--wise-accent)" : "var(--wise-surface)",
                color: viewMode === "calendar" ? "#ffffff" : "var(--wise-text-secondary)",
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                fontSize: 13,
                fontWeight: 600,
              }}
            >
              <Calendar size={14} /> {tr("Calendar", "Календарь")}
            </button>
            <button
              type="button"
              onClick={() => setViewMode("list")}
              style={{
                padding: "8px 12px",
                border: 0,
                cursor: "pointer",
                background: viewMode === "list" ? "var(--wise-accent)" : "var(--wise-surface)",
                color: viewMode === "list" ? "#ffffff" : "var(--wise-text-secondary)",
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                fontSize: 13,
                fontWeight: 600,
              }}
            >
              <List size={14} /> {tr("List", "Список")}
            </button>
          </div>

          {isCurator && (
            <button type="button" className={styles.secondaryButton} onClick={openAvailabilityModal}>
              <Settings2 size={14} /> {tr("Availability", "График")}
            </button>
          )}
          <button type="button" className={styles.secondaryButton} onClick={reload}>
            <RefreshCw size={14} /> {tr("Refresh", "Обновить")}
          </button>
          {(!isStudent || Boolean(availabilityInfo?.curator)) && (
            <button type="button" className={styles.primaryButton} onClick={() => openNewBooking()}>
              <Plus size={15} /> {tr("Book Meeting", "Запланировать встречу")}
            </button>
          )}
        </div>
      </section>

      <GoogleCalendarConnectCard />

      {notice && (
        <div
          role="status"
          style={{
            marginBottom: 14,
            padding: "10px 14px",
            borderRadius: 12,
            background: "var(--wise-success-bg)",
            border: "1px solid var(--wise-success-border)",
            color: "var(--wise-success-text)",
            fontSize: 13.5,
            fontWeight: 500,
          }}
        >
          {notice}
        </div>
      )}

      {error && (
        <div
          role="alert"
          style={{
            marginBottom: 14,
            padding: "10px 14px",
            borderRadius: 12,
            background: "var(--wise-danger-bg)",
            border: "1px solid var(--wise-danger-border)",
            color: "var(--wise-danger-text)",
            fontSize: 13.5,
          }}
        >
          {error}
        </div>
      )}

      {/* Summary Metrics */}
      <section className={styles.statsGrid4}>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.primary}`}><CalendarClock size={20} /></div>
          <div className={styles.statInfo}>
            <span>{tr("Total Meetings", "Всего встреч")}</span>
            <strong>{summary.total}</strong>
          </div>
        </div>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.info}`}><Clock size={20} /></div>
          <div className={styles.statInfo}>
            <span>{tr("Upcoming / Active", "Предстоящие")}</span>
            <strong>{summary.active}</strong>
          </div>
        </div>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.success}`}><CheckCircle2 size={20} /></div>
          <div className={styles.statInfo}>
            <span>{tr("Completed", "Проведено")}</span>
            <strong>{summary.completed}</strong>
          </div>
        </div>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.danger}`}><XCircle size={20} /></div>
          <div className={styles.statInfo}>
            <span>{tr("Cancelled", "Отменено")}</span>
            <strong>{summary.cancelled}</strong>
          </div>
        </div>
      </section>

      <section className={styles.panelFlush}>
        <div className={styles.toolbar} style={{ flexWrap: "wrap", gap: 10 }}>
          <div className={styles.filterGroup}>
            {[
              { key: "ALL", en: "All", ru: "Все" },
              { key: "SCHEDULED", en: "Scheduled", ru: "Запланированы" },
              { key: "RESCHEDULED", en: "Rescheduled", ru: "Перенесены" },
              { key: "COMPLETED", en: "Completed", ru: "Проведены" },
              { key: "CANCELLED", en: "Cancelled", ru: "Отменены" },
            ].map((f) => (
              <button
                key={f.key}
                type="button"
                className={`${styles.filterPill} ${statusFilter === f.key ? styles.filterPillActive : ""}`}
                onClick={() => setStatusFilter(f.key)}
              >
                {tr(f.en, f.ru)}
              </button>
            ))}
          </div>

          <div className={styles.controlsRight}>
            {isAdmin && (
              <WiseSelect
                ariaLabel={tr("Select curator calendar", "Календарь куратора")}
                value={curatorFilter}
                onChange={setCuratorFilter}
                options={[
                  { value: "", label: tr("All Curators", "Все кураторы") },
                  ...curators.map((c) => ({ value: c.id, label: c.name })),
                ]}
                style={{ minWidth: 190 }}
              />
            )}
            {isStudent && availabilityInfo?.curator && (
              <span style={{ fontSize: 12.5, color: "var(--wise-muted)" }}>
                {tr("Assigned Curator:", "Ваш куратор:")} <strong>{availabilityInfo.curator.fullName}</strong>
              </span>
            )}
          </div>
        </div>

        {loading && meetings.length === 0 ? (
          <div className={styles.emptyState}>
            <CalendarClock size={28} />
            <h3>{tr("Loading meetings...", "Загрузка встреч...")}</h3>
          </div>
        ) : viewMode === "calendar" ? (
          <div style={{ padding: 18 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
              <button
                type="button"
                className={styles.smallButton}
                onClick={() => setMonthCursor(new Date(monthCursor.getFullYear(), monthCursor.getMonth() - 1, 1))}
              >
                <ChevronLeft size={14} /> {tr("Prev", "Пред.")}
              </button>
              <strong style={{ fontSize: 16, textTransform: "capitalize" }}>{monthTitle}</strong>
              <button
                type="button"
                className={styles.smallButton}
                onClick={() => setMonthCursor(new Date(monthCursor.getFullYear(), monthCursor.getMonth() + 1, 1))}
              >
                {tr("Next", "След.")} <ChevronRight size={14} />
              </button>
            </div>
            <div style={{ overflowX: "auto", width: "100%" }}>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(7, minmax(84px, 1fr))",
                  gap: 6,
                  minWidth: 590,
                }}
              >
                {(locale === "ru" ? WEEKDAY_NAMES_RU : WEEKDAY_NAMES_EN).map((d) => (
                  <div
                    key={d}
                    style={{ fontSize: 11.5, fontWeight: 700, color: "var(--wise-muted)", textAlign: "center", padding: 4 }}
                  >
                    {d}
                  </div>
                ))}
                {calendarDays.map((cell, idx) =>
                  !cell ? (
                    <div key={`empty-${idx}`} style={{ minHeight: 92, background: "var(--wise-surface-alt)", borderRadius: 8, opacity: 0.55 }} />
                  ) : (
                    <div
                      key={cell.iso}
                      style={{
                        minHeight: 92,
                        padding: 6,
                        borderRadius: 8,
                        border: "1px solid var(--wise-border)",
                        background: "var(--wise-surface)",
                        display: "flex",
                        flexDirection: "column",
                        gap: 4,
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <span style={{ fontSize: 11.5, fontWeight: 700, color: "var(--wise-text-secondary)" }}>
                          {cell.day}
                        </span>
                        {(!isStudent || Boolean(availabilityInfo?.curator)) && (
                          <button
                            type="button"
                            onClick={() => openNewBooking(cell.iso)}
                            title={tr("Book on this day", "Забронировать на этот день")}
                            style={{
                              background: "transparent",
                              border: 0,
                              cursor: "pointer",
                              color: "var(--wise-muted)",
                              fontSize: 12,
                              padding: 0,
                            }}
                          >
                            +
                          </button>
                        )}
                      </div>
                      {cell.meetings.slice(0, 3).map((m) => {
                        const isCancelled = m.rawStatus === "CANCELLED";
                        const isDone = m.rawStatus === "COMPLETED";
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => setDetailMeeting(m)}
                            title={`${m.title} — ${formatDateTime(m.scheduledStartAt, userTz)}`}
                            style={{
                              textAlign: "left",
                              border: 0,
                              cursor: "pointer",
                              fontSize: 10.5,
                              padding: "3px 6px",
                              borderRadius: 5,
                              background: isCancelled
                                ? "var(--wise-danger-bg)"
                                : isDone
                                  ? "var(--wise-success-bg)"
                                  : "var(--wise-info-bg)",
                              color: isCancelled
                                ? "var(--wise-danger-text)"
                                : isDone
                                  ? "var(--wise-success-text)"
                                  : "var(--wise-info-text)",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                              textDecoration: isCancelled ? "line-through" : "none",
                            }}
                          >
                            {formatMeetingChipTime(m.scheduledStartAt, userTz)} {m.title}
                          </button>
                        );
                      })}
                      {cell.meetings.length > 3 && (
                        <span style={{ fontSize: 10, color: "var(--wise-muted)" }}>
                          +{cell.meetings.length - 3} {tr("more", "ещё")}
                        </span>
                      )}
                    </div>
                  ),
                )}
              </div>
            </div>
          </div>
        ) : meetings.length === 0 ? (
          <div className={styles.emptyState}>
            <CalendarClock size={28} />
            <h3>{tr("No meetings found", "Встреч пока нет")}</h3>
          </div>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>{tr("Meeting", "Встреча")}</th>
                  {!isStudent && <th>{tr("Student", "Студент")}</th>}
                  {!isCurator && <th>{tr("Curator", "Куратор")}</th>}
                  <th>{tr("Date & Time", "Дата и время")}</th>
                  <th>{tr("Duration", "Длительность")}</th>
                  <th>{tr("Status", "Статус")}</th>
                  <th style={{ textAlign: "right" }}>{tr("Actions", "Действия")}</th>
                </tr>
              </thead>
              <tbody>
                {meetings.map((m) => (
                  <tr key={m.id}>
                    <td>
                      <strong>{m.title}</strong>
                      {m.topic && (
                        <div style={{ fontSize: 12, color: "var(--wise-muted)", marginTop: 2 }}>
                          {m.topic}
                        </div>
                      )}
                    </td>
                    {!isStudent && <td>{m.studentName || "—"}</td>}
                    {!isCurator && <td>{m.curatorName || "—"}</td>}
                    <td>{formatDateTime(m.scheduledStartAt, userTz)}</td>
                    <td>{m.durationMinutes} min</td>
                    <td><StatusBadge value={m.status} /></td>
                    <td style={{ textAlign: "right" }}>
                      <button
                        type="button"
                        className={styles.smallButton}
                        onClick={() => setDetailMeeting(m)}
                      >
                        {tr("Details", "Детали")}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Book / Edit Meeting Modal */}
      {showBookModal && (
        <Modal
          title={
            editingMeeting
              ? tr("Edit Meeting", "Редактировать встречу")
              : tr("Book a Meeting", "Забронировать встречу")
          }
          onClose={() => setShowBookModal(false)}
          maxWidth={600}
        >
          <form className={styles.formStack} onSubmit={handleSaveBooking}>
            {modalError && (
              <div style={{ padding: "10px 12px", borderRadius: 10, background: "var(--wise-danger-bg)", color: "var(--wise-danger-text)", fontSize: 13 }}>
                {modalError}
              </div>
            )}

            {isAdmin && !editingMeeting && (
              <div className={styles.formGrid}>
                <div className={styles.formField}>
                  <label>{tr("Curator *", "Куратор *")}</label>
                  <WiseSelect
                    value={bookForm.curatorId}
                    onChange={(v) => setBookForm((p) => ({ ...p, curatorId: v }))}
                    options={curators.map((c) => ({ value: c.id, label: c.name }))}
                  />
                </div>
                <div className={styles.formField}>
                  <label>{tr("Student *", "Студент *")}</label>
                  <WiseSelect
                    value={bookForm.studentId}
                    onChange={(v) => setBookForm((p) => ({ ...p, studentId: v }))}
                    options={students.map((s) => ({ value: s.id, label: s.name }))}
                  />
                </div>
              </div>
            )}

            {isCurator && !editingMeeting && (
              <div className={styles.formField}>
                <label>{tr("Student *", "Студент *")}</label>
                <WiseSelect
                  value={bookForm.studentId}
                  onChange={(v) => setBookForm((p) => ({ ...p, studentId: v }))}
                  options={students.map((s) => ({ value: s.id, label: s.name }))}
                />
              </div>
            )}

            <div className={styles.formField}>
              <label>{tr("Meeting Title *", "Тема встречи *")}</label>
              <input
                required
                value={bookForm.title}
                onChange={(e) => setBookForm((p) => ({ ...p, title: e.target.value }))}
                placeholder={tr("e.g., Personal Statement Review", "Напр., Разбор мотивационного письма")}
              />
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Date *", "Дата *")}</label>
                <input
                  type="date"
                  required
                  value={bookForm.date}
                  onChange={(e) => setBookForm((p) => ({ ...p, date: e.target.value }))}
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Start Time *", "Время начала *")}</label>
                <input
                  type="time"
                  required
                  value={bookForm.startTime}
                  onChange={(e) => setBookForm((p) => ({ ...p, startTime: e.target.value }))}
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Duration (min)", "Длительность (мин)")}</label>
                <WiseSelect
                  value={bookForm.durationMinutes}
                  onChange={(v) => setBookForm((p) => ({ ...p, durationMinutes: v }))}
                  options={[
                    { value: "15", label: "15 min" },
                    { value: "30", label: "30 min" },
                    { value: "45", label: "45 min" },
                    { value: "60", label: "60 min" },
                    { value: "90", label: "90 min" },
                  ]}
                />
              </div>
            </div>

            {suggestedSlots.length > 0 && (
              <div>
                <div style={{ fontSize: 12, fontWeight: 600, color: "var(--wise-muted)", marginBottom: 6 }}>
                  {tr("Available curator time slots:", "Свободные слоты куратора:")}
                </div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {suggestedSlots.map((slot) => (
                    <button
                      key={slot}
                      type="button"
                      className={bookForm.startTime === slot ? styles.primaryButton : styles.smallButton}
                      onClick={() => setBookForm((p) => ({ ...p, startTime: slot }))}
                    >
                      {slot}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className={styles.formField}>
              <label>{tr("Discussion Topic / Agenda", "Повестка обсуждения")}</label>
              <textarea
                rows={2}
                value={bookForm.topic}
                onChange={(e) => setBookForm((p) => ({ ...p, topic: e.target.value }))}
                placeholder={tr("Goals, essays, deadlines to review...", "Цели, эссе, дедлайны...")}
              />
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Video Call Link (optional)", "Ссылка на звонок (опц.)")}</label>
                <input
                  value={bookForm.meetingUrl}
                  onChange={(e) => setBookForm((p) => ({ ...p, meetingUrl: e.target.value }))}
                  placeholder="https://meet.google.com/..."
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Notes (optional)", "Заметки (опц.)")}</label>
                <input
                  value={bookForm.notes}
                  onChange={(e) => setBookForm((p) => ({ ...p, notes: e.target.value }))}
                />
              </div>
            </div>

            <div className={styles.modalActions}>
              <button type="button" className={styles.secondaryButton} onClick={() => setShowBookModal(false)}>
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={styles.primaryButton} disabled={busy}>
                {busy
                  ? tr("Saving...", "Сохранение...")
                  : editingMeeting
                    ? tr("Save Meeting", "Сохранить")
                    : tr("Confirm Booking", "Забронировать")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Meeting Details Modal */}
      {detailMeeting && (
        <Modal
          title={detailMeeting.title}
          subtitle={`${tr("Scheduled with", "Участники:")} ${detailMeeting.studentName} · ${detailMeeting.curatorName}`}
          onClose={() => setDetailMeeting(null)}
          maxWidth={560}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <StatusBadge value={detailMeeting.status} />
              <span style={{ fontSize: 13, color: "var(--wise-muted)" }}>
                {detailMeeting.durationMinutes} {tr("minutes", "минут")}
              </span>
            </div>

            <div className={styles.listStack}>
              <div className={styles.listRow}>
                <span style={{ color: "var(--wise-muted)", fontSize: 13 }}>{tr("Date & Time", "Дата и время")}</span>
                <strong style={{ fontSize: 13 }}>{formatDateTime(detailMeeting.scheduledStartAt, userTz)}</strong>
              </div>
              <div className={styles.listRow}>
                <span style={{ color: "var(--wise-muted)", fontSize: 13 }}>{tr("Student", "Студент")}</span>
                <strong style={{ fontSize: 13 }}>{detailMeeting.studentName}</strong>
              </div>
              <div className={styles.listRow}>
                <span style={{ color: "var(--wise-muted)", fontSize: 13 }}>{tr("Curator", "Куратор")}</span>
                <strong style={{ fontSize: 13 }}>{detailMeeting.curatorName}</strong>
              </div>
              {detailMeeting.topic && (
                <div className={styles.listRow}>
                  <span style={{ color: "var(--wise-muted)", fontSize: 13 }}>{tr("Topic", "Повестка")}</span>
                  <strong style={{ fontSize: 13, textAlign: "right" }}>{detailMeeting.topic}</strong>
                </div>
              )}
              {detailMeeting.notes && (
                <div className={styles.listRow}>
                  <span style={{ color: "var(--wise-muted)", fontSize: 13 }}>{tr("Notes", "Заметки")}</span>
                  <span style={{ fontSize: 13, textAlign: "right" }}>{detailMeeting.notes}</span>
                </div>
              )}
              {detailMeeting.meetingUrl && (
                <div className={styles.listRow}>
                  <span style={{ color: "var(--wise-muted)", fontSize: 13 }}>{tr("Link", "Ссылка")}</span>
                  <a
                    href={detailMeeting.meetingUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ color: "var(--wise-accent-text)", fontSize: 13, fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 5 }}
                  >
                    <Video size={14} /> {tr("Join Video Call", "Подключиться")} <ExternalLink size={12} />
                  </a>
                </div>
              )}
              {detailMeeting.cancelledReason && (
                <div className={styles.listRow}>
                  <span style={{ color: "var(--wise-danger-text)", fontSize: 13 }}>{tr("Cancel Reason", "Причина отмены")}</span>
                  <span style={{ color: "var(--wise-danger-text)", fontSize: 13 }}>{detailMeeting.cancelledReason}</span>
                </div>
              )}
            </div>

            {detailMeeting.rawStatus !== "CANCELLED" && detailMeeting.rawStatus !== "COMPLETED" && (
              <div className={styles.modalActions} style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
                <button
                  type="button"
                  className={styles.secondaryButton}
                  style={{ color: "var(--wise-danger-text)" }}
                  onClick={() => setCancelTarget(detailMeeting)}
                >
                  <XCircle size={14} /> {tr("Cancel Meeting", "Отменить встречу")}
                </button>
                <div style={{ display: "flex", gap: 8 }}>
                  {!isStudent && (
                    <button
                      type="button"
                      className={styles.secondaryButton}
                      disabled={busy}
                      onClick={() => handleMarkCompleted(detailMeeting)}
                    >
                      <CheckCircle2 size={14} /> {tr("Mark Completed", "Проведена")}
                    </button>
                  )}
                  <button
                    type="button"
                    className={styles.primaryButton}
                    onClick={() => openEditMeetingModal(detailMeeting)}
                  >
                    <Pencil size={14} /> {tr("Edit / Reschedule", "Изменить / Перенести")}
                  </button>
                </div>
              </div>
            )}
          </div>
        </Modal>
      )}

      {/* Cancel Confirm */}
      {cancelTarget && (
        <ConfirmDialog
          title={tr("Cancel Meeting?", "Отменить встречу?")}
          message={tr(
            `Are you sure you want to cancel "${cancelTarget.title}"?`,
            `Отменить встречу «${cancelTarget.title}»? Все участники получат уведомление.`,
          )}
          confirmLabel={tr("Cancel Meeting", "Отменить")}
          danger
          onCancel={() => setCancelTarget(null)}
          onConfirm={handleConfirmCancel}
        />
      )}

      {/* Curator Availability Modal */}
      {showAvailModal && (
        <Modal
          title={tr("Weekly Availability Hours", "Еженедельная доступность")}
          subtitle={tr("Configure the days and hours when assigned students can book meetings.", "Укажите дни и часы, в которые студенты могут бронировать встречи.")}
          onClose={() => setShowAvailModal(false)}
          maxWidth={600}
        >
          <form className={styles.formStack} onSubmit={handleSaveAvailability}>
            {modalError && <div style={{ color: "var(--wise-danger-text)", fontSize: 13 }}>{modalError}</div>}
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {availRows.map((row, idx) => (
                <div
                  key={row.dayOfWeek}
                  style={{
                    display: "grid",
                    gridTemplateColumns: "110px 1fr 1fr",
                    gap: 10,
                    alignItems: "center",
                    padding: "8px 10px",
                    borderRadius: 10,
                    border: "1px solid var(--wise-border)",
                    background: "var(--wise-surface-alt)",
                  }}
                >
                  <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 600 }}>
                    <input
                      type="checkbox"
                      checked={row.isActive}
                      onChange={(e) =>
                        setAvailRows((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, isActive: e.target.checked } : r)),
                        )
                      }
                    />
                    {locale === "ru" ? WEEKDAY_NAMES_RU[row.dayOfWeek] : WEEKDAY_NAMES_EN[row.dayOfWeek]}
                  </label>
                  <input
                    type="time"
                    disabled={!row.isActive}
                    value={row.startTime}
                    onChange={(e) =>
                      setAvailRows((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, startTime: e.target.value } : r)),
                      )
                    }
                  />
                  <input
                    type="time"
                    disabled={!row.isActive}
                    value={row.endTime}
                    onChange={(e) =>
                      setAvailRows((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, endTime: e.target.value } : r)),
                      )
                    }
                  />
                </div>
              ))}
            </div>
            <div className={styles.modalActions}>
              <button type="button" className={styles.secondaryButton} onClick={() => setShowAvailModal(false)}>
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={styles.primaryButton} disabled={busy}>
                {busy ? tr("Saving...", "Сохранение...") : tr("Save Availability", "Сохранить")}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
