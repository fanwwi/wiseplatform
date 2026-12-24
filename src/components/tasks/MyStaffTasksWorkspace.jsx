"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Calendar,
  CalendarClock,
  CheckCircle2,
  CheckSquare,
  Clock,
  ExternalLink,
  Inbox,
  ListTodo,
  Lock,
  MessageSquare,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Square,
  StickyNote,
  Trash2,
  User,
  X,
} from "lucide-react";

import adminStyles from "../../app/admin/Admin.module.css";
import { Modal, StatusBadge } from "../../app/admin/components/AdminUI";
import WiseSelect from "../common/WiseSelect";
import { useAuth } from "../../app/providers/AuthProvider";
import { useLanguage } from "../../i18n/LanguageContext";
import {
  dateTimeLocalToIso,
  formatDateTimeCompact,
  formatDeadlineDateTime,
  getEffectiveTimezone,
  isoToDateTimeLocal,
} from "../../lib/deadlineUtils";
import { meetingsApi } from "../../lib/services/meetingsApi";
import { requestsApi } from "../../lib/services/requestsApi";
import styles from "./MyStaffTasksWorkspace.module.css";

/**
 * Personal Staff Operational Tasks Workspace ("My Tasks") for Curator, Mentor, and Admin dashboards.
 * Strictly personal to the authenticated staff member (never aggregates other employees' tasks and
 * never creates or duplicates student homework assignments).
 *
 * Unifies:
 * 1. Student Requests explicitly assigned to this staff member (live synchronized with Student Requests)
 * 2. Personal follow-up tasks created after meetings
 * 3. Standalone personal operational tasks created directly here
 */
export default function MyStaffTasksWorkspace({
  role = "CURATOR", // "CURATOR" | "MENTOR" | "ADMIN"
  students = [],
  reloadTick = 0,
  onMutated,
}) {
  const { user } = useAuth();
  const { locale, lang, tr, translateStatus } = useLanguage();
  const viewerTimezone = useMemo(
    () => getEffectiveTimezone(user?.timezone),
    [user?.timezone],
  );

  const basePath =
    role === "CURATOR"
      ? "/curator"
      : role === "MENTOR"
        ? "/mentor"
        : "/admin";

  const [items, setItems] = useState([]);
  const [summary, setSummary] = useState({
    total: 0,
    bySource: { STUDENT_REQUEST: 0, MEETING_FOLLOW_UP: 0, PERSONAL: 0 },
    byStatus: { PENDING: 0, IN_PROGRESS: 0, COMPLETED: 0, OVERDUE: 0 },
    upcoming: 0,
  });

  const [sourceTab, setSourceTab] = useState("ALL"); // ALL | STUDENT_REQUEST | MEETING_FOLLOW_UP | PERSONAL
  const [statusFilter, setStatusFilter] = useState("ALL"); // ALL | PENDING | IN_PROGRESS | COMPLETED | OVERDUE
  const [sortBy, setSortBy] = useState("deadline"); // deadline | priority | createdAt
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState(null);
  const [localTick, setLocalTick] = useState(0);

  // Create / Edit personal task modal
  const [taskModal, setTaskModal] = useState(null); // null | { editingId?: string }
  const [taskForm, setTaskForm] = useState({
    title: "",
    description: "",
    notes: "",
    dueAtLocal: "",
    priority: "MEDIUM",
    status: "PENDING",
    studentId: "",
  });
  const [modalError, setModalError] = useState("");

  // Quick Student Request Review modal (keeps Student Requests & My Tasks synchronized)
  const [reviewRequestTarget, setReviewRequestTarget] = useState(null);
  const [reviewFeedback, setReviewFeedback] = useState("");

  useEffect(() => {
    if (!feedback) return;
    const t = setTimeout(() => setFeedback(null), 5000);
    return () => clearTimeout(t);
  }, [feedback]);

  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === debouncedSearch) return;
    const t = setTimeout(() => setDebouncedSearch(trimmed), 250);
    return () => clearTimeout(t);
  }, [searchInput, debouncedSearch]);

  const refresh = useCallback(() => {
    setLocalTick((n) => n + 1);
  }, []);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    async function load() {
      setLoading(true);
      try {
        const res = await meetingsApi.getPersonalTasksWorkspace(
          {
            source: sourceTab,
            status: statusFilter,
            search: debouncedSearch || undefined,
            sortBy,
          },
          { signal: controller.signal },
        );
        if (!active || controller.signal.aborted) return;
        setItems(res.items || []);
        if (res.summary) setSummary(res.summary);
        setError("");
      } catch (err) {
        if (!active || controller.signal.aborted) return;
        setError(
          err instanceof Error
            ? err.message
            : tr("Failed to load your personal tasks.", "Не удалось загрузить ваши личные задачи."),
        );
      } finally {
        if (active && !controller.signal.aborted) setLoading(false);
      }
    }

    void load();
    return () => {
      active = false;
      controller.abort();
    };
  }, [sourceTab, statusFilter, debouncedSearch, sortBy, reloadTick, localTick, tr]);

  const openCreateModal = () => {
    setModalError("");
    setTaskForm({
      title: "",
      description: "",
      notes: "",
      dueAtLocal: "",
      priority: "MEDIUM",
      status: "PENDING",
      studentId: "",
    });
    setTaskModal({ editingId: null });
  };

  const openEditModal = (item) => {
    if (!item.canEdit || !item.taskId) return;
    setModalError("");
    setTaskForm({
      title: item.title || "",
      description: item.description || "",
      notes: item.notes || "",
      dueAtLocal: isoToDateTimeLocal(item.deadlineAt, viewerTimezone),
      priority: item.priority || "MEDIUM",
      status: item.status || "PENDING",
      studentId: item.studentId || "",
    });
    setTaskModal({ editingId: item.taskId });
  };

  const handleSaveTask = async (e) => {
    e.preventDefault();
    if (!taskForm.title.trim() || busy) return;
    setBusy(true);
    setModalError("");
    try {
      const dueAtIso = taskForm.dueAtLocal
        ? dateTimeLocalToIso(taskForm.dueAtLocal, viewerTimezone)
        : null;

      if (taskModal?.editingId) {
        await meetingsApi.updateStaffTask(taskModal.editingId, {
          title: taskForm.title.trim(),
          description: taskForm.description,
          notes: taskForm.notes,
          dueAt: dueAtIso,
          priority: taskForm.priority,
          status: taskForm.status,
          studentId: taskForm.studentId || null,
        });
        setFeedback({
          type: "success",
          text: tr("Personal task updated.", "Личная задача обновлена."),
        });
      } else {
        await meetingsApi.createStaffTask({
          title: taskForm.title.trim(),
          description: taskForm.description.trim() || undefined,
          notes: taskForm.notes.trim() || undefined,
          dueAt: dueAtIso || undefined,
          priority: taskForm.priority,
          status: taskForm.status,
          studentId: taskForm.studentId || undefined,
        });
        setFeedback({
          type: "success",
          text: tr("Personal task added to My Tasks.", "Личная задача добавлена в «Мои задачи»."),
        });
      }
      setTaskModal(null);
      refresh();
      onMutated?.();
    } catch (err) {
      setModalError(
        err instanceof Error
          ? err.message
          : tr("Could not save task.", "Не удалось сохранить задачу."),
      );
    } finally {
      setBusy(false);
    }
  };

  const handleStatusChange = async (item, nextStatus) => {
    if (!item.taskId || !item.canToggleStatus || busy) return;
    setBusy(true);
    setError("");
    try {
      await meetingsApi.updateStaffTask(item.taskId, { status: nextStatus });
      refresh();
      onMutated?.();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : tr("Failed to update task status.", "Не удалось обновить статус задачи."),
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteTask = async (item) => {
    if (!item.taskId || !item.canDelete || busy) return;
    setBusy(true);
    setError("");
    try {
      await meetingsApi.deleteStaffTask(item.taskId);
      setFeedback({
        type: "success",
        text: tr("Personal task removed.", "Личная задача удалена."),
      });
      refresh();
      onMutated?.();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : tr("Failed to delete task.", "Не удалось удалить задачу."),
      );
    } finally {
      setBusy(false);
    }
  };

  const handleReviewStudentRequest = async (decision) => {
    if (!reviewRequestTarget?.requestId || busy) return;
    setBusy(true);
    setModalError("");
    try {
      await requestsApi.review(reviewRequestTarget.requestId, {
        decision,
        feedback: reviewFeedback,
      });
      setReviewRequestTarget(null);
      setReviewFeedback("");
      setFeedback({
        type: "success",
        text:
          decision === "APPROVED"
            ? tr("Student request approved and marked completed in My Tasks.", "Запрос студента одобрен и отмечен выполненным.")
            : tr("Revision requested on student request.", "По запросу студента отправлен комментарий на доработку."),
      });
      refresh();
      onMutated?.();
    } catch (err) {
      setModalError(
        err instanceof Error
          ? err.message
          : tr("Failed to review student request.", "Не удалось обработать запрос студента."),
      );
    } finally {
      setBusy(false);
    }
  };

  const studentOptions = useMemo(
    () => [
      { value: "", label: tr("No associated student", "Без привязки к студенту") },
      ...students
        .filter((s) => s && s.id)
        .map((s) => ({
          value: s.id,
          label: s.name || s.fullName || s.email || s.id,
        })),
    ],
    [students, tr],
  );

  const renderSourceBadge = (item) => {
    if (item.sourceType === "STUDENT_REQUEST") {
      return (
        <span className={styles.sourcePillRequest}>
          <Inbox size={11} /> {tr("Student Request", "Запрос студента")}
        </span>
      );
    }
    if (item.sourceType === "MEETING_FOLLOW_UP") {
      return (
        <span className={styles.sourcePillMeeting}>
          <Calendar size={11} /> {tr("Meeting Follow-up", "После встречи")}
        </span>
      );
    }
    return (
      <span className={styles.sourcePillPersonal}>
        <StickyNote size={11} /> {tr("Personal Task", "Личная задача")}
      </span>
    );
  };

  const renderStatusBadge = (item) => {
    if (item.status === "COMPLETED") {
      return (
        <span className={styles.statusCompleted}>
          {item.sourceType === "STUDENT_REQUEST"
            ? tr("Completed (Approved)", "Выполнено (Одобрено)")
            : tr("Completed", "Выполнено")}
        </span>
      );
    }
    if (item.status === "IN_PROGRESS") {
      return (
        <span className={styles.statusInProgress}>
          {item.sourceType === "STUDENT_REQUEST" && item.rawStatus === "RESUBMITTED"
            ? tr("In Progress (Resubmitted)", "В работе (Повторно отправлен)")
            : item.sourceType === "STUDENT_REQUEST" && item.rawStatus === "REVISION_REQUIRED"
              ? tr("In Progress (Revision Sent)", "В работе (На доработке)")
              : tr("In Progress", "В работе")}
        </span>
      );
    }
    return (
      <span className={styles.statusPending}>
        {item.sourceType === "STUDENT_REQUEST"
          ? tr("Pending Review", "Ожидает рассмотрения")
          : tr("Pending", "Ожидает")}
      </span>
    );
  };

  return (
    <section className={styles.section} aria-label={tr("My Tasks", "Мои задачи")}>
      <div className={styles.header}>
        <div className={styles.titleGroup}>
          <div className={styles.titleRow}>
            <ListTodo size={19} color="var(--wise-accent)" />
            <h2 className={styles.title}>{tr("My Tasks", "Мои задачи")}</h2>
            <span className={styles.privateBadge}>
              <Lock size={10} /> {tr("Personal Workspace", "Личное пространство")}
            </span>
          </div>
          <p className={styles.subtitle}>
            {tr(
              "Your personal operational queue: Student Requests assigned to you, private post-meeting follow-ups, and personal tasks. Not visible as student homework.",
              "Ваша личная очередь задач: запросы студентов, личные задачи после встреч и собственные рабочие задачи. Не отображаются как домашние задания студентов.",
            )}
          </p>
        </div>

        <div className={styles.headerActions}>
          <button
            type="button"
            className={adminStyles.smallButton}
            onClick={refresh}
            disabled={loading}
          >
            <RefreshCw size={13} /> {tr("Refresh", "Обновить")}
          </button>
          <button
            type="button"
            className={adminStyles.primaryButton}
            onClick={openCreateModal}
          >
            <Plus size={14} /> {tr("Add Personal Task", "Новая личная задача")}
          </button>
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          style={{
            padding: "10px 14px",
            borderRadius: 10,
            fontSize: 13,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            background:
              feedback.type === "error"
                ? "var(--wise-danger-bg)"
                : "var(--wise-success-bg)",
            color:
              feedback.type === "error"
                ? "var(--wise-danger-text)"
                : "var(--wise-success-text)",
            border:
              feedback.type === "error"
                ? "1px solid var(--wise-danger-border)"
                : "1px solid var(--wise-success-border)",
          }}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            style={{ background: "none", border: 0, cursor: "pointer", color: "inherit" }}
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Source Tabs */}
      <div className={styles.tabsRow} role="tablist" aria-label={tr("Task sources", "Источники задач")}>
        {[
          {
            id: "ALL",
            label: tr("All My Tasks", "Все мои задачи"),
            count: summary.total ?? 0,
            icon: ListTodo,
          },
          {
            id: "STUDENT_REQUEST",
            label: tr("Student Requests", "Запросы студентов"),
            count: summary.bySource?.STUDENT_REQUEST ?? 0,
            icon: Inbox,
          },
          {
            id: "MEETING_FOLLOW_UP",
            label: tr("Meeting Follow-ups", "После встреч"),
            count: summary.bySource?.MEETING_FOLLOW_UP ?? 0,
            icon: Calendar,
          },
          {
            id: "PERSONAL",
            label: tr("Personal Tasks", "Личные задачи"),
            count: summary.bySource?.PERSONAL ?? 0,
            icon: StickyNote,
          },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = sourceTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              className={`${styles.tabBtn} ${active ? styles.tabBtnActive : ""}`}
              onClick={() => setSourceTab(tab.id)}
            >
              <Icon size={14} />
              <span>{tab.label}</span>
              <span className={styles.tabCount}>{tab.count}</span>
            </button>
          );
        })}
      </div>

      {/* Status Filters + Search + Sort */}
      <div className={styles.controlsRow}>
        <div className={styles.statusPills}>
          {[
            { id: "ALL", label: tr("All", "Все"), count: summary.total ?? 0 },
            { id: "PENDING", label: tr("Pending", "Ожидают"), count: summary.byStatus?.PENDING ?? 0 },
            { id: "IN_PROGRESS", label: tr("In Progress", "В работе"), count: summary.byStatus?.IN_PROGRESS ?? 0 },
            { id: "COMPLETED", label: tr("Completed", "Выполнено"), count: summary.byStatus?.COMPLETED ?? 0 },
            { id: "OVERDUE", label: tr("Overdue", "Просрочено"), count: summary.byStatus?.OVERDUE ?? 0, danger: true },
          ].map((pill) => (
            <button
              key={pill.id}
              type="button"
              className={`${adminStyles.filterPill} ${
                statusFilter === pill.id ? adminStyles.filterPillActive : ""
              }`}
              style={
                pill.danger && statusFilter === pill.id
                  ? {
                      background: "var(--wise-danger-bg)",
                      color: "var(--wise-danger-text)",
                      borderColor: "var(--wise-danger-border)",
                    }
                  : undefined
              }
              onClick={() => setStatusFilter(pill.id)}
            >
              {pill.label} ({pill.count})
            </button>
          ))}
        </div>

        <div className={styles.searchAndSort}>
          <WiseSelect
            ariaLabel={tr("Sort tasks", "Сортировка задач")}
            value={sortBy}
            onChange={setSortBy}
            options={[
              { value: "deadline", label: tr("Nearest Deadline", "Ближайший дедлайн") },
              { value: "priority", label: tr("Highest Priority", "По приоритету") },
              { value: "createdAt", label: tr("Newest Created", "Сначала новые") },
            ]}
            style={{ minWidth: 155 }}
          />
          <div className={adminStyles.searchInputWrap} style={{ maxWidth: 240 }}>
            <Search size={14} />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={tr("Search my tasks...", "Поиск по моим задачам...")}
            />
          </div>
        </div>
      </div>

      {/* Task List */}
      {error ? (
        <div className={adminStyles.emptyState}>
          <h3>{tr("Could not load My Tasks", "Не удалось загрузить задачи")}</h3>
          <p>{error}</p>
          <button type="button" className={adminStyles.secondaryButton} onClick={refresh}>
            {tr("Retry", "Повторить")}
          </button>
        </div>
      ) : loading && items.length === 0 ? (
        <div className={adminStyles.emptyState}>
          <ListTodo size={24} />
          <p>{tr("Loading your personal tasks...", "Загрузка ваших личных задач...")}</p>
        </div>
      ) : items.length === 0 ? (
        <div className={adminStyles.emptyState}>
          <CheckCircle2 size={28} />
          <h3>
            {summary.total === 0
              ? tr("Your personal task queue is empty", "Ваша очередь личных задач пуста")
              : tr("No tasks match your current filters", "Нет задач по выбранным фильтрам")}
          </h3>
          <p>
            {summary.total === 0
              ? tr(
                  "Student Requests assigned to you, personal follow-up tasks from meetings, and standalone personal tasks you create will appear here.",
                  "Здесь будут появляться назначенные вам запросы студентов, ваши личные задачи после встреч и созданные вами рабочие задачи.",
                )
              : tr(
                  "Try switching tabs, clearing the search box, or choosing All statuses.",
                  "Попробуйте переключить вкладку, очистить поиск или выбрать «Все».",
                )}
          </p>
          {summary.total === 0 && (
            <button
              type="button"
              className={adminStyles.primaryButton}
              onClick={openCreateModal}
            >
              <Plus size={14} /> {tr("Create Your First Personal Task", "Создать личную задачу")}
            </button>
          )}
        </div>
      ) : (
        <div className={styles.taskList}>
          {items.map((item) => {
            const sourceClass =
              item.sourceType === "STUDENT_REQUEST"
                ? styles.cardSourceRequest
                : item.sourceType === "MEETING_FOLLOW_UP"
                  ? styles.cardSourceMeeting
                  : styles.cardSourcePersonal;
            const categoryName =
              lang === "ru"
                ? item.requestCategoryNameRu || item.requestCategoryName
                : item.requestCategoryName;

            return (
              <article
                key={item.id}
                className={`${styles.taskCard} ${sourceClass} ${
                  item.isOverdue ? styles.cardOverdue : ""
                } ${item.isCompleted ? styles.cardCompleted : ""}`}
              >
                <div className={styles.cardTop}>
                  <div className={styles.cardTitleWrap}>
                    {item.canToggleStatus ? (
                      <button
                        type="button"
                        className={`${styles.checkBtn} ${
                          item.isCompleted ? styles.checkBtnDone : ""
                        }`}
                        disabled={busy}
                        onClick={() =>
                          void handleStatusChange(
                            item,
                            item.isCompleted ? "PENDING" : "COMPLETED",
                          )
                        }
                        title={
                          item.isCompleted
                            ? tr("Reopen task", "Вернуть в работу")
                            : tr("Mark as completed", "Отметить выполненной")
                        }
                      >
                        {item.isCompleted ? (
                          <CheckSquare size={18} />
                        ) : (
                          <Square size={18} />
                        )}
                      </button>
                    ) : (
                      <span
                        style={{
                          paddingTop: 2,
                          color: item.isCompleted
                            ? "var(--wise-success-text)"
                            : "var(--wise-info-text)",
                        }}
                      >
                        <Inbox size={17} />
                      </span>
                    )}

                    <div>
                      <h3
                        className={`${styles.taskTitle} ${
                          item.isCompleted ? styles.taskTitleDone : ""
                        }`}
                      >
                        {item.title}
                      </h3>
                      <div className={styles.badgesRow} style={{ marginTop: 5 }}>
                        {renderSourceBadge(item)}
                        {renderStatusBadge(item)}
                        <StatusBadge value={translateStatus(item.priority)} />
                        {categoryName && (
                          <span
                            className={`${adminStyles.badge} ${adminStyles.badgeGray}`}
                            style={
                              item.requestCategoryColor
                                ? {
                                    borderColor: item.requestCategoryColor,
                                    color: item.requestCategoryColor,
                                  }
                                : undefined
                            }
                          >
                            {categoryName}
                          </span>
                        )}
                        {item.requestType && item.sourceType === "STUDENT_REQUEST" && (
                          <span className={`${adminStyles.badge} ${adminStyles.badgeGray}`}>
                            {item.requestType.replace(/_/g, " ")}
                          </span>
                        )}
                        {item.isOverdue && (
                          <span className={styles.overduePill}>
                            <AlertTriangle size={11} /> {tr("Overdue", "Просрочено")}
                          </span>
                        )}
                        {item.isUpcoming && (
                          <span className={styles.upcomingPill}>
                            <Clock size={11} /> {tr("Due Soon", "Скоро срок")}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {item.description && (
                  <p className={styles.description}>{item.description}</p>
                )}

                {item.notes && item.notes !== item.description && (
                  <p className={styles.notesLine}>
                    <strong>
                      {item.sourceType === "STUDENT_REQUEST"
                        ? tr("Review feedback:", "Комментарий:")
                        : tr("Notes:", "Заметки:")}
                    </strong>{" "}
                    {item.notes}
                  </p>
                )}

                <div className={styles.metaFooter}>
                  <div className={styles.metaItems}>
                    {item.studentId && item.studentName && (
                      <span className={styles.metaChip}>
                        <User size={12} />
                        <Link
                          href={`${basePath}/students/${item.studentId}`}
                          className={styles.link}
                        >
                          {item.studentName}
                        </Link>
                      </span>
                    )}

                    {item.meetingId && (
                      <span className={styles.metaChip}>
                        <Calendar size={12} />
                        <Link
                          href={`${basePath}/meetings`}
                          className={styles.link}
                        >
                          {item.meetingTitle || tr("Linked Meeting", "Связанная встреча")}
                        </Link>
                      </span>
                    )}

                    <span
                      className={styles.metaChip}
                      style={{
                        color: item.isOverdue
                          ? "var(--wise-danger-text)"
                          : item.isUpcoming
                            ? "var(--wise-warning-text)"
                            : undefined,
                        fontWeight: item.isOverdue || item.isUpcoming ? 700 : 500,
                      }}
                    >
                      <CalendarClock size={12} />
                      {item.deadlineAt
                        ? formatDeadlineDateTime(item.deadlineAt, {
                            locale,
                            timeZone: viewerTimezone,
                          })
                        : tr("No deadline", "Без срока")}
                    </span>

                    <span className={styles.metaChip}>
                      {tr("Created:", "Создано:")}{" "}
                      {formatDateTimeCompact(item.createdAt, {
                        locale,
                        timeZone: viewerTimezone,
                      })}
                    </span>
                  </div>

                  <div className={styles.actionsRow}>
                    {item.sourceType === "STUDENT_REQUEST" ? (
                      <>
                        {item.requestHref && (
                          <Link
                            href={item.requestHref}
                            className={adminStyles.smallButton}
                          >
                            {tr("Open Request", "Открыть запрос")}{" "}
                            <ExternalLink size={11} />
                          </Link>
                        )}
                        {item.canReviewRequest && (
                          <button
                            type="button"
                            className={adminStyles.smallButton}
                            onClick={() => {
                              setModalError("");
                              setReviewFeedback("");
                              setReviewRequestTarget(item);
                            }}
                          >
                            <MessageSquare size={12} /> {tr("Review", "Рассмотреть")}
                          </button>
                        )}
                      </>
                    ) : (
                      <>
                        <select
                          aria-label={tr("Change task status", "Изменить статус задачи")}
                          className={styles.statusSelect}
                          value={item.status}
                          disabled={busy}
                          onChange={(e) =>
                            void handleStatusChange(item, e.target.value)
                          }
                        >
                          <option value="PENDING">{tr("Pending", "Ожидает")}</option>
                          <option value="IN_PROGRESS">{tr("In Progress", "В работе")}</option>
                          <option value="COMPLETED">{tr("Completed", "Выполнено")}</option>
                        </select>

                        {item.isCompleted && (
                          <button
                            type="button"
                            className={adminStyles.smallButton}
                            disabled={busy}
                            onClick={() => void handleStatusChange(item, "PENDING")}
                            title={tr("Reopen task", "Вернуть в работу")}
                          >
                            <RotateCcw size={12} /> {tr("Reopen", "Открыть снова")}
                          </button>
                        )}

                        {item.canEdit && (
                          <button
                            type="button"
                            className={adminStyles.iconActionBtn}
                            disabled={busy}
                            title={tr("Edit task", "Редактировать задачу")}
                            onClick={() => openEditModal(item)}
                          >
                            <Pencil size={13} />
                          </button>
                        )}

                        {item.canDelete && (
                          <button
                            type="button"
                            className={`${adminStyles.iconActionBtn} ${adminStyles.iconActionDanger}`}
                            disabled={busy}
                            title={tr("Delete task", "Удалить задачу")}
                            onClick={() => void handleDeleteTask(item)}
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* MODAL: Create / Edit Personal Task */}
      {taskModal && (
        <Modal
          title={
            taskModal.editingId
              ? tr("Edit Personal Task", "Редактировать личную задачу")
              : tr("Create Personal Task", "Создать личную задачу")
          }
          subtitle={tr(
            "Private to your personal workspace — never visible to students and never sent as homework.",
            "Доступно только в вашем личном пространстве — не видно студентам и не создаёт домашнее задание.",
          )}
          onClose={() => setTaskModal(null)}
          maxWidth={560}
        >
          <form className={adminStyles.formStack} onSubmit={handleSaveTask}>
            {modalError && (
              <div style={{ color: "var(--wise-danger-text)", fontSize: 13 }}>
                {modalError}
              </div>
            )}

            <div className={adminStyles.formField}>
              <label>{tr("Task Title *", "Название задачи *")}</label>
              <input
                required
                value={taskForm.title}
                onChange={(e) =>
                  setTaskForm((p) => ({ ...p, title: e.target.value }))
                }
                placeholder={tr(
                  "e.g. Review student's university list / Research scholarship options",
                  "Напр.: Проверить список вузов / Подобрать стипендии для студента",
                )}
              />
            </div>

            <div className={adminStyles.formField}>
              <label>{tr("Description", "Описание")}</label>
              <textarea
                rows={3}
                value={taskForm.description}
                onChange={(e) =>
                  setTaskForm((p) => ({ ...p, description: e.target.value }))
                }
                placeholder={tr(
                  "What do you need to prepare, review, or follow up on?",
                  "Что нужно подготовить, проверить или уточнить?",
                )}
              />
            </div>

            <div className={adminStyles.formGrid}>
              <div className={adminStyles.formField}>
                <label>{tr("Deadline (Date & Time, optional)", "Дедлайн (дата и время)")}</label>
                <input
                  type="datetime-local"
                  value={taskForm.dueAtLocal}
                  onChange={(e) =>
                    setTaskForm((p) => ({ ...p, dueAtLocal: e.target.value }))
                  }
                />
                <div className={styles.tzHint}>
                  {tr("Timezone:", "Часовой пояс:")} {viewerTimezone}
                </div>
              </div>

              <div className={adminStyles.formField}>
                <label>{tr("Priority", "Приоритет")}</label>
                <WiseSelect
                  value={taskForm.priority}
                  onChange={(val) =>
                    setTaskForm((p) => ({ ...p, priority: val }))
                  }
                  options={[
                    { value: "LOW", label: tr("Low", "Низкий") },
                    { value: "MEDIUM", label: tr("Medium", "Средний") },
                    { value: "HIGH", label: tr("High", "Высокий") },
                  ]}
                />
              </div>

              <div className={adminStyles.formField}>
                <label>{tr("Status", "Статус")}</label>
                <WiseSelect
                  value={taskForm.status}
                  onChange={(val) =>
                    setTaskForm((p) => ({ ...p, status: val }))
                  }
                  options={[
                    { value: "PENDING", label: tr("Pending", "Ожидает") },
                    { value: "IN_PROGRESS", label: tr("In Progress", "В работе") },
                    { value: "COMPLETED", label: tr("Completed", "Выполнено") },
                  ]}
                />
              </div>
            </div>

            {students.length > 0 && (
              <div className={adminStyles.formField}>
                <label>{tr("Associated Student (optional)", "Связанный студент (необязательно)")}</label>
                <WiseSelect
                  value={taskForm.studentId}
                  onChange={(val) =>
                    setTaskForm((p) => ({ ...p, studentId: val }))
                  }
                  options={studentOptions}
                />
              </div>
            )}

            <div className={adminStyles.formField}>
              <label>{tr("Personal Notes (optional)", "Личные заметки (необязательно)")}</label>
              <textarea
                rows={2}
                value={taskForm.notes}
                onChange={(e) =>
                  setTaskForm((p) => ({ ...p, notes: e.target.value }))
                }
                placeholder={tr(
                  "Private notes, links, or reminders for yourself...",
                  "Личные заметки, ссылки или напоминания...",
                )}
              />
            </div>

            <div className={adminStyles.modalActions}>
              <button
                type="button"
                className={adminStyles.secondaryButton}
                onClick={() => setTaskModal(null)}
              >
                {tr("Cancel", "Отмена")}
              </button>
              <button
                type="submit"
                className={adminStyles.primaryButton}
                disabled={busy}
              >
                <Save size={14} />{" "}
                {busy
                  ? tr("Saving...", "Сохранение...")
                  : taskModal.editingId
                    ? tr("Save Changes", "Сохранить")
                    : tr("Create Task", "Создать задачу")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* MODAL: Quick Review Student Request (synchronized with Student Requests) */}
      {reviewRequestTarget && (
        <Modal
          title={tr("Review Student Request", "Рассмотреть запрос студента")}
          subtitle={`${reviewRequestTarget.studentName || "Student"} · ${reviewRequestTarget.title}`}
          onClose={() => setReviewRequestTarget(null)}
          maxWidth={540}
        >
          <div className={adminStyles.formStack}>
            {modalError && (
              <div style={{ color: "var(--wise-danger-text)", fontSize: 13 }}>
                {modalError}
              </div>
            )}
            {reviewRequestTarget.description && (
              <div
                style={{
                  padding: "10px 12px",
                  borderRadius: 10,
                  background: "var(--wise-surface-alt)",
                  border: "1px solid var(--wise-border)",
                  fontSize: 13,
                  whiteSpace: "pre-wrap",
                }}
              >
                {reviewRequestTarget.description}
              </div>
            )}
            {reviewRequestTarget.requestHref && (
              <Link
                href={reviewRequestTarget.requestHref}
                className={styles.link}
                style={{ fontSize: 12.5 }}
              >
                {tr("Open full Student Request record", "Открыть полную страницу запроса")}{" "}
                <ExternalLink size={12} />
              </Link>
            )}
            <div className={adminStyles.formField}>
              <label>{tr("Feedback for Student (optional for approval, recommended for revision)", "Комментарий для студента")}</label>
              <textarea
                rows={3}
                value={reviewFeedback}
                onChange={(e) => setReviewFeedback(e.target.value)}
                placeholder={tr(
                  "Write your response or revision notes...",
                  "Напишите ответ или комментарии на доработку...",
                )}
              />
            </div>
            <div className={adminStyles.modalActions}>
              <button
                type="button"
                className={adminStyles.secondaryButton}
                disabled={busy}
                onClick={() => setReviewRequestTarget(null)}
              >
                {tr("Cancel", "Отмена")}
              </button>
              <button
                type="button"
                className={adminStyles.secondaryButton}
                disabled={busy}
                onClick={() => void handleReviewStudentRequest("REVISION_REQUIRED")}
              >
                {tr("Request Revision", "На доработку")}
              </button>
              <button
                type="button"
                className={adminStyles.primaryButton}
                disabled={busy}
                onClick={() => void handleReviewStudentRequest("APPROVED")}
              >
                <CheckCircle2 size={14} /> {tr("Approve Request", "Одобрить запрос")}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </section>
  );
}
