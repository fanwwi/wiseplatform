"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Archive,
  Calendar,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  History,
  List,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Video,
} from "lucide-react";

import styles from "../../app/admin/Admin.module.css";
import { ConfirmDialog, Modal, StatusBadge } from "../../app/admin/components/AdminUI";
import WiseSelect from "../common/WiseSelect";
import CreatorRoleBadge from "../common/CreatorRoleBadge";
import GoogleCalendarConnectCard from "../meetings/GoogleCalendarConnectCard";
import { useLanguage } from "../../i18n/LanguageContext";
import { deadlinesApi } from "../../lib/services/deadlinesApi";
import { meetingsApi } from "../../lib/services/meetingsApi";
import { studentsApi } from "../../lib/services/studentsApi";
import { curatorsApi } from "../../lib/services/curatorsApi";
import { mentorsApi } from "../../lib/services/mentorsApi";

/**
 * Shared live Deadlines Workspace for Admin, Curator, and Student portals.
 * - ADMIN: sees all students, full CRUD & mandatory-reason reschedule
 * - CURATOR: sees assigned students; can create/edit/reschedule PRIMARY only
 * - STUDENT: strictly read-only personal deadlines + calendar view
 */
export default function DeadlinesWorkspace({ role = "ADMIN" }) {
  const { tr } = useLanguage();
  const isStudent = role === "STUDENT";
  const isMentor = role === "MENTOR";
  const isCurator = role === "CURATOR";

  const [viewMode, setViewMode] = useState("list"); // "list" | "calendar" | "history"
  const [items, setItems] = useState([]);
  const [calendarMeetings, setCalendarMeetings] = useState([]);
  const [summary, setSummary] = useState({ total: 0, completed: 0, overdue: 0, upcoming: 0 });
  const [meta, setMeta] = useState({ page: 1, limit: 50, total: 0, totalPages: 1 });
  const [page, setPage] = useState(1);

  const [filterStatus, setFilterStatus] = useState("all"); // all | upcoming | today | overdue | completed
  const [ownerFilter, setOwnerFilter] = useState(
    isMentor ? "MENTOR" : isCurator ? "CURATOR" : "ALL",
  );
  const [calendarEventFilter, setCalendarEventFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [modalError, setModalError] = useState("");
  const [busy, setBusy] = useState(false);

  // Calendar month cursor
  const [monthCursor, setMonthCursor] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });

  // Eligible students for staff deadline creation
  const [students, setStudents] = useState([]);
  const [primaryStudentIds, setPrimaryStudentIds] = useState(new Set());

  // Modals
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({
    studentId: "",
    title: "",
    category: "Application",
    dueAt: "",
    isUrgent: false,
    notes: "",
  });

  const [rescheduleTarget, setRescheduleTarget] = useState(null);
  const [newDueAt, setNewDueAt] = useState("");
  const [reason, setReason] = useState("");
  const [historyTarget, setHistoryTarget] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const [reloadTick, setReloadTick] = useState(0);
  const load = useCallback(() => {
    setLoading(true);
    setReloadTick((t) => t + 1);
  }, []);

  useEffect(() => {
    let active = true;
    const requests = [
      deadlinesApi.list({
        page,
        limit: viewMode === "calendar" ? 100 : 25,
        search: search || undefined,
        ownerRole: ownerFilter !== "ALL" ? ownerFilter : undefined,
        completed: filterStatus === "completed" ? true : undefined,
        overdueOnly: filterStatus === "overdue" ? true : undefined,
        upcomingOnly: filterStatus === "upcoming" ? true : undefined,
        todayOnly: filterStatus === "today" ? true : undefined,
      }),
    ];
    if (viewMode === "calendar") {
      requests.push(
        meetingsApi.list({ limit: 100 }).catch(() => ({ data: [] })),
      );
    }
    Promise.all(requests)
      .then(([res, mtgRes]) => {
        if (!active) return;
        setItems(res.data || []);
        setMeta(res.meta);
        setSummary(res.summary || { total: res.meta.total, completed: 0, overdue: 0, upcoming: 0 });
        if (mtgRes) {
          setCalendarMeetings(mtgRes.data || []);
        }
        setError("");
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : tr("Failed to load deadlines.", "Не удалось загрузить дедлайны."));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [page, viewMode, search, filterStatus, ownerFilter, reloadTick, tr]);

  useEffect(() => {
    if (isStudent) return;
    let active = true;
    async function loadStudents() {
      try {
        if (role === "ADMIN") {
          const res = await studentsApi.list({ limit: 100, status: "ACTIVE" });
          if (active) setStudents(res.data || []);
        } else if (role === "MENTOR") {
          const res = await mentorsApi.getMyStudents({ limit: 100 });
          if (!active) return;
          const assigned = (res.data || []).filter((r) => r.student);
          setStudents(assigned.map((r) => r.student));
          setPrimaryStudentIds(new Set(assigned.map((r) => r.student.id)));
        } else {
          const res = await curatorsApi.getMyStudents({ limit: 100 });
          if (!active) return;
          const primaries = (res.data || []).filter((r) => r.assignmentRole === "PRIMARY" && r.student);
          setStudents(primaries.map((r) => r.student));
          setPrimaryStudentIds(new Set(primaries.map((r) => r.student.id)));
        }
      } catch {
        // ignore
      }
    }
    void loadStudents();
    return () => {
      active = false;
    };
  }, [isStudent, role]);

  const canMutateRow = (dl) => {
    if (role === "ADMIN") return true;
    if (role === "CURATOR") {
      return primaryStudentIds.has(dl.studentId) && dl.ownerRole !== "MENTOR";
    }
    if (role === "MENTOR") {
      return primaryStudentIds.has(dl.studentId) && dl.ownerRole !== "CURATOR";
    }
    return false;
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!form.studentId) {
      setModalError(tr("Please select a student.", "Выберите студента."));
      return;
    }
    if (!form.title.trim() || !form.dueAt) return;
    setBusy(true);
    setModalError("");
    try {
      await deadlinesApi.create(form);
      setShowAdd(false);
      setForm({ studentId: "", title: "", category: "Application", dueAt: "", isUrgent: false, notes: "" });
      await load();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : tr("Failed to create deadline.", "Не удалось создать дедлайн."));
    } finally {
      setBusy(false);
    }
  };

  const handleToggleComplete = async (dl) => {
    setBusy(true);
    try {
      await deadlinesApi.update(dl.id, { isCompleted: !dl.isCompleted });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleReschedule = async (e) => {
    e.preventDefault();
    if (!rescheduleTarget || !newDueAt || !reason.trim()) return;
    setBusy(true);
    setModalError("");
    try {
      await deadlinesApi.reschedule(rescheduleTarget.id, { newDueAt, reason });
      setRescheduleTarget(null);
      setReason("");
      await load();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : tr("Failed to reschedule deadline.", "Не удалось перенести дедлайн."));
    } finally {
      setBusy(false);
    }
  };

  const handleArchive = async (dl) => {
    setBusy(true);
    try {
      await deadlinesApi.archive(dl.id);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await deadlinesApi.deletePermanent(deleteTarget.id);
      setDeleteTarget(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed.");
      setDeleteTarget(null);
    } finally {
      setBusy(false);
    }
  };

  // All reschedule history entries across visible deadlines
  const allHistoryEntries = useMemo(() => {
    const entries = [];
    for (const dl of items) {
      for (const h of dl.history || []) {
        entries.push({
          ...h,
          deadlineTitle: dl.title,
          studentName: dl.studentName,
          category: dl.category,
        });
      }
    }
    return entries.sort(
      (a, b) => new Date(b.changedAt || 0) - new Date(a.changedAt || 0),
    );
  }, [items]);

  // Calendar grid days combining Deadlines + Meetings with independent Curator/Mentor source tags
  const calendarDays = useMemo(() => {
    const year = monthCursor.getFullYear();
    const month = monthCursor.getMonth();
    const firstDayOfWeek = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const filteredDeadlines = items.filter((dl) => {
      if (calendarEventFilter === "CURATOR_MEETINGS" || calendarEventFilter === "MENTOR_MEETINGS") {
        return false;
      }
      if (calendarEventFilter === "CURATOR_DEADLINES") return dl.ownerRole === "CURATOR";
      if (calendarEventFilter === "MENTOR_DEADLINES") return dl.ownerRole === "MENTOR";
      return true;
    });

    const filteredMeetings = calendarMeetings.filter((m) => {
      if (m.rawStatus === "CANCELLED") return false;
      if (calendarEventFilter === "CURATOR_DEADLINES" || calendarEventFilter === "MENTOR_DEADLINES") {
        return false;
      }
      if (calendarEventFilter === "CURATOR_MEETINGS") return m.hostRole === "CURATOR";
      if (calendarEventFilter === "MENTOR_MEETINGS") return m.hostRole === "MENTOR";
      return true;
    });

    const cells = [];
    for (let i = 0; i < firstDayOfWeek; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${year}-${String(month + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      cells.push({
        day: d,
        iso,
        deadlines: filteredDeadlines.filter((item) => item.date === iso),
        meetings: filteredMeetings.filter(
          (m) => (m.localDateKey || m.date) === iso,
        ),
      });
    }
    return cells;
  }, [monthCursor, items, calendarMeetings, calendarEventFilter]);

  const monthTitle = monthCursor.toLocaleDateString(undefined, {
    month: "long",
    year: "numeric",
  });

  return (
    <div>
      <section className={styles.pageHeader}>
        <div>
          <div className={styles.eyebrow}>
            <span className={styles.eyebrowDot} />
            {tr("DEADLINES & TIMELINE", "ДЕДЛАЙНЫ И КАЛЕНДАРЬ")}
          </div>
          <h1>{tr("Deadlines", "Дедлайны")}</h1>
          <p>
            {isStudent
              ? tr(
                  "Track all your upcoming admission, assignment, and goal deadlines. Only your curator, mentor, or admin can reschedule dates.",
                  "Отслеживайте все сроки по поступлению, заданиям и целям. Переносить сроки могут только куратор, ментор или администратор.",
                )
              : tr(
                  "Monitor upcoming and overdue deadlines with mandatory reschedule reasons and full immutable audit history.",
                  "Контролируйте предстоящие и просроченные дедлайны с обязательным указанием причины переноса.",
                )}
          </p>
        </div>

        <div className={styles.headerActions}>
          <div style={{ display: "inline-flex", border: "1px solid var(--wise-border)", borderRadius: 10, overflow: "hidden" }}>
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
              <List size={14} />
              {tr("List", "Список")}
            </button>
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
              <Calendar size={14} />
              {tr("Calendar", "Календарь")}
            </button>
            <button
              type="button"
              onClick={() => setViewMode("history")}
              style={{
                padding: "8px 12px",
                border: 0,
                cursor: "pointer",
                background: viewMode === "history" ? "var(--wise-accent)" : "var(--wise-surface)",
                color: viewMode === "history" ? "#ffffff" : "var(--wise-text-secondary)",
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                fontSize: 13,
                fontWeight: 600,
              }}
            >
              <History size={14} />
              {tr("History", "История")} ({allHistoryEntries.length})
            </button>
          </div>
          <button type="button" className={styles.secondaryButton} onClick={load} disabled={loading}>
            <RefreshCw size={14} /> {tr("Refresh", "Обновить")}
          </button>
          {!isStudent && students.length > 0 && (
            <button
              type="button"
              className={styles.primaryButton}
              onClick={() => {
                setForm({
                  studentId: students[0]?.id || "",
                  title: "",
                  category: "Application",
                  dueAt: "",
                  isUrgent: false,
                  notes: "",
                });
                setShowAdd(true);
              }}
            >
              <Plus size={15} /> {tr("Add Deadline", "Добавить дедлайн")}
            </button>
          )}
        </div>
      </section>

      <section className={styles.statsGrid4}>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.primary}`}>
            <CalendarClock size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Total Deadlines", "Всего дедлайнов")}</span>
            <strong>{summary.total}</strong>
          </div>
        </div>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.warning}`}>
            <Calendar size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Upcoming", "Предстоящие")}</span>
            <strong>{summary.upcoming}</strong>
          </div>
        </div>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.danger}`}>
            <AlertTriangle size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Overdue", "Просроченные")}</span>
            <strong>{summary.overdue}</strong>
          </div>
        </div>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.success}`}>
            <CheckCircle2 size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Completed", "Выполненные")}</span>
            <strong>{summary.completed}</strong>
          </div>
        </div>
      </section>

      <div style={{ marginBottom: 14 }}>
        <GoogleCalendarConnectCard />
      </div>

      <section className={styles.panelFlush}>
        <div className={styles.toolbar}>
          <div className={styles.filterGroup}>
            {[
              { id: "all", label: `${tr("All", "Все")} (${summary.total ?? 0})` },
              { id: "upcoming", label: `${tr("Upcoming", "Предстоящие")} (${summary.upcoming ?? 0})` },
              { id: "today", label: `${tr("Today", "Сегодня")} (${summary.today ?? 0})` },
              { id: "overdue", label: `${tr("Overdue", "Просроченные")} (${summary.overdue ?? 0})` },
              { id: "completed", label: `${tr("Completed", "Выполненные")} (${summary.completed ?? 0})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                className={`${styles.filterPill} ${
                  filterStatus === tab.id ? styles.filterPillActive : ""
                }`}
                onClick={() => {
                  setFilterStatus(tab.id);
                  setPage(1);
                }}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <div className={styles.filterGroup}>
              {[
                { id: "ALL", en: "All Sources", ru: "Все авторы" },
                { id: "CURATOR", en: "Curator", ru: "Куратор" },
                { id: "MENTOR", en: "Mentor", ru: "Ментор" },
              ].map((src) => (
                <button
                  key={src.id}
                  type="button"
                  className={`${styles.filterPill} ${
                    ownerFilter === src.id ? styles.filterPillActive : ""
                  }`}
                  onClick={() => {
                    setOwnerFilter(src.id);
                    setPage(1);
                  }}
                >
                  {tr(src.en, src.ru)}
                </button>
              ))}
            </div>
            <div className={styles.searchInputWrap}>
              <Search size={14} />
              <input
                type="text"
                placeholder={tr("Search deadlines...", "Поиск дедлайнов...")}
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
              />
            </div>
          </div>
        </div>

        {error && (
          <div style={{ margin: 16, padding: "10px 14px", borderRadius: 10, background: "var(--wise-danger-bg)", border: "1px solid var(--wise-danger-border)", color: "var(--wise-danger-text)", fontSize: 13 }}>
            {error}
          </div>
        )}

        {viewMode === "history" ? (
          <div style={{ padding: 20 }}>
            {allHistoryEntries.length === 0 ? (
              <div className={styles.emptyState}>
                <History size={30} />
                <h3>{tr("No deadline changes recorded yet", "История переносов дедлайнов пока пуста")}</h3>
                <p>
                  {tr(
                    "Whenever a deadline is rescheduled with a reason, the full audit entry will appear here.",
                    "Каждый перенос срока с причиной автоматически фиксируется в этом журнале.",
                  )}
                </p>
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {allHistoryEntries.map((entry) => (
                  <div
                    key={entry.id}
                    style={{
                      padding: 14,
                      borderRadius: 12,
                      border: "1px solid var(--wise-border)",
                      background: "var(--wise-surface-alt)",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "flex-start",
                      gap: 12,
                      flexWrap: "wrap",
                    }}
                  >
                    <div>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <strong style={{ fontSize: 14, color: "var(--wise-navy)" }}>{entry.deadlineTitle}</strong>
                        {entry.studentName && (
                          <span className={`${styles.badge} ${styles.badgeBlue}`}>{entry.studentName}</span>
                        )}
                        <span className={`${styles.badge} ${styles.badgeWarning}`}>
                          {entry.previousDate} → {entry.newDate}
                        </span>
                      </div>
                      <p style={{ margin: "6px 0 0", fontSize: 13, color: "var(--wise-text-secondary)" }}>
                        <strong>{tr("Reason", "Причина")}:</strong> {entry.reason}
                      </p>
                    </div>
                    <div style={{ fontSize: 12, color: "var(--wise-muted)", textAlign: "right" }}>
                      <div>{entry.changedByName}</div>
                      <div>{entry.changedAt ? new Date(entry.changedAt).toLocaleString() : ""}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : viewMode === "calendar" ? (
          <div style={{ padding: 18 }}>
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: 6,
                marginBottom: 14,
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <div className={styles.filterGroup}>
                {(isMentor
                  ? [
                      { id: "ALL", en: "All Mentor Events", ru: "Все события ментора" },
                      { id: "MENTOR_MEETINGS", en: "Mentor Meetings", ru: "Встречи ментора" },
                      { id: "MENTOR_DEADLINES", en: "Mentor Deadlines", ru: "Дедлайны ментора" },
                    ]
                  : isCurator
                    ? [
                        { id: "ALL", en: "All Curator Events", ru: "Все события куратора" },
                        { id: "CURATOR_MEETINGS", en: "Curator Meetings", ru: "Встречи куратора" },
                        { id: "CURATOR_DEADLINES", en: "Curator Deadlines", ru: "Дедлайны куратора" },
                      ]
                    : [
                        { id: "ALL", en: "All Calendar Events", ru: "Весь календарь" },
                        { id: "CURATOR_MEETINGS", en: "Curator Meetings", ru: "Встречи куратора" },
                        { id: "MENTOR_MEETINGS", en: "Mentor Meetings", ru: "Встречи ментора" },
                        { id: "CURATOR_DEADLINES", en: "Curator Deadlines", ru: "Дедлайны куратора" },
                        { id: "MENTOR_DEADLINES", en: "Mentor Deadlines", ru: "Дедлайны ментора" },
                      ]
                ).map((pill) => (
                  <button
                    key={pill.id}
                    type="button"
                    className={`${styles.filterPill} ${
                      calendarEventFilter === pill.id ? styles.filterPillActive : ""
                    }`}
                    onClick={() => setCalendarEventFilter(pill.id)}
                  >
                    {tr(pill.en, pill.ru)}
                  </button>
                ))}
              </div>
              <div style={{ display: "flex", gap: 10, fontSize: 11, color: "var(--wise-muted)", flexWrap: "wrap" }}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                  <span style={{ width: 8, height: 8, borderRadius: 99, background: "var(--wise-info-text)" }} />
                  {tr("Curator", "Куратор")}
                </span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                  <span style={{ width: 8, height: 8, borderRadius: 99, background: "var(--wise-mentor-text)" }} />
                  {tr("Mentor", "Ментор")}
                </span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                  <span style={{ width: 8, height: 8, borderRadius: 99, background: "var(--wise-danger-text)" }} />
                  {tr("Overdue", "Просрочено")}
                </span>
              </div>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
              <button
                type="button"
                className={styles.smallButton}
                onClick={() =>
                  setMonthCursor(new Date(monthCursor.getFullYear(), monthCursor.getMonth() - 1, 1))
                }
              >
                <ChevronLeft size={14} /> {tr("Prev", "Пред.")}
              </button>
              <strong style={{ fontSize: 16, textTransform: "capitalize" }}>{monthTitle}</strong>
              <button
                type="button"
                className={styles.smallButton}
                onClick={() =>
                  setMonthCursor(new Date(monthCursor.getFullYear(), monthCursor.getMonth() + 1, 1))
                }
              >
                {tr("Next", "След.")} <ChevronRight size={14} />
              </button>
            </div>
            <div style={{ overflowX: "auto", width: "100%" }}>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(7, minmax(74px, 1fr))",
                  gap: 6,
                  minWidth: 540,
                }}
              >
                {[
                  tr("Sun", "Вс"),
                  tr("Mon", "Пн"),
                  tr("Tue", "Вт"),
                  tr("Wed", "Ср"),
                  tr("Thu", "Чт"),
                  tr("Fri", "Пт"),
                  tr("Sat", "Сб"),
                ].map((d) => (
                  <div
                    key={d}
                    style={{ fontSize: 11.5, fontWeight: 700, color: "var(--wise-muted)", textAlign: "center", padding: 4 }}
                  >
                    {d}
                  </div>
                ))}
                {calendarDays.map((cell, idx) =>
                  !cell ? (
                    <div key={`empty-${idx}`} style={{ minHeight: 86, background: "var(--wise-surface-alt)", borderRadius: 8, opacity: 0.55 }} />
                  ) : (
                    <div
                      key={cell.iso}
                      style={{
                        minHeight: 86,
                        padding: 6,
                        borderRadius: 8,
                        border: "1px solid var(--wise-border)",
                        background: "var(--wise-surface)",
                        display: "flex",
                        flexDirection: "column",
                        gap: 4,
                      }}
                    >
                      <span style={{ fontSize: 11.5, fontWeight: 700, color: "var(--wise-text-secondary)" }}>
                        {cell.day}
                      </span>
                      {(cell.meetings || []).slice(0, 2).map((m) => {
                        const isMentorMtg = m.hostRole === "MENTOR";
                        return (
                          <div
                            key={`mtg-${m.id}`}
                            title={`${isMentorMtg ? tr("Mentor Meeting", "Встреча с ментором") : tr("Curator Meeting", "Встреча с куратором")}: ${m.title}${m.hostName ? ` (${m.hostName})` : ""}`}
                            style={{
                              fontSize: 10.5,
                              padding: "2px 5px",
                              borderRadius: 5,
                              fontWeight: 600,
                              display: "flex",
                              alignItems: "center",
                              gap: 3,
                              background: isMentorMtg
                                ? "var(--wise-mentor-bg)"
                                : "var(--wise-teal-bg)",
                              color: isMentorMtg
                                ? "var(--wise-mentor-text)"
                                : "var(--wise-teal-text)",
                              border: `1px solid ${isMentorMtg ? "var(--wise-mentor-border)" : "var(--wise-teal-border)"}`,
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                            }}
                          >
                            <Video size={10} style={{ flexShrink: 0 }} />
                            <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>
                              {isMentorMtg ? "M:" : "C:"} {m.title}
                            </span>
                          </div>
                        );
                      })}
                      {cell.deadlines.slice(0, 3).map((dl) => {
                        const isMentorDl = dl.ownerRole === "MENTOR";
                        return (
                          <div
                            key={dl.id}
                            title={`${isMentorDl ? tr("Mentor Deadline", "Дедлайн ментора") : dl.ownerRole === "CURATOR" ? tr("Curator Deadline", "Дедлайн куратора") : tr("Deadline", "Дедлайн")}: ${dl.title}${dl.ownerName ? ` — ${dl.ownerName}` : ""}${dl.studentName ? ` (${dl.studentName})` : ""}`}
                            style={{
                              fontSize: 10.5,
                              padding: "2px 5px",
                              borderRadius: 5,
                              background: dl.isCompleted
                                ? "var(--wise-success-bg)"
                                : dl.isOverdue
                                  ? "var(--wise-danger-bg)"
                                  : isMentorDl
                                    ? "var(--wise-mentor-bg)"
                                    : "var(--wise-info-bg)",
                              color: dl.isCompleted
                                ? "var(--wise-success-text)"
                                : dl.isOverdue
                                  ? "var(--wise-danger-text)"
                                  : isMentorDl
                                    ? "var(--wise-mentor-text)"
                                    : "var(--wise-info-text)",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                            }}
                          >
                            {isMentorDl ? "M· " : dl.ownerRole === "CURATOR" ? "C· " : ""}
                            {dl.title}
                          </div>
                        );
                      })}
                      {cell.deadlines.length + (cell.meetings?.length || 0) > 5 && (
                        <span style={{ fontSize: 10, color: "var(--wise-muted)" }}>
                          +{cell.deadlines.length + (cell.meetings?.length || 0) - 5} {tr("more", "ещё")}
                        </span>
                      )}
                    </div>
                  ),
                )}
              </div>
            </div>
          </div>
        ) : loading ? (
          <div className={styles.emptyState}>
            <CalendarClock size={28} />
            <h3>{tr("Loading deadlines...", "Загрузка дедлайнов...")}</h3>
          </div>
        ) : items.length === 0 ? (
          <div className={styles.emptyState}>
            <CalendarClock size={28} />
            <h3>{tr("No deadlines match your filter", "Дедлайны не найдены")}</h3>
          </div>
        ) : (
          <>
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>{tr("Deadline", "Дедлайн")}</th>
                    <th>{tr("Assigned By", "Источник")}</th>
                    {!isStudent && <th>{tr("Student", "Студент")}</th>}
                    <th>{tr("Category", "Категория")}</th>
                    <th>{tr("Current Due", "Текущий срок")}</th>
                    <th>{tr("Initial Due", "Исходный срок")}</th>
                    <th>{tr("Status", "Статус")}</th>
                    <th style={{ textAlign: "right" }}>{tr("Actions", "Действия")}</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((dl) => {
                    const mutable = canMutateRow(dl);
                    return (
                      <tr key={dl.id}>
                        <td>
                          <div style={{ fontWeight: 650 }}>{dl.title}</div>
                          {dl.notes && (
                            <div style={{ fontSize: 11.5, color: "var(--wise-muted)" }}>{dl.notes}</div>
                          )}
                        </td>
                        <td>
                          <CreatorRoleBadge
                            role={dl.ownerRole}
                            name={dl.ownerName || dl.createdByName || ""}
                            compact
                          />
                        </td>
                        {!isStudent && (
                          <td>
                            <div style={{ fontWeight: 600 }}>{dl.studentName || "—"}</div>
                            <div style={{ fontSize: 11.5, color: "var(--wise-muted)" }}>{dl.studentEmail}</div>
                          </td>
                        )}
                        <td>{dl.category}</td>
                        <td>
                          <strong>{dl.date}</strong>
                          {dl.rescheduleCount > 0 && (
                            <div style={{ fontSize: 11, color: "var(--wise-warning-text)" }}>
                              {tr(`Rescheduled ${dl.rescheduleCount}x`, `Перенесён ${dl.rescheduleCount}×`)}
                            </div>
                          )}
                        </td>
                        <td style={{ color: "var(--wise-muted)" }}>{dl.initialDate}</td>
                        <td>
                          {dl.isCompleted ? (
                            <StatusBadge value="Completed" />
                          ) : dl.isSubmittedAwaitingReview ? (
                            <StatusBadge
                              value={
                                dl.assignmentStatus === "UNDER_REVIEW"
                                  ? "Under Review"
                                  : dl.assignmentStatus === "REQUIRES_CHECK"
                                    ? "Requires Check"
                                    : "Submitted"
                              }
                            />
                          ) : dl.isOverdue ? (
                            <StatusBadge value="Overdue" />
                          ) : dl.isUrgent ? (
                            <StatusBadge value="Urgent" />
                          ) : (
                            <StatusBadge value="Pending" />
                          )}
                        </td>
                        <td style={{ textAlign: "right" }}>
                          <div style={{ display: "inline-flex", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
                            {mutable && (
                              <>
                                <button
                                  type="button"
                                  className={styles.smallButton}
                                  disabled={busy}
                                  onClick={() => handleToggleComplete(dl)}
                                  title={dl.isCompleted ? tr("Reopen", "Вернуть в работу") : tr("Mark completed", "Завершено")}
                                >
                                  <CheckCircle2 size={13} />
                                </button>
                                <button
                                  type="button"
                                  className={styles.smallButton}
                                  disabled={busy}
                                  onClick={() => {
                                    setRescheduleTarget(dl);
                                    setNewDueAt(dl.date || "");
                                    setReason("");
                                  }}
                                >
                                  <CalendarClock size={13} />
                                  {tr("Reschedule", "Перенести")}
                                </button>
                                <button
                                  type="button"
                                  className={styles.iconActionBtn}
                                  disabled={busy}
                                  onClick={() => handleArchive(dl)}
                                  title={tr("Archive", "В архив")}
                                >
                                  <Archive size={13} />
                                </button>
                                <button
                                  type="button"
                                  className={`${styles.iconActionBtn} ${styles.iconActionDanger}`}
                                  disabled={busy}
                                  onClick={() => setDeleteTarget(dl)}
                                  title={tr("Delete permanently", "Удалить")}
                                >
                                  <Trash2 size={13} />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {meta.totalPages > 1 && (
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  padding: "12px 18px",
                  borderTop: "1px solid var(--wise-border)",
                  fontSize: 13,
                  color: "var(--wise-muted)",
                }}
              >
                <span>
                  {tr(`Page ${meta.page} of ${meta.totalPages}`, `Страница ${meta.page} из ${meta.totalPages}`)}
                </span>
                <div style={{ display: "flex", gap: 6 }}>
                  <button
                    type="button"
                    className={styles.smallButton}
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    <ChevronLeft size={14} />
                  </button>
                  <button
                    type="button"
                    className={styles.smallButton}
                    disabled={page >= meta.totalPages}
                    onClick={() => setPage((p) => Math.min(meta.totalPages, p + 1))}
                  >
                    <ChevronRight size={14} />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </section>

      {showAdd && (
        <Modal
          title={tr("Create Deadline", "Новый дедлайн")}
          onClose={() => {
            setModalError("");
            setShowAdd(false);
          }}
          maxWidth={500}
        >
          <form onSubmit={handleCreate} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {modalError && (
              <div role="alert" style={{ padding: "8px 12px", borderRadius: 8, background: "var(--wise-danger-bg)", border: "1px solid var(--wise-danger-border)", color: "var(--wise-danger-text)", fontSize: 13 }}>
                {modalError}
              </div>
            )}
            <div className={styles.formGroup}>
              <label>{tr("Student *", "Студент *")}</label>
              <WiseSelect
                value={form.studentId}
                onChange={(val) => setForm((f) => ({ ...f, studentId: val }))}
                placeholder={tr("Select student", "Выберите студента")}
                options={students.map((s) => ({
                  value: s.id,
                  label: s.name,
                  sublabel: s.email,
                }))}
              />
            </div>
            <div className={styles.formGroup}>
              <label>{tr("Title *", "Название *")}</label>
              <input
                type="text"
                required
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              />
            </div>
            <div className={styles.formGrid}>
              <div className={styles.formGroup}>
                <label>{tr("Category", "Категория")}</label>
                <input
                  type="text"
                  value={form.category}
                  onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                />
              </div>
              <div className={styles.formGroup}>
                <label>{tr("Due Date *", "Срок *")}</label>
                <input
                  type="date"
                  required
                  value={form.dueAt}
                  onChange={(e) => setForm((f) => ({ ...f, dueAt: e.target.value }))}
                />
              </div>
            </div>
            <div className={styles.formGroup}>
              <label>{tr("Notes", "Заметки")}</label>
              <textarea
                rows={2}
                value={form.notes}
                onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
              />
            </div>
            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
              <input
                type="checkbox"
                checked={form.isUrgent}
                onChange={(e) => setForm((f) => ({ ...f, isUrgent: e.target.checked }))}
              />
              {tr("Mark as urgent", "Отметить как срочный")}
            </label>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" className={styles.secondaryButton} onClick={() => setShowAdd(false)}>
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={styles.primaryButton} disabled={busy}>
                {busy ? tr("Creating...", "Создание...") : tr("Create Deadline", "Создать")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {rescheduleTarget && (
        <Modal
          title={`${tr("Reschedule Deadline", "Перенос дедлайна")}: ${rescheduleTarget.title}`}
          onClose={() => {
            setModalError("");
            setRescheduleTarget(null);
          }}
          maxWidth={480}
        >
          <form onSubmit={handleReschedule} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {modalError && (
              <div role="alert" style={{ padding: "8px 12px", borderRadius: 8, background: "var(--wise-danger-bg)", border: "1px solid var(--wise-danger-border)", color: "var(--wise-danger-text)", fontSize: 13 }}>
                {modalError}
              </div>
            )}
            <div style={{ fontSize: 12.5, color: "var(--wise-text-secondary)" }}>
              {tr("Current due", "Текущий")}: <strong>{rescheduleTarget.date}</strong> ·{" "}
              {tr("Initial", "Исходный")}: <strong>{rescheduleTarget.initialDate}</strong>
            </div>
            <div className={styles.formGroup}>
              <label>{tr("New Due Date *", "Новая дата *")}</label>
              <input
                type="date"
                required
                value={newDueAt}
                onChange={(e) => setNewDueAt(e.target.value)}
              />
            </div>
            <div className={styles.formGroup}>
              <label>{tr("Mandatory Reason *", "Обязательная причина *")}</label>
              <textarea
                rows={3}
                required
                minLength={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" className={styles.secondaryButton} onClick={() => setRescheduleTarget(null)}>
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={styles.primaryButton} disabled={busy || !reason.trim()}>
                {busy ? tr("Updating...", "Сохранение...") : tr("Confirm Reschedule", "Подтвердить")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {historyTarget && (
        <Modal
          title={`${tr("Reschedule History", "История переносов")}: ${historyTarget.title}`}
          onClose={() => setHistoryTarget(null)}
          maxWidth={520}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {(historyTarget.history || []).map((h) => (
              <div
                key={h.id}
                style={{
                  padding: 10,
                  borderRadius: 10,
                  background: "var(--wise-surface-alt)",
                  border: "1px solid var(--wise-border)",
                  fontSize: 13,
                }}
              >
                <strong>{h.previousDate} → {h.newDate}</strong>
                <div style={{ marginTop: 4 }}>{h.reason}</div>
                <div style={{ marginTop: 4, fontSize: 11.5, color: "var(--wise-muted)" }}>
                  {h.changedByName} · {h.changedAt ? new Date(h.changedAt).toLocaleString() : ""}
                </div>
              </div>
            ))}
          </div>
        </Modal>
      )}
      {deleteTarget && (
        <ConfirmDialog
          title={tr("Delete Deadline Permanently?", "Удалить дедлайн навсегда?")}
          message={tr(
            `Permanently deleting "${deleteTarget.title}" will remove it and its history. You can also archive it instead.`,
            `Удаление дедлайна «${deleteTarget.title}» нельзя отменить. Если нужно сохранить в истории, используйте архив.`,
          )}
          confirmLabel={tr("Delete Permanently", "Удалить навсегда")}
          danger
          onCancel={() => setDeleteTarget(null)}
          onConfirm={handleConfirmDelete}
        />
      )}
    </div>
  );
}
