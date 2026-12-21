"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Calendar, CalendarClock, List, Plus, RefreshCw, Settings2, Sparkles, UserCheck } from "lucide-react";

import styles from "../../app/admin/Admin.module.css";
import localStyles from "./MeetingsWorkspace.module.css";
import { ConfirmDialog, Modal, StatusBadge } from "../../app/admin/components/AdminUI";
import WiseSelect from "../common/WiseSelect";
import CreatorRoleBadge from "../common/CreatorRoleBadge";
import GoogleCalendarConnectCard from "./GoogleCalendarConnectCard";
import MeetingDetailsModal from "./components/MeetingDetailsModal/MeetingDetailsModal";
import MeetingsCalendar from "./components/MeetingsCalendar/MeetingsCalendar";
import { useAuth } from "../../app/providers/AuthProvider";
import { useLanguage } from "../../i18n/LanguageContext";
import { formatDateTime } from "../../lib/formatters";
import { curatorsApi } from "../../lib/services/curatorsApi";
import { mentorsApi } from "../../lib/services/mentorsApi";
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

function getDateInputDefault(daysAhead = 1) {
  const d = new Date(Date.now() + daysAhead * 86400000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export default function MeetingsWorkspace({ role = "STUDENT" }) {
  const { user } = useAuth();
  const { tr, locale } = useLanguage();
  const userTz = user?.timezone || undefined;

  const isAdmin = role === "ADMIN";
  const isMentor = role === "MENTOR";
  const isCurator = role === "CURATOR" || isMentor;
  const isStudent = role === "STUDENT";

  const [viewMode, setViewMode] = useState("calendar"); // "calendar" | "list"
  const [meetings, setMeetings] = useState([]);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [hostFilter, setHostFilter] = useState(() => {
    if (typeof window !== "undefined") {
      const h = new URLSearchParams(window.location.search).get("host");
      if (h === "MENTOR" || h === "mentor") return "MENTOR";
      if (h === "CURATOR" || h === "curator") return "CURATOR";
    }
    return "ALL";
  });
  const [curatorFilter, setCuratorFilter] = useState("");
  const [mentorFilter, setMentorFilter] = useState("");
  const [curatorSearch, setCuratorSearch] = useState("");
  const [curators, setCurators] = useState([]);
  const [mentors, setMentors] = useState([]);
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

  const [showBookModal, setShowBookModal] = useState(false);
  const [editingMeeting, setEditingMeeting] = useState(null);
  const [modalError, setModalError] = useState("");
  const [bookForm, setBookForm] = useState({
    hostRole: isMentor ? "MENTOR" : "CURATOR",
    curatorId: "",
    mentorId: "",
    studentId: "",
    title: "",
    topic: "",
    date: getDateInputDefault(1),
    startTime: "10:00",
    durationMinutes: "30",
    meetingUrl: "",
    notes: "",
  });

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [detailMeeting, setDetailMeeting] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);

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

  useEffect(() => {
    let active = true;
    async function loadRefs() {
      try {
        if (isAdmin) {
          const [curRes, menRes, stuRes] = await Promise.all([
            curatorsApi.list({ limit: 100, status: "ACTIVE" }),
            mentorsApi.list({ limit: 100, status: "ACTIVE" }),
            studentsApi.list({ limit: 100, status: "ACTIVE" }),
          ]);
          if (!active) return;
          setCurators((curRes.data || []).filter((c) => c.rawStatus === "ACTIVE"));
          setMentors((menRes.data || []).filter((m) => m.rawStatus === "ACTIVE"));
          setStudents(stuRes.data || []);
        } else if (isCurator) {
          const [stuRes, availRes] = await Promise.all([
            isMentor
              ? mentorsApi.getMyStudents({ limit: 100 })
              : curatorsApi.getMyStudents({ limit: 100 }),
            meetingsApi.getAvailability().catch(() => null),
          ]);
          if (!active) return;
          setStudents(
            (stuRes.data || [])
              .filter((r) => (isMentor || r.assignmentRole === "PRIMARY") && r.student)
              .map((r) => r.student),
          );
          if (availRes) setAvailabilityInfo(availRes);
        } else if (isStudent) {
          const availRes = await meetingsApi.getAvailability().catch(() => null);
          if (active) setAvailabilityInfo(availRes);
        }
      } catch {
        // non-blocking
      }
    }
    void loadRefs();
    return () => {
      active = false;
    };
  }, [isAdmin, isCurator, isMentor, isStudent, reloadTick]);

  useEffect(() => {
    if (!isAdmin) return;
    const isMentorBooking = bookForm.hostRole === "MENTOR" || Boolean(mentorFilter && !bookForm.curatorId);
    const targetMenId = bookForm.mentorId || mentorFilter;
    const targetCurId = bookForm.curatorId || curatorFilter;
    if (isMentorBooking && targetMenId) {
      let active = true;
      meetingsApi
        .getAvailability({ mentorId: targetMenId })
        .then((res) => {
          if (active) setAvailabilityInfo(res);
        })
        .catch(() => {});
      return () => {
        active = false;
      };
    }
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
  }, [isAdmin, curatorFilter, mentorFilter, bookForm.hostRole, bookForm.curatorId, bookForm.mentorId]);

  useEffect(() => {
    let active = true;
    meetingsApi
      .list({
        limit: 100,
        curatorId: isAdmin && curatorFilter ? curatorFilter : undefined,
        mentorId: isAdmin && mentorFilter ? mentorFilter : undefined,
        hostRole: (isStudent || isAdmin) && hostFilter !== "ALL" ? hostFilter : undefined,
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
  }, [isAdmin, isStudent, curatorFilter, mentorFilter, hostFilter, statusFilter, reloadTick, tr]);

  const filteredCurators = useMemo(() => {
    const q = curatorSearch.trim().toLowerCase();
    if (!q) return curators;
    return curators.filter((c) =>
      `${c.name || ""} ${c.email || ""}`.toLowerCase().includes(q),
    );
  }, [curators, curatorSearch]);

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

  const suggestedSlots = useMemo(() => {
    if (!bookForm.date || !availabilityInfo) return [];
    const activeWindows = isStudent
      ? bookForm.hostRole === "MENTOR"
        ? availabilityInfo.mentorWindows || []
        : availabilityInfo.curatorWindows || availabilityInfo.windows || []
      : availabilityInfo.windows || [];
    const activeBusy = isStudent
      ? bookForm.hostRole === "MENTOR"
        ? availabilityInfo.mentorBusyIntervals || []
        : availabilityInfo.curatorBusyIntervals || availabilityInfo.busyIntervals || []
      : availabilityInfo.busyIntervals || [];
    if (activeWindows.length === 0) return [];
    const selectedDay = new Date(`${bookForm.date}T12:00:00`).getDay();
    const dayWindows = activeWindows.filter(
      (w) => w.isActive && w.dayOfWeek === selectedDay,
    );
    if (dayWindows.length === 0) return [];
    const duration = Number(bookForm.durationMinutes || 30);
    const busyList = activeBusy.map((b) => ({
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
  }, [bookForm.date, bookForm.durationMinutes, bookForm.hostRole, availabilityInfo, isStudent, nowMs]);

  const openNewBooking = (presetDate, presetHostRole) => {
    setNowMs(Date.now());
    setEditingMeeting(null);
    setModalError("");
    const defaultHostRole =
      presetHostRole ||
      (isMentor
        ? "MENTOR"
        : isStudent
          ? availabilityInfo?.curator && hostFilter !== "MENTOR"
            ? "CURATOR"
            : availabilityInfo?.mentor
              ? "MENTOR"
              : "CURATOR"
          : hostFilter === "MENTOR" || mentorFilter
            ? "MENTOR"
            : "CURATOR");
    setBookForm({
      hostRole: defaultHostRole,
      curatorId: curatorFilter || curators[0]?.id || "",
      mentorId: mentorFilter || mentors[0]?.id || "",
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
      hostRole: mtg.hostRole || "CURATOR",
      curatorId: mtg.curatorId || "",
      mentorId: mtg.mentorId || "",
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
          hostRole: isStudent || isAdmin ? bookForm.hostRole : undefined,
          curatorId:
            isAdmin && bookForm.hostRole === "CURATOR"
              ? bookForm.curatorId || undefined
              : isStudent && bookForm.hostRole === "CURATOR"
                ? availabilityInfo?.curator?.id || undefined
                : undefined,
          mentorId:
            isAdmin && bookForm.hostRole === "MENTOR"
              ? bookForm.mentorId || undefined
              : isStudent && bookForm.hostRole === "MENTOR"
                ? availabilityInfo?.mentor?.id || undefined
                : undefined,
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
      await meetingsApi.cancel(cancelTarget.id, "");
      setCancelTarget(null);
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

  const canBook =
    !isStudent ||
    Boolean(availabilityInfo?.curator || availabilityInfo?.mentor);

  return (
    <div className={localStyles.root}>
      <header className={localStyles.header}>
        <div className={localStyles.titleGroup}>
          <h1 className={localStyles.title}>
            {isMentor
              ? tr("Mentor Meetings & Calendar", "Встречи и календарь ментора")
              : tr("Meetings", "Встречи")}
          </h1>
          <p className={localStyles.subtitle}>
            {isStudent
              ? tr(
                  "Schedule and manage separate 1:1 meetings with your Curator and your Mentor, and sync to Google Calendar.",
                  "Планируйте отдельные встречи с куратором и ментором, отслеживайте свободные слоты и синхронизируйте с Google Календарём.",
                )
              : isMentor
                ? tr(
                    "Manage your Mentor 1:1 sessions with assigned students, weekly availability, and Google Calendar sync.",
                    "Управляйте менторскими встречами с закреплёнными студентами, графиком доступности и синхронизацией с Google Календарём.",
                  )
                : isCurator
                  ? tr(
                      "Manage Curator 1:1 meetings, weekly availability, and Google Calendar sync.",
                      "Управляйте встречами куратора со студентами, графиком доступности и синхронизацией с Google Календарём.",
                    )
                  : tr(
                      "Inspect Curator and Mentor calendars across the platform, schedule consultations, and monitor activity.",
                      "Просматривайте календари кураторов и менторов, назначайте встречи и отслеживайте активность.",
                    )}
          </p>
        </div>

        <div className={localStyles.headerActions}>
          <div className={localStyles.viewSwitch}>
            <button
              type="button"
              onClick={() => setViewMode("calendar")}
              className={`${localStyles.viewSwitchBtn} ${
                viewMode === "calendar" ? localStyles.viewSwitchBtnActive : ""
              }`}
            >
              <Calendar size={14} /> {tr("Calendar", "Календарь")}
            </button>
            <button
              type="button"
              onClick={() => setViewMode("list")}
              className={`${localStyles.viewSwitchBtn} ${
                viewMode === "list" ? localStyles.viewSwitchBtnActive : ""
              }`}
            >
              <List size={14} /> {tr("List", "Список")}
            </button>
          </div>

          {isCurator && (
            <button
              type="button"
              className={styles.secondaryButton}
              onClick={openAvailabilityModal}
            >
              <Settings2 size={14} /> {tr("Availability", "График")}
            </button>
          )}
          <button type="button" className={styles.secondaryButton} onClick={reload}>
            <RefreshCw size={14} /> {tr("Refresh", "Обновить")}
          </button>
          {canBook && (
            <button
              type="button"
              className={styles.primaryButton}
              onClick={() => openNewBooking()}
            >
              <Plus size={15} /> {tr("Book Meeting", "Запланировать")}
            </button>
          )}
        </div>
      </header>

      <GoogleCalendarConnectCard />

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

      {isStudent && (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
            gap: 12,
          }}
        >
          <div
            style={{
              padding: "12px 14px",
              borderRadius: 12,
              border: "1px solid var(--wise-info-border)",
              background: "var(--wise-info-bg)",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 10,
            }}
          >
            <div>
              <div style={{ fontSize: 11, fontWeight: 700, color: "var(--wise-info-text)", textTransform: "uppercase", display: "flex", alignItems: "center", gap: 5 }}>
                <UserCheck size={13} /> {tr("Assigned Curator", "Назначенный куратор")}
              </div>
              <div style={{ fontSize: 14, fontWeight: 700, color: "var(--wise-navy)", marginTop: 2 }}>
                {availabilityInfo?.curator?.fullName || tr("Not assigned yet", "Не назначен")}
              </div>
            </div>
            {availabilityInfo?.curator && (
              <button
                type="button"
                className={styles.smallButton}
                onClick={() => openNewBooking(undefined, "CURATOR")}
              >
                <Plus size={12} /> {tr("Book Curator", "К куратору")}
              </button>
            )}
          </div>

          <div
            style={{
              padding: "12px 14px",
              borderRadius: 12,
              border: "1px solid var(--wise-purple-border)",
              background: "var(--wise-purple-bg)",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 10,
            }}
          >
            <div>
              <div style={{ fontSize: 11, fontWeight: 700, color: "var(--wise-purple-text)", textTransform: "uppercase", display: "flex", alignItems: "center", gap: 5 }}>
                <Sparkles size={13} /> {tr("Assigned Mentor", "Назначенный ментор")}
              </div>
              <div style={{ fontSize: 14, fontWeight: 700, color: "var(--wise-navy)", marginTop: 2 }}>
                {availabilityInfo?.mentor?.fullName || tr("Not assigned yet", "Не назначен")}
              </div>
            </div>
            {availabilityInfo?.mentor ? (
              <button
                type="button"
                className={styles.smallButton}
                onClick={() => openNewBooking(undefined, "MENTOR")}
              >
                <Plus size={12} /> {tr("Book Mentor", "К ментору")}
              </button>
            ) : (
              <span style={{ fontSize: 11.5, color: "var(--wise-muted)" }}>
                {tr("Unassigned", "Не назначен")}
              </span>
            )}
          </div>
        </div>
      )}

      <div className={localStyles.kpiRail}>
        <div className={localStyles.kpiCell}>
          <span className={localStyles.kpiLabel}>{tr("Total Meetings", "Всего встреч")}</span>
          <span className={localStyles.kpiValue}>{summary.total}</span>
        </div>
        <div className={localStyles.kpiCell}>
          <span className={localStyles.kpiLabel}>{tr("Upcoming / Active", "Предстоящие")}</span>
          <span className={localStyles.kpiValue} style={{ color: "var(--wise-teal-text)" }}>
            {summary.active}
          </span>
        </div>
        <div className={localStyles.kpiCell}>
          <span className={localStyles.kpiLabel}>{tr("Completed", "Проведено")}</span>
          <span className={localStyles.kpiValue} style={{ color: "var(--wise-success-text)" }}>
            {summary.completed}
          </span>
        </div>
        <div className={localStyles.kpiCell}>
          <span className={localStyles.kpiLabel}>{tr("Cancelled", "Отменено")}</span>
          <span className={localStyles.kpiValue} style={{ color: "var(--wise-danger-text)" }}>
            {summary.cancelled}
          </span>
        </div>
      </div>

      <section className={localStyles.surface}>
        <div className={localStyles.toolbar}>
          <div className={localStyles.filterGroup}>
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
                className={`${localStyles.filterChip} ${
                  statusFilter === f.key ? localStyles.filterChipActive : ""
                }`}
                onClick={() => setStatusFilter(f.key)}
              >
                {tr(f.en, f.ru)}
              </button>
            ))}
          </div>

          <div className={localStyles.controlsRight}>
            {(isStudent || isAdmin) && (
              <div className={localStyles.filterGroup}>
                {[
                  { key: "ALL", en: "All Hosts", ru: "Все" },
                  { key: "CURATOR", en: "Curator Meetings", ru: "С куратором" },
                  { key: "MENTOR", en: "Mentor Meetings", ru: "С ментором" },
                ].map((hf) => (
                  <button
                    key={hf.key}
                    type="button"
                    className={`${localStyles.filterChip} ${
                      hostFilter === hf.key ? localStyles.filterChipActive : ""
                    }`}
                    onClick={() => setHostFilter(hf.key)}
                  >
                    {tr(hf.en, hf.ru)}
                  </button>
                ))}
              </div>
            )}
            {isAdmin && (
              <>
                <input
                  type="text"
                  className={localStyles.curatorSearch}
                  placeholder={tr("Search curator...", "Поиск куратора...")}
                  value={curatorSearch}
                  onChange={(e) => setCuratorSearch(e.target.value)}
                />
                <WiseSelect
                  ariaLabel={tr("Select curator calendar", "Календарь куратора")}
                  value={curatorFilter}
                  onChange={(v) => {
                    setCuratorFilter(v);
                    if (v) setMentorFilter("");
                  }}
                  options={[
                    { value: "", label: tr("All Curators", "Все кураторы") },
                    ...filteredCurators.map((c) => ({ value: c.id, label: c.name })),
                  ]}
                  style={{ minWidth: 165 }}
                />
                <WiseSelect
                  ariaLabel={tr("Select mentor calendar", "Календарь ментора")}
                  value={mentorFilter}
                  onChange={(v) => {
                    setMentorFilter(v);
                    if (v) setCuratorFilter("");
                  }}
                  options={[
                    { value: "", label: tr("All Mentors", "Все менторы") },
                    ...mentors.map((m) => ({ value: m.id, label: m.name })),
                  ]}
                  style={{ minWidth: 165 }}
                />
              </>
            )}
          </div>
        </div>

        {loading && meetings.length === 0 ? (
          <div className={styles.emptyState}>
            <CalendarClock size={26} />
            <h3>{tr("Loading meetings...", "Загрузка встреч...")}</h3>
          </div>
        ) : viewMode === "calendar" ? (
          <MeetingsCalendar
            monthTitle={monthTitle}
            calendarDays={calendarDays}
            userTz={userTz}
            canBook={canBook}
            onPrevMonth={() =>
              setMonthCursor(new Date(monthCursor.getFullYear(), monthCursor.getMonth() - 1, 1))
            }
            onNextMonth={() =>
              setMonthCursor(new Date(monthCursor.getFullYear(), monthCursor.getMonth() + 1, 1))
            }
            onBookDate={openNewBooking}
            onSelectMeeting={setDetailMeeting}
          />
        ) : meetings.length === 0 ? (
          <div className={styles.emptyState}>
            <CalendarClock size={26} />
            <h3>{tr("No meetings found", "Встреч пока нет")}</h3>
          </div>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>{tr("Meeting", "Встреча")}</th>
                  {!isStudent && <th>{tr("Student", "Студент")}</th>}
                  {!isCurator && <th>{tr("Curator / Mentor", "Куратор / Ментор")}</th>}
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
                      {m.topic && <div className={localStyles.curatorMeta}>{m.topic}</div>}
                    </td>
                    {!isStudent && <td>{m.studentName || "—"}</td>}
                    {!isCurator && (
                      <td>
                        <CreatorRoleBadge
                          role={m.hostRole}
                          name={m.hostName || m.curatorName || m.mentorName || ""}
                          compact
                        />
                      </td>
                    )}
                    <td>{formatDateTime(m.scheduledStartAt, userTz)}</td>
                    <td>{m.durationMinutes} min</td>
                    <td>
                      <StatusBadge value={m.status} />
                    </td>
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
            {modalError && <div className={localStyles.errorBanner}>{modalError}</div>}

            {isStudent && !editingMeeting && (
              <div className={styles.formField}>
                <label>{tr("Schedule Meeting With *", "С кем запланировать встречу *")}</label>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                  <button
                    type="button"
                    disabled={!availabilityInfo?.curator}
                    onClick={() => setBookForm((p) => ({ ...p, hostRole: "CURATOR" }))}
                    style={{
                      padding: "10px 12px",
                      borderRadius: 10,
                      border:
                        bookForm.hostRole === "CURATOR"
                          ? "2px solid var(--wise-info-text)"
                          : "1px solid var(--wise-border)",
                      background:
                        bookForm.hostRole === "CURATOR"
                          ? "var(--wise-info-bg)"
                          : "var(--wise-surface)",
                      textAlign: "left",
                      cursor: availabilityInfo?.curator ? "pointer" : "not-allowed",
                      opacity: availabilityInfo?.curator ? 1 : 0.55,
                    }}
                  >
                    <div style={{ fontSize: 11, fontWeight: 700, color: "var(--wise-info-text)", display: "flex", alignItems: "center", gap: 5 }}>
                      <UserCheck size={13} /> {tr("Curator", "Куратор")}
                    </div>
                    <div style={{ fontSize: 13.5, fontWeight: 600, color: "var(--wise-navy)", marginTop: 2 }}>
                      {availabilityInfo?.curator?.fullName || tr("Not assigned", "Не назначен")}
                    </div>
                  </button>
                  <button
                    type="button"
                    disabled={!availabilityInfo?.mentor}
                    onClick={() => setBookForm((p) => ({ ...p, hostRole: "MENTOR" }))}
                    style={{
                      padding: "10px 12px",
                      borderRadius: 10,
                      border:
                        bookForm.hostRole === "MENTOR"
                          ? "2px solid var(--wise-purple-text)"
                          : "1px solid var(--wise-border)",
                      background:
                        bookForm.hostRole === "MENTOR"
                          ? "var(--wise-purple-bg)"
                          : "var(--wise-surface)",
                      textAlign: "left",
                      cursor: availabilityInfo?.mentor ? "pointer" : "not-allowed",
                      opacity: availabilityInfo?.mentor ? 1 : 0.55,
                    }}
                  >
                    <div style={{ fontSize: 11, fontWeight: 700, color: "var(--wise-purple-text)", display: "flex", alignItems: "center", gap: 5 }}>
                      <Sparkles size={13} /> {tr("Mentor", "Ментор")}
                    </div>
                    <div style={{ fontSize: 13.5, fontWeight: 600, color: "var(--wise-navy)", marginTop: 2 }}>
                      {availabilityInfo?.mentor?.fullName || tr("Not assigned", "Не назначен")}
                    </div>
                  </button>
                </div>
              </div>
            )}

            {isAdmin && !editingMeeting && (
              <>
                <div className={styles.formField}>
                  <label>{tr("Meeting Host Role *", "Роль ведущего *")}</label>
                  <div style={{ display: "flex", gap: 8 }}>
                    {[
                      { id: "CURATOR", label: tr("Curator", "Куратор") },
                      { id: "MENTOR", label: tr("Mentor", "Ментор") },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        className={
                          bookForm.hostRole === opt.id
                            ? styles.primaryButton
                            : styles.secondaryButton
                        }
                        onClick={() =>
                          setBookForm((p) => ({ ...p, hostRole: opt.id }))
                        }
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className={styles.formGrid}>
                  {bookForm.hostRole === "MENTOR" ? (
                    <div className={styles.formField}>
                      <label>{tr("Mentor *", "Ментор *")}</label>
                      <WiseSelect
                        value={bookForm.mentorId}
                        onChange={(v) => setBookForm((p) => ({ ...p, mentorId: v }))}
                        options={mentors.map((m) => ({ value: m.id, label: m.name }))}
                      />
                    </div>
                  ) : (
                    <div className={styles.formField}>
                      <label>{tr("Curator *", "Куратор *")}</label>
                      <WiseSelect
                        value={bookForm.curatorId}
                        onChange={(v) => setBookForm((p) => ({ ...p, curatorId: v }))}
                        options={curators.map((c) => ({ value: c.id, label: c.name }))}
                      />
                    </div>
                  )}
                  <div className={styles.formField}>
                    <label>{tr("Student *", "Студент *")}</label>
                    <WiseSelect
                      value={bookForm.studentId}
                      onChange={(v) => setBookForm((p) => ({ ...p, studentId: v }))}
                      options={students.map((s) => ({ value: s.id, label: s.name }))}
                    />
                  </div>
                </div>
              </>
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
                placeholder={tr(
                  "e.g., Personal Statement Review",
                  "Напр., Разбор мотивационного письма",
                )}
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
                <div className={localStyles.slotsLabel}>
                  {isMentor || bookForm.hostRole === "MENTOR"
                    ? tr("Available mentor time slots:", "Свободные слоты ментора:")
                    : tr("Available curator time slots:", "Свободные слоты куратора:")}
                </div>
                <div className={localStyles.slotsWrap}>
                  {suggestedSlots.map((slot) => (
                    <button
                      key={slot}
                      type="button"
                      className={
                        bookForm.startTime === slot ? styles.primaryButton : styles.smallButton
                      }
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
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setShowBookModal(false)}
              >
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

      <MeetingDetailsModal
        meeting={detailMeeting}
        userTz={userTz}
        isStudent={isStudent}
        isMentor={isMentor}
        busy={busy}
        onClose={() => setDetailMeeting(null)}
        onEdit={openEditMeetingModal}
        onCancel={(mtg) => setCancelTarget(mtg)}
        onMarkCompleted={handleMarkCompleted}
      />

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

      {showAvailModal && (
        <Modal
          title={tr("Weekly Availability Hours", "Еженедельная доступность")}
          subtitle={tr(
            "Configure the days and hours when assigned students can book meetings.",
            "Укажите дни и часы, в которые студенты могут бронировать встречи.",
          )}
          onClose={() => setShowAvailModal(false)}
          maxWidth={560}
        >
          <form className={styles.formStack} onSubmit={handleSaveAvailability}>
            {modalError && <div className={localStyles.errorBanner}>{modalError}</div>}
            <div className={localStyles.availList}>
              {availRows.map((row, idx) => (
                <div key={row.dayOfWeek} className={localStyles.availRow}>
                  <label className={localStyles.availDayLabel}>
                    <input
                      type="checkbox"
                      checked={row.isActive}
                      onChange={(e) =>
                        setAvailRows((prev) =>
                          prev.map((r, i) =>
                            i === idx ? { ...r, isActive: e.target.checked } : r,
                          ),
                        )
                      }
                    />
                    {locale === "ru"
                      ? WEEKDAY_NAMES_RU[row.dayOfWeek]
                      : WEEKDAY_NAMES_EN[row.dayOfWeek]}
                  </label>
                  <input
                    type="time"
                    disabled={!row.isActive}
                    value={row.startTime}
                    onChange={(e) =>
                      setAvailRows((prev) =>
                        prev.map((r, i) =>
                          i === idx ? { ...r, startTime: e.target.value } : r,
                        ),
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
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setShowAvailModal(false)}
              >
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
