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
  Copy,
  ExternalLink,
  History,
  Lock,
  MessageSquare,
  Paperclip,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Trash2,
  X,
} from "lucide-react";

import styles from "../../admin/Admin.module.css";
import { Modal, StatusBadge } from "../../admin/components/AdminUI";
import WiseSelect from "../../../components/common/WiseSelect";
import { useAuth } from "../../providers/AuthProvider";
import { useLanguage } from "../../../i18n/LanguageContext";
import { toSafeExternalUrl } from "../../../lib/urlSafety";
import {
  ASSIGNMENT_STATUS_OPTIONS,
  PRIORITY_OPTIONS,
} from "../../../lib/apiMappers";
import { assignmentsApi } from "../../../lib/services/assignmentsApi";
import { documentsApi } from "../../../lib/services/documentsApi";
import { curatorsApi } from "../../../lib/services/curatorsApi";
import { goalsApi } from "../../../lib/services/goalsApi";
import AssignmentDistributionWizard from "../../../components/phase5/AssignmentDistributionWizard";

const PAGE_SIZE = 20;

function defaultDatePlusDays(days = 7) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Live Curator Assignments & Reviews page (/curator/assignments).
 * Enforces strict PRIMARY (read/write/assign/review) vs SECONDARY (strictly read-only) permissions.
 */
export default function CuratorAssignmentsPage() {
  const { user } = useAuth();
  const { tr, translateStatus } = useLanguage();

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
    overdue: 0,
  });
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [studentFilter, setStudentFilter] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Templates state (read-only library)
  const [templates, setTemplates] = useState([]);
  const [templateSearch, setTemplateSearch] = useState("");

  const [feedback, setFeedback] = useState(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [busy, setBusy] = useState(false);
  const [modalError, setModalError] = useState("");

  // Assign modal (PRIMARY students only) + 5-step Distribution Wizard + Template Creator
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [showWizard, setShowWizard] = useState(false);
  const [wizardTemplate, setWizardTemplate] = useState(null);
  const [showTemplateModal, setShowTemplateModal] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState(null);
  const [inlineCategoryName, setInlineCategoryName] = useState("");
  const [newTpl, setNewTpl] = useState({
    title: "",
    titleRu: "",
    description: "",
    instructions: "",
    categoryId: "",
    priority: "MEDIUM",
    defaultDays: 7,
  });
  const [assignForm, setAssignForm] = useState({
    templateId: "",
    title: "",
    description: "",
    categoryId: "",
    priority: "MEDIUM",
    defaultDeadlineAt: defaultDatePlusDays(7),
    allowResubmission: true,
    goalId: "",
  });
  const [selectedTargets, setSelectedTargets] = useState({});
  const [studentGoalsState, setStudentGoalsState] = useState({
    studentId: null,
    items: [],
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

  // Load curator's assigned students, categories, and read-only templates
  useEffect(() => {
    let active = true;
    async function loadRefs() {
      try {
        const [stuRes, cats, tplRes] = await Promise.all([
          curatorsApi.getMyStudents({ page: 1, limit: 100 }),
          assignmentsApi.listCategories(),
          assignmentsApi.listTemplates({ page: 1, limit: 100 }),
        ]);
        if (!active) return;
        setAssignedRows(stuRes.data || []);
        setCategories(cats);
        setTemplates(tplRes.data || []);
      } catch {
        // handled by main list
      }
    }
    void loadRefs();
    return () => {
      active = false;
    };
  }, [reloadTick]);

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
            status: statusFilter === "ALL" ? undefined : statusFilter,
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
  }, [page, statusFilter, studentFilter, debouncedSearch, reloadTick, tr]);

  const selectedIds = Object.keys(selectedTargets);
  const singleSelectedId = selectedIds.length === 1 ? selectedIds[0] : null;
  useEffect(() => {
    if (!singleSelectedId) return;
    let active = true;
    goalsApi
      .listByStudent(singleSelectedId)
      .then((res) => {
        if (active) {
          setStudentGoalsState({
            studentId: singleSelectedId,
            items: res.goals || [],
          });
        }
      })
      .catch(() => {
        if (active) {
          setStudentGoalsState({ studentId: singleSelectedId, items: [] });
        }
      });
    return () => {
      active = false;
    };
  }, [singleSelectedId]);

  const studentGoals =
    studentGoalsState.studentId === singleSelectedId
      ? studentGoalsState.items
      : [];

  const filteredTemplates = useMemo(() => {
    const q = templateSearch.trim().toLowerCase();
    if (!q) return templates;
    return templates.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q),
    );
  }, [templates, templateSearch]);

  function openAssignModal(prefillTpl = null) {
    if (primaryStudents.length === 0) return;
    setModalError("");
    setAssignForm({
      templateId: prefillTpl?.id || "",
      title: prefillTpl?.title || "",
      description: prefillTpl?.description || "",
      categoryId: prefillTpl?.categoryId || categories[0]?.id || "",
      priority: prefillTpl?.rawPriority || "MEDIUM",
      defaultDeadlineAt: defaultDatePlusDays(prefillTpl?.defaultDays ?? 7),
      allowResubmission: true,
      goalId: "",
    });
    setSelectedTargets({});
    setShowAssignModal(true);
  }

  function togglePrimaryTarget(studentId) {
    setSelectedTargets((prev) => {
      const next = { ...prev };
      if (next[studentId]) {
        delete next[studentId];
      } else {
        next[studentId] = {
          deadlineAt: assignForm.defaultDeadlineAt,
          personalInstruction: "",
        };
      }
      return next;
    });
  }

  async function handleAssignSubmit(e) {
    e.preventDefault();
    const targets = Object.entries(selectedTargets).map(([studentId, cfg]) => ({
      studentId,
      deadlineAt: cfg.deadlineAt || assignForm.defaultDeadlineAt,
      personalInstruction: cfg.personalInstruction || undefined,
      goalId: selectedIds.length === 1 && assignForm.goalId ? assignForm.goalId : undefined,
    }));
    if (targets.length === 0) {
      setModalError(tr("Select at least one PRIMARY student.", "Выберите хотя бы одного основного студента."));
      return;
    }
    setBusy(true);
    setModalError("");
    try {
      const res = await assignmentsApi.distribute({
        ...assignForm,
        targets,
      });
      setShowAssignModal(false);
      setFeedback({
        type: "success",
        text: tr(
          `Assigned task to ${res.assignedCount} student(s).`,
          `Задание назначено ${res.assignedCount} студентам.`,
        ),
      });
      reload();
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
    if (!reviewTarget || reviewTarget.assignmentRole !== "PRIMARY") return;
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
              ? tr("Revision requested.", "Отправлено на доработку.")
              : tr("Marked under review.", "Статус: на проверке."),
      });
      reload();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handlePostComment(e) {
    e.preventDefault();
    if (
      !reviewTarget ||
      reviewTarget.assignmentRole !== "PRIMARY" ||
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

  async function handleDeleteTemplate(tpl) {
    if (
      typeof window !== "undefined" &&
      !window.confirm(
        tr(
          `Delete your template "${tpl.title}"?`,
          `Удалить ваш шаблон «${tpl.title}»?`,
        ),
      )
    ) {
      return;
    }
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

  const canMutateTarget = reviewTarget?.assignmentRole === "PRIMARY";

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
                      const isPrimary = item.assignmentRole === "PRIMARY";
                      return (
                        <tr key={item.id}>
                          <td>
                            <strong>{item.title}</strong>
                            <div style={{ fontSize: 12, color: "#64748b", marginTop: 2 }}>
                              {item.personalInstruction || item.category}
                            </div>
                          </td>
                          <td>
                            <Link
                              href={`/curator/students/${item.studentId}`}
                              style={{ color: "#1769ea", fontWeight: 600 }}
                            >
                              {item.studentName || item.studentEmail}
                            </Link>
                          </td>
                          <td>
                            <span className={`${styles.badge} ${styles.badgeGray}`}>
                              {item.submissions.length}
                            </span>
                          </td>
                          <td>{item.deadline || "—"}</td>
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
                                {isPrimary ? <MessageSquare size={12} /> : <Lock size={12} />}
                                {isPrimary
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
            <span style={{ fontSize: 13, color: "var(--wise-muted, #475569)" }}>
              {tr(
                "Shared template bank: create reusable templates, edit or delete your own, and customize any template when assigning to students.",
                "Общий банк заданий: добавляйте свои шаблоны, редактируйте или удаляйте их, а также используйте любой шаблон с настройкой под студентов.",
              )}
            </span>
            <div className={styles.controlsRight}>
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
                  onChange={(e) => setTemplateSearch(e.target.value)}
                  placeholder={tr("Search templates...", "Поиск шаблонов...")}
                />
              </div>
            </div>
          </div>

          {filteredTemplates.length === 0 ? (
            <div className={styles.emptyState}>
              <BookOpen size={28} />
              <h3>{tr("No templates in the bank yet", "В банке пока нет шаблонов")}</h3>
              <button
                type="button"
                className={styles.primaryButton}
                onClick={() => openTemplateEditor(null)}
              >
                <Plus size={14} /> {tr("Create First Template", "Создать шаблон")}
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
              {filteredTemplates.map((tpl) => {
                const isOwner = Boolean(
                  user?.id && (tpl.createdById === user.id || user.role === "ADMIN"),
                );
                return (
                  <article
                    key={tpl.id}
                    style={{
                      border: "1px solid var(--wise-border, #e2e8f0)",
                      borderRadius: 16,
                      padding: 16,
                      background: "var(--wise-surface, #ffffff)",
                      display: "flex",
                      flexDirection: "column",
                      justifyContent: "space-between",
                      gap: 12,
                      boxShadow: "0 4px 14px rgba(15, 23, 42, 0.04)",
                    }}
                  >
                    <div>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 8 }}>
                        <span className={`${styles.badge} ${styles.badgeBlue}`}>
                          {tpl.category || tr("General", "Общая")}
                        </span>
                        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                          <StatusBadge value={tpl.priority} />
                          {isOwner && (
                            <span className={`${styles.badge} ${styles.badgeMuted}`}>
                              {tr("Mine", "Мой")}
                            </span>
                          )}
                        </div>
                      </div>
                      <h3 style={{ margin: "0 0 6px", fontSize: 15.5, fontWeight: 700, color: "var(--wise-text, #111c33)" }}>
                        {tpl.title}
                      </h3>
                      <p style={{ margin: 0, fontSize: 13, color: "var(--wise-muted, #64748b)", lineHeight: 1.45 }}>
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
                        borderTop: "1px solid var(--wise-border, #eef2f7)",
                        gap: 8,
                        flexWrap: "wrap",
                      }}
                    >
                      <span style={{ fontSize: 12, color: "var(--wise-muted, #64748b)", display: "inline-flex", alignItems: "center", gap: 4 }}>
                        <Clock size={12} /> {tpl.defaultDays} {tr("days", "дн.")}
                      </span>
                      <div className={styles.rowActions}>
                        {primaryStudents.length > 0 ? (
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
                        ) : (
                          <span style={{ fontSize: 12, color: "#64748b" }}>
                            <Lock size={12} style={{ verticalAlign: "middle" }} />{" "}
                            {tr("Primary students required", "Нужны основные студенты")}
                          </span>
                        )}
                        <button
                          type="button"
                          className={styles.iconActionBtn}
                          onClick={() => handleDuplicateTemplate(tpl)}
                          title={tr("Duplicate to customize", "Копировать под себя")}
                        >
                          <Copy size={13} />
                        </button>
                        {isOwner && (
                          <>
                            <button
                              type="button"
                              className={styles.iconActionBtn}
                              onClick={() => openTemplateEditor(tpl)}
                              title={tr("Edit my template", "Редактировать")}
                            >
                              <Pencil size={13} />
                            </button>
                            <button
                              type="button"
                              className={`${styles.iconActionBtn} ${styles.iconActionDanger}`}
                              onClick={() => handleDeleteTemplate(tpl)}
                              title={tr("Delete my template", "Удалить")}
                            >
                              <Trash2 size={13} />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* MODAL: Assign to Primary Students */}
      {showAssignModal && (
        <Modal
          title={tr("Assign Task to My Primary Students", "Назначить задание основным студентам")}
          onClose={() => setShowAssignModal(false)}
          maxWidth={680}
        >
          <form className={styles.formStack} onSubmit={handleAssignSubmit}>
            {modalError && <div style={{ color: "#b91c1c", fontSize: 13 }}>{modalError}</div>}

            <div className={styles.formField}>
              <label>{tr("Title *", "Название *")}</label>
              <input
                required
                value={assignForm.title}
                onChange={(e) => setAssignForm((p) => ({ ...p, title: e.target.value }))}
              />
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Category", "Категория")}</label>
                <select
                  value={assignForm.categoryId}
                  onChange={(e) => setAssignForm((p) => ({ ...p, categoryId: e.target.value }))}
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
                  value={assignForm.priority}
                  onChange={(e) => setAssignForm((p) => ({ ...p, priority: e.target.value }))}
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
              <label>{tr("Default Deadline *", "Общий дедлайн *")}</label>
              <input
                type="date"
                required
                value={assignForm.defaultDeadlineAt}
                onChange={(e) =>
                  setAssignForm((p) => ({ ...p, defaultDeadlineAt: e.target.value }))
                }
              />
            </div>

            <div className={styles.formField}>
              <label>{tr("Description", "Описание")}</label>
              <textarea
                rows={2}
                value={assignForm.description}
                onChange={(e) => setAssignForm((p) => ({ ...p, description: e.target.value }))}
              />
            </div>

            <div>
              <div style={{ fontSize: 12.5, fontWeight: 650, color: "#43536a", marginBottom: 6 }}>
                {tr("Select Primary Students", "Выберите основных студентов")} ({selectedIds.length})
              </div>
              <div
                style={{
                  maxHeight: 200,
                  overflowY: "auto",
                  border: "1px solid #dbe3ef",
                  borderRadius: 10,
                  padding: 10,
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
                }}
              >
                {primaryStudents.map((stu) => {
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
                          onChange={() => togglePrimaryTarget(stu.id)}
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
                            placeholder={tr("Personal note", "Персональная инструкция")}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {singleSelectedId && studentGoals.length > 0 && (
              <div className={styles.formField}>
                <label>{tr("Link to Student Goal", "Связать с целью студента")}</label>
                <select
                  value={assignForm.goalId}
                  onChange={(e) => setAssignForm((p) => ({ ...p, goalId: e.target.value }))}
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
                checked={assignForm.allowResubmission}
                onChange={(e) =>
                  setAssignForm((p) => ({ ...p, allowResubmission: e.target.checked }))
                }
              />
              {tr("Allow student resubmissions", "Разрешить пересдачу")}
            </label>

            <div className={styles.modalActions}>
              <button type="button" className={styles.secondaryButton} onClick={() => setShowAssignModal(false)}>
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={styles.primaryButton} disabled={busy}>
                {busy ? tr("Assigning...", "Назначение...") : tr("Assign Task", "Назначить")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* MODAL: Review / Read-Only Inspect */}
      {reviewTarget && (
        <Modal
          title={reviewTarget.title}
          subtitle={`${reviewTarget.studentName} · ${tr("Due", "Срок")}: ${reviewTarget.deadline || "—"}`}
          onClose={() => setReviewTarget(null)}
          maxWidth={660}
        >
          <div className={styles.formStack}>
            {!canMutateTarget && (
              <div
                style={{
                  padding: "10px 12px",
                  borderRadius: 10,
                  background: "#f5f3ff",
                  border: "1px solid #ddd6fe",
                  color: "#5b21b6",
                  fontSize: 12.5,
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <Lock size={14} />
                {tr(
                  "Secondary Curator (Read-Only): Review and comment actions are restricted to the Primary Curator and Admin.",
                  "Дополнительный куратор (только чтение): проверки и комментарии доступны только основному куратору и Администратору.",
                )}
              </div>
            )}
            {modalError && <div style={{ color: "#b91c1c", fontSize: 13 }}>{modalError}</div>}

            <div>
              <strong style={{ fontSize: 13 }}>
                {tr("Submission Attempts", "Попытки сдачи")} ({reviewTarget.submissions.length})
              </strong>
              {reviewTarget.submissions.length === 0 ? (
                <p style={{ margin: "6px 0 0", fontSize: 13, color: "#64748b" }}>
                  {tr("Student has not submitted work yet.", "Студент ещё не отправил работу.")}
                </p>
              ) : (
                <div className={styles.listStack} style={{ marginTop: 8, maxHeight: 220, overflowY: "auto" }}>
                  {reviewTarget.submissions.map((sub) => (
                    <div key={sub.id} className={styles.listItem}>
                      <div style={{ width: "100%" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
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
                          <p style={{ margin: "4px 0 0", fontSize: 13, color: "#475569" }}>{rev.feedback}</p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {canMutateTarget && (
              <>
                <div className={styles.formField}>
                  <label>{tr("Curator Feedback", "Комментарий куратора")}</label>
                  <textarea
                    rows={3}
                    value={reviewFeedback}
                    onChange={(e) => setReviewFeedback(e.target.value)}
                    placeholder={tr("Provide feedback or revision instructions...", "Введите отзыв или правки...")}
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
              </>
            )}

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
              {canMutateTarget && (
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
              )}
            </div>
          </div>
        </Modal>
      )}

      {/* MODAL: History */}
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
              {tr("No audit entries yet.", "Записей истории пока нет.")}
            </p>
          ) : (
            <div className={styles.listStack}>
              {historyModal.data.deadlineHistory.map((d) => (
                <div key={`dl-${d.id}`} className={styles.listItem}>
                  <div>
                    <strong>{tr("Deadline changed", "Перенос срока")}: {d.previousDueAt} → {d.newDueAt}</strong>
                    {d.reason && <p style={{ margin: "3px 0 0", fontSize: 13 }}>{d.reason}</p>}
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
            {modalError && <div style={{ color: "#b91c1c", fontSize: 13 }}>{modalError}</div>}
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
                <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
                  <input
                    type="text"
                    value={inlineCategoryName}
                    onChange={(e) => setInlineCategoryName(e.target.value)}
                    placeholder={tr("Or add new category...", "Или новая категория...")}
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
                        setCategories((prev) => [...prev, created]);
                        setNewTpl((f) => ({ ...f, categoryId: created.id }));
                        setInlineCategoryName("");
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
