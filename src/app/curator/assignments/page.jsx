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
  Plus,
  RefreshCw,
  Search,
  Send,
  Compass,
  Tag,
  UserCheck,
  X,
} from "lucide-react";

import styles from "../../admin/Admin.module.css";
import { ConfirmDialog, Modal, StatusBadge } from "../../admin/components/AdminUI";
import WiseSelect from "../../../components/common/WiseSelect";
import CreatorRoleBadge from "../../../components/common/CreatorRoleBadge";
import AssignmentReviewModal from "../../../components/assignments/AssignmentReviewModal";
import AssignmentHistoryModal from "../../../components/assignments/AssignmentHistoryModal";
import AssignmentTemplateGrid from "../../../components/assignments/AssignmentTemplateGrid";
import CategoryQuickCreateRow from "../../../components/assignments/CategoryQuickCreateRow";
import { useAuth } from "../../providers/AuthProvider";
import { useLanguage } from "../../../i18n/LanguageContext";
import {
  ASSIGNMENT_STATUS_OPTIONS,
  GOAL_STAGE_OPTIONS,
  PRIORITY_OPTIONS,
} from "../../../lib/apiMappers";
import {
  dateTimeLocalToIso,
  formatDeadlineDateTime,
  getDeadlineUrgency,
  getEffectiveTimezone,
  isoToDateTimeLocal,
} from "../../../lib/deadlineUtils";
import { assignmentsApi } from "../../../lib/services/assignmentsApi";
import { curatorsApi } from "../../../lib/services/curatorsApi";
import AssignmentDistributionWizard from "../../../components/assignments/AssignmentDistributionWizard";

const PAGE_SIZE = 20;

/**
 * Live Curator Assignments & Reviews page (/curator/assignments).
 * Enforces strict PRIMARY (read/write/assign/review) vs SECONDARY (strictly read-only) permissions.
 */
export default function CuratorAssignmentsPage() {
  const { user } = useAuth();
  const { locale, tr, translateStatus } = useLanguage();
  const viewerTimezone = useMemo(
    () => getEffectiveTimezone(user?.timezone),
    [user?.timezone],
  );

  const [activeTab, setActiveTab] = useState("tasks"); // "tasks" | "templates"
  const [assignedRows, setAssignedRows] = useState([]);
  const [categories, setCategories] = useState([]);

  // Tasks state
  const [tasks, setTasks] = useState([]);
  const [meta, setMeta] = useState({
    page: 1,
    limit: PAGE_SIZE,
    total: 0,
    totalPages: 1,
    hasNextPage: false,
    hasPreviousPage: false,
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
  const [ownerRoleFilter, setOwnerRoleFilter] = useState("CURATOR"); // default to Curator's own assignments, with All & Mentor visibility tabs
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [studentFilter, setStudentFilter] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Templates state (Task Bank with backend filters + pagination)
  const [templates, setTemplates] = useState([]);
  const [templatesMeta, setTemplatesMeta] = useState({
    page: 1,
    limit: PAGE_SIZE,
    total: 0,
    totalPages: 1,
    hasNextPage: false,
    hasPreviousPage: false,
  });
  const [templatesPage, setTemplatesPage] = useState(1);
  const [templateSearch, setTemplateSearch] = useState("");
  const [tplCategoryFilter, setTplCategoryFilter] = useState("");
  const [tplSubcategoryFilter, setTplSubcategoryFilter] = useState("");
  const [tplTypeFilter, setTplTypeFilter] = useState("");
  const [tplPriorityFilter, setTplPriorityFilter] = useState("");
  const [tplStageFilter, setTplStageFilter] = useState("");
  const [tplSortBy, setTplSortBy] = useState("updatedAt");
  const [tplSortOrder, setTplSortOrder] = useState("desc");

  const [feedback, setFeedback] = useState(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [busy, setBusy] = useState(false);
  const [modalError, setModalError] = useState("");

  // 5-step Distribution Wizard + Template Creator
  const [showWizard, setShowWizard] = useState(false);
  const [wizardTemplate, setWizardTemplate] = useState(null);
  const [confirmDeleteTemplate, setConfirmDeleteTemplate] = useState(null);
  const [showTemplateModal, setShowTemplateModal] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState(null);
  const [inlineCategoryName, setInlineCategoryName] = useState("");
  const [newTpl, setNewTpl] = useState({
    title: "",
    titleRu: "",
    description: "",
    instructions: "",
    categoryId: "",
    subcategory: "",
    assignmentType: "CORE",
    programStage: "",
    priority: "MEDIUM",
    defaultDays: 7,
  });

  // Review / Inspect modal
  const [reviewTarget, setReviewTarget] = useState(null);
  const [reviewFeedback, setReviewFeedback] = useState("");
  const [commentBody, setCommentBody] = useState("");

  // History modal
  const [historyModal, setHistoryModal] = useState(null);

  useEffect(() => {
    if (!feedback) return;
    const t = setTimeout(() => setFeedback(null), 5500);
    return () => clearTimeout(t);
  }, [feedback]);

  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === debouncedSearch) return;
    const t = setTimeout(() => {
      setDebouncedSearch(trimmed);
      setPage(1);
    }, 280);
    return () => clearTimeout(t);
  }, [searchInput, debouncedSearch]);

  const reload = useCallback(() => {
    setReloadTick((n) => n + 1);
  }, []);

  const primaryStudents = useMemo(
    () =>
      assignedRows
        .filter((r) => r.assignmentRole === "PRIMARY" && r.student)
        .map((r) => r.student),
    [assignedRows],
  );

  // Load curator's assigned students & categories
  useEffect(() => {
    let active = true;
    async function loadRefs() {
      try {
        const [stuRes, cats] = await Promise.all([
          curatorsApi.getMyStudents({ page: 1, limit: 100 }),
          assignmentsApi.listCategories(),
        ]);
        if (!active) return;
        setAssignedRows(stuRes.data || []);
        setCategories(cats);
      } catch {
        // handled by main list
      }
    }
    void loadRefs();
    return () => {
      active = false;
    };
  }, [reloadTick]);

  // Load filtered templates from backend Task Bank query
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    async function loadBank() {
      try {
        const tplRes = await assignmentsApi.listTemplates(
          {
            page: templatesPage,
            limit: PAGE_SIZE,
            categoryId: tplCategoryFilter || undefined,
            subcategory: tplSubcategoryFilter.trim() || undefined,
            assignmentType: tplTypeFilter || undefined,
            priority: tplPriorityFilter || undefined,
            programStage: tplStageFilter || undefined,
            search: templateSearch.trim() || undefined,
            sortBy: tplSortBy,
            sortOrder: tplSortOrder,
          },
          { signal: controller.signal },
        );
        if (!active || controller.signal.aborted) return;
        setTemplates(tplRes.data || []);
        setTemplatesMeta(tplRes.meta);
      } catch {
        // ignore abort
      }
    }
    void loadBank();
    return () => {
      active = false;
      controller.abort();
    };
  }, [
    templatesPage,
    tplCategoryFilter,
    tplSubcategoryFilter,
    tplTypeFilter,
    tplPriorityFilter,
    tplStageFilter,
    templateSearch,
    tplSortBy,
    tplSortOrder,
    reloadTick,
  ]);

  // Load curator-scoped assignments
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    async function loadTasks() {
      setLoading(true);
      try {
        const res = await assignmentsApi.list(
          {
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
            sortBy: "currentDeadlineAt",
            sortOrder: "asc",
          },
          { signal: controller.signal },
        );
        if (!active || controller.signal.aborted) return;
        setTasks(res.data);
        setMeta(res.meta);
        setSummary(res.summary);
        setError("");
      } catch (err) {
        if (!active || controller.signal.aborted) return;
        setError(
          err instanceof Error
            ? err.message
            : tr("Failed to load assignments.", "Не удалось загрузить задания."),
        );
      } finally {
        if (active && !controller.signal.aborted) setLoading(false);
      }
    }
    void loadTasks();
    return () => {
      active = false;
      controller.abort();
    };
  }, [page, ownerRoleFilter, statusFilter, studentFilter, debouncedSearch, reloadTick, tr]);

  const filteredTemplates = templates;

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

  const canManageItem = useCallback((item) => {
    if (!item) return false;
    if (typeof item.canManage === "boolean") return item.canManage;
    const ownerRole = String(item.creatorRole || item.ownerRole || "").toUpperCase();
    return item.assignmentRole === "PRIMARY" && ownerRole === "CURATOR";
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
      setFeedback({ type: "success", text: tr("Assignment updated.", "Задание обновлено.") });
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
      !canManageItem(reviewTarget) ||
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
      setFeedback({
        type: "success",
        text:
          decision === "APPROVED"
            ? tr("Submission accepted.", "Работа принята.")
            : decision === "NOT_ACCEPTED"
              ? tr("Assignment marked Not Accepted.", "Задание отмечено как «Не принято».")
              : decision === "REVISION_REQUIRED"
                ? tr("Revision requested.", "Отправлено на доработку.")
                : tr("Marked under review.", "Статус: на проверке."),
      });
      reload();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Failed.");
      reload();
      assignmentsApi.getById(reviewTarget.id).then(setReviewTarget).catch(() => {});
    } finally {
      setBusy(false);
    }
  }

  async function handlePostComment(e) {
    e.preventDefault();
    if (
      !reviewTarget ||
      !canManageItem(reviewTarget) ||
      !commentBody.trim()
    ) {
      return;
    }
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
      setModalError(err instanceof Error ? err.message : "Failed.");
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

  function openTemplateEditor(tpl = null) {
    setModalError("");
    setEditingTemplate(tpl);
    setNewTpl({
      title: tpl?.title || "",
      titleRu: tpl?.titleRu || "",
      description: tpl?.description || "",
      instructions: tpl?.instructions || "",
      categoryId: tpl?.categoryId || categories[0]?.id || "",
      subcategory: tpl?.subcategory || "",
      assignmentType: tpl?.assignmentType || "CORE",
      programStage: tpl?.programStage || "",
      priority: tpl?.rawPriority || "MEDIUM",
      defaultDays: tpl?.defaultDays ?? 7,
    });
    setShowTemplateModal(true);
  }

  async function handleDuplicateTemplate(tpl) {
    try {
      await assignmentsApi.duplicateTemplate(tpl.id);
      setFeedback({
        type: "success",
        text: tr(
          `Duplicated "${tpl.title}" so you can customize it.`,
          `Шаблон «${tpl.title}» скопирован — вы можете его изменить.`,
        ),
      });
      reload();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : tr("Failed to duplicate.", "Ошибка копирования."),
      });
    }
  }

  async function confirmRemoveTemplate() {
    if (!confirmDeleteTemplate) return;
    const tpl = confirmDeleteTemplate;
    setConfirmDeleteTemplate(null);
    try {
      await assignmentsApi.deleteTemplate(tpl.id);
      setFeedback({
        type: "success",
        text: tr("Template deleted.", "Шаблон удалён."),
      });
      reload();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : tr("Failed to delete template.", "Не удалось удалить шаблон."),
      });
    }
  }

  const canMutateTarget = canManageItem(reviewTarget);

  return (
    <div>
      <section className={styles.pageHeader}>
        <div>
          <div className={styles.eyebrow}>
            <span className={styles.eyebrowDot} />
            {tr("CURATOR REVIEW & ASSIGNMENT QUEUE", "ОЧЕРЕДЬ ПРОВЕРОК И ЗАДАНИЙ КУРАТОРА")}
          </div>
          <h1>{tr("Assignments & Reviews", "Задания и проверки")}</h1>
          <p>
            {tr(
              "Review student submissions and assign tasks directly to everyone, selected students, or groups.",
              "Проверяйте работы студентов и назначайте задания всем сразу, выбранным студентам или группам.",
            )}
          </p>
        </div>

        <div className={styles.headerActions}>
          <button type="button" className={styles.secondaryButton} onClick={reload}>
            <RefreshCw size={14} /> {tr("Refresh", "Обновить")}
          </button>
          {primaryStudents.length > 0 && (
            <button
              type="button"
              className={styles.primaryButton}
              onClick={() => {
                setWizardTemplate(null);
                setShowWizard(true);
              }}
            >
              <Send size={15} /> {tr("Assign Task", "Назначить задание")}
            </button>
          )}
        </div>
      </section>

      {feedback && (
        <div
          role="status"
          style={{
            marginBottom: 16,
            padding: "11px 16px",
            borderRadius: 12,
            fontSize: 13.5,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            background: feedback.type === "error" ? "var(--wise-danger-bg)" : "var(--wise-success-bg)",
            color: feedback.type === "error" ? "var(--wise-danger-text)" : "var(--wise-success-text)",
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

      <section className={styles.statsGrid4}>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.primary}`}>
            <ClipboardList size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("My Students' Tasks", "Задания моих студентов")}</span>
            <strong>{summary.total}</strong>
          </div>
        </div>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.warning}`}>
            <Clock size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Pending My Review", "Ожидают проверки")}</span>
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

      {/* Main Tabs */}
      <div className={styles.tabsBar} role="tablist" style={{ marginBottom: 16 }}>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "tasks"}
          className={`${styles.tabButton} ${activeTab === "tasks" ? styles.tabButtonActive : ""}`}
          onClick={() => setActiveTab("tasks")}
        >
          <ClipboardList size={14} style={{ marginRight: 6, verticalAlign: "text-bottom" }} />
          {tr("Student Tasks", "Задания студентов")} ({summary.total})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "templates"}
          className={`${styles.tabButton} ${activeTab === "templates" ? styles.tabButtonActive : ""}`}
          onClick={() => setActiveTab("templates")}
        >
          <BookOpen size={14} style={{ marginRight: 6, verticalAlign: "text-bottom" }} />
          {tr("Shared Assignment Bank", "Общий банк заданий")} ({templates.length})
        </button>
      </div>

      {/* STUDENT ASSIGNMENTS */}
      {activeTab === "tasks" && (
        <section className={styles.panelFlush}>
          <div className={styles.toolbar}>
            <div style={{ width: "100%", display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
              <button
                type="button"
                className={`${styles.filterPill} ${ownerRoleFilter === "CURATOR" ? styles.filterPillActive : ""}`}
                onClick={() => {
                  setOwnerRoleFilter("CURATOR");
                  setPage(1);
                }}
              >
                <UserCheck size={13} />
                {tr("Curator Assignments", "Задания куратора")} ({summary.byRole?.CURATOR?.total ?? 0})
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
                className={`${styles.filterPill} ${ownerRoleFilter === "MENTOR" ? styles.filterPillActive : ""}`}
                onClick={() => {
                  setOwnerRoleFilter("MENTOR");
                  setPage(1);
                }}
              >
                <Compass size={13} />
                {tr("Mentor Assignments (View Only)", "Задания ментора (просмотр)")} ({summary.byRole?.MENTOR?.total ?? 0})
              </button>
            </div>
            <div className={styles.filterGroup}>
              <button
                type="button"
                className={`${styles.filterPill} ${statusFilter === "ALL" ? styles.filterPillActive : ""}`}
                onClick={() => {
                  setStatusFilter("ALL");
                  setPage(1);
                }}
              >
                {tr("All", "Все")}
              </button>
              {ASSIGNMENT_STATUS_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className={`${styles.filterPill} ${statusFilter === opt.value ? styles.filterPillActive : ""}`}
                  onClick={() => {
                    setStatusFilter(opt.value);
                    setPage(1);
                  }}
                >
                  {translateStatus(opt.label)}
                </button>
              ))}
            </div>

            <div className={styles.controlsRight}>
              <WiseSelect
                ariaLabel={tr("Filter by student", "Фильтр по студенту")}
                value={studentFilter}
                onChange={(val) => {
                  setStudentFilter(val);
                  setPage(1);
                }}
                options={[
                  { value: "", label: tr("All Students", "Все студенты") },
                  ...assignedRows
                    .filter((r) => r.student)
                    .map((r) => ({
                      value: r.student.id,
                      label: r.student.name,
                    })),
                ]}
                style={{ minWidth: 175 }}
              />
              <div className={styles.searchInputWrap}>
                <Search size={15} />
                <input
                  type="search"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder={tr("Search assignments...", "Поиск заданий...")}
                />
              </div>
            </div>
          </div>

          {error ? (
            <div className={styles.emptyState}>
              <h3>{tr("Could not load assignments", "Ошибка загрузки")}</h3>
              <p>{error}</p>
              <button type="button" className={styles.secondaryButton} onClick={reload}>
                {tr("Retry", "Повторить")}
              </button>
            </div>
          ) : loading && tasks.length === 0 ? (
            <div className={styles.emptyState}>
              <ClipboardList size={28} />
              <h3>{tr("Loading assignments...", "Загрузка заданий...")}</h3>
            </div>
          ) : tasks.length === 0 ? (
            <div className={styles.emptyState}>
              <ClipboardList size={28} />
              <h3>{tr("No assignments found", "Задания не найдены")}</h3>
              <p>
                {tr(
                  "No assignments match your filters for assigned students.",
                  "Нет заданий по выбранным фильтрам среди назначенных студентов.",
                )}
              </p>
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
                      <th style={{ textAlign: "right" }}>{tr("Action", "Действие")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tasks.map((item) => {
                      const canManageThis = canManageItem(item);
                      return (
                        <tr key={item.id}>
                          <td>
                            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                              <strong>{item.title}</strong>
                              <CreatorRoleBadge
                                role={item.creatorRole || item.assignedByRole}
                                name={item.assignedByName || item.creatorName}
                                compact
                              />
                            </div>
                            <div style={{ fontSize: 12, color: "var(--wise-muted)", marginTop: 2, whiteSpace: "pre-wrap" }}>
                              {item.description || item.personalInstruction || item.category}
                            </div>
                            {item.description && item.personalInstruction && (
                              <div style={{ fontSize: 11.5, color: "var(--wise-accent-text)", marginTop: 2, whiteSpace: "pre-wrap" }}>
                                {item.personalInstruction}
                              </div>
                            )}
                          </td>
                          <td>
                            <Link
                              href={`/curator/students/${item.studentId}`}
                              style={{ color: "var(--wise-accent-text)", fontWeight: 600 }}
                            >
                              {item.studentName || item.studentEmail}
                            </Link>
                          </td>
                          <td>
                            <span className={`${styles.badge} ${styles.badgeGray}`}>
                              {item.submissions.length}
                            </span>
                          </td>
                          <td>
                            {(() => {
                              const urgency = getDeadlineUrgency(item);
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
                                    {formatDeadlineDateTime(item.currentDeadlineAt || item.deadline, {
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
                              <StatusBadge value={item.status} />
                              {item.isOverdue && item.rawStatus !== "OVERDUE" && (
                                <StatusBadge value="Overdue" />
                              )}
                            </div>
                          </td>
                          <td>
                            <div className={styles.rowActions} style={{ justifyContent: "flex-end" }}>
                              <button
                                type="button"
                                className={styles.smallButton}
                                onClick={() => openReviewModal(item)}
                              >
                                {canManageThis ? <MessageSquare size={12} /> : <Lock size={12} />}
                                {canManageThis && item.rawStatus !== "APPROVED"
                                  ? tr("Review", "Проверить")
                                  : tr("View", "Просмотр")}
                              </button>
                              <button
                                type="button"
                                className={styles.iconActionBtn}
                                onClick={() => openHistory(item)}
                                title={tr("History", "История")}
                              >
                                <History size={13} />
                              </button>
                              {canManageThis && item.rawStatus !== "APPROVED" && !item.isArchived && (
                                <button
                                  type="button"
                                  className={styles.iconActionBtn}
                                  onClick={() => openEditModal(item)}
                                  title={tr("Edit", "Редактировать")}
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
                <div className={styles.paginationBar} style={{ padding: "12px 18px" }}>
                  <span>
                    {tr(
                      `Page ${meta.page} of ${meta.totalPages} (${meta.total} tasks)`,
                      `Страница ${meta.page} из ${meta.totalPages} (всего: ${meta.total})`,
                    )}
                  </span>
                  <div className={styles.paginationControls}>
                    <button
                      type="button"
                      className={styles.smallButton}
                      disabled={!meta.hasPreviousPage}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      <ChevronLeft size={14} /> {tr("Previous", "Назад")}
                    </button>
                    <button
                      type="button"
                      className={styles.smallButton}
                      disabled={!meta.hasNextPage}
                      onClick={() => setPage((p) => p + 1)}
                    >
                      {tr("Next", "Далее")} <ChevronRight size={14} />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      )}

      {/* TAB 2: SHARED ASSIGNMENT BANK */}
      {activeTab === "templates" && (
        <section className={styles.panelFlush}>
          <div className={styles.toolbar} style={{ flexWrap: "wrap", gap: 10 }}>
            <div className={styles.filterGroup} style={{ flexWrap: "wrap" }}>
              <button
                type="button"
                className={`${styles.filterPill} ${!tplCategoryFilter ? styles.filterPillActive : ""}`}
                onClick={() => {
                  setTplCategoryFilter("");
                  setTemplatesPage(1);
                }}
              >
                {tr("All Categories", "Все категории")}
              </button>
              {categories.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className={`${styles.filterPill} ${tplCategoryFilter === c.id ? styles.filterPillActive : ""}`}
                  onClick={() => {
                    setTplCategoryFilter(c.id);
                    setTemplatesPage(1);
                  }}
                >
                  {c.name}
                </button>
              ))}
            </div>
            <div className={styles.controlsRight} style={{ flexWrap: "wrap" }}>
              <div className={styles.searchInputWrap} style={{ maxWidth: 165 }}>
                <Tag size={14} />
                <input
                  type="search"
                  value={tplSubcategoryFilter}
                  onChange={(e) => {
                    setTplSubcategoryFilter(e.target.value);
                    setTemplatesPage(1);
                  }}
                  placeholder={tr("Subcategory...", "Подкатегория...")}
                />
              </div>
              <WiseSelect
                ariaLabel={tr("Task type", "Тип задания")}
                value={tplTypeFilter}
                onChange={(val) => {
                  setTplTypeFilter(val);
                  setTemplatesPage(1);
                }}
                options={[
                  { value: "", label: tr("All Types", "Все типы") },
                  { value: "CORE", label: "CORE" },
                  { value: "RECOMMENDED", label: "RECOMMENDED" },
                  { value: "CONDITIONAL", label: "CONDITIONAL" },
                ]}
                style={{ minWidth: 135 }}
              />
              <WiseSelect
                ariaLabel={tr("Priority", "Приоритет")}
                value={tplPriorityFilter}
                onChange={(val) => {
                  setTplPriorityFilter(val);
                  setTemplatesPage(1);
                }}
                options={[
                  { value: "", label: tr("All Priorities", "Все приоритеты") },
                  ...PRIORITY_OPTIONS.map((o) => ({ value: o.value, label: translateStatus(o.label) })),
                ]}
                style={{ minWidth: 140 }}
              />
              <WiseSelect
                ariaLabel={tr("Stage", "Этап")}
                value={tplStageFilter}
                onChange={(val) => {
                  setTplStageFilter(val);
                  setTemplatesPage(1);
                }}
                options={[
                  { value: "", label: tr("All Stages", "Все этапы") },
                  ...GOAL_STAGE_OPTIONS.map((o) => ({ value: o.value, label: o.label })),
                ]}
                style={{ minWidth: 135 }}
              />
              <WiseSelect
                ariaLabel={tr("Sort templates", "Сортировка")}
                value={`${tplSortBy}:${tplSortOrder}`}
                onChange={(val) => {
                  const [sb, so] = val.split(":");
                  setTplSortBy(sb);
                  setTplSortOrder(so);
                  setTemplatesPage(1);
                }}
                options={[
                  { value: "updatedAt:desc", label: tr("Recently Updated", "Недавно обновлённые") },
                  { value: "title:asc", label: tr("Title A–Z", "Название А–Я") },
                  { value: "priority:desc", label: tr("Highest Priority", "По приоритету") },
                ]}
                style={{ minWidth: 150 }}
              />
              <button
                type="button"
                className={styles.primaryButton}
                onClick={() => openTemplateEditor(null)}
              >
                <Plus size={14} /> {tr("Add Template to Bank", "Добавить в банк")}
              </button>
              <div className={styles.searchInputWrap}>
                <Search size={15} />
                <input
                  type="search"
                  value={templateSearch}
                  onChange={(e) => {
                    setTemplateSearch(e.target.value);
                    setTemplatesPage(1);
                  }}
                  placeholder={tr("Search templates...", "Поиск шаблонов...")}
                />
              </div>
            </div>
          </div>

          {filteredTemplates.length === 0 ? (
            <div className={styles.emptyState}>
              <BookOpen size={28} />
              <h3>{tr("No templates match your filters", "Нет шаблонов по выбранным фильтрам")}</h3>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => {
                  setTplCategoryFilter("");
                  setTplSubcategoryFilter("");
                  setTplTypeFilter("");
                  setTplPriorityFilter("");
                  setTplStageFilter("");
                  setTemplateSearch("");
                  setTemplatesPage(1);
                }}
              >
                {tr("Reset filters", "Сбросить фильтры")}
              </button>
            </div>
          ) : (
            <>
              <AssignmentTemplateGrid
                templates={filteredTemplates}
                mode="curator"
                currentUser={user}
                canAssign={primaryStudents.length > 0}
                onUseTemplate={(tpl) => {
                  setWizardTemplate(tpl);
                  setShowWizard(true);
                }}
                onDuplicate={handleDuplicateTemplate}
                onEdit={openTemplateEditor}
                onDelete={(tpl) => setConfirmDeleteTemplate(tpl)}
                tr={tr}
              />
              {templatesMeta.totalPages > 1 && (
                <div className={styles.paginationBar} style={{ padding: "12px 18px" }}>
                  <span>
                    {tr(
                      `Page ${templatesMeta.page} of ${templatesMeta.totalPages} (${templatesMeta.total} templates)`,
                      `Страница ${templatesMeta.page} из ${templatesMeta.totalPages} (всего: ${templatesMeta.total})`,
                    )}
                  </span>
                  <div className={styles.paginationControls}>
                    <button
                      type="button"
                      className={styles.smallButton}
                      disabled={!templatesMeta.hasPreviousPage}
                      onClick={() => setTemplatesPage((p) => Math.max(1, p - 1))}
                    >
                      <ChevronLeft size={14} /> {tr("Previous", "Назад")}
                    </button>
                    <button
                      type="button"
                      className={styles.smallButton}
                      disabled={!templatesMeta.hasNextPage}
                      onClick={() => setTemplatesPage((p) => p + 1)}
                    >
                      {tr("Next", "Далее")} <ChevronRight size={14} />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      )}

      {/* MODAL: Edit Assignment */}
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

      {/* MODAL: Review / Read-Only Inspect */}
      {reviewTarget && (
        <AssignmentReviewModal
          target={reviewTarget}
          onClose={() => setReviewTarget(null)}
          canReview={canMutateTarget}
          readOnlyReason={
            !canMutateTarget
              ? reviewTarget.creatorRole === "MENTOR"
                ? tr(
                    "Mentor-owned assignment: Curators cannot accept, reject, or modify assignments created by a Mentor.",
                    "Задание принадлежит ментору: куратор не может принимать, отклонять или изменять задания ментора.",
                  )
                : tr(
                    "Read-only view: Only the responsible Primary Curator or Admin can review this assignment.",
                    "Только чтение: проверять это задание может только ответственный основной куратор или администратор.",
                  )
              : ""
          }
          reviewFeedback={reviewFeedback}
          setReviewFeedback={setReviewFeedback}
          commentBody={commentBody}
          setCommentBody={setCommentBody}
          modalError={modalError}
          busy={busy}
          feedbackLabel={tr("Curator Feedback", "Комментарий куратора")}
          feedbackPlaceholder={tr("Provide feedback or revision instructions...", "Введите отзыв или правки...")}
          onReviewDecision={handleReviewDecision}
          onPostComment={handlePostComment}
          locale={locale}
          tr={tr}
        />
      )}

      {/* MODAL: History */}
      {historyModal && (
        <AssignmentHistoryModal
          historyModal={historyModal}
          onClose={() => setHistoryModal(null)}
          locale={locale}
          tr={tr}
        />
      )}

      {confirmDeleteTemplate && (
        <ConfirmDialog
          title={tr("Delete Template", "Удалить шаблон")}
          message={tr(
            `Delete your template "${confirmDeleteTemplate.title}"?`,
            `Удалить ваш шаблон «${confirmDeleteTemplate.title}»?`,
          )}
          confirmLabel={tr("Delete", "Удалить")}
          danger
          onCancel={() => setConfirmDeleteTemplate(null)}
          onConfirm={confirmRemoveTemplate}
        />
      )}
      <AssignmentDistributionWizard
        open={showWizard}
        onClose={() => setShowWizard(false)}
        role="CURATOR"
        templates={templates}
        categories={categories}
        students={primaryStudents}
        initialTemplate={wizardTemplate}
        onSuccess={(res) => {
          setFeedback({
            type: "success",
            text: tr(
              `Distributed ${res.assignedCount} assignment(s) to your PRIMARY students.`,
              `Выдано заданий вашим PRIMARY студентам: ${res.assignedCount}.`,
            ),
          });
          reload();
        }}
      />

      {showTemplateModal && (
        <Modal
          title={
            editingTemplate
              ? tr("Edit Assignment Template", "Редактировать шаблон")
              : tr("Create Reusable Assignment Template", "Создать шаблон задания")
          }
          onClose={() => {
            setShowTemplateModal(false);
            setEditingTemplate(null);
          }}
          maxWidth={600}
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!newTpl.title.trim() || !newTpl.categoryId) {
                setModalError(tr("Title and category are required.", "Укажите название и категорию."));
                return;
              }
              setBusy(true);
              setModalError("");
              try {
                if (editingTemplate) {
                  await assignmentsApi.updateTemplate(editingTemplate.id, newTpl);
                  setFeedback({
                    type: "success",
                    text: tr("Template updated in bank.", "Шаблон обновлён в банке."),
                  });
                } else {
                  await assignmentsApi.createTemplate(newTpl);
                  setFeedback({
                    type: "success",
                    text: tr("Reusable assignment template saved.", "Шаблон задания сохранён в банк."),
                  });
                }
                setShowTemplateModal(false);
                setEditingTemplate(null);
                reload();
              } catch (err) {
                setModalError(err instanceof Error ? err.message : "Failed.");
              } finally {
                setBusy(false);
              }
            }}
            style={{ display: "flex", flexDirection: "column", gap: 12 }}
          >
            {modalError && <div style={{ color: "var(--wise-danger-text)", fontSize: 13 }}>{modalError}</div>}
            <div className={styles.formGrid}>
              <div className={styles.formGroup}>
                <label>{tr("Title (EN) *", "Название (EN) *")}</label>
                <input
                  type="text"
                  required
                  value={newTpl.title}
                  onChange={(e) => setNewTpl((f) => ({ ...f, title: e.target.value }))}
                />
              </div>
              <div className={styles.formGroup}>
                <label>{tr("Title (RU)", "Название (RU)")}</label>
                <input
                  type="text"
                  value={newTpl.titleRu}
                  onChange={(e) => setNewTpl((f) => ({ ...f, titleRu: e.target.value }))}
                />
              </div>
              <div className={styles.formGroup}>
                <label>{tr("Category *", "Категория *")}</label>
                <select
                  required
                  value={newTpl.categoryId}
                  onChange={(e) => setNewTpl((f) => ({ ...f, categoryId: e.target.value }))}
                >
                  <option value="">{tr("Select category", "Выберите категорию")}</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <CategoryQuickCreateRow
                  value={inlineCategoryName}
                  onChange={setInlineCategoryName}
                  placeholder={tr("Or add new category...", "Или новая категория...")}
                  addLabel={tr("Add", "Добавить")}
                  disabled={busy}
                  onAdd={async () => {
                    if (!inlineCategoryName.trim()) return;
                    setBusy(true);
                    setModalError("");
                    try {
                      const created = await assignmentsApi.createCategory({ name: inlineCategoryName });
                      setCategories((prev) => [...prev, created]);
                      setNewTpl((f) => ({ ...f, categoryId: created.id }));
                      setInlineCategoryName("");
                    } catch (err) {
                      setModalError(err instanceof Error ? err.message : "Failed.");
                    } finally {
                      setBusy(false);
                    }
                  }}
                />
              </div>
              <div className={styles.formGroup}>
                <label>{tr("Subcategory (optional)", "Подкатегория")}</label>
                <input
                  type="text"
                  value={newTpl.subcategory}
                  onChange={(e) => setNewTpl((f) => ({ ...f, subcategory: e.target.value }))}
                  placeholder={tr("e.g., Personal Statement", "напр., Personal Statement")}
                />
              </div>
              <div className={styles.formGroup}>
                <label>{tr("Task Type", "Тип задания")}</label>
                <select
                  value={newTpl.assignmentType}
                  onChange={(e) => setNewTpl((f) => ({ ...f, assignmentType: e.target.value }))}
                >
                  <option value="CORE">CORE</option>
                  <option value="RECOMMENDED">RECOMMENDED</option>
                  <option value="CONDITIONAL">CONDITIONAL</option>
                </select>
              </div>
              <div className={styles.formGroup}>
                <label>{tr("Default Days", "Срок по умолчанию (дн.)")}</label>
                <input
                  type="number"
                  min={1}
                  max={180}
                  value={newTpl.defaultDays}
                  onChange={(e) => setNewTpl((f) => ({ ...f, defaultDays: Number(e.target.value) || 7 }))}
                />
              </div>
            </div>
            <div className={styles.formGroup}>
              <label>{tr("Description", "Описание")}</label>
              <textarea
                rows={2}
                value={newTpl.description}
                onChange={(e) => setNewTpl((f) => ({ ...f, description: e.target.value }))}
              />
            </div>
            <div className={styles.formGroup}>
              <label>{tr("Student Instructions", "Инструкция для студента")}</label>
              <textarea
                rows={3}
                value={newTpl.instructions}
                onChange={(e) => setNewTpl((f) => ({ ...f, instructions: e.target.value }))}
              />
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => {
                  setShowTemplateModal(false);
                  setEditingTemplate(null);
                }}
              >
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={styles.primaryButton} disabled={busy}>
                {busy ? tr("Saving...", "Сохранение...") : tr("Save Template", "Сохранить шаблон")}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
