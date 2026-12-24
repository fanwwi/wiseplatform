"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Calendar,
  CalendarClock,
  List,
  Plus,
  RefreshCw,
  Settings2,
  StickyNote,
} from "lucide-react";

import styles from "../../app/admin/Admin.module.css";
import localStyles from "./MeetingsWorkspace.module.css";
import { StatusBadge } from "../../app/admin/components/AdminUI";
import WiseSelect from "../common/WiseSelect";
import CreatorRoleBadge from "../common/CreatorRoleBadge";
import GoogleCalendarConnectCard from "./GoogleCalendarConnectCard";
import MeetingDetailsModal from "./components/MeetingDetailsModal/MeetingDetailsModal";
import CancelMeetingModal from "./components/CancelMeetingModal/CancelMeetingModal";
import MeetingsCalendar from "./components/MeetingsCalendar/MeetingsCalendar";
import StudentAvailableSlotsPanel from "./components/StudentAvailableSlotsPanel/StudentAvailableSlotsPanel";
import BookMeetingModal from "./components/BookMeetingModal/BookMeetingModal";
import AddTimeSlotModal from "./components/AddTimeSlotModal/AddTimeSlotModal";
import HostSlotsPanel from "./components/HostSlotsPanel/HostSlotsPanel";
import AvailabilityManager from "./components/AvailabilityManager/AvailabilityManager";
import AdminAvailabilityOverview from "./components/AdminAvailabilityOverview/AdminAvailabilityOverview";
import AdvisorTasksPanel from "./components/AdvisorTasksPanel/AdvisorTasksPanel";
import { useAuth } from "../../app/providers/AuthProvider";
import { useLanguage } from "../../i18n/LanguageContext";
import { formatDateTime } from "../../lib/formatters";
import { detectBrowserTimezone } from "../../lib/timezoneUtils";
import { curatorsApi } from "../../lib/services/curatorsApi";
import { mentorsApi } from "../../lib/services/mentorsApi";
import { meetingsApi } from "../../lib/services/meetingsApi";
import { studentsApi } from "../../lib/services/studentsApi";

function presetSlotKey(slot, date, hostRole) {
  return `${slot?.id || "new"}-${date || "d"}-${hostRole || "h"}`;
}

export default function MeetingsWorkspace({ role = "STUDENT" }) {
  const { user, isLoading: authLoading } = useAuth();
  const { tr, locale } = useLanguage();

  // Derive role from authenticated session when loaded so UI never drifts from backend auth
  const effectiveRole = user?.role || role;
  const isAdmin = effectiveRole === "ADMIN";
  const isMentor = effectiveRole === "MENTOR";
  const isCurator = effectiveRole === "CURATOR";
  const isHostStaff = isCurator || isMentor;
  const isStudent = effectiveRole === "STUDENT";
  const authReady = !authLoading && Boolean(user);

  const [customTimezone, setCustomTimezone] = useState(null);
  const viewerTimezone =
    customTimezone || user?.timezone || detectBrowserTimezone();

  const [viewMode, setViewMode] = useState(() => {
    if (typeof window !== "undefined") {
      const tab = new URLSearchParams(window.location.search).get("tab");
      if (tab === "availability" && !isStudent) return "availability";
      if (tab === "advisor-tasks" && !isStudent) return "advisor-tasks";
      if (tab === "list") return "list";
    }
    return "calendar";
  }); // "calendar" | "list" | "availability" | "advisor-tasks"
  const [openAdvisorTasksCount, setOpenAdvisorTasksCount] = useState(0);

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

  // Booking / editing modal state
  const [showBookModal, setShowBookModal] = useState(false);
  const [editingMeeting, setEditingMeeting] = useState(null);
  const [bookPresetDate, setBookPresetDate] = useState(null);
  const [bookPresetHostRole, setBookPresetHostRole] = useState(null);
  const [bookPresetSlot, setBookPresetSlot] = useState(null);

  // Add / Edit Time Slot modal state (Curator & Mentor)
  const [showAddSlotModal, setShowAddSlotModal] = useState(false);
  const [editingSlot, setEditingSlot] = useState(null);

  const [detailMeeting, setDetailMeeting] = useState(null);
  const [detailInitialTab, setDetailInitialTab] = useState("info");
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelError, setCancelError] = useState("");

  // Support deep-linking from student notifications (?meetingId=<id>&tab=notes|tasks|homework)
  useEffect(() => {
    if (!authReady || typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const requestedMeetingId = params.get("meetingId");
    const requestedTab = params.get("tab");
    if (!requestedMeetingId) return;
    const validTab =
      requestedTab &&
      ["info", "notes", "tasks", "homework", "staff-tasks"].includes(requestedTab)
        ? requestedTab
        : "info";
    let active = true;
    meetingsApi
      .getById(requestedMeetingId)
      .then((mtg) => {
        if (active && mtg) {
          setDetailInitialTab(validTab);
          setDetailMeeting(mtg);
        }
      })
      .catch(() => {
        // Ignore invalid/unauthorized deep-link IDs
      });
    return () => {
      active = false;
    };
  }, [authReady]);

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
    if (!authReady) return;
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
        } else if (isHostStaff) {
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
        }
        // For STUDENT, availabilityInfo is populated directly from StudentAvailableSlotsPanel's
        // single GET /meetings/availability/slots response to avoid duplicate requests and stay in sync.
      } catch {
        // non-blocking
      }
    }
    void loadRefs();
    return () => {
      active = false;
    };
  }, [authReady, isAdmin, isHostStaff, isMentor, reloadTick]);

  useEffect(() => {
    if (!authReady) return;
    let active = true;
    meetingsApi
      .list({
        limit: 100,
        curatorId: isAdmin && curatorFilter ? curatorFilter : undefined,
        mentorId: isAdmin && mentorFilter ? mentorFilter : undefined,
        hostRole:
          (isStudent || isAdmin) && hostFilter !== "ALL" ? hostFilter : undefined,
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
  }, [
    authReady,
    isAdmin,
    isStudent,
    curatorFilter,
    mentorFilter,
    hostFilter,
    statusFilter,
    reloadTick,
    tr,
  ]);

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
        meetings: meetings.filter((m) => {
          if (!m.scheduledStartAt) return m.localDateKey === iso;
          try {
            const parts = new Intl.DateTimeFormat("en-US", {
              timeZone: viewerTimezone || undefined,
              year: "numeric",
              month: "2-digit",
              day: "2-digit",
            }).formatToParts(new Date(m.scheduledStartAt));
            const get = (t) => parts.find((p) => p.type === t)?.value || "";
            return `${get("year")}-${get("month")}-${get("day")}` === iso;
          } catch {
            return m.localDateKey === iso;
          }
        }),
      });
    }
    return cells;
  }, [monthCursor, meetings, viewerTimezone]);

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

  const openNewBooking = (presetDate, presetHostRole, presetSlot = null) => {
    setEditingMeeting(null);
    setBookPresetDate(presetDate || null);
    setBookPresetHostRole(presetHostRole || null);
    setBookPresetSlot(presetSlot);
    setShowBookModal(true);
  };

  const openEditMeetingModal = (mtg) => {
    setEditingMeeting(mtg);
    setBookPresetDate(null);
    setBookPresetHostRole(null);
    setBookPresetSlot(null);
    setDetailMeeting(null);
    setShowBookModal(true);
  };

  useEffect(() => {
    if (!authReady || isStudent) return undefined;
    let active = true;
    meetingsApi
      .listStaffTasks({ status: "OPEN" })
      .then((list) => {
        if (active) setOpenAdvisorTasksCount(list.length);
      })
      .catch(() => {
        // non-blocking badge load
      });
    return () => {
      active = false;
    };
  }, [authReady, isStudent, reloadTick]);

  const handleOpenMeetingById = useCallback(
    async (meetingId, initialTab = "info") => {
      setDetailInitialTab(initialTab);
      const local = meetings.find((m) => m.id === meetingId);
      if (local) {
        setDetailMeeting(local);
        return;
      }
      try {
        const fetched = await meetingsApi.getById(meetingId);
        if (fetched) setDetailMeeting(fetched);
      } catch {
        setError(tr("Unable to load meeting details.", "Не удалось открыть детали встречи."));
      }
    },
    [meetings, tr],
  );

  const handleConfirmCancel = async (reason) => {
    if (!cancelTarget) return;
    setBusy(true);
    setCancelError("");
    try {
      await meetingsApi.cancel(cancelTarget.id, reason);
      setCancelTarget(null);
      setDetailMeeting(null);
      setNotice(
        tr(
          "Meeting cancelled. The time slot is available again.",
          "Встреча отменена. Слот снова доступен для записи.",
        ),
      );
      reload();
    } catch (err) {
      setCancelError(
        err instanceof Error
          ? err.message
          : tr("Unable to cancel meeting.", "Не удалось отменить встречу."),
      );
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
              ? tr("Mentor Meetings & Availability", "Встречи и расписание ментора")
              : isCurator
                ? tr("Curator Meetings & Availability", "Встречи и расписание куратора")
                : isAdmin
                  ? tr("Meetings & Schedule Management", "Встречи и управление расписаниями")
                  : tr("Meetings & Available Slots", "Встречи и свободные слоты")}
          </h1>
          <p className={localStyles.subtitle}>
            {isStudent
              ? tr(
                  "View slots explicitly published by your Curator and Mentor, book 1:1 sessions in your time zone, and sync to Google Calendar.",
                  "Просматривайте слоты, опубликованные вашим куратором и ментором, бронируйте встречи в своём часовом поясе и синхронизируйте с Google Календарём.",
                )
              : isMentor
                ? tr(
                    "Manage your Mentor 1:1 meetings, manually publish individual available slots, and sync to Google Calendar.",
                    "Управляйте менторскими встречами, вручную публикуйте доступные слоты и синхронизируйте с Google Календарём.",
                  )
                : isCurator
                  ? tr(
                      "Manage your Curator 1:1 meetings, manually publish individual available slots, and sync to Google Calendar.",
                      "Управляйте встречами куратора, вручную публикуйте доступные слоты и синхронизируйте с Google Календарём.",
                    )
                  : tr(
                      "Oversee Curator and Mentor calendars, manage manually published availability slots, and schedule sessions.",
                      "Контролируйте календари кураторов и менторов, управляйте опубликованными слотами доступности и назначайте встречи.",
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
            {!isStudent && (
              <button
                type="button"
                onClick={() => setViewMode("availability")}
                className={`${localStyles.viewSwitchBtn} ${
                  viewMode === "availability" ? localStyles.viewSwitchBtnActive : ""
                }`}
              >
                <Settings2 size={14} />{" "}
                {isAdmin
                  ? tr("Schedules & Availability", "Расписания")
                  : tr("Availability", "Доступность")}
              </button>
            )}
            {!isStudent && (
              <button
                type="button"
                onClick={() => setViewMode("advisor-tasks")}
                className={`${localStyles.viewSwitchBtn} ${
                  viewMode === "advisor-tasks" ? localStyles.viewSwitchBtnActive : ""
                }`}
              >
                <StickyNote size={14} />{" "}
                {tr("Advisor Tasks", "Задачи наставника")}
                {openAdvisorTasksCount > 0 && (
                  <span className={styles.filterCount} style={{ marginLeft: 4 }}>
                    {openAdvisorTasksCount}
                  </span>
                )}
              </button>
            )}
          </div>

          <button type="button" className={styles.secondaryButton} onClick={reload}>
            <RefreshCw size={14} /> {tr("Refresh", "Обновить")}
          </button>

          {canBook && (
            <button
              type="button"
              className={styles.primaryButton}
              onClick={() => openNewBooking()}
            >
              <Plus size={15} /> {tr("Book a Meeting", "Запланировать встречу")}
            </button>
          )}

          {isHostStaff && (
            <button
              type="button"
              className={styles.secondaryButton}
              onClick={() => {
                setEditingSlot(null);
                setShowAddSlotModal(true);
              }}
            >
              <Plus size={15} /> {tr("Add Time Slot", "Добавить слот")}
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

      {/* Student-facing real-time Available Curator Slots & Available Mentor Slots */}
      {isStudent && (
        <StudentAvailableSlotsPanel
          authReady={authReady}
          viewerTimezone={viewerTimezone}
          onChangeTimezone={setCustomTimezone}
          reloadKey={reloadTick}
          onAvailabilityLoaded={setAvailabilityInfo}
          onSelectSlot={(slot) =>
            openNewBooking(slot.date, slot.hostRole, slot)
          }
        />
      )}

      {/* Curator & Mentor published time slots right below header actions (no separate page needed) */}
      {isHostStaff && viewMode !== "availability" && viewMode !== "advisor-tasks" && (
        <HostSlotsPanel
          authReady={authReady}
          role={isMentor ? "MENTOR" : "CURATOR"}
          viewerTimezone={viewerTimezone}
          reloadKey={reloadTick}
          onAddSlot={() => {
            setEditingSlot(null);
            setShowAddSlotModal(true);
          }}
          onEditSlot={(slot) => {
            setEditingSlot(slot);
            setShowAddSlotModal(true);
          }}
          onSlotDeleted={() => {
            setNotice(tr("Time slot deleted.", "Слот удалён."));
            reload();
          }}
          onOpenMeetingById={handleOpenMeetingById}
        />
      )}

      {/* Dedicated Availability / Schedule Management View & Advisor Tasks View */}
      {viewMode === "advisor-tasks" && !isStudent ? (
        <AdvisorTasksPanel
          meetings={meetings}
          viewerTimezone={viewerTimezone}
          reloadKey={reloadTick}
          onOpenMeetingById={handleOpenMeetingById}
          onTasksCountChange={setOpenAdvisorTasksCount}
        />
      ) : viewMode === "availability" && isHostStaff ? (
        <AvailabilityManager
          hostRole={isMentor ? "MENTOR" : "CURATOR"}
          isAdmin={false}
          onScheduleSaved={reload}
          onOpenMeetingById={handleOpenMeetingById}
        />
      ) : viewMode === "availability" && isAdmin ? (
        <AdminAvailabilityOverview
          onOpenMeetingById={handleOpenMeetingById}
          onScheduleChanged={reload}
        />
      ) : (
        <>
          <div className={localStyles.kpiRail}>
            <div className={localStyles.kpiCell}>
              <span className={localStyles.kpiLabel}>
                {tr("Total Meetings", "Всего встреч")}
              </span>
              <span className={localStyles.kpiValue}>{summary.total}</span>
            </div>
            <div className={localStyles.kpiCell}>
              <span className={localStyles.kpiLabel}>
                {tr("Upcoming / Active", "Предстоящие")}
              </span>
              <span
                className={localStyles.kpiValue}
                style={{ color: "var(--wise-teal-text)" }}
              >
                {summary.active}
              </span>
            </div>
            <div className={localStyles.kpiCell}>
              <span className={localStyles.kpiLabel}>
                {tr("Completed", "Проведено")}
              </span>
              <span
                className={localStyles.kpiValue}
                style={{ color: "var(--wise-success-text)" }}
              >
                {summary.completed}
              </span>
            </div>
            <div className={localStyles.kpiCell}>
              <span className={localStyles.kpiLabel}>
                {tr("Cancelled", "Отменено")}
              </span>
              <span
                className={localStyles.kpiValue}
                style={{ color: "var(--wise-danger-text)" }}
              >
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
                userTz={viewerTimezone}
                canBook={canBook}
                onPrevMonth={() =>
                  setMonthCursor(
                    new Date(
                      monthCursor.getFullYear(),
                      monthCursor.getMonth() - 1,
                      1,
                    ),
                  )
                }
                onNextMonth={() =>
                  setMonthCursor(
                    new Date(
                      monthCursor.getFullYear(),
                      monthCursor.getMonth() + 1,
                      1,
                    ),
                  )
                }
                onBookDate={(dateIso) => openNewBooking(dateIso)}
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
                      {!isHostStaff && (
                        <th>{tr("Curator / Mentor", "Куратор / Ментор")}</th>
                      )}
                      <th>
                        {tr("Date & Time", "Дата и время")} ({viewerTimezone})
                      </th>
                      <th>{tr("Duration", "Длительность")}</th>
                      <th>{tr("Status", "Статус")}</th>
                      <th style={{ textAlign: "right" }}>
                        {tr("Actions", "Действия")}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {meetings.map((m) => (
                      <tr key={m.id}>
                        <td>
                          <strong>{m.title}</strong>
                          {m.topic && (
                            <div className={localStyles.curatorMeta}>{m.topic}</div>
                          )}
                        </td>
                        {!isStudent && <td>{m.studentName || "—"}</td>}
                        {!isHostStaff && (
                          <td>
                            <CreatorRoleBadge
                              role={m.hostRole}
                              name={
                                m.hostName || m.curatorName || m.mentorName || ""
                              }
                              compact
                            />
                          </td>
                        )}
                        <td>
                          {formatDateTime(
                            m.scheduledStartAt,
                            locale,
                            viewerTimezone,
                          )}
                        </td>
                        <td>
                          {m.durationMinutes} {tr("min", "мин")}
                        </td>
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
        </>
      )}

      {/* Authoritative Slot-Backed Booking & Reschedule Modal */}
      {showBookModal && (
        <BookMeetingModal
          key={
            editingMeeting?.id ||
            presetSlotKey(bookPresetSlot, bookPresetDate, bookPresetHostRole)
          }
          open={showBookModal}
          role={effectiveRole}
          editingMeeting={editingMeeting}
          presetDate={bookPresetDate}
          presetHostRole={bookPresetHostRole}
          presetSlot={bookPresetSlot}
          viewerTimezone={viewerTimezone}
          onChangeTimezone={setCustomTimezone}
          availabilityInfo={availabilityInfo}
          curators={curators}
          mentors={mentors}
          students={students}
          onClose={() => setShowBookModal(false)}
          onSaved={(_mtg, wasEdit) => {
            setShowBookModal(false);
            setNotice(
              wasEdit
                ? tr("Meeting updated.", "Встреча обновлена.")
                : tr(
                    "Meeting confirmed and booked!",
                    "Встреча подтверждена и забронирована!",
                  ),
            );
            reload();
          }}
        />
      )}

      {/* Minimal Add / Edit Time Slot Modal (Date, Start Time, End Time) */}
      {showAddSlotModal && (
        <AddTimeSlotModal
          key={editingSlot?.id || "new-slot"}
          open={showAddSlotModal}
          editingSlot={editingSlot}
          hostRole={isMentor ? "MENTOR" : "CURATOR"}
          timezone={viewerTimezone}
          onClose={() => {
            setShowAddSlotModal(false);
            setEditingSlot(null);
          }}
          onSaved={(_slot, wasEdit) => {
            setShowAddSlotModal(false);
            setEditingSlot(null);
            setNotice(
              wasEdit
                ? tr("Time slot updated.", "Слот обновлён.")
                : tr("Time slot saved and published.", "Слот сохранён и опубликован."),
            );
            reload();
          }}
          onBookedConflict={(info) => {
            setShowAddSlotModal(false);
            setEditingSlot(null);
            setError(info.message);
          }}
        />
      )}

      <MeetingDetailsModal
        key={detailMeeting?.id || "closed"}
        meeting={detailMeeting}
        initialTab={detailInitialTab}
        userTz={viewerTimezone}
        isStudent={isStudent}
        isMentor={isMentor}
        isAdmin={isAdmin}
        busy={busy}
        onClose={() => {
          setDetailMeeting(null);
          setDetailInitialTab("info");
        }}
        onEdit={openEditMeetingModal}
        onCancel={(mtg) => {
          setCancelError("");
          setCancelTarget(mtg);
        }}
        onMarkCompleted={handleMarkCompleted}
        onMeetingUpdated={(updatedMtg) => {
          setDetailMeeting(updatedMtg);
          reload();
        }}
      />

      {cancelTarget && (
        <CancelMeetingModal
          key={cancelTarget.id}
          meeting={cancelTarget}
          role={effectiveRole}
          userTz={viewerTimezone}
          busy={busy}
          error={cancelError}
          onKeep={() => {
            setCancelTarget(null);
            setCancelError("");
          }}
          onConfirm={handleConfirmCancel}
        />
      )}
    </div>
  );
}
