"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Clock,
  History,
  Lock,
  MessageSquare,
  Pencil,
  RefreshCw,
  Search,
  Send,
  Compass,
  UserCheck,
  X,
} from "lucide-react";

import styles from "../../admin/Admin.module.css";
import { Modal, StatusBadge } from "../../admin/components/AdminUI";
import WiseSelect from "../../../components/common/WiseSelect";
import CreatorRoleBadge from "../../../components/common/CreatorRoleBadge";
import AssignmentReviewModal from "../../../components/assignments/AssignmentReviewModal";
import AssignmentHistoryModal from "../../../components/assignments/AssignmentHistoryModal";
import AssignmentTemplateGrid from "../../../components/assignments/AssignmentTemplateGrid";
import { useAuth } from "../../providers/AuthProvider";
import { useLanguage } from "../../../i18n/LanguageContext";
import { ASSIGNMENT_STATUS_OPTIONS, PRIORITY_OPTIONS } from "../../../lib/apiMappers";
import {
  dateTimeLocalToIso,
  formatDeadlineDateTime,
  getDeadlineUrgency,
  getEffectiveTimezone,
  isoToDateTimeLocal,
} from "../../../lib/deadlineUtils";
import { assignmentsApi } from "../../../lib/services/assignmentsApi";
import { mentorsApi } from "../../../lib/services/mentorsApi";
import AssignmentDistributionWizard from "../../../components/assignments/AssignmentDistributionWizard";

const PAGE_SIZE = 20;

export default function MentorAssignmentsPage() {
  const { user } = useAuth();
  const { locale, tr, translateStatus } = useLanguage();
  const viewerTimezone = useMemo(
    () => getEffectiveTimezone(user?.timezone),
    [user?.timezone],
  );

  const [activeTab, setActiveTab] = useState("tasks");
  const [assignedRows, setAssignedRows] = useState([]);
  const [categories, setCategories] = useState([]);

  const [tasks, setTasks] = useState([]);
  const [meta, setMeta] = useState({
    page: 1,
    limit: PAGE_SIZE,
    total: 0,
    totalPages: 1,
  });
  const [summary, setSummary] = useState({
    total: 0,
    assigned: 0,
    inProgress: 0,
    pendingReview: 0,
    approved: 0,
    notAccepted: 0,
    overdue: 0,
    byRole: null,
  });
  const [page, setPage] = useState(1);
  const [ownerRoleFilter, setOwnerRoleFilter] = useState("MENTOR"); // default to Mentor's own assignments, with All & Curator visibility tabs
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [studentFilter, setStudentFilter] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState(null);
  const [reloadTick, setReloadTick] = useState(0);

  // Task bank templates
  const [templates, setTemplates] = useState([]);
  const [templatesMeta, setTemplatesMeta] = useState({
    page: 1,
    limit: PAGE_SIZE,
    total: 0,
    totalPages: 1,
  });
  const [templatesPage, setTemplatesPage] = useState(1);
  const [templatesSearch, setTemplatesSearch] = useState("");

  // Modals
  const [reviewTarget, setReviewTarget] = useState(null);
  const [reviewFeedback, setReviewFeedback] = useState("");
  const [commentBody, setCommentBody] = useState("");
  const [modalError, setModalError] = useState("");
  const [busy, setBusy] = useState(false);
  const [historyModal, setHistoryModal] = useState(null);
  const [showDistributeWizard, setShowDistributeWizard] = useState(false);
  const [wizardTemplate, setWizardTemplate] = useState(null);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 260);
    return () => clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    if (!feedback) return;
    const t = setTimeout(() => setFeedback(null), 5500);
    return () => clearTimeout(t);
  }, [feedback]);

  const reload = useCallback(() => {
    setLoading(true);
    setReloadTick((n) => n + 1);
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      mentorsApi.getMyStudents({ page: 1, limit: 100 }),
      assignmentsApi.listCategories().catch(() => []),
    ])
      .then(([stuRes, catRes]) => {
        if (!active) return;
        setAssignedRows((stuRes.data || []).filter((r) => r.student));
        setCategories(catRes || []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [reloadTick]);

  useEffect(() => {
    let active = true;
    assignmentsApi
      .list({
        page,
        limit: PAGE_SIZE,
        ownerRole: ownerRoleFilter === "ALL" ? undefined : ownerRoleFilter,
        status:
          statusFilter === "ALL" || statusFilter === "OVERDUE"
            ? undefined
            : statusFilter,
        overdueOnly: statusFilter === "OVERDUE" ? true : undefined,
        studentId: studentFilter || undefined,
        search: debouncedSearch || undefined,
      })
      .then((res) => {
        if (!active) return;
        setTasks(res.data || []);
        setMeta(res.meta || { page: 1, limit: PAGE_SIZE, total: 0, totalPages: 1 });
        if (res.summary) setSummary(res.summary);
        setError("");
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : tr("Failed to load assignments.", "Не удалось загрузить задания."),
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [page, ownerRoleFilter, statusFilter, studentFilter, debouncedSearch, reloadTick, tr]);

  useEffect(() => {
    if (activeTab !== "templates") return;
    let active = true;
    assignmentsApi
      .listTemplates({
        page: templatesPage,
        limit: PAGE_SIZE,
        search: templatesSearch.trim() || undefined,
      })
      .then((res) => {
        if (!active) return;
        setTemplates(res.data || []);
        setTemplatesMeta(res.meta || { page: 1, limit: PAGE_SIZE, total: 0, totalPages: 1 });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [activeTab, templatesPage, templatesSearch, reloadTick]);

  const assignedStudents = useMemo(
    () => assignedRows.map((r) => r.student).filter(Boolean),
    [assignedRows],
  );

  async function openReviewModal(item) {
    setModalError("");
    setReviewFeedback("");
    setCommentBody("");
    setReviewTarget(item);
    try {
      const detail = await assignmentsApi.getById(item.id);
      setReviewTarget(detail);
    } catch {
      // keep snapshot
    }
  }

  const canManageTask = useCallback((task) => {
    if (!task) return false;
    if (typeof task.canManage === "boolean") return task.canManage;
    const ownerRole = String(task.creatorRole || task.ownerRole || "").toUpperCase();
    return ownerRole === "MENTOR";
  }, []);

  const [editTarget, setEditTarget] = useState(null);
  const [editForm, setEditForm] = useState({
    title: "",
    description: "",
    personalInstruction: "",
    priority: "MEDIUM",
    status: "ASSIGNED",
    currentDeadlineAt: "",
    rescheduleReason: "",
    allowResubmission: true,
  });

  function openEditModal(item) {
    setModalError("");
    setEditForm({
      title: item.title || "",
      description: item.description || "",
      personalInstruction: item.personalInstruction || "",
      priority: item.rawPriority || "MEDIUM",
      status: item.rawStatus || "ASSIGNED",
      currentDeadlineAt: isoToDateTimeLocal(
        item.currentDeadlineAt || item.deadline,
        viewerTimezone,
      ),
      rescheduleReason: "",
      allowResubmission: item.allowResubmission !== false,
    });
    setEditTarget(item);
  }

  async function handleEditSubmit(e) {
    e.preventDefault();
    if (!editTarget || !editForm.title.trim()) return;
    setBusy(true);
    setModalError("");
    try {
      const updated = await assignmentsApi.update(editTarget.id, {
        ...editForm,
        currentDeadlineAt: editForm.currentDeadlineAt
          ? dateTimeLocalToIso(editForm.currentDeadlineAt, viewerTimezone)
          : undefined,
      });
      if (updated?.id) {
        setTasks((prev) =>
          prev.map((t) => (t.id === updated.id ? { ...t, ...updated } : t)),
        );
      }
      setEditTarget(null);
      setFeedback(tr("Assignment updated.", "Задание обновлено."));
      reload();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : tr("Update failed.", "Ошибка обновления."));
    } finally {
      setBusy(false);
    }
  }

  async function handleReviewDecision(decision, extra = {}) {
    if (
      !reviewTarget ||
      !canManageTask(reviewTarget) ||
      reviewTarget.rawStatus === "APPROVED" ||
      reviewTarget.status === "APPROVED"
    ) {
      return;
    }
    setBusy(true);
    setModalError("");
    try {
      await assignmentsApi.createReview(reviewTarget.id, {
        decision,
        feedback: reviewFeedback,
        rejectionReason: extra.rejectionReason,
        overrideReason: extra.overrideReason,
        submissionId: reviewTarget.latestSubmission?.id,
      });
      setReviewTarget(null);
      setReviewFeedback("");
      setFeedback(
        decision === "APPROVED"
          ? tr("Submission accepted.", "Работа принята.")
          : decision === "NOT_ACCEPTED"
            ? tr("Assignment marked Not Accepted.", "Задание отмечено как «Не принято».")
            : decision === "REVISION_REQUIRED"
              ? tr("Revision requested.", "Отправлено на доработку.")
              : tr("Marked under review.", "Статус: на проверке."),
      );
      reload();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : tr("Failed to save review.", "Не удалось сохранить проверку."));
      reload();
      assignmentsApi.getById(reviewTarget.id).then(setReviewTarget).catch(() => {});
    } finally {
      setBusy(false);
    }
  }

  async function handlePostComment(e) {
    e.preventDefault();
    if (!reviewTarget || !canManageTask(reviewTarget) || !commentBody.trim()) return;
    setBusy(true);
    setModalError("");
    try {
      await assignmentsApi.addComment(reviewTarget.id, {
        body: commentBody,
        reviewId: reviewTarget.latestReview?.id,
      });
      setCommentBody("");
      const detail = await assignmentsApi.getById(reviewTarget.id);
      setReviewTarget(detail);
      reload();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : tr("Failed to add comment.", "Не удалось добавить комментарий."));
    } finally {
      setBusy(false);
    }
  }

  async function openHistory(item) {
    setHistoryModal({ item, data: null, loading: true });
    try {
      const data = await assignmentsApi.getHistory(item.id);
      setHistoryModal({ item, data, loading: false });
    } catch {
      setHistoryModal({ item, data: null, loading: false });
    }
  }

  async function handleDuplicateTemplate(tpl) {
    try {
      await assignmentsApi.duplicateTemplate(tpl.id);
      setFeedback(
        tr(
          `Duplicated "${tpl.title}" so you can reuse it.`,
          `Шаблон «${tpl.title}» скопирован для повторного использования.`,
        ),
      );
      reload();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : tr("Failed to duplicate template.", "Не удалось скопировать шаблон."),
      );
    }
  }

  return (
    <div>
      <section className={styles.pageHeader}>
        <div>
          <div className={styles.eyebrow}>
            <span className={styles.eyebrowDot} />
            {tr("MENTOR ASSIGNMENTS", "ЗАДАНИЯ И ПРОВЕРКИ МЕНТОРА")}
          </div>
          <h1>{tr("Assignments & Reviews", "Задания и проверки")}</h1>
          <p>
            {tr(
              "Distribute tasks, review submissions, and track progress for your assigned students.",
              "Назначайте задания, проверяйте работы и отслеживайте прогресс ваших студентов.",
            )}
          </p>
        </div>

        <div className={styles.headerActions}>
          <button type="button" className={styles.secondaryButton} onClick={reload}>
            <RefreshCw size={15} />
            {tr("Refresh", "Обновить")}
          </button>
          <button
            type="button"
            className={styles.primaryButton}
            disabled={assignedStudents.length === 0}
            onClick={() => {
              setWizardTemplate(null);
              setShowDistributeWizard(true);
            }}
          >
            <Send size={15} />
            {tr("Assign Task", "Назначить задание")}
          </button>
        </div>
      </section>

      {feedback && (
        <div
          role="status"
          style={{
            marginBottom: 16,
            padding: "12px 16px",
            borderRadius: 12,
            background: "var(--wise-success-bg)",
            border: "1px solid var(--wise-success-border)",
            color: "var(--wise-success-text)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            fontSize: 13.5,
          }}
        >
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback(null)} style={{ background: "none", border: 0, cursor: "pointer", color: "inherit" }}>
            <X size={14} />
          </button>
        </div>
      )}

      <section className={styles.statsGrid4}>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.primary}`}>
            <ClipboardList size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Total Tasks", "Всего заданий")}</span>
            <strong>{summary.total}</strong>
          </div>
        </div>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.warning}`}>
            <Clock size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Pending Review", "На проверке")}</span>
            <strong>{summary.pendingReview}</strong>
          </div>
        </div>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.success}`}>
            <CheckCircle2 size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Approved", "Одобрено")}</span>
            <strong>{summary.approved}</strong>
          </div>
        </div>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.danger}`}>
            <AlertTriangle size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Overdue", "Просрочено")}</span>
            <strong>{summary.overdue}</strong>
          </div>
        </div>
      </section>

      <div className={styles.tabsBar} style={{ marginBottom: 16 }}>
        <button
          type="button"
          className={`${styles.tabBtn} ${activeTab === "tasks" ? styles.tabBtnActive : ""}`}
          onClick={() => setActiveTab("tasks")}
        >
          <ClipboardList size={15} />
          {tr("Student Assignments", "Задания студентов")}
        </button>
        <button
          type="button"
          className={`${styles.tabBtn} ${activeTab === "templates" ? styles.tabBtnActive : ""}`}
          onClick={() => setActiveTab("templates")}
        >
          <BookOpen size={15} />
          {tr("Task Bank", "Банк заданий")}
        </button>
      </div>

      {activeTab === "tasks" ? (
        <section className={styles.panelFlush}>
          <div className={styles.toolbar}>
            <div style={{ width: "100%", display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
              <button
                type="button"
                className={`${styles.filterPill} ${ownerRoleFilter === "MENTOR" ? styles.filterPillActive : ""}`}
                onClick={() => {
                  setOwnerRoleFilter("MENTOR");
                  setPage(1);
                }}
              >
                <Compass size={13} />
                {tr("Mentor Assignments", "Задания ментора")} ({summary.byRole?.MENTOR?.total ?? 0})
              </button>
              <button
                type="button"
                className={`${styles.filterPill} ${ownerRoleFilter === "ALL" ? styles.filterPillActive : ""}`}
                onClick={() => {
                  setOwnerRoleFilter("ALL");
                  setPage(1);
                }}
              >
                <ClipboardList size={13} />
                {tr("All", "Все")} ({summary.total ?? 0})
              </button>
              <button
                type="button"
                className={`${styles.filterPill} ${ownerRoleFilter === "CURATOR" ? styles.filterPillActive : ""}`}
                onClick={() => {
                  setOwnerRoleFilter("CURATOR");
                  setPage(1);
                }}
              >
                <UserCheck size={13} />
                {tr("Curator Assignments (View Only)", "Задания куратора (просмотр)")} ({summary.byRole?.CURATOR?.total ?? 0})
              </button>
            </div>
            <div className={styles.filterGroup}>
              <WiseSelect
                ariaLabel={tr("Filter by student", "Фильтр по студенту")}
                value={studentFilter}
                onChange={(val) => {
                  setStudentFilter(val);
                  setPage(1);
                }}
                options={[
                  { value: "", label: tr("All assigned students", "Все назначенные студенты") },
                  ...assignedStudents.map((s) => ({ value: s.id, label: s.name })),
                ]}
                style={{ minWidth: 170 }}
              />
              <WiseSelect
                ariaLabel={tr("Filter by status", "Фильтр по статусу")}
                value={statusFilter}
                onChange={(val) => {
                  setStatusFilter(val);
                  setPage(1);
                }}
                options={[
                  { value: "ALL", label: tr("All statuses", "Все статусы") },
                  ...ASSIGNMENT_STATUS_OPTIONS.map((opt) => ({
                    value: opt.value,
                    label: translateStatus(opt.label),
                  })),
                ]}
                style={{ minWidth: 155 }}
              />
            </div>

            <div className={styles.searchInputWrap}>
              <Search size={15} />
              <input
                type="text"
                placeholder={tr("Search assignments...", "Поиск заданий...")}
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
              />
            </div>
          </div>

          {error ? (
            <div className={styles.emptyState}>
              <p>{error}</p>
            </div>
          ) : loading ? (
            <div className={styles.emptyState}>
              <p>{tr("Loading assignments...", "Загрузка заданий...")}</p>
            </div>
          ) : tasks.length === 0 ? (
            <div className={styles.emptyState}>
              <ClipboardList size={28} />
              <h3>{tr("No assignments found", "Задания не найдены")}</h3>
            </div>
          ) : (
            <>
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>{tr("Assignment", "Задание")}</th>
                      <th>{tr("Student", "Студент")}</th>
                      <th>{tr("Attempts", "Попытки")}</th>
                      <th>{tr("Deadline", "Дедлайн")}</th>
                      <th>{tr("Status", "Статус")}</th>
                      <th style={{ textAlign: "right" }}>{tr("Actions", "Действия")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tasks.map((task) => {
                      const canManageThis = canManageTask(task);
                      return (
                        <tr key={task.id}>
                          <td>
                            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                              <strong>{task.title}</strong>
                              <CreatorRoleBadge
                                role={task.creatorRole || task.assignedByRole}
                                name={task.assignedByName || task.creatorName}
                                compact
                              />
                            </div>
                            {(task.description || task.personalInstruction || task.category) && (
                              <div style={{ fontSize: 12, color: "var(--wise-muted)", marginTop: 2, whiteSpace: "pre-wrap" }}>
                                {task.description || task.personalInstruction || task.category}
                              </div>
                            )}
                            {task.description && task.personalInstruction && (
                              <div style={{ fontSize: 11.5, color: "var(--wise-accent-text)", marginTop: 2, whiteSpace: "pre-wrap" }}>
                                {task.personalInstruction}
                              </div>
                            )}
                          </td>
                          <td>
                            <Link
                              href={`/mentor/students/${task.studentId}`}
                              style={{ color: "var(--wise-accent-text)", fontWeight: 600, textDecoration: "none" }}
                            >
                              {task.studentName || "Student"}
                            </Link>
                          </td>
                          <td>
                            <span className={`${styles.badge} ${styles.badgeGray}`}>
                              {task.submissions?.length ?? 0}
                            </span>
                          </td>
                          <td>
                            {(() => {
                              const urgency = getDeadlineUrgency(task);
                              return (
                                <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                                  <span
                                    style={{
                                      fontSize: 12.5,
                                      fontWeight: urgency.isOverdue || urgency.isUpcoming ? 650 : 500,
                                      color: urgency.isOverdue
                                        ? "var(--wise-danger-text)"
                                        : urgency.isUpcoming
                                          ? "var(--wise-warning-text)"
                                          : undefined,
                                    }}
                                  >
                                    {formatDeadlineDateTime(task.currentDeadlineAt || task.deadline, {
                                      locale,
                                      timeZone: viewerTimezone,
                                    })}
                                  </span>
                                  {urgency.isUpcoming && (
                                    <span
                                      className={`${styles.badge}`}
                                      style={{
                                        alignSelf: "flex-start",
                                        fontSize: 10.5,
                                        background: "var(--wise-warning-bg)",
                                        color: "var(--wise-warning-text)",
                                        border: "1px solid var(--wise-warning-border)",
                                      }}
                                    >
                                      {tr("Due Soon", "Скоро срок")}
                                    </span>
                                  )}
                                </div>
                              );
                            })()}
                          </td>
                          <td>
                            <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                              <StatusBadge value={task.status} />
                              {task.isOverdue && task.rawStatus !== "OVERDUE" && (
                                <StatusBadge value="Overdue" />
                              )}
                            </div>
                          </td>
                          <td style={{ textAlign: "right" }}>
                            <div className={styles.rowActions} style={{ justifyContent: "flex-end" }}>
                              <button
                                type="button"
                                className={styles.smallButton}
                                onClick={() => openReviewModal(task)}
                              >
                                {canManageThis ? <MessageSquare size={13} /> : <Lock size={13} />}
                                {canManageThis && task.rawStatus !== "APPROVED"
                                  ? tr("Review", "Проверить")
                                  : tr("View", "Просмотр")}
                              </button>
                              <button
                                type="button"
                                className={styles.iconActionBtn}
                                title={tr("History", "История")}
                                onClick={() => openHistory(task)}
                              >
                                <History size={14} />
                              </button>
                              {canManageThis && task.rawStatus !== "APPROVED" && !task.isArchived && (
                                <button
                                  type="button"
                                  className={styles.iconActionBtn}
                                  title={tr("Edit", "Редактировать")}
                                  onClick={() => openEditModal(task)}
                                >
                                  <Pencil size={13} />
                                </button>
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
                <div className={styles.paginationBar}>
                  <span className={styles.paginationRange}>
                    {tr(`Page ${meta.page} of ${meta.totalPages}`, `Стр. ${meta.page} из ${meta.totalPages}`)}
                  </span>
                  <div className={styles.paginationControls}>
                    <button
                      type="button"
                      className={styles.smallButton}
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      <ChevronLeft size={14} /> {tr("Previous", "Назад")}
                    </button>
                    <button
                      type="button"
                      className={styles.smallButton}
                      disabled={page >= meta.totalPages}
                      onClick={() => setPage((p) => Math.min(meta.totalPages, p + 1))}
                    >
                      {tr("Next", "Далее")} <ChevronRight size={14} />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      ) : (
        <section className={styles.panel}>
          <div className={styles.toolbar} style={{ padding: "0 0 14px" }}>
            <div className={styles.searchInputWrap}>
              <Search size={15} />
              <input
                type="text"
                placeholder={tr("Search task bank templates...", "Поиск шаблонов...")}
                value={templatesSearch}
                onChange={(e) => {
                  setTemplatesSearch(e.target.value);
                  setTemplatesPage(1);
                }}
              />
            </div>
          </div>
          <AssignmentTemplateGrid
            templates={templates}
            mode="mentor"
            currentUser={user}
            canAssign={assignedStudents.length > 0}
            onUseTemplate={(tpl) => {
              setWizardTemplate(tpl);
              setShowDistributeWizard(true);
            }}
            onDuplicate={handleDuplicateTemplate}
            tr={tr}
          />
          {templatesMeta.totalPages > 1 && (
            <div className={styles.paginationBar} style={{ marginTop: 14 }}>
              <span className={styles.paginationRange}>
                {tr(`Page ${templatesMeta.page} of ${templatesMeta.totalPages}`, `Стр. ${templatesMeta.page} из ${templatesMeta.totalPages}`)}
              </span>
              <div className={styles.paginationControls}>
                <button
                  type="button"
                  className={styles.smallButton}
                  disabled={templatesPage <= 1}
                  onClick={() => setTemplatesPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft size={14} />
                </button>
                <button
                  type="button"
                  className={styles.smallButton}
                  disabled={templatesPage >= templatesMeta.totalPages}
                  onClick={() => setTemplatesPage((p) => Math.min(templatesMeta.totalPages, p + 1))}
                >
                  <ChevronRight size={14} />
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {editTarget && (
        <Modal
          title={tr("Edit Student Assignment", "Редактировать задание")}
          onClose={() => setEditTarget(null)}
          maxWidth={560}
        >
          <form className={styles.formStack} onSubmit={handleEditSubmit}>
            {modalError && <div style={{ color: "var(--wise-danger-text)", fontSize: 13 }}>{modalError}</div>}
            <div className={styles.formField}>
              <label>{tr("Title *", "Название *")}</label>
              <input
                required
                value={editForm.title}
                onChange={(e) => setEditForm((p) => ({ ...p, title: e.target.value }))}
              />
            </div>
            <div className={styles.formField}>
              <label>{tr("Description", "Описание")}</label>
              <textarea
                rows={4}
                value={editForm.description}
                onChange={(e) => setEditForm((p) => ({ ...p, description: e.target.value }))}
                placeholder={tr(
                  "Add or update assignment description...",
                  "Добавьте или измените описание задания...",
                )}
              />
            </div>
            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Deadline (Date & Time)", "Дедлайн (дата и время)")}</label>
                <input
                  type="datetime-local"
                  value={editForm.currentDeadlineAt}
                  onChange={(e) =>
                    setEditForm((p) => ({ ...p, currentDeadlineAt: e.target.value }))
                  }
                />
                <span style={{ fontSize: 11, color: "var(--wise-muted)" }}>
                  {tr("Timezone:", "Часовой пояс:")} {viewerTimezone}
                </span>
              </div>
              <div className={styles.formField}>
                <label>{tr("Priority", "Приоритет")}</label>
                <WiseSelect
                  value={editForm.priority}
                  onChange={(val) => setEditForm((p) => ({ ...p, priority: val }))}
                  options={PRIORITY_OPTIONS.map((o) => ({
                    value: o.value,
                    label: translateStatus(o.label),
                  }))}
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Status", "Статус")}</label>
                <WiseSelect
                  value={editForm.status}
                  onChange={(val) => setEditForm((p) => ({ ...p, status: val }))}
                  options={ASSIGNMENT_STATUS_OPTIONS.map((o) => ({
                    value: o.value,
                    label: translateStatus(o.label),
                  }))}
                />
              </div>
            </div>
            <div className={styles.formField}>
              <label>{tr("Reschedule Reason (if changing deadline)", "Причина переноса срока")}</label>
              <input
                value={editForm.rescheduleReason}
                onChange={(e) =>
                  setEditForm((p) => ({ ...p, rescheduleReason: e.target.value }))
                }
              />
            </div>
            <div className={styles.formField}>
              <label>{tr("Personal Instruction", "Персональная инструкция")}</label>
              <textarea
                rows={3}
                value={editForm.personalInstruction}
                onChange={(e) =>
                  setEditForm((p) => ({ ...p, personalInstruction: e.target.value }))
                }
              />
            </div>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 13 }}>
              <input
                type="checkbox"
                checked={editForm.allowResubmission}
                onChange={(e) =>
                  setEditForm((p) => ({ ...p, allowResubmission: e.target.checked }))
                }
              />
              {tr("Allow student resubmissions", "Разрешить пересдачу")}
            </label>
            <div className={styles.modalActions}>
              <button type="button" className={styles.secondaryButton} onClick={() => setEditTarget(null)}>
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={styles.primaryButton} disabled={busy}>
                {busy ? tr("Saving...", "Сохранение...") : tr("Save", "Сохранить")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {reviewTarget && (
        <AssignmentReviewModal
          target={reviewTarget}
          onClose={() => setReviewTarget(null)}
          canReview={canManageTask(reviewTarget)}
          readOnlyReason={
            !canManageTask(reviewTarget)
              ? reviewTarget.creatorRole === "CURATOR"
                ? tr(
                    "Curator-owned assignment: Mentors cannot accept, reject, or modify assignments created by a Curator.",
                    "Задание принадлежит куратору: ментор не может принимать, отклонять или изменять задания куратора.",
                  )
                : tr(
                    "Read-only view: Only the responsible reviewer or Admin can review this assignment.",
                    "Только чтение: проверять это задание может только ответственный проверяющий или администратор.",
                  )
              : ""
          }
          reviewFeedback={reviewFeedback}
          setReviewFeedback={setReviewFeedback}
          commentBody={commentBody}
          setCommentBody={setCommentBody}
          modalError={modalError}
          busy={busy}
          feedbackLabel={tr("Mentor Feedback", "Комментарий ментора")}
          feedbackPlaceholder={tr("Provide mentor feedback or revision instructions...", "Введите отзыв ментора или правки...")}
          onReviewDecision={handleReviewDecision}
          onPostComment={handlePostComment}
          locale={locale}
          tr={tr}
        />
      )}

      {historyModal && (
        <AssignmentHistoryModal
          historyModal={historyModal}
          onClose={() => setHistoryModal(null)}
          locale={locale}
          tr={tr}
        />
      )}

      <AssignmentDistributionWizard
        open={showDistributeWizard}
        role="MENTOR"
        templates={templates}
        categories={categories}
        students={assignedStudents}
        initialTemplate={wizardTemplate}
        onClose={() => setShowDistributeWizard(false)}
        onSuccess={(res) => {
          setShowDistributeWizard(false);
          setFeedback(
            tr(
              `Distributed ${res?.assignedCount ?? 1} assignment(s) to your assigned students.`,
              `Выдано заданий вашим студентам: ${res?.assignedCount ?? 1}.`,
            ),
          );
          reload();
        }}
      />
    </div>
  );
}
