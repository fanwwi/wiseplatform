"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Pencil, Plus, Send, X } from "lucide-react";

import { ConfirmDialog } from "../../../app/admin/components/AdminUI";
import { useAuth } from "../../../app/providers/AuthProvider";
import { useLanguage } from "../../../i18n/LanguageContext";
import { ASSIGNMENT_STATUS_OPTIONS } from "../../../lib/apiMappers";
import {
  dateTimeLocalToIso,
  getEffectiveTimezone,
  isoToDateTimeLocal,
} from "../../../lib/deadlineUtils";
import { adminAssignmentsApi } from "../../../lib/services/adminAssignmentsApi";
import { assignmentsApi } from "../../../lib/services/assignmentsApi";
import { curatorsApi } from "../../../lib/services/curatorsApi";
import { mentorsApi } from "../../../lib/services/mentorsApi";
import { studentsApi } from "../../../lib/services/studentsApi";
import AssignmentDistributionWizard from "../AssignmentDistributionWizard";
import AssignmentHistoryModal from "../AssignmentHistoryModal";
import AssignmentReviewModal from "../AssignmentReviewModal";
import AssignmentEditModal from "../StaffAssignmentsWorkspace/components/AssignmentEditModal";
import styles from "./AdminAssignmentsWorkspace.module.css";
import AdminBankAndHistoryModals from "./components/AdminBankAndHistoryModals";
import AdminStudentsTab from "./components/AdminStudentsTab";
import StaffTasksPanel from "./components/StaffTasksPanel/StaffTasksPanel";
import GoogleCalendarConnectPanel from "../../google-calendar/GoogleCalendarConnectPanel";

const PAGE_SIZE = 20;
const TAB_STORAGE_KEY = "wise_admin_assignments_tab";
const VALID_TABS = new Set(["students", "curator-tasks", "mentor-tasks"]);

/**
 * Centralized Admin Assignments Workspace (/admin/assignments).
 * Strictly separates three distinct business categories:
 *   1. Students       — work completed by students (StudentAssignment)
 *   2. Curator Tasks  — operational work completed by Curators (MeetingStaffTask + Curator StudentRequests)
 *   3. Mentor Tasks   — operational work completed by Mentors (MeetingStaffTask + Mentor StudentRequests)
 */
export default function AdminAssignmentsWorkspace() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const { locale, lang, tr, translateStatus } = useLanguage();
  const viewerTimezone = useMemo(
    () => getEffectiveTimezone(user?.timezone),
    [user?.timezone],
  );

  // Active tab derived cleanly from URL (?tab=...) or sessionStorage (no setState in useEffect)
  const urlTabParam = searchParams.get("tab");
  const [storedTab, setStoredTab] = useState(() => {
    if (typeof window !== "undefined") {
      try {
        const saved = window.sessionStorage.getItem(TAB_STORAGE_KEY);
        if (saved && VALID_TABS.has(saved)) return saved;
      } catch {
        // ignore storage errors
      }
    }
    return "students";
  });

  const activeTab =
    urlTabParam && VALID_TABS.has(urlTabParam) ? urlTabParam : storedTab;

  const handleSelectTab = (nextTab) => {
    if (!VALID_TABS.has(nextTab)) return;
    setStoredTab(nextTab);
    try {
      window.sessionStorage.setItem(TAB_STORAGE_KEY, nextTab);
    } catch {
      // ignore
    }
    const nextParams = new URLSearchParams(searchParams.toString());
    if (nextTab === "students") {
      nextParams.delete("tab");
    } else {
      nextParams.set("tab", nextTab);
    }
    const qs = nextParams.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };

  const initialStatusParam = (searchParams.get("status") || "ALL").toUpperCase();
  const validStatuses = useMemo(
    () => new Set(["ALL", ...ASSIGNMENT_STATUS_OPTIONS.map((o) => o.value)]),
    [],
  );

  // Non-overlapping summary counts across the 3 separated categories
  const [globalSummary, setGlobalSummary] = useState({
    students: 0,
    curatorTasks: { total: 0, open: 0, overdue: 0 },
    mentorTasks: { total: 0, open: 0, overdue: 0 },
  });

  // Reference data
  const [categories, setCategories] = useState([]);
  const [curators, setCurators] = useState([]);
  const [mentors, setMentors] = useState([]);
  const [activeStudents, setActiveStudents] = useState([]);

  // Tab 1 — Students state
  const [studentAssignments, setStudentAssignments] = useState([]);
  const [studentMeta, setStudentMeta] = useState({
    page: 1,
    limit: PAGE_SIZE,
    total: 0,
    totalPages: 1,
    hasNextPage: false,
    hasPreviousPage: false,
  });
  const [studentSummary, setStudentSummary] = useState({
    total: 0,
    pendingReview: 0,
    overdue: 0,
    approved: 0,
  });
  const [studentPage, setStudentPage] = useState(1);
  const [ownerRoleFilter, setOwnerRoleFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState(
    validStatuses.has(initialStatusParam) ? initialStatusParam : "ALL",
  );
  const [studentFilter, setStudentFilter] = useState("");
  const [curatorFilter, setCuratorFilter] = useState("");
  const [mentorFilter, setMentorFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [deadlineFrom, setDeadlineFrom] = useState("");
  const [deadlineTo, setDeadlineTo] = useState("");
  const [overdueOnlyFilter, setOverdueOnlyFilter] = useState(
    initialStatusParam === "OVERDUE",
  );
  const [showArchived, setShowArchived] = useState(false);
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [studentsLoading, setStudentsLoading] = useState(true);
  const [studentsError, setStudentsError] = useState("");

  // Shared reload & feedback state
  const [feedback, setFeedback] = useState(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [summaryTick, setSummaryTick] = useState(0);
  const [busy, setBusy] = useState(false);
  const [modalError, setModalError] = useState("");

  // Student assignment modals
  const [showWizard, setShowWizard] = useState(false);
  const [wizardTemplate, setWizardTemplate] = useState(null);
  const [utilityModal, setUtilityModal] = useState(null); // null | "bank" | "categories" | "history"
  const [reviewTarget, setReviewTarget] = useState(null);
  const [reviewFeedback, setReviewFeedback] = useState("");
  const [commentBody, setCommentBody] = useState("");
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
  const [historyModal, setHistoryModal] = useState(null);
  const [confirmArchive, setConfirmArchive] = useState(null);

  // Staff task create triggers (controlled props -> zero useEffect setState)
  const [createCuratorTaskOpen, setCreateCuratorTaskOpen] = useState(false);
  const [createMentorTaskOpen, setCreateMentorTaskOpen] = useState(false);

  // Auto-dismiss feedback banner
  useEffect(() => {
    if (!feedback) return;
    const t = setTimeout(() => setFeedback(null), 5000);
    return () => clearTimeout(t);
  }, [feedback]);

  // Debounce student assignments search
  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === debouncedSearch) return;
    const t = setTimeout(() => {
      setDebouncedSearch(trimmed);
      setStudentPage(1);
    }, 260);
    return () => clearTimeout(t);
  }, [searchInput, debouncedSearch]);

  const reloadAll = useCallback(() => {
    setReloadTick((n) => n + 1);
    setSummaryTick((n) => n + 1);
  }, []);

  const refreshSummary = useCallback(() => {
    setSummaryTick((n) => n + 1);
  }, []);

  // Load reference directories (curators, mentors, active students, categories)
  useEffect(() => {
    let active = true;
    async function loadRefs() {
      try {
        const [cats, stuRes, curRes, menRes] = await Promise.all([
          assignmentsApi.listCategories().catch(() => []),
          studentsApi.list({ page: 1, limit: 100, status: "ACTIVE" }).catch(() => ({ data: [] })),
          curatorsApi.list({ page: 1, limit: 100 }).catch(() => ({ data: [] })),
          mentorsApi.list({ page: 1, limit: 100 }).catch(() => ({ data: [] })),
        ]);
        if (!active) return;
        setCategories(cats || []);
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

  // Load separated non-overlapping counters for the 3 Admin tabs
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    async function loadSummary() {
      try {
        const res = await adminAssignmentsApi.getSummary({
          signal: controller.signal,
        });
        if (!active || controller.signal.aborted) return;
        setGlobalSummary(res);
      } catch {
        // non-fatal
      }
    }
    void loadSummary();
    return () => {
      active = false;
      controller.abort();
    };
  }, [summaryTick]);

  // Load Tab 1: Student-facing assignments from /admin/assignments/students
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    async function loadStudentAssignments() {
      setStudentsLoading(true);
      try {
        const res = await adminAssignmentsApi.listStudents(
          {
            page: studentPage,
            limit: PAGE_SIZE,
            includeArchived: showArchived,
            ownerRole: ownerRoleFilter === "ALL" ? undefined : ownerRoleFilter,
            status:
              statusFilter === "ALL" || statusFilter === "OVERDUE"
                ? undefined
                : statusFilter,
            overdueOnly:
              overdueOnlyFilter || statusFilter === "OVERDUE" ? true : undefined,
            categoryId: categoryFilter || undefined,
            curatorId: curatorFilter || undefined,
            mentorId: mentorFilter || undefined,
            studentId: studentFilter || undefined,
            deadlineFrom: deadlineFrom || undefined,
            deadlineTo: deadlineTo || undefined,
            search: debouncedSearch || undefined,
            sortBy: "currentDeadlineAt",
            sortOrder: "asc",
          },
          { signal: controller.signal },
        );
        if (!active || controller.signal.aborted) return;
        setStudentAssignments(res.data);
        setStudentMeta(res.meta);
        setStudentSummary(res.summary);
        setStudentsError("");
      } catch (err) {
        if (!active || controller.signal.aborted) return;
        setStudentsError(
          err instanceof Error
            ? err.message
            : tr("Failed to load student assignments.", "Не удалось загрузить задания студентов."),
        );
      } finally {
        if (active && !controller.signal.aborted) setStudentsLoading(false);
      }
    }
    void loadStudentAssignments();
    return () => {
      active = false;
      controller.abort();
    };
  }, [
    studentPage,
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
    debouncedSearch,
    reloadTick,
    tr,
  ]);

  // --- Student Assignment Modal Handlers ---

  async function openReviewModal(item) {
    setModalError("");
    setReviewFeedback("");
    setCommentBody("");
    setReviewTarget(item);
    try {
      const fresh = await assignmentsApi.getById(item.id);
      if (fresh) {
        setReviewTarget((prev) => (prev?.id === item.id ? fresh : prev));
      }
    } catch {
      // keep existing row snapshot
    }
  }

  async function handleReviewDecision(decision, extra = {}) {
    if (!reviewTarget) return;
    setBusy(true);
    setModalError("");
    try {
      const latestSubmission = reviewTarget.submissions?.[0] || null;
      await assignmentsApi.createReview(reviewTarget.id, {
        decision,
        feedback: reviewFeedback.trim() || undefined,
        rejectionReason: extra.rejectionReason || undefined,
        overrideReason: extra.overrideReason || undefined,
        submissionId: latestSubmission?.id || undefined,
      });
      setReviewTarget(null);
      setReviewFeedback("");
      setFeedback({
        type: "success",
        text: tr("Review saved.", "Проверка сохранена."),
      });
      reloadAll();
    } catch (err) {
      setModalError(
        err instanceof Error ? err.message : tr("Review failed.", "Ошибка проверки."),
      );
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
        body: commentBody.trim(),
      });
      setCommentBody("");
      const fresh = await assignmentsApi.getById(reviewTarget.id);
      if (fresh) setReviewTarget(fresh);
    } catch (err) {
      setModalError(
        err instanceof Error ? err.message : tr("Failed to add comment.", "Не удалось добавить комментарий."),
      );
    } finally {
      setBusy(false);
    }
  }

  function openEditModal(item) {
    setModalError("");
    setEditTarget(item);
    setEditForm({
      title: item.title || "",
      description: item.description || "",
      personalInstruction: item.personalInstruction || "",
      priority: item.rawPriority || "MEDIUM",
      status: item.rawStatus || "ASSIGNED",
      currentDeadlineAt: item.currentDeadlineAt
        ? isoToDateTimeLocal(item.currentDeadlineAt, viewerTimezone)
        : "",
      rescheduleReason: "",
      allowResubmission: item.allowResubmission !== false,
    });
  }

  async function handleSaveAssignmentEdit(e) {
    e.preventDefault();
    if (!editTarget) return;
    setBusy(true);
    setModalError("");
    try {
      const isoDeadline = editForm.currentDeadlineAt
        ? dateTimeLocalToIso(editForm.currentDeadlineAt, viewerTimezone)
        : undefined;
      await assignmentsApi.update(editTarget.id, {
        title: editForm.title.trim(),
        description: editForm.description,
        personalInstruction: editForm.personalInstruction,
        priority: editForm.priority,
        status: editForm.status,
        currentDeadlineAt: isoDeadline,
        rescheduleReason: editForm.rescheduleReason.trim() || undefined,
        allowResubmission: editForm.allowResubmission,
      });
      setEditTarget(null);
      setReviewTarget(null);
      setFeedback({
        type: "success",
        text: tr("Student assignment updated.", "Задание студента обновлено."),
      });
      reloadAll();
    } catch (err) {
      setModalError(
        err instanceof Error ? err.message : tr("Update failed.", "Ошибка обновления."),
      );
    } finally {
      setBusy(false);
    }
  }

  async function openHistory(item) {
    setHistoryModal({ item, loading: true, data: null });
    try {
      const data = await assignmentsApi.getHistory(item.id);
      setHistoryModal({ item, loading: false, data });
    } catch {
      setHistoryModal({ item, loading: false, data: null });
    }
  }

  async function handleConfirmArchive() {
    if (!confirmArchive) return;
    setBusy(true);
    try {
      if (confirmArchive.isArchived) {
        await assignmentsApi.restore(confirmArchive.id);
        setFeedback({
          type: "success",
          text: tr("Assignment restored.", "Задание восстановлено."),
        });
      } else {
        await assignmentsApi.archive(confirmArchive.id);
        setFeedback({
          type: "success",
          text: tr("Assignment archived.", "Задание архивировано."),
        });
      }
      setConfirmArchive(null);
      reloadAll();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : tr("Action failed.", "Ошибка операции."),
      });
      setConfirmArchive(null);
    } finally {
      setBusy(false);
    }
  }

  // Context-aware primary header action button
  function renderPrimaryAction() {
    if (activeTab === "curator-tasks") {
      return (
        <button
          type="button"
          className={styles.primaryBtn}
          onClick={() => setCreateCuratorTaskOpen(true)}
        >
          <Plus size={15} aria-hidden="true" />
          <span>{tr("Add Curator Task", "Добавить задачу куратору")}</span>
        </button>
      );
    }
    if (activeTab === "mentor-tasks") {
      return (
        <button
          type="button"
          className={styles.primaryBtn}
          onClick={() => setCreateMentorTaskOpen(true)}
        >
          <Plus size={15} aria-hidden="true" />
          <span>{tr("Add Mentor Task", "Добавить задачу ментору")}</span>
        </button>
      );
    }
    return (
      <button
        type="button"
        className={styles.primaryBtn}
        onClick={() => {
          setWizardTemplate(null);
          setShowWizard(true);
        }}
      >
        <Send size={14} aria-hidden="true" />
        <span>{tr("Create Assignment", "Создать задание")}</span>
      </button>
    );
  }

  return (
    <div className={styles.workspace}>
      {/* Clean Page Header */}
      <header className={styles.header}>
        <div className={styles.headerText}>
          <h1 className={styles.title}>{tr("Assignments", "Задания")}</h1>
          <p className={styles.subtitle}>
            {tr(
              "Manage student assignments and staff tasks.",
              "Управляйте заданиями студентов и задачами сотрудников.",
            )}
          </p>
        </div>
        <div className={styles.headerActions}>{renderPrimaryAction()}</div>
      </header>

      {/* Inline Feedback Banner */}
      {feedback && (
        <div
          role="status"
          className={`${styles.banner} ${
            feedback.type === "error" ? styles.bannerError : styles.bannerSuccess
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            className={styles.bannerClose}
            onClick={() => setFeedback(null)}
            aria-label={tr("Dismiss", "Закрыть")}
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Three Compact Non-Overlapping Summary Cards */}
      <section
        className={styles.summaryGrid3}
        aria-label={tr("Assignments overview", "Сводка по заданиям")}
      >
        <button
          type="button"
          className={`${styles.summaryCard} ${
            activeTab === "students" ? styles.summaryCardActive : ""
          }`}
          onClick={() => handleSelectTab("students")}
        >
          <div className={styles.summaryTop}>
            <span className={styles.summaryLabel}>
              {tr("Students", "Студенты")}
            </span>
            <span className={styles.summaryCount}>{globalSummary.students}</span>
          </div>
          <div className={styles.summarySub}>
            <span>
              {tr("Awaiting review:", "На проверке:")} {studentSummary.pendingReview ?? 0}
            </span>
            {(studentSummary.overdue ?? 0) > 0 && (
              <>
                <span className={styles.summaryDot}>·</span>
                <span className={styles.summaryWarn}>
                  {tr("Overdue:", "Просрочено:")} {studentSummary.overdue}
                </span>
              </>
            )}
          </div>
        </button>

        <button
          type="button"
          className={`${styles.summaryCard} ${
            activeTab === "curator-tasks" ? styles.summaryCardActive : ""
          }`}
          onClick={() => handleSelectTab("curator-tasks")}
        >
          <div className={styles.summaryTop}>
            <span className={styles.summaryLabel}>
              {tr("Curator Tasks", "Задачи кураторов")}
            </span>
            <span className={styles.summaryCount}>
              {globalSummary.curatorTasks.total}
            </span>
          </div>
          <div className={styles.summarySub}>
            <span>
              {tr("Open:", "Активных:")} {globalSummary.curatorTasks.open}
            </span>
            {globalSummary.curatorTasks.overdue > 0 && (
              <>
                <span className={styles.summaryDot}>·</span>
                <span className={styles.summaryWarn}>
                  {tr("Overdue:", "Просрочено:")} {globalSummary.curatorTasks.overdue}
                </span>
              </>
            )}
          </div>
        </button>

        <button
          type="button"
          className={`${styles.summaryCard} ${
            activeTab === "mentor-tasks" ? styles.summaryCardActive : ""
          }`}
          onClick={() => handleSelectTab("mentor-tasks")}
        >
          <div className={styles.summaryTop}>
            <span className={styles.summaryLabel}>
              {tr("Mentor Tasks", "Задачи менторов")}
            </span>
            <span className={styles.summaryCount}>
              {globalSummary.mentorTasks.total}
            </span>
          </div>
          <div className={styles.summarySub}>
            <span>
              {tr("Open:", "Активных:")} {globalSummary.mentorTasks.open}
            </span>
            {globalSummary.mentorTasks.overdue > 0 && (
              <>
                <span className={styles.summaryDot}>·</span>
                <span className={styles.summaryWarn}>
                  {tr("Overdue:", "Просрочено:")} {globalSummary.mentorTasks.overdue}
                </span>
              </>
            )}
          </div>
        </button>
      </section>

      <div style={{ marginBottom: 14 }}>
        <GoogleCalendarConnectPanel returnPath="/admin/assignments" />
      </div>

      {/* Exactly Three Primary Tabs: Students | Curator Tasks | Mentor Tasks */}
      <div
        className={styles.tabsBar}
        role="tablist"
        aria-label={tr("Admin assignments sections", "Разделы заданий администратора")}
      >
        <button
          type="button"
          role="tab"
          id="admin-tab-students"
          aria-selected={activeTab === "students"}
          aria-controls="admin-panel-students"
          className={`${styles.tabBtn} ${
            activeTab === "students" ? styles.tabBtnActive : ""
          }`}
          onClick={() => handleSelectTab("students")}
        >
          <span>{tr("Students", "Студенты")}</span>
          <span className={styles.tabBadge}>{globalSummary.students}</span>
        </button>

        <button
          type="button"
          role="tab"
          id="admin-tab-curator-tasks"
          aria-selected={activeTab === "curator-tasks"}
          aria-controls="admin-panel-curator-tasks"
          className={`${styles.tabBtn} ${
            activeTab === "curator-tasks" ? styles.tabBtnActive : ""
          }`}
          onClick={() => handleSelectTab("curator-tasks")}
        >
          <span>{tr("Curator Tasks", "Задачи кураторов")}</span>
          <span className={styles.tabBadge}>{globalSummary.curatorTasks.total}</span>
        </button>

        <button
          type="button"
          role="tab"
          id="admin-tab-mentor-tasks"
          aria-selected={activeTab === "mentor-tasks"}
          aria-controls="admin-panel-mentor-tasks"
          className={`${styles.tabBtn} ${
            activeTab === "mentor-tasks" ? styles.tabBtnActive : ""
          }`}
          onClick={() => handleSelectTab("mentor-tasks")}
        >
          <span>{tr("Mentor Tasks", "Задачи менторов")}</span>
          <span className={styles.tabBadge}>{globalSummary.mentorTasks.total}</span>
        </button>
      </div>

      {/* TAB 1: STUDENTS (Exclusively Student-Facing Assignments) */}
      {activeTab === "students" && (
        <div
          id="admin-panel-students"
          role="tabpanel"
          aria-labelledby="admin-tab-students"
        >
          <AdminStudentsTab
            items={studentAssignments}
            meta={studentMeta}
            loading={studentsLoading}
            error={studentsError}
            students={activeStudents}
            curators={curators}
            mentors={mentors}
            categories={categories}
            viewerTimezone={viewerTimezone}
            locale={locale}
            searchInput={searchInput}
            onSearchChange={setSearchInput}
            statusFilter={statusFilter}
            onStatusFilterChange={(val) => {
              setStatusFilter(val);
              if (val === "OVERDUE") setOverdueOnlyFilter(true);
              setStudentPage(1);
            }}
            studentFilter={studentFilter}
            onStudentFilterChange={(val) => {
              setStudentFilter(val);
              setStudentPage(1);
            }}
            ownerRoleFilter={ownerRoleFilter}
            onOwnerRoleFilterChange={(val) => {
              setOwnerRoleFilter(val);
              if (val === "CURATOR") setMentorFilter("");
              if (val === "MENTOR") setCuratorFilter("");
              setStudentPage(1);
            }}
            curatorFilter={curatorFilter}
            onCuratorFilterChange={(val) => {
              setCuratorFilter(val);
              if (val && ownerRoleFilter === "MENTOR") setOwnerRoleFilter("ALL");
              setStudentPage(1);
            }}
            mentorFilter={mentorFilter}
            onMentorFilterChange={(val) => {
              setMentorFilter(val);
              if (val && ownerRoleFilter === "CURATOR") setOwnerRoleFilter("ALL");
              setStudentPage(1);
            }}
            categoryFilter={categoryFilter}
            onCategoryFilterChange={(val) => {
              setCategoryFilter(val);
              setStudentPage(1);
            }}
            deadlineFrom={deadlineFrom}
            onDeadlineFromChange={(val) => {
              setDeadlineFrom(val);
              setStudentPage(1);
            }}
            deadlineTo={deadlineTo}
            onDeadlineToChange={(val) => {
              setDeadlineTo(val);
              setStudentPage(1);
            }}
            overdueOnlyFilter={overdueOnlyFilter}
            onOverdueOnlyChange={(val) => {
              setOverdueOnlyFilter(val);
              if (!val && statusFilter === "OVERDUE") setStatusFilter("ALL");
              setStudentPage(1);
            }}
            showArchived={showArchived}
            onShowArchivedChange={(val) => {
              setShowArchived(val);
              setStudentPage(1);
            }}
            onResetFilters={() => {
              setSearchInput("");
              setDebouncedSearch("");
              setStatusFilter("ALL");
              setStudentFilter("");
              setOwnerRoleFilter("ALL");
              setCuratorFilter("");
              setMentorFilter("");
              setCategoryFilter("");
              setDeadlineFrom("");
              setDeadlineTo("");
              setOverdueOnlyFilter(false);
              setShowArchived(false);
              setStudentPage(1);
            }}
            onPageChange={setStudentPage}
            onRetry={reloadAll}
            onOpenReview={openReviewModal}
            onOpenEdit={openEditModal}
            onOpenHistory={openHistory}
            onToggleArchive={setConfirmArchive}
            onOpenBankModal={() => setUtilityModal("bank")}
            onOpenCategoriesModal={() => setUtilityModal("categories")}
            onOpenDistributionHistoryModal={() => setUtilityModal("history")}
            tr={tr}
            translateStatus={translateStatus}
          />
        </div>
      )}

      {/* TAB 2: CURATOR TASKS (Exclusively Curator Operational Tasks) */}
      {activeTab === "curator-tasks" && (
        <div
          id="admin-panel-curator-tasks"
          role="tabpanel"
          aria-labelledby="admin-tab-curator-tasks"
        >
          <StaffTasksPanel
            key="CURATOR"
            role="CURATOR"
            staffMembers={curators}
            curators={curators}
            mentors={mentors}
            students={activeStudents}
            viewerTimezone={viewerTimezone}
            locale={locale}
            lang={lang}
            reloadSignal={reloadTick}
            createOpen={createCuratorTaskOpen}
            onCloseCreate={() => setCreateCuratorTaskOpen(false)}
            onMutated={refreshSummary}
            onFeedback={setFeedback}
            tr={tr}
          />
        </div>
      )}

      {/* TAB 3: MENTOR TASKS (Exclusively Mentor Operational Tasks) */}
      {activeTab === "mentor-tasks" && (
        <div
          id="admin-panel-mentor-tasks"
          role="tabpanel"
          aria-labelledby="admin-tab-mentor-tasks"
        >
          <StaffTasksPanel
            key="MENTOR"
            role="MENTOR"
            staffMembers={mentors}
            curators={curators}
            mentors={mentors}
            students={activeStudents}
            viewerTimezone={viewerTimezone}
            locale={locale}
            lang={lang}
            reloadSignal={reloadTick}
            createOpen={createMentorTaskOpen}
            onCloseCreate={() => setCreateMentorTaskOpen(false)}
            onMutated={refreshSummary}
            onFeedback={setFeedback}
            tr={tr}
          />
        </div>
      )}

      {/* Create / Distribute Student Assignment Wizard */}
      {showWizard && (
        <AssignmentDistributionWizard
          open={showWizard}
          role="ADMIN"
          students={activeStudents}
          categories={categories}
          initialTemplate={wizardTemplate}
          onClose={() => {
            setShowWizard(false);
            setWizardTemplate(null);
          }}
          onSuccess={(res) => {
            setShowWizard(false);
            setWizardTemplate(null);
            setFeedback({
              type: "success",
              text: tr(
                `Assigned to ${res.assignedCount} student(s).`,
                `Задание назначено студентам (${res.assignedCount}).`,
              ),
            });
            reloadAll();
          }}
        />
      )}

      {/* Student Assignment Review & Details Modal */}
      {reviewTarget && (
        <AssignmentReviewModal
          target={reviewTarget}
          onClose={() => setReviewTarget(null)}
          canReview={true}
          reviewFeedback={reviewFeedback}
          setReviewFeedback={setReviewFeedback}
          commentBody={commentBody}
          setCommentBody={setCommentBody}
          modalError={modalError}
          busy={busy}
          onReviewDecision={handleReviewDecision}
          onPostComment={handlePostComment}
          bannerNode={
            !reviewTarget.isArchived ? (
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                <button
                  type="button"
                  className={styles.secondaryBtn}
                  onClick={() => openEditModal(reviewTarget)}
                >
                  <Pencil size={13} aria-hidden="true" />
                  <span>{tr("Edit Assignment", "Редактировать задание")}</span>
                </button>
              </div>
            ) : null
          }
          locale={locale}
          tr={tr}
        />
      )}

      {/* Student Assignment Edit Modal (multiline description + datetime-local deadline) */}
      {editTarget && (
        <AssignmentEditModal
          target={editTarget}
          editForm={editForm}
          setEditForm={setEditForm}
          viewerTimezone={viewerTimezone}
          busy={busy}
          error={modalError}
          onSubmit={handleSaveAssignmentEdit}
          onClose={() => setEditTarget(null)}
          tr={tr}
          translateStatus={translateStatus}
        />
      )}

      {/* Student Assignment Audit History Modal */}
      {historyModal && (
        <AssignmentHistoryModal
          historyModal={historyModal}
          onClose={() => setHistoryModal(null)}
          locale={locale}
          tr={tr}
        />
      )}

      {/* Archive / Restore Student Assignment Confirmation */}
      {confirmArchive && (
        <ConfirmDialog
          title={
            confirmArchive.isArchived
              ? tr("Restore Assignment", "Восстановить задание")
              : tr("Archive Assignment", "Архивировать задание")
          }
          message={confirmArchive.title}
          confirmLabel={
            confirmArchive.isArchived
              ? tr("Restore", "Восстановить")
              : tr("Archive", "Архивировать")
          }
          danger={!confirmArchive.isArchived}
          busy={busy}
          onConfirm={handleConfirmArchive}
          onCancel={() => setConfirmArchive(null)}
        />
      )}

      {/* Secondary Admin Tools (Shared Assignment Bank, Categories, Distribution History) */}
      <AdminBankAndHistoryModals
        activeModal={utilityModal}
        categories={categories}
        onClose={() => setUtilityModal(null)}
        onUseTemplate={(tpl) => {
          setWizardTemplate(tpl);
          setShowWizard(true);
        }}
        onCategoriesChanged={reloadAll}
        onFeedback={setFeedback}
        tr={tr}
        translateStatus={translateStatus}
      />
    </div>
  );
}
