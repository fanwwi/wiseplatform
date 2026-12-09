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
  Copy,
  ExternalLink,
  FolderPlus,
  History,
  MessageSquare,
  Paperclip,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Tag,
  Trash2,
  X,
} from "lucide-react";

import styles from "../Admin.module.css";
import { ConfirmDialog, Modal, StatusBadge } from "../components/AdminUI";
import WiseSelect from "../../../components/common/WiseSelect";
import { useLanguage } from "../../../i18n/LanguageContext";
import { toSafeExternalUrl } from "../../../lib/urlSafety";
import {
  ASSIGNMENT_STATUS_OPTIONS,
  PRIORITY_OPTIONS,
} from "../../../lib/apiMappers";
import { assignmentsApi } from "../../../lib/services/assignmentsApi";
import { documentsApi } from "../../../lib/services/documentsApi";
import { studentsApi } from "../../../lib/services/studentsApi";
import { goalsApi } from "../../../lib/services/goalsApi";
import AssignmentDistributionWizard from "../../../components/phase5/AssignmentDistributionWizard";

const PAGE_SIZE = 20;

function defaultDatePlusDays(days = 7) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export default function AdminAssignmentsPage() {
  return (
    <Suspense fallback={null}>
      <AdminAssignmentsContent />
    </Suspense>
  );
}

function AdminAssignmentsContent() {
  const searchParams = useSearchParams();
  const { tr, translateStatus } = useLanguage();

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
    overdue: 0,
  });
  const [tasksPage, setTasksPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState(
    validStatuses.has(initialStatusParam.toUpperCase())
      ? initialStatusParam.toUpperCase()
      : "ALL",
  );
  const [categoryFilter, setCategoryFilter] = useState("");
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
  const [activeStudents, setActiveStudents] = useState([]);
  const [groups, setGroups] = useState([]);
  const [studentGoalsState, setStudentGoalsState] = useState({
    studentId: null,
    items: [],
  });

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
    priority: "MEDIUM",
    defaultDays: 7,
  });

  // Distribute modal & 5-step Distribution Wizard
  const [showDistributeModal, setShowDistributeModal] = useState(false);
  const [showWizard, setShowWizard] = useState(false);
  const [wizardTemplate, setWizardTemplate] = useState(null);
  const [distForm, setDistForm] = useState({
    templateId: "",
    title: "",
    description: "",
    categoryId: "",
    priority: "MEDIUM",
    defaultDeadlineAt: defaultDatePlusDays(7),
    allowResubmission: true,
    goalId: "",
    targetLabel: "",
  });
  const [selectedTargets, setSelectedTargets] = useState({}); // { [studentId]: { deadlineAt, personalInstruction } }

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

  const reloadAll = useCallback(() => {
    setReloadTick((n) => n + 1);
  }, []);

  // Load reference data (categories, active students, groups)
  useEffect(() => {
    let active = true;
    async function loadRefs() {
      try {
        const [cats, stuRes, settingsRef] = await Promise.all([
          assignmentsApi.listCategories(),
          studentsApi.list({ page: 1, limit: 100, status: "ACTIVE" }),
          studentsApi.getSettingsReference().catch(() => ({ groups: [] })),
        ]);
        if (!active) return;
        setCategories(cats);
        setActiveStudents(stuRes.data || []);
        setGroups(settingsRef.groups || []);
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
            status: statusFilter === "ALL" ? undefined : statusFilter,
            categoryId: categoryFilter || undefined,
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
    statusFilter,
    categoryFilter,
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
  }, [templatesPage, showArchived, templateSearch, reloadTick]);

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

  // Load goals when exactly 1 student is selected in distribute wizard
  const selectedIds = Object.keys(selectedTargets);
  const singleSelectedStudentId = selectedIds.length === 1 ? selectedIds[0] : null;
  useEffect(() => {
    if (!singleSelectedStudentId) return;
    let active = true;
    goalsApi
      .listByStudent(singleSelectedStudentId)
      .then((res) => {
        if (active) {
          setStudentGoalsState({
            studentId: singleSelectedStudentId,
            items: res.goals || [],
          });
        }
      })
      .catch(() => {
        if (active) {
          setStudentGoalsState({ studentId: singleSelectedStudentId, items: [] });
        }
      });
    return () => {
      active = false;
    };
  }, [singleSelectedStudentId]);

  const studentGoals =
    studentGoalsState.studentId === singleSelectedStudentId
      ? studentGoalsState.items
      : [];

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

  function openDistributeWizard(prefillTemplate = null) {
    setModalError("");
    const days = prefillTemplate?.defaultDays ?? 7;
    setDistForm({
      templateId: prefillTemplate?.id || "",
      title: prefillTemplate?.title || "",
      description: prefillTemplate?.description || "",
      categoryId: prefillTemplate?.categoryId || categories[0]?.id || "",
      priority: prefillTemplate?.rawPriority || "MEDIUM",
      defaultDeadlineAt: defaultDatePlusDays(days),
      allowResubmission: true,
      goalId: "",
      targetLabel: "",
    });
    setSelectedTargets({});
    setShowDistributeModal(true);
  }

  function handleWizardTemplateChange(templateId) {
    const tpl = templates.find((t) => t.id === templateId);
    if (!tpl) {
      setDistForm((p) => ({ ...p, templateId: "" }));
      return;
    }
    setDistForm((p) => ({
      ...p,
      templateId: tpl.id,
      title: tpl.title,
      description: tpl.description || "",
      categoryId: tpl.categoryId || p.categoryId,
      priority: tpl.rawPriority || "MEDIUM",
      defaultDeadlineAt: defaultDatePlusDays(tpl.defaultDays || 7),
    }));
  }

  function toggleStudentTarget(studentId) {
    setSelectedTargets((prev) => {
      const next = { ...prev };
      if (next[studentId]) {
        delete next[studentId];
      } else {
        next[studentId] = {
          deadlineAt: distForm.defaultDeadlineAt,
          personalInstruction: "",
        };
      }
      return next;
    });
  }

  function quickAddGroup(group) {
    const matching = activeStudents.filter(
      (s) => s.group === group.name || (Array.isArray(s.groups) && s.groups.includes(group.name)),
    );
    if (matching.length === 0) return;
    setSelectedTargets((prev) => {
      const next = { ...prev };
      for (const s of matching) {
        if (!next[s.id]) {
          next[s.id] = {
            deadlineAt: distForm.defaultDeadlineAt,
            personalInstruction: "",
          };
        }
      }
      return next;
    });
    setDistForm((p) => ({ ...p, targetLabel: p.targetLabel || group.name }));
  }

  async function handleDistributeSubmit(e) {
    e.preventDefault();
    const targets = Object.entries(selectedTargets).map(([studentId, cfg]) => ({
      studentId,
      deadlineAt: cfg.deadlineAt || distForm.defaultDeadlineAt,
      personalInstruction: cfg.personalInstruction || undefined,
      goalId: selectedIds.length === 1 && distForm.goalId ? distForm.goalId : undefined,
    }));
    if (targets.length === 0) {
      setModalError(tr("Select at least one student.", "Выберите хотя бы одного студента."));
      return;
    }
    if (!distForm.title.trim() && !distForm.templateId) {
      setModalError(tr("Provide a title or select a template.", "Укажите название или выберите шаблон."));
      return;
    }

    setBusy(true);
    setModalError("");
    try {
      const res = await assignmentsApi.distribute({
        ...distForm,
        targets,
      });
      setShowDistributeModal(false);
      setFeedback({
        type: "success",
        text: tr(
          `Distributed assignment to ${res.assignedCount} student(s).`,
          `Задание назначено ${res.assignedCount} студентам.`,
        ),
      });
      reloadAll();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Failed.");
    } finally {
      setBusy(false);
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
      currentDeadlineAt: item.deadline || "",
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
      await assignmentsApi.update(editTarget.id, editForm);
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

  async function handleReviewDecision(decision) {
    if (!reviewTarget) return;
    setBusy(true);
    setModalError("");
    try {
      await assignmentsApi.createReview(reviewTarget.id, {
        decision,
        feedback: reviewFeedback,
        submissionId: reviewTarget.latestSubmission?.id,
      });
      setReviewTarget(null);
      setReviewFeedback("");
      setFeedback({
        type: "success",
        text:
          decision === "APPROVED"
            ? tr("Submission approved.", "Работа одобрена.")
            : decision === "REVISION_REQUIRED"
              ? tr("Revision requested.", "Запрошена доработка.")
              : tr("Marked as under review.", "Статус: на проверке."),
      });
      reloadAll();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Failed.");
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
            background: feedback.type === "error" ? "#fef2f2" : "#ecfdf5",
            color: feedback.type === "error" ? "#991b1b" : "#065f46",
            border:
              feedback.type === "error"
                ? "1px solid #fecaca"
                : "1px solid #a7f3d0",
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
            <div className={styles.filterGroup}>
              <button
                type="button"
                className={`${styles.filterPill} ${statusFilter === "ALL" ? styles.filterPillActive : ""}`}
                onClick={() => {
                  setStatusFilter("ALL");
                  setTasksPage(1);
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
                    setTasksPage(1);
                  }}
                >
                  {translateStatus(opt.label)}
                </button>
              ))}
            </div>

            <div className={styles.controlsRight}>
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
                style={{ minWidth: 165 }}
              />
              <div className={styles.searchInputWrap}>
                <Search size={15} />
                <input
                  type="search"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder={tr("Search tasks or students...", "Поиск заданий или студентов...")}
                />
              </div>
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
                      <th>{tr("Student", "Студент")}</th>
                      <th>{tr("Category & Goal", "Категория и цель")}</th>
                      <th>{tr("Attempts", "Попытки")}</th>
                      <th>{tr("Deadline", "Дедлайн")}</th>
                      <th>{tr("Status", "Статус")}</th>
                      <th style={{ textAlign: "right" }}>{tr("Actions", "Действия")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tasks.map((item) => (
                      <tr key={item.id} style={{ opacity: item.isArchived ? 0.65 : 1 }}>
                        <td>
                          <strong>{item.title}</strong>
                          <div style={{ fontSize: 12, color: "#64748b", marginTop: 2 }}>
                            {item.personalInstruction ||
                              item.description ||
                              (item.curatorName ? `${tr("Curator", "Куратор")}: ${item.curatorName}` : "—")}
                          </div>
                        </td>
                        <td>
                          <Link
                            href={`/admin/students/${item.studentId}`}
                            style={{ color: "#1769ea", fontWeight: 600 }}
                          >
                            {item.studentName || item.studentEmail}
                          </Link>
                        </td>
                        <td>
                          <span>{item.category}</span>
                          {item.goalTitle && (
                            <div style={{ fontSize: 12, color: "#64748b" }}>{item.goalTitle}</div>
                          )}
                        </td>
                        <td>
                          <span className={`${styles.badge} ${styles.badgeGray}`}>
                            {item.submissions.length}
                          </span>
                        </td>
                        <td>
                          <span>{item.deadline || "—"}</span>
                          {item.rescheduleCount > 0 && (
                            <div style={{ fontSize: 11, color: "#c97d14" }}>
                              {tr(`Moved ${item.rescheduleCount}x`, `Перенос: ${item.rescheduleCount}x`)}
                            </div>
                          )}
                        </td>
                        <td>
                          <StatusBadge value={item.status} />
                        </td>
                        <td>
                          <div className={styles.rowActions} style={{ justifyContent: "flex-end" }}>
                            <button
                              type="button"
                              className={styles.smallButton}
                              onClick={() => openReviewModal(item)}
                            >
                              <MessageSquare size={12} />
                              {tr("Review", "Проверка")}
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
                    ))}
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
                className={`${styles.filterPill} ${!categoryFilter ? styles.filterPillActive : ""}`}
                onClick={() => setCategoryFilter("")}
              >
                {tr("All Categories", "Все категории")} ({templates.length})
              </button>
              {categories.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className={`${styles.filterPill} ${categoryFilter === c.id ? styles.filterPillActive : ""}`}
                  onClick={() => setCategoryFilter(c.id)}
                >
                  {c.name}
                </button>
              ))}
            </div>
            <div className={styles.controlsRight}>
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
          ) : templates.filter((t) => !categoryFilter || t.categoryId === categoryFilter).length === 0 ? (
            <div className={styles.emptyState}>
              <FolderPlus size={28} />
              <h3>{tr("No templates in this category", "В этой категории пока нет шаблонов")}</h3>
              <button type="button" className={styles.primaryButton} onClick={() => openTemplateModal(null)}>
                <Plus size={14} /> {tr("Create Template", "Создать шаблон")}
              </button>
            </div>
          ) : (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, minmax(310px, 1fr))",
                gap: 14,
                padding: 18,
              }}
            >
              {templates
                .filter((t) => !categoryFilter || t.categoryId === categoryFilter)
                .map((tpl) => (
                  <article
                    key={tpl.id}
                    style={{
                      border: "1px solid #e6edf7",
                      borderRadius: 16,
                      padding: 16,
                      background: tpl.isArchived ? "#f8fafc" : "#ffffff",
                      opacity: tpl.isArchived ? 0.72 : 1,
                      display: "flex",
                      flexDirection: "column",
                      justifyContent: "space-between",
                      gap: 12,
                      boxShadow: "0 4px 14px rgba(15, 23, 42, 0.03)",
                    }}
                  >
                    <div>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 8 }}>
                        <span className={`${styles.badge} ${styles.badgeBlue}`}>
                          <Tag size={11} style={{ marginRight: 4 }} />
                          {tpl.category || tr("General", "Общая")}
                        </span>
                        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                          <StatusBadge value={tpl.priority} />
                          <span className={`${styles.badge} ${styles.badgeMuted}`}>
                            v{tpl.currentVersion}
                          </span>
                        </div>
                      </div>
                      <h3 style={{ margin: "0 0 6px", fontSize: 15.5, fontWeight: 700, color: "var(--wise-text, #111c33)" }}>
                        {tpl.title}
                      </h3>
                      <p style={{ margin: 0, fontSize: 13, color: "var(--wise-muted, #5c6b82)", lineHeight: 1.45 }}>
                        {tpl.description || tr("Reusable admissions task template.", "Готовый шаблон задания для студентов.")}
                      </p>
                      {tpl.createdByName && (
                        <div style={{ marginTop: 8, fontSize: 11.5, color: "var(--wise-muted-2, #64748b)" }}>
                          {tr("Author:", "Автор:")} {tpl.createdByName}
                        </div>
                      )}
                    </div>

                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        paddingTop: 10,
                        borderTop: "1px solid var(--wise-border, #e2e8f0)",
                        gap: 8,
                        flexWrap: "wrap",
                      }}
                    >
                      <span style={{ fontSize: 12, color: "var(--wise-muted, #64748b)", display: "inline-flex", alignItems: "center", gap: 4 }}>
                        <Clock size={12} /> {tpl.defaultDays} {tr("days window", "дн. на выполнение")}
                      </span>
                      <div className={styles.rowActions}>
                        {!tpl.isArchived && (
                          <button
                            type="button"
                            className={styles.smallButton}
                            onClick={() => {
                              setWizardTemplate(tpl);
                              setShowWizard(true);
                            }}
                          >
                            <Send size={12} /> {tr("Use & Assign", "Использовать")}
                          </button>
                        )}
                        <button
                          type="button"
                          className={styles.iconActionBtn}
                          onClick={() => handleDuplicateTemplate(tpl)}
                          title={tr("Duplicate", "Копировать")}
                        >
                          <Copy size={13} />
                        </button>
                        {!tpl.isArchived && (
                          <button
                            type="button"
                            className={styles.iconActionBtn}
                            onClick={() => openTemplateModal(tpl)}
                            title={tr("Edit", "Редактировать")}
                          >
                            <Pencil size={13} />
                          </button>
                        )}
                        <button
                          type="button"
                          className={`${styles.iconActionBtn} ${!tpl.isArchived ? styles.iconActionDanger : ""}`}
                          onClick={() =>
                            setConfirmAction({
                              kind: "template",
                              item: tpl,
                              restore: tpl.isArchived,
                            })
                          }
                          title={
                            tpl.isArchived
                              ? tr("Restore", "Восстановить")
                              : tr("Archive", "Архивировать")
                          }
                        >
                          {tpl.isArchived ? <RotateCcw size={13} /> : <Archive size={13} />}
                        </button>
                        <button
                          type="button"
                          className={`${styles.iconActionBtn} ${styles.iconActionDanger}`}
                          onClick={() =>
                            setConfirmAction({
                              kind: "template-delete",
                              item: tpl,
                              restore: false,
                            })
                          }
                          title={tr("Delete permanently", "Удалить")}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
            </div>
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
            {modalError && <div style={{ color: "#b91c1c", fontSize: 13 }}>{modalError}</div>}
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
            {modalError && <div style={{ color: "#b91c1c", fontSize: 13 }}>{modalError}</div>}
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
                <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
                  <input
                    value={inlineCategoryName}
                    onChange={(e) => setInlineCategoryName(e.target.value)}
                    placeholder={tr("Or type new category...", "Или новая категория...")}
                    style={{ flex: 1, fontSize: 12.5, padding: "6px 10px" }}
                  />
                  <button
                    type="button"
                    className={styles.smallButton}
                    disabled={busy || !inlineCategoryName.trim()}
                    onClick={async () => {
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
                  >
                    <Plus size={12} /> {tr("Add", "Добавить")}
                  </button>
                </div>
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

      {/* MODAL: Distribute Assignment Wizard */}
      {showDistributeModal && (
        <Modal
          title={tr("Distribute Assignment", "Назначить задание студентам")}
          onClose={() => setShowDistributeModal(false)}
          maxWidth={720}
        >
          <form className={styles.formStack} onSubmit={handleDistributeSubmit}>
            {modalError && <div style={{ color: "#b91c1c", fontSize: 13 }}>{modalError}</div>}

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Load from Template", "Из шаблона")}</label>
                <select
                  value={distForm.templateId}
                  onChange={(e) => handleWizardTemplateChange(e.target.value)}
                >
                  <option value="">{tr("— Custom assignment —", "— Произвольное задание —")}</option>
                  {templates
                    .filter((t) => !t.isArchived)
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title} ({t.category})
                      </option>
                    ))}
                </select>
              </div>
              <div className={styles.formField}>
                <label>{tr("Default Deadline *", "Общий дедлайн *")}</label>
                <input
                  type="date"
                  required
                  value={distForm.defaultDeadlineAt}
                  onChange={(e) =>
                    setDistForm((p) => ({ ...p, defaultDeadlineAt: e.target.value }))
                  }
                />
              </div>
            </div>

            <div className={styles.formField}>
              <label>{tr("Title *", "Название *")}</label>
              <input
                required
                value={distForm.title}
                onChange={(e) => setDistForm((p) => ({ ...p, title: e.target.value }))}
              />
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Category", "Категория")}</label>
                <select
                  value={distForm.categoryId}
                  onChange={(e) => setDistForm((p) => ({ ...p, categoryId: e.target.value }))}
                >
                  <option value="">{tr("General", "Общая")}</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className={styles.formField}>
                <label>{tr("Priority", "Приоритет")}</label>
                <select
                  value={distForm.priority}
                  onChange={(e) => setDistForm((p) => ({ ...p, priority: e.target.value }))}
                >
                  {PRIORITY_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {translateStatus(o.label)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className={styles.formField}>
              <label>{tr("Instructions / Description", "Описание / Инструкции")}</label>
              <textarea
                rows={2}
                value={distForm.description}
                onChange={(e) => setDistForm((p) => ({ ...p, description: e.target.value }))}
              />
            </div>

            {groups.length > 0 && (
              <div>
                <div style={{ fontSize: 12, fontWeight: 600, color: "#475569", marginBottom: 6 }}>
                  {tr("Quick-Add by Group", "Быстрый выбор по группе")}
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {groups.map((grp) => (
                    <button
                      key={grp.id}
                      type="button"
                      className={styles.smallButton}
                      onClick={() => quickAddGroup(grp)}
                    >
                      + {grp.name}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div>
              <div style={{ fontSize: 12.5, fontWeight: 650, color: "#43536a", marginBottom: 6 }}>
                {tr("Select Students", "Выберите студентов")} ({selectedIds.length})
              </div>
              <div
                style={{
                  maxHeight: 220,
                  overflowY: "auto",
                  border: "1px solid #dbe3ef",
                  borderRadius: 10,
                  padding: 10,
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
                }}
              >
                {activeStudents.length === 0 ? (
                  <p style={{ margin: 0, fontSize: 13, color: "#64748b" }}>
                    {tr("No active students found.", "Активных студентов нет.")}
                  </p>
                ) : (
                  activeStudents.map((stu) => {
                    const checked = Boolean(selectedTargets[stu.id]);
                    return (
                      <div
                        key={stu.id}
                        style={{
                          padding: "8px 10px",
                          borderRadius: 8,
                          background: checked ? "#f2f7ff" : "#fafcff",
                          border: `1px solid ${checked ? "#bcd6ff" : "#edf2f7"}`,
                        }}
                      >
                        <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", fontSize: 13 }}>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleStudentTarget(stu.id)}
                          />
                          <strong>{stu.name}</strong>
                          <span style={{ color: "#64748b", fontSize: 12 }}>{stu.email}</span>
                        </label>
                        {checked && (
                          <div className={styles.formGrid} style={{ marginTop: 8 }}>
                            <input
                              type="date"
                              value={selectedTargets[stu.id].deadlineAt || ""}
                              onChange={(e) =>
                                setSelectedTargets((prev) => ({
                                  ...prev,
                                  [stu.id]: { ...prev[stu.id], deadlineAt: e.target.value },
                                }))
                              }
                            />
                            <input
                              value={selectedTargets[stu.id].personalInstruction || ""}
                              onChange={(e) =>
                                setSelectedTargets((prev) => ({
                                  ...prev,
                                  [stu.id]: {
                                    ...prev[stu.id],
                                    personalInstruction: e.target.value,
                                  },
                                }))
                              }
                              placeholder={tr("Personal note (optional)", "Персональная инструкция")}
                            />
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {singleSelectedStudentId && studentGoals.length > 0 && (
              <div className={styles.formField}>
                <label>{tr("Link to Student Goal (optional)", "Связать с целью студента")}</label>
                <select
                  value={distForm.goalId}
                  onChange={(e) => setDistForm((p) => ({ ...p, goalId: e.target.value }))}
                >
                  <option value="">{tr("None", "Без привязки")}</option>
                  {studentGoals.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.title} ({g.stage})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <label style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 13 }}>
              <input
                type="checkbox"
                checked={distForm.allowResubmission}
                onChange={(e) =>
                  setDistForm((p) => ({ ...p, allowResubmission: e.target.checked }))
                }
              />
              {tr("Allow student resubmissions", "Разрешить пересдачу")}
            </label>

            <div className={styles.modalActions}>
              <button type="button" className={styles.secondaryButton} onClick={() => setShowDistributeModal(false)}>
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={styles.primaryButton} disabled={busy}>
                {busy
                  ? tr("Distributing...", "Назначение...")
                  : tr(`Distribute (${selectedIds.length})`, `Назначить (${selectedIds.length})`)}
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
            {modalError && <div style={{ color: "#b91c1c", fontSize: 13 }}>{modalError}</div>}
            <div className={styles.formField}>
              <label>{tr("Title *", "Название *")}</label>
              <input
                required
                value={editForm.title}
                onChange={(e) => setEditForm((p) => ({ ...p, title: e.target.value }))}
              />
            </div>
            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Deadline", "Дедлайн")}</label>
                <input
                  type="date"
                  value={editForm.currentDeadlineAt}
                  onChange={(e) =>
                    setEditForm((p) => ({ ...p, currentDeadlineAt: e.target.value }))
                  }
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
        <Modal
          title={reviewTarget.title}
          subtitle={`${reviewTarget.studentName} · ${tr("Due", "Срок")}: ${reviewTarget.deadline || "—"}`}
          onClose={() => setReviewTarget(null)}
          maxWidth={680}
        >
          <div className={styles.formStack}>
            {modalError && <div style={{ color: "#b91c1c", fontSize: 13 }}>{modalError}</div>}

            <div>
              <strong style={{ fontSize: 13 }}>
                {tr("Submission Attempts", "Попытки сдачи")} ({reviewTarget.submissions.length})
              </strong>
              {reviewTarget.submissions.length === 0 ? (
                <p style={{ margin: "6px 0 0", fontSize: 13, color: "#64748b" }}>
                  {tr("No submissions yet.", "Студент ещё не отправил работу.")}
                </p>
              ) : (
                <div className={styles.listStack} style={{ marginTop: 8, maxHeight: 230, overflowY: "auto" }}>
                  {reviewTarget.submissions.map((sub) => (
                    <div key={sub.id} className={styles.listItem}>
                      <div style={{ width: "100%" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                          <strong>{tr("Attempt", "Попытка")} #{sub.attemptNumber}</strong>
                          <span style={{ fontSize: 12, color: sub.isLate ? "#dc2626" : "#64748b" }}>
                            {sub.submittedAt ? new Date(sub.submittedAt).toLocaleString() : ""}
                            {sub.isLate ? ` · ${sub.daysLate}d late` : ""}
                          </span>
                        </div>
                        {sub.textContent && (
                          <p style={{ margin: "6px 0 0", fontSize: 13, color: "#334155", whiteSpace: "pre-wrap" }}>
                            {sub.textContent}
                          </p>
                        )}
                        {sub.structuredResponse && (
                          <div style={{ marginTop: 6, padding: "8px 10px", borderRadius: 8, background: "#f1f5f9", fontSize: 12 }}>
                            {Object.entries(sub.structuredResponse).map(([k, v]) => (
                              <div key={k}>
                                <strong>{k}:</strong> {typeof v === "object" ? JSON.stringify(v) : String(v)}
                              </div>
                            ))}
                          </div>
                        )}
                        {toSafeExternalUrl(sub.externalLink) && (
                          <a
                            href={toSafeExternalUrl(sub.externalLink)}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12.5, color: "#1769ea", marginTop: 6 }}
                          >
                            <ExternalLink size={12} /> {sub.externalLink}
                          </a>
                        )}
                        {sub.attachments.length > 0 && (
                          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
                            {sub.attachments.map((att) =>
                              att.documentId ? (
                                <a
                                  key={att.id}
                                  href={documentsApi.getDirectDownloadUrl(att.documentId)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className={`${styles.badge} ${styles.badgeBlue}`}
                                  style={{ textDecoration: "none", cursor: "pointer" }}
                                  title={tr("Download attached file", "Скачать прикреплённый файл")}
                                >
                                  <Paperclip size={11} /> {att.fileName} ({att.size}) ↓
                                </a>
                              ) : (
                                <span key={att.id} className={`${styles.badge} ${styles.badgeBlue}`}>
                                  <Paperclip size={11} /> {att.fileName} ({att.size})
                                </span>
                              ),
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {reviewTarget.reviews.length > 0 && (
              <div>
                <strong style={{ fontSize: 13 }}>
                  {tr("Review History", "История проверок")} ({reviewTarget.reviews.length})
                </strong>
                <div className={styles.listStack} style={{ marginTop: 8 }}>
                  {reviewTarget.reviews.map((rev) => (
                    <div key={rev.id} className={styles.listItem}>
                      <div>
                        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                          <strong>{rev.reviewerName}</strong>
                          <StatusBadge value={rev.decision} />
                          <span style={{ fontSize: 11.5, color: "#94a3b8" }}>
                            {rev.reviewedAt ? new Date(rev.reviewedAt).toLocaleString() : ""}
                          </span>
                        </div>
                        {rev.feedback && (
                          <p style={{ margin: "4px 0 0", fontSize: 13, color: "#475569" }}>
                            {rev.feedback}
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className={styles.formField}>
              <label>{tr("Review Feedback", "Комментарий проверки")}</label>
              <textarea
                rows={3}
                value={reviewFeedback}
                onChange={(e) => setReviewFeedback(e.target.value)}
                placeholder={tr("Enter review feedback or revision notes...", "Введите комментарий или правки...")}
              />
            </div>

            <div className={styles.rowActions} style={{ justifyContent: "flex-end" }}>
              <button
                type="button"
                className={styles.secondaryButton}
                disabled={busy}
                onClick={() => handleReviewDecision("UNDER_REVIEW")}
              >
                {tr("Under Review", "На проверке")}
              </button>
              <button
                type="button"
                className={styles.primaryButton}
                style={{ background: "#dc5252" }}
                disabled={busy}
                onClick={() => handleReviewDecision("REVISION_REQUIRED")}
              >
                <RotateCcw size={14} /> {tr("Request Revision", "На доработку")}
              </button>
              <button
                type="button"
                className={styles.primaryButton}
                style={{ background: "#199565" }}
                disabled={busy}
                onClick={() => handleReviewDecision("APPROVED")}
              >
                <CheckCircle2 size={14} /> {tr("Approve", "Одобрить")}
              </button>
            </div>

            <div style={{ borderTop: "1px solid #e7edf6", paddingTop: 12 }}>
              <strong style={{ fontSize: 13 }}>
                {tr("Comments", "Комментарии")} ({reviewTarget.comments.length})
              </strong>
              {reviewTarget.comments.length > 0 && (
                <div className={styles.listStack} style={{ marginTop: 8 }}>
                  {reviewTarget.comments.map((c) => (
                    <div key={c.id} className={styles.listItem}>
                      <div>
                        <strong style={{ fontSize: 12.5 }}>{c.authorName}</strong>{" "}
                        <span style={{ fontSize: 11.5, color: "#94a3b8" }}>
                          {c.createdAt ? new Date(c.createdAt).toLocaleString() : ""}
                        </span>
                        <p style={{ margin: "3px 0 0", fontSize: 13 }}>{c.body}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <form onSubmit={handlePostComment} style={{ display: "flex", gap: 8, marginTop: 8 }}>
                <input
                  value={commentBody}
                  onChange={(e) => setCommentBody(e.target.value)}
                  placeholder={tr("Write a comment...", "Добавить комментарий...")}
                  style={{ flex: 1, padding: "8px 10px", borderRadius: 8, border: "1px solid #dbe3ef" }}
                />
                <button type="submit" className={styles.secondaryButton} disabled={busy || !commentBody.trim()}>
                  <Send size={13} /> {tr("Post", "Отправить")}
                </button>
              </form>
            </div>
          </div>
        </Modal>
      )}

      {/* MODAL: Audit History */}
      {historyModal && (
        <Modal
          title={`${tr("Assignment History", "История задания")}: ${historyModal.item.title}`}
          onClose={() => setHistoryModal(null)}
        >
          {historyModal.loading ? (
            <p>{tr("Loading history...", "Загрузка истории...")}</p>
          ) : !historyModal.data ||
            (historyModal.data.activityLogs.length === 0 &&
              historyModal.data.deadlineHistory.length === 0) ? (
            <p style={{ color: "#64748b", fontSize: 13.5 }}>
              {tr("No audit entries recorded yet.", "Записей истории пока нет.")}
            </p>
          ) : (
            <div className={styles.listStack}>
              {historyModal.data.deadlineHistory.map((d) => (
                <div key={`dl-${d.id}`} className={styles.listItem}>
                  <div>
                    <strong>{tr("Deadline changed", "Перенос срока")}: {d.previousDueAt} → {d.newDueAt}</strong>
                    {d.reason && <p style={{ margin: "3px 0 0", fontSize: 13 }}>{d.reason}</p>}
                    <span style={{ fontSize: 11.5, color: "#94a3b8" }}>
                      {d.changedByName} · {d.changedAt ? new Date(d.changedAt).toLocaleString() : ""}
                    </span>
                  </div>
                </div>
              ))}
              {historyModal.data.activityLogs.map((l) => (
                <div key={`log-${l.id}`} className={styles.listItem}>
                  <div>
                    <strong>{l.actionType}</strong>
                    <p style={{ margin: "3px 0 0", fontSize: 13, color: "#475569" }}>{l.description}</p>
                    <span style={{ fontSize: 11.5, color: "#94a3b8" }}>
                      {l.actorName || ""} · {l.createdAt ? new Date(l.createdAt).toLocaleString() : ""}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Modal>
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
