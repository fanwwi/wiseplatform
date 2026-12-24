"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Clock,
  FolderPlus,
  History,
  MessageSquare,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Compass,
  Tag,
  Trash2,
  UserCheck,
  X,
} from "lucide-react";

import styles from "../Admin.module.css";
import { ConfirmDialog, Modal, StatusBadge } from "../components/AdminUI";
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
  formatDateTimeCompact,
  formatDeadlineDateTime,
  getDeadlineUrgency,
  getEffectiveTimezone,
  isoToDateTimeLocal,
} from "../../../lib/deadlineUtils";
import { assignmentsApi } from "../../../lib/services/assignmentsApi";
import { curatorsApi } from "../../../lib/services/curatorsApi";
import { mentorsApi } from "../../../lib/services/mentorsApi";
import { studentsApi } from "../../../lib/services/studentsApi";
import AssignmentDistributionWizard from "../../../components/assignments/AssignmentDistributionWizard";

const PAGE_SIZE = 20;

export default function AdminAssignmentsPage() {
  return (
    <Suspense fallback={null}>
      <AdminAssignmentsContent />
    </Suspense>
  );
}

function AdminAssignmentsContent() {
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const { locale, tr, translateStatus } = useLanguage();
  const viewerTimezone = getEffectiveTimezone(user?.timezone);

  const initialStatusParam = searchParams.get("status") || "ALL";
  const validStatuses = new Set([
    "ALL",
    ...ASSIGNMENT_STATUS_OPTIONS.map((o) => o.value),
  ]);

  const [activeTab, setActiveTab] = useState("tasks"); // "tasks" | "templates" | "history"
  const [showArchived, setShowArchived] = useState(false);

  // Tasks state
  const [tasks, setTasks] = useState([]);
  const [tasksMeta, setTasksMeta] = useState({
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
  const [tasksPage, setTasksPage] = useState(1);
  const [ownerRoleFilter, setOwnerRoleFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState(
    validStatuses.has(initialStatusParam.toUpperCase())
      ? initialStatusParam.toUpperCase()
      : "ALL",
  );
  const [categoryFilter, setCategoryFilter] = useState("");
  const [curatorFilter, setCuratorFilter] = useState("");
  const [mentorFilter, setMentorFilter] = useState("");
  const [studentFilter, setStudentFilter] = useState("");
  const [deadlineFrom, setDeadlineFrom] = useState("");
  const [deadlineTo, setDeadlineTo] = useState("");
  const [overdueOnlyFilter, setOverdueOnlyFilter] = useState(
    initialStatusParam.toUpperCase() === "OVERDUE",
  );
  const [curatorSearchInput, setCuratorSearchInput] = useState("");
  const [debouncedCuratorSearch, setDebouncedCuratorSearch] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [tasksLoading, setTasksLoading] = useState(true);
  const [tasksError, setTasksError] = useState("");

  // Templates state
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
  const [templatesLoading, setTemplatesLoading] = useState(false);

  // Distribution history state
  const [distributions, setDistributions] = useState([]);
  const [distMeta, setDistMeta] = useState({
    page: 1,
    limit: PAGE_SIZE,
    total: 0,
    totalPages: 1,
    hasNextPage: false,
    hasPreviousPage: false,
  });
  const [distPage, setDistPage] = useState(1);
  const [distLoading, setDistLoading] = useState(false);

  // Reference data
  const [categories, setCategories] = useState([]);
  const [curators, setCurators] = useState([]);
  const [mentors, setMentors] = useState([]);
  const [activeStudents, setActiveStudents] = useState([]);

  const [feedback, setFeedback] = useState(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [busy, setBusy] = useState(false);
  const [modalError, setModalError] = useState("");

  // Category modal
  const [showCategoryModal, setShowCategoryModal] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState("");

  // Quick inline category creation inside Template Modal
  const [inlineCategoryName, setInlineCategoryName] = useState("");
  const [templateModal, setTemplateModal] = useState(null); // { editing: null | tpl }
  const [templateForm, setTemplateForm] = useState({
    title: "",
    description: "",
    categoryId: "",
    subcategory: "",
    assignmentType: "CORE",
    programStage: "",
    priority: "MEDIUM",
    defaultDays: 7,
  });

  // 5-step Distribution Wizard
  const [showWizard, setShowWizard] = useState(false);
  const [wizardTemplate, setWizardTemplate] = useState(null);

  // Edit assignment modal
  const [editTarget, setEditTarget] = useState(null);
  const [editForm, setEditForm] = useState({
    title: "",
    description: "",
    personalInstruction: "",
    categoryId: "",
    priority: "MEDIUM",
    status: "ASSIGNED",
    currentDeadlineAt: "",
    rescheduleReason: "",
    allowResubmission: true,
  });

  // Review & Submissions modal
  const [reviewTarget, setReviewTarget] = useState(null);
  const [reviewFeedback, setReviewFeedback] = useState("");
  const [commentBody, setCommentBody] = useState("");

  // History modal
  const [historyModal, setHistoryModal] = useState(null);

  // Confirm archive/restore dialog
  const [confirmAction, setConfirmAction] = useState(null); // { kind: "assignment"|"template", item, restore }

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
      setTasksPage(1);
    }, 280);
    return () => clearTimeout(t);
  }, [searchInput, debouncedSearch]);

  useEffect(() => {
    const trimmed = curatorSearchInput.trim();
    if (trimmed === debouncedCuratorSearch) return;
    const t = setTimeout(() => {
      setDebouncedCuratorSearch(trimmed);
      setTasksPage(1);
    }, 280);
    return () => clearTimeout(t);
  }, [curatorSearchInput, debouncedCuratorSearch]);

  const reloadAll = useCallback(() => {
    setReloadTick((n) => n + 1);
  }, []);

  // Load reference data (categories, active students)
  useEffect(() => {
    let active = true;
    async function loadRefs() {
      try {
        const [cats, stuRes, curRes, menRes] = await Promise.all([
          assignmentsApi.listCategories(),
          studentsApi.list({ page: 1, limit: 100, status: "ACTIVE" }),
          curatorsApi.list({ page: 1, limit: 100 }).catch(() => ({ data: [] })),
          mentorsApi.list({ page: 1, limit: 100 }).catch(() => ({ data: [] })),
        ]);
        if (!active) return;
        setCategories(cats);
        setActiveStudents(stuRes.data || []);
        setCurators(curRes.data || []);
        setMentors(menRes.data || []);
      } catch {
        // non-fatal
      }
    }
    void loadRefs();
    return () => {
      active = false;
    };
  }, [reloadTick]);

  // Load paginated assignments
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    async function loadTasks() {
      setTasksLoading(true);
      try {
        const res = await assignmentsApi.list(
          {
            page: tasksPage,
            limit: PAGE_SIZE,
            includeArchived: showArchived,
            ownerRole: ownerRoleFilter === "ALL" ? undefined : ownerRoleFilter,
            status:
              statusFilter === "ALL" || statusFilter === "OVERDUE"
                ? undefined
                : statusFilter,
            overdueOnly:
              overdueOnlyFilter || statusFilter === "OVERDUE"
                ? true
                : undefined,
            categoryId: categoryFilter || undefined,
            curatorId: curatorFilter || undefined,
            mentorId: mentorFilter || undefined,
            studentId: studentFilter || undefined,
            deadlineFrom: deadlineFrom || undefined,
            deadlineTo: deadlineTo || undefined,
            curatorSearch: debouncedCuratorSearch || undefined,
            search: debouncedSearch || undefined,
            sortBy: "currentDeadlineAt",
            sortOrder: "asc",
          },
          { signal: controller.signal },
        );
        if (!active || controller.signal.aborted) return;
        setTasks(res.data);
        setTasksMeta(res.meta);
        setSummary(res.summary);
        setTasksError("");
      } catch (err) {
        if (!active || controller.signal.aborted) return;
        setTasksError(
          err instanceof Error
            ? err.message
            : tr("Failed to load assignments.", "Не удалось загрузить задания."),
        );
      } finally {
        if (active && !controller.signal.aborted) setTasksLoading(false);
      }
    }
    void loadTasks();
    return () => {
      active = false;
      controller.abort();
    };
  }, [
    tasksPage,
    showArchived,
    ownerRoleFilter,
    statusFilter,
    overdueOnlyFilter,
    categoryFilter,
    curatorFilter,
    mentorFilter,
    studentFilter,
    deadlineFrom,
    deadlineTo,
    debouncedCuratorSearch,
    debouncedSearch,
    reloadTick,
    tr,
  ]);

  // Load templates
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    async function loadTemplates() {
      setTemplatesLoading(true);
      try {
        const res = await assignmentsApi.listTemplates(
          {
            page: templatesPage,
            limit: PAGE_SIZE,
            includeArchived: showArchived,
            categoryId: tplCategoryFilter || undefined,
            subcategory: tplSubcategoryFilter.trim() || undefined,
            assignmentType: tplTypeFilter || undefined,
            priority: tplPriorityFilter || undefined,
            programStage: tplStageFilter || undefined,
            sortBy: tplSortBy,
            sortOrder: tplSortOrder,
            search: templateSearch.trim() || undefined,
          },
          { signal: controller.signal },
        );
        if (!active || controller.signal.aborted) return;
        setTemplates(res.data);
        setTemplatesMeta(res.meta);
      } catch {
        // handled via empty/retry
      } finally {
        if (active && !controller.signal.aborted) setTemplatesLoading(false);
      }
    }
    void loadTemplates();
    return () => {
      active = false;
      controller.abort();
    };
  }, [
    templatesPage,
    showArchived,
    tplCategoryFilter,
    tplSubcategoryFilter,
    tplTypeFilter,
    tplPriorityFilter,
    tplStageFilter,
    tplSortBy,
    tplSortOrder,
    templateSearch,
    reloadTick,
  ]);

  // Load distribution batches
  useEffect(() => {
    if (activeTab !== "history") return;
    let active = true;
    const controller = new AbortController();
    async function loadDist() {
      setDistLoading(true);
      try {
        const res = await assignmentsApi.listDistributions(
          { page: distPage, limit: PAGE_SIZE },
          { signal: controller.signal },
        );
        if (!active || controller.signal.aborted) return;
        setDistributions(res.data);
        setDistMeta(res.meta);
      } catch {
        // ignore
      } finally {
        if (active && !controller.signal.aborted) setDistLoading(false);
      }
    }
    void loadDist();
    return () => {
      active = false;
      controller.abort();
    };
  }, [activeTab, distPage, reloadTick]);

  // --- Handlers ---

  async function handleCreateCategory(e) {
    e.preventDefault();
    if (!newCategoryName.trim()) return;
    setBusy(true);
    setModalError("");
    try {
      await assignmentsApi.createCategory({ name: newCategoryName });
      setNewCategoryName("");
      setFeedback({ type: "success", text: tr("Category created.", "Категория создана.") });
      reloadAll();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Failed.");
    } finally {
      setBusy(false);
    }
  }

  function openTemplateModal(tpl = null) {
    setModalError("");
    setTemplateForm({
      title: tpl?.title || "",
      description: tpl?.description || "",
      categoryId: tpl?.categoryId || categories[0]?.id || "",
      subcategory: tpl?.subcategory || "",
      assignmentType: tpl?.assignmentType || "CORE",
      programStage: tpl?.programStage || "",
      priority: tpl?.rawPriority || "MEDIUM",
      defaultDays: tpl?.defaultDays ?? 7,
    });
    setTemplateModal({ editing: tpl });
  }

  async function handleSaveTemplate(e) {
    e.preventDefault();
    if (!templateForm.title.trim()) return;
    setBusy(true);
    setModalError("");
    try {
      if (templateModal.editing) {
        await assignmentsApi.updateTemplate(templateModal.editing.id, templateForm);
        setFeedback({
          type: "success",
          text: tr(
            "Template updated (new immutable version saved; existing student tasks unchanged).",
            "Шаблон обновлён (создана новая версия; назначенные задания не изменены).",
          ),
        });
      } else {
        await assignmentsApi.createTemplate(templateForm);
        setFeedback({ type: "success", text: tr("Template created.", "Шаблон создан.") });
      }
      setTemplateModal(null);
      reloadAll();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDuplicateTemplate(tpl) {
    try {
      await assignmentsApi.duplicateTemplate(tpl.id);
      setFeedback({
        type: "success",
        text: tr(`Duplicated "${tpl.title}".`, `Шаблон «${tpl.title}» скопирован.`),
      });
      reloadAll();
    } catch (err) {
      setFeedback({ type: "error", text: err instanceof Error ? err.message : "Failed." });
    }
  }

  function openEditModal(item) {
    setModalError("");
    setEditForm({
      title: item.title || "",
      description: item.description || "",
      personalInstruction: item.personalInstruction || "",
      categoryId: item.categoryId || "",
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
    if (!editTarget) return;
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
      reloadAll();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Failed.");
    } finally {
      setBusy(false);
    }
  }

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

  async function handleReviewDecision(decision, extra = {}) {
    if (
      !reviewTarget ||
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
                ? tr("Revision requested.", "Запрошена доработка.")
                : tr("Marked as under review.", "Статус: на проверке."),
      });
      reloadAll();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Failed.");
      reloadAll();
      assignmentsApi.getById(reviewTarget.id).then(setReviewTarget).catch(() => {});
    } finally {
      setBusy(false);
    }
  }

  async function handlePostComment(e) {
    e.preventDefault();
    if (!reviewTarget || !commentBody.trim()) return;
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
      reloadAll();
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

  async function handleConfirmArchiveRestore() {
    if (!confirmAction) return;
    setBusy(true);
    try {
      if (confirmAction.kind === "assignment") {
        if (confirmAction.restore) {
          await assignmentsApi.restore(confirmAction.item.id);
          setFeedback({ type: "success", text: tr("Assignment restored.", "Задание восстановлено.") });
        } else {
          await assignmentsApi.archive(confirmAction.item.id);
          setFeedback({ type: "success", text: tr("Assignment archived.", "Задание архивировано.") });
        }
      } else if (confirmAction.kind === "template-delete") {
        await assignmentsApi.deleteTemplate(confirmAction.item.id);
        setFeedback({ type: "success", text: tr("Template permanently deleted.", "Шаблон удалён.") });
      } else {
        if (confirmAction.restore) {
          await assignmentsApi.restoreTemplate(confirmAction.item.id);
          setFeedback({ type: "success", text: tr("Template restored.", "Шаблон восстановлен.") });
        } else {
          await assignmentsApi.archiveTemplate(confirmAction.item.id);
          setFeedback({ type: "success", text: tr("Template archived.", "Шаблон архивирован.") });
        }
      }
      setConfirmAction(null);
      reloadAll();
    } catch (err) {
      setFeedback({ type: "error", text: err instanceof Error ? err.message : "Failed." });
      setConfirmAction(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <section className={styles.pageHeader}>
        <div>
          <div className={styles.eyebrow}>
            <span className={styles.eyebrowDot} />
            {tr("ASSIGNMENTS & REVIEWS", "ЗАДАНИЯ И ПРОВЕРКИ")}
          </div>
          <h1>{tr("Assignments", "Задания")}</h1>
          <p>
            {tr(
              "Assign tasks directly to everyone, selected students, or groups, organize categories, and review submissions.",
              "Назначайте задания всем студентам, выбранным студентам или группам, управляйте категориями и проверяйте работы.",
            )}
          </p>
        </div>

        <div className={styles.headerActions}>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={() => {
              setModalError("");
              setShowCategoryModal(true);
            }}
          >
            <Tag size={14} /> {tr("Categories", "Категории")}
          </button>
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

      {/* 4-Card Live KPI Strip */}
      <section className={styles.statsGrid4}>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.primary}`}>
            <ClipboardList size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Active Assigned Tasks", "Активные задания")}</span>
            <strong>{summary.total}</strong>
          </div>
        </div>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.warning}`}>
            <Clock size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Pending / In Review", "Ожидают проверки")}</span>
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
          {tr("Assigned Tasks", "Назначенные задания")} ({tasksMeta.total})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "templates"}
          className={`${styles.tabButton} ${activeTab === "templates" ? styles.tabButtonActive : ""}`}
          onClick={() => setActiveTab("templates")}
        >
          {tr("Shared Assignment Bank", "Общий банк заданий")} ({templatesMeta.total ?? templates.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "history"}
          className={`${styles.tabButton} ${activeTab === "history" ? styles.tabButtonActive : ""}`}
          onClick={() => setActiveTab("history")}
        >
          {tr("Distribution History", "История назначений")} ({distMeta.total})
        </button>
      </div>

      {/* TAB 1: ASSIGNED TASKS */}
      {activeTab === "tasks" && (
        <section className={styles.panelFlush}>
          <div className={styles.toolbar}>
            {/* Owner Role Tabs: All | Curators | Mentors + Overdue toggle */}
            <div style={{ width: "100%", display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className={`${styles.filterPill} ${ownerRoleFilter === "ALL" ? styles.filterPillActive : ""}`}
                  onClick={() => {
                    setOwnerRoleFilter("ALL");
                    setTasksPage(1);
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
                    setMentorFilter("");
                    setTasksPage(1);
                  }}
                >
                  <UserCheck size={13} />
                  {tr("Curators", "Кураторы")} ({summary.byRole?.CURATOR?.total ?? 0})
                </button>
                <button
                  type="button"
                  className={`${styles.filterPill} ${ownerRoleFilter === "MENTOR" ? styles.filterPillActive : ""}`}
                  onClick={() => {
                    setOwnerRoleFilter("MENTOR");
                    setCuratorFilter("");
                    setTasksPage(1);
                  }}
                >
                  <Compass size={13} />
                  {tr("Mentors", "Менторы")} ({summary.byRole?.MENTOR?.total ?? 0})
                </button>
              </div>

              <button
                type="button"
                className={`${styles.filterPill} ${overdueOnlyFilter ? styles.filterPillActive : ""}`}
                style={
                  overdueOnlyFilter
                    ? {
                        background: "var(--wise-danger-bg)",
                        color: "var(--wise-danger-text)",
                        borderColor: "var(--wise-danger-border)",
                      }
                    : undefined
                }
                onClick={() => {
                  setOverdueOnlyFilter((prev) => !prev);
                  if (statusFilter === "OVERDUE") setStatusFilter("ALL");
                  setTasksPage(1);
                }}
              >
                <AlertTriangle size={13} />
                {tr("Overdue Only", "Только просроченные")} ({summary.overdue ?? 0})
              </button>
            </div>

            <div className={styles.filterGroup}>
              <button
                type="button"
                className={`${styles.filterPill} ${statusFilter === "ALL" ? styles.filterPillActive : ""}`}
                onClick={() => {
                  setStatusFilter("ALL");
                  setTasksPage(1);
                }}
              >
                {tr("All Statuses", "Все статусы")}
              </button>
              {ASSIGNMENT_STATUS_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className={`${styles.filterPill} ${statusFilter === opt.value ? styles.filterPillActive : ""}`}
                  onClick={() => {
                    setStatusFilter(opt.value);
                    if (opt.value === "OVERDUE") {
                      setOverdueOnlyFilter(true);
                    }
                    setTasksPage(1);
                  }}
                >
                  {translateStatus(opt.label)}
                </button>
              ))}
            </div>

            <div className={styles.controlsRight} style={{ flexWrap: "wrap", width: "100%", justifyContent: "flex-start" }}>
              <WiseSelect
                ariaLabel={tr("Filter by curator", "Фильтр по куратору")}
                value={curatorFilter}
                onChange={(val) => {
                  setCuratorFilter(val);
                  if (val && ownerRoleFilter === "MENTOR") {
                    setOwnerRoleFilter("ALL");
                  }
                  setTasksPage(1);
                }}
                options={[
                  { value: "", label: tr("All Curators", "Все кураторы") },
                  ...curators.map((c) => ({ value: c.id, label: c.name })),
                ]}
                style={{ minWidth: 155 }}
              />
              <WiseSelect
                ariaLabel={tr("Filter by mentor", "Фильтр по ментору")}
                value={mentorFilter}
                onChange={(val) => {
                  setMentorFilter(val);
                  if (val && ownerRoleFilter === "CURATOR") {
                    setOwnerRoleFilter("ALL");
                  }
                  setTasksPage(1);
                }}
                options={[
                  { value: "", label: tr("All Mentors", "Все менторы") },
                  ...mentors.map((m) => ({ value: m.id, label: m.name })),
                ]}
                style={{ minWidth: 155 }}
              />
              <WiseSelect
                ariaLabel={tr("Filter by student", "Фильтр по студенту")}
                value={studentFilter}
                onChange={(val) => {
                  setStudentFilter(val);
                  setTasksPage(1);
                }}
                options={[
                  { value: "", label: tr("All Students", "Все студенты") },
                  ...activeStudents.map((s) => ({ value: s.id, label: s.name })),
                ]}
                style={{ minWidth: 160 }}
              />
              <WiseSelect
                ariaLabel={tr("Filter by category", "Фильтр по категории")}
                value={categoryFilter}
                onChange={(val) => {
                  setCategoryFilter(val);
                  setTasksPage(1);
                }}
                options={[
                  { value: "", label: tr("All Categories", "Все категории") },
                  ...categories.map((c) => ({ value: c.id, label: c.name })),
                ]}
                style={{ minWidth: 150 }}
              />
              <label style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12, color: "var(--wise-muted)" }}>
                <span>{tr("Deadline from:", "Дедлайн с:")}</span>
                <input
                  type="date"
                  aria-label={tr("Deadline from", "Дедлайн с")}
                  value={deadlineFrom}
                  onChange={(e) => {
                    setDeadlineFrom(e.target.value);
                    setTasksPage(1);
                  }}
                  style={{
                    border: "1px solid var(--wise-border)",
                    borderRadius: 8,
                    padding: "5px 8px",
                    fontSize: 12.5,
                    background: "var(--wise-surface)",
                    color: "var(--wise-text)",
                  }}
                />
              </label>
              <label style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12, color: "var(--wise-muted)" }}>
                <span>{tr("to:", "по:")}</span>
                <input
                  type="date"
                  aria-label={tr("Deadline to", "Дедлайн по")}
                  value={deadlineTo}
                  onChange={(e) => {
                    setDeadlineTo(e.target.value);
                    setTasksPage(1);
                  }}
                  style={{
                    border: "1px solid var(--wise-border)",
                    borderRadius: 8,
                    padding: "5px 8px",
                    fontSize: 12.5,
                    background: "var(--wise-surface)",
                    color: "var(--wise-text)",
                  }}
                />
              </label>
              <div className={styles.searchInputWrap}>
                <Search size={15} />
                <input
                  type="search"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder={tr("Search tasks, creators or students...", "Поиск заданий, авторов или студентов...")}
                />
              </div>
              {(ownerRoleFilter !== "ALL" ||
                statusFilter !== "ALL" ||
                overdueOnlyFilter ||
                curatorFilter ||
                mentorFilter ||
                studentFilter ||
                categoryFilter ||
                deadlineFrom ||
                deadlineTo ||
                curatorSearchInput ||
                searchInput) && (
                <button
                  type="button"
                  className={styles.smallButton}
                  onClick={() => {
                    setOwnerRoleFilter("ALL");
                    setStatusFilter("ALL");
                    setOverdueOnlyFilter(false);
                    setCuratorFilter("");
                    setMentorFilter("");
                    setStudentFilter("");
                    setCategoryFilter("");
                    setDeadlineFrom("");
                    setDeadlineTo("");
                    setCuratorSearchInput("");
                    setDebouncedCuratorSearch("");
                    setSearchInput("");
                    setDebouncedSearch("");
                    setTasksPage(1);
                  }}
                >
                  <X size={13} /> {tr("Reset Filters", "Сбросить")}
                </button>
              )}
              <button type="button" className={styles.smallButton} onClick={reloadAll}>
                <RefreshCw size={13} />
              </button>
            </div>
          </div>

          {tasksError ? (
            <div className={styles.emptyState}>
              <h3>{tr("Could not load assignments", "Ошибка загрузки")}</h3>
              <p>{tasksError}</p>
              <button type="button" className={styles.secondaryButton} onClick={reloadAll}>
                {tr("Retry", "Повторить")}
              </button>
            </div>
          ) : tasksLoading && tasks.length === 0 ? (
            <div className={styles.emptyState}>
              <ClipboardList size={28} />
              <h3>{tr("Loading assignments...", "Загрузка заданий...")}</h3>
            </div>
          ) : tasks.length === 0 ? (
            <div className={styles.emptyState}>
              <ClipboardList size={28} />
              <h3>{tr("No assignments found", "Задания не найдены")}</h3>
              <p>{tr("Assign a new task or adjust your filters.", "Назначьте новое задание или измените фильтры.")}</p>
            </div>
          ) : (
            <>
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>{tr("Task & Instruction", "Задание и инструкция")}</th>
                      <th>{tr("Creator & Role", "Автор и роль")}</th>
                      <th>{tr("Student", "Студент")}</th>
                      <th>{tr("Deadline", "Дедлайн")}</th>
                      <th>{tr("Created", "Создано")}</th>
                      <th>{tr("Status", "Статус")}</th>
                      <th style={{ textAlign: "right" }}>{tr("Actions", "Действия")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tasks.map((item) => {
                      const urgency = getDeadlineUrgency(item);
                      return (
                      <tr key={item.id} style={{ opacity: item.isArchived ? 0.65 : 1 }}>
                        <td>
                          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                            <strong>{item.title}</strong>
                            <span className={`${styles.badge} ${styles.badgeGray}`} style={{ fontSize: 10.5 }}>
                              {item.category}
                            </span>
                            <span className={`${styles.badge} ${styles.badgeGray}`} style={{ fontSize: 10.5 }}>
                              {item.submissions.length} {tr("att.", "поп.")}
                            </span>
                          </div>
                          <div style={{ fontSize: 12, color: "var(--wise-muted)", marginTop: 3, whiteSpace: "pre-wrap" }}>
                            {item.description || item.personalInstruction || "—"}
                          </div>
                          {item.description && item.personalInstruction && (
                            <div style={{ fontSize: 11.5, color: "var(--wise-accent-text)", marginTop: 2, whiteSpace: "pre-wrap" }}>
                              {item.personalInstruction}
                            </div>
                          )}
                          {item.goalTitle && (
                            <div style={{ fontSize: 11.5, color: "var(--wise-muted)", marginTop: 2 }}>
                              {tr("Goal:", "Цель:")} {item.goalTitle}
                            </div>
                          )}
                        </td>
                        <td>
                          <CreatorRoleBadge
                            role={item.creatorRole || item.assignedByRole}
                            name={item.assignedByName || item.creatorName}
                          />
                        </td>
                        <td>
                          <Link
                            href={`/admin/students/${item.studentId}`}
                            style={{ color: "var(--wise-accent-text)", fontWeight: 600 }}
                          >
                            {item.studentName || item.studentEmail}
                          </Link>
                          <div style={{ fontSize: 11.5, color: "var(--wise-muted)", marginTop: 2 }}>
                            {item.studentCuratorName ? `${tr("Curator", "Куратор")}: ${item.studentCuratorName}` : ""}
                            {item.studentCuratorName && item.studentMentorName ? " · " : ""}
                            {item.studentMentorName ? `${tr("Mentor", "Ментор")}: ${item.studentMentorName}` : ""}
                          </div>
                        </td>
                        <td>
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
                          {item.rescheduleCount > 0 && (
                            <div style={{ fontSize: 11, color: "var(--wise-warning-text)" }}>
                              {tr(`Moved ${item.rescheduleCount}x`, `Перенос: ${item.rescheduleCount}x`)}
                            </div>
                          )}
                        </td>
                        <td style={{ fontSize: 12, color: "var(--wise-muted)", whiteSpace: "nowrap" }}>
                          {formatDateTimeCompact(item.createdAt, {
                            locale,
                            timeZone: viewerTimezone,
                          })}
                        </td>
                        <td>
                          <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                            <StatusBadge value={item.status} />
                            {urgency.isOverdue && item.rawStatus !== "OVERDUE" && (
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
                              <MessageSquare size={12} />
                              {item.rawStatus === "APPROVED"
                                ? tr("View", "Просмотр")
                                : tr("Review", "Проверка")}
                            </button>
                            <button
                              type="button"
                              className={styles.iconActionBtn}
                              onClick={() => openHistory(item)}
                              title={tr("Audit history", "История")}
                            >
                              <History size={13} />
                            </button>
                            {!item.isArchived && (
                              <button
                                type="button"
                                className={styles.iconActionBtn}
                                onClick={() => openEditModal(item)}
                                title={tr("Edit", "Редактировать")}
                              >
                                <Pencil size={13} />
                              </button>
                            )}
                            <button
                              type="button"
                              className={`${styles.iconActionBtn} ${!item.isArchived ? styles.iconActionDanger : ""}`}
                              onClick={() =>
                                setConfirmAction({
                                  kind: "assignment",
                                  item,
                                  restore: item.isArchived,
                                })
                              }
                              title={
                                item.isArchived
                                  ? tr("Restore", "Восстановить")
                                  : tr("Archive", "Архивировать")
                              }
                            >
                              {item.isArchived ? <RotateCcw size={13} /> : <Archive size={13} />}
                            </button>
                          </div>
                        </td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {tasksMeta.totalPages > 1 && (
                <div className={styles.paginationBar} style={{ padding: "12px 18px" }}>
                  <span>
                    {tr(
                      `Page ${tasksMeta.page} of ${tasksMeta.totalPages} (${tasksMeta.total} tasks)`,
                      `Страница ${tasksMeta.page} из ${tasksMeta.totalPages} (всего: ${tasksMeta.total})`,
                    )}
                  </span>
                  <div className={styles.paginationControls}>
                    <button
                      type="button"
                      className={styles.smallButton}
                      disabled={!tasksMeta.hasPreviousPage}
                      onClick={() => setTasksPage((p) => Math.max(1, p - 1))}
                    >
                      <ChevronLeft size={14} /> {tr("Previous", "Назад")}
                    </button>
                    <button
                      type="button"
                      className={styles.smallButton}
                      disabled={!tasksMeta.hasNextPage}
                      onClick={() => setTasksPage((p) => p + 1)}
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

      {/* TAB 2: TEMPLATES LIBRARY */}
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
                ariaLabel={tr("Filter by task type", "Тип задания")}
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
                style={{ minWidth: 145 }}
              />
              <WiseSelect
                ariaLabel={tr("Filter by priority", "Приоритет")}
                value={tplPriorityFilter}
                onChange={(val) => {
                  setTplPriorityFilter(val);
                  setTemplatesPage(1);
                }}
                options={[
                  { value: "", label: tr("All Priorities", "Все приоритеты") },
                  ...PRIORITY_OPTIONS.map((o) => ({ value: o.value, label: translateStatus(o.label) })),
                ]}
                style={{ minWidth: 145 }}
              />
              <WiseSelect
                ariaLabel={tr("Filter by stage", "Этап")}
                value={tplStageFilter}
                onChange={(val) => {
                  setTplStageFilter(val);
                  setTemplatesPage(1);
                }}
                options={[
                  { value: "", label: tr("All Stages", "Все этапы") },
                  ...GOAL_STAGE_OPTIONS.map((o) => ({ value: o.value, label: o.label })),
                ]}
                style={{ minWidth: 140 }}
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
                  { value: "defaultDays:asc", label: tr("Shortest Window", "По сроку") },
                ]}
                style={{ minWidth: 155 }}
              />
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => {
                  setModalError("");
                  setShowCategoryModal(true);
                }}
              >
                <Tag size={14} /> {tr("New Category", "Новая категория")}
              </button>
              <button
                type="button"
                className={styles.primaryButton}
                onClick={() => openTemplateModal(null)}
              >
                <Plus size={14} /> {tr("New Template", "Новый шаблон")}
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

          {templatesLoading && templates.length === 0 ? (
            <div className={styles.emptyState}>
              <h3>{tr("Loading templates...", "Загрузка шаблонов...")}</h3>
            </div>
          ) : templates.length === 0 ? (
            <div className={styles.emptyState}>
              <FolderPlus size={28} />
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
                templates={templates}
                mode="admin"
                onUseTemplate={(tpl) => {
                  setWizardTemplate(tpl);
                  setShowWizard(true);
                }}
                onDuplicate={handleDuplicateTemplate}
                onEdit={openTemplateModal}
                onToggleArchive={(tpl) =>
                  setConfirmAction({
                    kind: "template",
                    item: tpl,
                    restore: tpl.isArchived,
                  })
                }
                onDelete={(tpl) =>
                  setConfirmAction({
                    kind: "template-delete",
                    item: tpl,
                    restore: false,
                  })
                }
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

      {/* TAB 3: DISTRIBUTION HISTORY */}
      {activeTab === "history" && (
        <section className={styles.panelFlush}>
          {distLoading && distributions.length === 0 ? (
            <div className={styles.emptyState}>
              <h3>{tr("Loading distribution history...", "Загрузка истории...")}</h3>
            </div>
          ) : distributions.length === 0 ? (
            <div className={styles.emptyState}>
              <History size={28} />
              <h3>{tr("No distribution batches recorded yet", "История назначений пока пуста")}</h3>
            </div>
          ) : (
            <>
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>{tr("Assignment / Template", "Задание / Шаблон")}</th>
                      <th>{tr("Assigned To", "Кому назначено")}</th>
                      <th>{tr("Assigned By", "Кто назначил")}</th>
                      <th>{tr("Deadline", "Дедлайн")}</th>
                      <th>{tr("Linked Goal", "Цель")}</th>
                      <th>{tr("Date", "Дата")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {distributions.map((b) => (
                      <tr key={b.id}>
                        <td><strong>{b.templateTitle}</strong></td>
                        <td>
                          {b.targetLabel} ({b.assignedCount})
                        </td>
                        <td>{b.assignedByName || "—"}</td>
                        <td>{b.deadlineSummary}</td>
                        <td>{b.goalTitle || "—"}</td>
                        <td>{b.assignedDate || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {distMeta.totalPages > 1 && (
                <div className={styles.paginationBar} style={{ padding: "12px 18px" }}>
                  <span>
                    {tr(
                      `Page ${distMeta.page} of ${distMeta.totalPages}`,
                      `Страница ${distMeta.page} из ${distMeta.totalPages}`,
                    )}
                  </span>
                  <div className={styles.paginationControls}>
                    <button
                      type="button"
                      className={styles.smallButton}
                      disabled={!distMeta.hasPreviousPage}
                      onClick={() => setDistPage((p) => Math.max(1, p - 1))}
                    >
                      <ChevronLeft size={14} /> {tr("Previous", "Назад")}
                    </button>
                    <button
                      type="button"
                      className={styles.smallButton}
                      disabled={!distMeta.hasNextPage}
                      onClick={() => setDistPage((p) => p + 1)}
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

      {/* MODAL: Categories */}
      {showCategoryModal && (
        <Modal
          title={tr("Assignment Categories", "Категории заданий")}
          onClose={() => setShowCategoryModal(false)}
          maxWidth={440}
        >
          <form className={styles.formStack} onSubmit={handleCreateCategory}>
            {modalError && <div style={{ color: "var(--wise-danger-text)", fontSize: 13 }}>{modalError}</div>}
            <div className={styles.formField}>
              <label>{tr("New Category Name *", "Название новой категории *")}</label>
              <input
                required
                value={newCategoryName}
                onChange={(e) => setNewCategoryName(e.target.value)}
                placeholder={tr("e.g. Scholarship Essays", "Напр.: Стипендиальные эссе")}
              />
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {categories.map((c) => (
                <span key={c.id} className={`${styles.badge} ${styles.badgeBlue}`}>
                  {c.name}
                </span>
              ))}
            </div>
            <div className={styles.modalActions}>
              <button type="button" className={styles.secondaryButton} onClick={() => setShowCategoryModal(false)}>
                {tr("Close", "Закрыть")}
              </button>
              <button type="submit" className={styles.primaryButton} disabled={busy}>
                {busy ? tr("Saving...", "Сохранение...") : tr("Add Category", "Добавить")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* MODAL: Create / Edit Template */}
      {templateModal && (
        <Modal
          title={
            templateModal.editing
              ? tr("Edit Assignment Template", "Редактировать шаблон")
              : tr("New Assignment Template", "Новый шаблон задания")
          }
          onClose={() => setTemplateModal(null)}
          maxWidth={540}
        >
          <form className={styles.formStack} onSubmit={handleSaveTemplate}>
            {modalError && <div style={{ color: "var(--wise-danger-text)", fontSize: 13 }}>{modalError}</div>}
            <div className={styles.formField}>
              <label>{tr("Title *", "Название *")}</label>
              <input
                required
                value={templateForm.title}
                onChange={(e) => setTemplateForm((p) => ({ ...p, title: e.target.value }))}
              />
            </div>
            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Category", "Категория")}</label>
                <div style={{ display: "flex", gap: 6 }}>
                  <select
                    style={{ flex: 1 }}
                    value={templateForm.categoryId}
                    onChange={(e) => setTemplateForm((p) => ({ ...p, categoryId: e.target.value }))}
                  >
                    <option value="">{tr("General", "Общая")}</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <CategoryQuickCreateRow
                  value={inlineCategoryName}
                  onChange={setInlineCategoryName}
                  placeholder={tr("Or type new category...", "Или новая категория...")}
                  addLabel={tr("Add", "Добавить")}
                  disabled={busy}
                  onAdd={async () => {
                    if (!inlineCategoryName.trim()) return;
                    setBusy(true);
                    setModalError("");
                    try {
                      const created = await assignmentsApi.createCategory({ name: inlineCategoryName });
                      setInlineCategoryName("");
                      setTemplateForm((p) => ({ ...p, categoryId: created.id }));
                      reloadAll();
                    } catch (err) {
                      setModalError(err instanceof Error ? err.message : "Failed.");
                    } finally {
                      setBusy(false);
                    }
                  }}
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Priority", "Приоритет")}</label>
                <select
                  value={templateForm.priority}
                  onChange={(e) => setTemplateForm((p) => ({ ...p, priority: e.target.value }))}
                >
                  {PRIORITY_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {translateStatus(o.label)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Subcategory (optional)", "Подкатегория")}</label>
                <input
                  value={templateForm.subcategory}
                  onChange={(e) => setTemplateForm((p) => ({ ...p, subcategory: e.target.value }))}
                  placeholder={tr("e.g., Personal Statement, SAT Reading", "напр., Personal Statement")}
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Task Type", "Тип задания")}</label>
                <select
                  value={templateForm.assignmentType}
                  onChange={(e) => setTemplateForm((p) => ({ ...p, assignmentType: e.target.value }))}
                >
                  <option value="CORE">CORE</option>
                  <option value="RECOMMENDED">RECOMMENDED</option>
                  <option value="CONDITIONAL">CONDITIONAL</option>
                </select>
              </div>
            </div>
            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Program Stage", "Этап программы")}</label>
                <select
                  value={templateForm.programStage}
                  onChange={(e) => setTemplateForm((p) => ({ ...p, programStage: e.target.value }))}
                >
                  <option value="">{tr("Any Stage", "Любой этап")}</option>
                  {GOAL_STAGE_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
              </div>
              <div className={styles.formField}>
                <label>{tr("Default Deadline Window (days)", "Срок по умолчанию (дней)")}</label>
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={templateForm.defaultDays}
                  onChange={(e) => setTemplateForm((p) => ({ ...p, defaultDays: e.target.value }))}
                />
              </div>
            </div>
            <div className={styles.formField}>
              <label>{tr("Description / Instructions", "Описание / Инструкции")}</label>
              <textarea
                rows={4}
                value={templateForm.description}
                onChange={(e) => setTemplateForm((p) => ({ ...p, description: e.target.value }))}
              />
            </div>
            <div className={styles.modalActions}>
              <button type="button" className={styles.secondaryButton} onClick={() => setTemplateModal(null)}>
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={styles.primaryButton} disabled={busy}>
                {busy ? tr("Saving...", "Сохранение...") : tr("Save Template", "Сохранить")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* MODAL: Edit Single Assignment */}
      {editTarget && (
        <Modal
          title={tr("Edit Student Assignment", "Редактировать задание студента")}
          onClose={() => setEditTarget(null)}
          maxWidth={540}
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

      {/* MODAL: Review Submissions & Comments */}
      {reviewTarget && (
        <AssignmentReviewModal
          target={reviewTarget}
          onClose={() => setReviewTarget(null)}
          canReview
          reviewFeedback={reviewFeedback}
          setReviewFeedback={setReviewFeedback}
          commentBody={commentBody}
          setCommentBody={setCommentBody}
          modalError={modalError}
          busy={busy}
          onReviewDecision={handleReviewDecision}
          onPostComment={handlePostComment}
          locale={locale}
          tr={tr}
        />
      )}

      {/* MODAL: Audit History */}
      {historyModal && (
        <AssignmentHistoryModal
          historyModal={historyModal}
          onClose={() => setHistoryModal(null)}
          locale={locale}
          tr={tr}
        />
      )}

      {/* Confirm Archive / Restore */}
      {confirmAction && (
        <ConfirmDialog
          title={
            confirmAction.kind === "template-delete"
              ? tr("Delete Template", "Удалить шаблон")
              : confirmAction.restore
                ? tr("Restore Item", "Восстановить")
                : tr("Archive Item", "Архивировать")
          }
          message={
            confirmAction.kind === "template-delete"
              ? tr(`Permanently delete template "${confirmAction.item.title}"?`, `Удалить шаблон «${confirmAction.item.title}» без возможности восстановления?`)
              : confirmAction.restore
                ? tr(`Restore "${confirmAction.item.title}"?`, `Восстановить «${confirmAction.item.title}»?`)
                : tr(`Archive "${confirmAction.item.title}"?`, `Архивировать «${confirmAction.item.title}»?`)
          }
          confirmLabel={
            confirmAction.kind === "template-delete"
              ? tr("Delete", "Удалить")
              : confirmAction.restore
                ? tr("Restore", "Восстановить")
                : tr("Archive", "Архивировать")
          }
          danger={!confirmAction.restore}
          onCancel={() => setConfirmAction(null)}
          onConfirm={handleConfirmArchiveRestore}
        />
      )}
      <AssignmentDistributionWizard
        open={showWizard}
        onClose={() => setShowWizard(false)}
        role="ADMIN"
        templates={templates}
        categories={categories}
        students={activeStudents}
        initialTemplate={wizardTemplate}
        onSuccess={(res) => {
          setFeedback({
            type: "success",
            text: tr(
              `Distributed ${res.assignedCount} assignment(s)${res.skippedDuplicatesCount ? ` (${res.skippedDuplicatesCount} duplicate(s) skipped)` : ""}.`,
              `Выдано заданий: ${res.assignedCount}${res.skippedDuplicatesCount ? ` (пропущено дубликатов: ${res.skippedDuplicatesCount})` : ""}.`,
            ),
          });
          reloadAll();
        }}
      />
    </div>
  );
}
