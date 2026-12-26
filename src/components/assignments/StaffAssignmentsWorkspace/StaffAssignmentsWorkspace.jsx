"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CheckCircle2, Pencil, RotateCcw, X } from "lucide-react";

import { ConfirmDialog, Modal } from "../../../app/admin/components/AdminUI";
import AssignmentDistributionWizard from "../AssignmentDistributionWizard";
import AssignmentHistoryModal from "../AssignmentHistoryModal";
import AssignmentReviewModal from "../AssignmentReviewModal";
import { useAuth } from "../../../app/providers/AuthProvider";
import { useLanguage } from "../../../i18n/LanguageContext";
import {
  dateTimeLocalToIso,
  getEffectiveTimezone,
  isoToDateTimeLocal,
} from "../../../lib/deadlineUtils";
import { assignmentsApi } from "../../../lib/services/assignmentsApi";
import { curatorsApi } from "../../../lib/services/curatorsApi";
import { meetingsApi } from "../../../lib/services/meetingsApi";
import { mentorsApi } from "../../../lib/services/mentorsApi";
import { requestsApi } from "../../../lib/services/requestsApi";
import styles from "./StaffAssignmentsWorkspace.module.css";
import AssignmentEditModal from "./components/AssignmentEditModal";
import AssignmentsHeader from "./components/AssignmentsHeader";
import MyTasksTab from "./components/MyTasksTab";
import StudentAssignmentsTab from "./components/StudentAssignmentsTab";
import TaskDetailModal from "./components/TaskDetailModal";
import TaskEditorModal from "./components/TaskEditorModal";
import WorkspaceSummaryCards from "./components/WorkspaceSummaryCards";
import WorkspaceTabs from "./components/WorkspaceTabs";
import GoogleCalendarConnectPanel from "../../google-calendar/GoogleCalendarConnectPanel";

const PAGE_SIZE = 20;

function computeDeadlinePresetRange(preset) {
  if (!preset || preset === "ALL") {
    return { overdueOnly: undefined, deadlineFrom: undefined, deadlineTo: undefined };
  }
  if (preset === "OVERDUE") {
    return { overdueOnly: true, deadlineFrom: undefined, deadlineTo: undefined };
  }
  const now = new Date();
  const startOfToday = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0),
  );
  if (preset === "TODAY") {
    const endOfToday = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 23, 59, 59),
    );
    return {
      overdueOnly: undefined,
      deadlineFrom: startOfToday.toISOString(),
      deadlineTo: endOfToday.toISOString(),
    };
  }
  if (preset === "THIS_WEEK") {
    const endOfWeek = new Date(startOfToday.getTime() + 7 * 24 * 60 * 60 * 1000 - 1000);
    return {
      overdueOnly: undefined,
      deadlineFrom: startOfToday.toISOString(),
      deadlineTo: endOfWeek.toISOString(),
    };
  }
  if (preset === "NEXT_30_DAYS") {
    const endOfMonth = new Date(startOfToday.getTime() + 30 * 24 * 60 * 60 * 1000 - 1000);
    return {
      overdueOnly: undefined,
      deadlineFrom: startOfToday.toISOString(),
      deadlineTo: endOfMonth.toISOString(),
    };
  }
  return { overdueOnly: undefined, deadlineFrom: undefined, deadlineTo: undefined };
}

/**
 * Redesigned Personal Staff Assignments Workspace for CURATOR and MENTOR roles.
 *
 * Enforces a clean two-tab personal operational architecture:
 *  1. Student Assignments — strictly the authenticated staff member's authorized student assignments
 *  2. My Tasks — assigned Student Requests, private Meeting Follow-ups, and Personal Tasks
 *
 * Never displays other staff members' students, assignments, tasks, names, or comparison statistics.
 */
export default function StaffAssignmentsWorkspace({ role = "CURATOR" }) {
  const isMentor = role === "MENTOR";
  const basePath = isMentor ? "/mentor" : "/curator";
  const tabStorageKey = `wise_assignments_tab_${role.toLowerCase()}`;

  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const { locale, lang, tr, translateStatus } = useLanguage();
  const viewerTimezone = useMemo(
    () => getEffectiveTimezone(user?.timezone),
    [user?.timezone],
  );

  // Resolve active tab cleanly from URL query (?tab=my-tasks | ?tab=assignments) or sessionStorage
  const urlTabParam = searchParams.get("tab");
  const [storedTab, setStoredTab] = useState(() => {
    if (typeof window !== "undefined") {
      try {
        const stored = window.sessionStorage.getItem(tabStorageKey);
        if (stored === "my-tasks" || stored === "assignments") return stored;
      } catch {
        // ignore storage errors
      }
    }
    return "assignments";
  });

  const activeTab =
    urlTabParam === "my-tasks" || urlTabParam === "assignments"
      ? urlTabParam
      : storedTab;

  const handleSelectTab = useCallback(
    (nextTab) => {
      setStoredTab(nextTab);
      try {
        window.sessionStorage.setItem(tabStorageKey, nextTab);
      } catch {
        // ignore
      }
      const nextParams = new URLSearchParams(searchParams.toString());
      if (nextTab === "assignments") {
        nextParams.delete("tab");
      } else {
        nextParams.set("tab", nextTab);
      }
      const qs = nextParams.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams, tabStorageKey],
  );

  // Accessible students (strictly current staff's roster) & categories
  const [assignedRows, setAssignedRows] = useState([]);
  const [categories, setCategories] = useState([]);

  // Student Assignments state
  const [assignments, setAssignments] = useState([]);
  const [assignmentsMeta, setAssignmentsMeta] = useState({
    page: 1,
    limit: PAGE_SIZE,
    total: 0,
    totalPages: 1,
  });
  const [assignmentsSummary, setAssignmentsSummary] = useState({
    total: 0,
    pendingReview: 0,
    dueThisWeek: 0,
    overdue: 0,
    approved: 0,
  });
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [deadlinePreset, setDeadlinePreset] = useState("ALL");
  const [studentFilter, setStudentFilter] = useState("");
  const [deadlineFrom, setDeadlineFrom] = useState("");
  const [deadlineTo, setDeadlineTo] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [assignmentsLoading, setAssignmentsLoading] = useState(true);
  const [assignmentsError, setAssignmentsError] = useState("");

  // My Tasks state
  const [myTasks, setMyTasks] = useState([]);
  const [myTasksSummary, setMyTasksSummary] = useState({
    total: 0,
    open: 0,
    dueThisWeek: 0,
    upcoming: 0,
    bySource: { STUDENT_REQUEST: 0, MEETING_FOLLOW_UP: 0, PERSONAL: 0 },
    byStatus: { PENDING: 0, IN_PROGRESS: 0, COMPLETED: 0, OVERDUE: 0 },
  });
  const [taskStatusFilter, setTaskStatusFilter] = useState("ALL"); // ALL | OPEN | COMPLETED | OVERDUE
  const [taskSourceFilter, setTaskSourceFilter] = useState("ALL"); // ALL | STUDENT_REQUEST | MEETING_FOLLOW_UP | PERSONAL
  const [taskSearchInput, setTaskSearchInput] = useState("");
  const [debouncedTaskSearch, setDebouncedTaskSearch] = useState("");
  const [tasksLoading, setTasksLoading] = useState(true);
  const [tasksError, setTasksError] = useState("");

  // Shared UI feedback & reload triggers
  const [feedback, setFeedback] = useState(null);
  const [assignmentsTick, setAssignmentsTick] = useState(0);
  const [tasksTick, setTasksTick] = useState(0);
  const [busy, setBusy] = useState(false);
  const [modalError, setModalError] = useState("");

  // Modals — Student Assignments
  const [showCreateWizard, setShowCreateWizard] = useState(false);
  const [detailTarget, setDetailTarget] = useState(null);
  const [detailRefreshing, setDetailRefreshing] = useState(false);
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
  const [archiveTarget, setArchiveTarget] = useState(null);

  // Modals — My Tasks
  const [taskEditorState, setTaskEditorState] = useState(null); // null | { editingTask: null | item }
  const [taskDetailTarget, setTaskDetailTarget] = useState(null);
  const [deleteTaskTarget, setDeleteTaskTarget] = useState(null);
  const [reviewRequestTarget, setReviewRequestTarget] = useState(null);
  const [requestReviewFeedback, setRequestReviewFeedback] = useState("");

  useEffect(() => {
    if (!feedback) return undefined;
    const t = setTimeout(() => setFeedback(null), 5000);
    return () => clearTimeout(t);
  }, [feedback]);

  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === debouncedSearch) return undefined;
    const t = setTimeout(() => {
      setDebouncedSearch(trimmed);
      setPage(1);
    }, 260);
    return () => clearTimeout(t);
  }, [searchInput, debouncedSearch]);

  useEffect(() => {
    const trimmed = taskSearchInput.trim();
    if (trimmed === debouncedTaskSearch) return undefined;
    const t = setTimeout(() => setDebouncedTaskSearch(trimmed), 260);
    return () => clearTimeout(t);
  }, [taskSearchInput, debouncedTaskSearch]);

  const reloadAssignments = useCallback(() => {
    setAssignmentsTick((n) => n + 1);
  }, []);

  const reloadTasks = useCallback(() => {
    setTasksTick((n) => n + 1);
  }, []);

  // Load current staff's accessible students & categories (strictly scoped server-side)
  useEffect(() => {
    let active = true;
    const rosterPromise = isMentor
      ? mentorsApi.getMyStudents({ page: 1, limit: 100 })
      : curatorsApi.getMyStudents({ page: 1, limit: 100 });

    Promise.all([
      rosterPromise.catch(() => ({ data: [] })),
      assignmentsApi.listCategories().catch(() => []),
    ]).then(([stuRes, cats]) => {
      if (!active) return;
      setAssignedRows(Array.isArray(stuRes?.data) ? stuRes.data : []);
      setCategories(Array.isArray(cats) ? cats : []);
    });

    return () => {
      active = false;
    };
  }, [isMentor, assignmentsTick]);

  const accessibleStudents = useMemo(
    () => assignedRows.map((r) => r.student).filter(Boolean),
    [assignedRows],
  );

  const writableStudents = useMemo(() => {
    if (isMentor) return accessibleStudents;
    return assignedRows
      .filter((r) => r.assignmentRole === "PRIMARY" && r.student)
      .map((r) => r.student);
  }, [accessibleStudents, assignedRows, isMentor]);

  // Load Student Assignments strictly from the isolated personal staff workspace endpoint
  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    async function loadAssignments() {
      setAssignmentsLoading(true);
      try {
        const presetRange = computeDeadlinePresetRange(deadlinePreset);
        const effectiveOverdueOnly =
          statusFilter === "OVERDUE" || Boolean(presetRange.overdueOnly)
            ? true
            : undefined;
        const effectiveFrom = deadlineFrom || presetRange.deadlineFrom;
        const effectiveTo = deadlineTo || presetRange.deadlineTo;

        const res = await assignmentsApi.listStudentWorkspace(
          {
            page,
            limit: PAGE_SIZE,
            status:
              statusFilter === "ALL" || statusFilter === "OVERDUE"
                ? undefined
                : statusFilter,
            overdueOnly: effectiveOverdueOnly,
            studentId: studentFilter || undefined,
            deadlineFrom: effectiveFrom || undefined,
            deadlineTo: effectiveTo || undefined,
            search: debouncedSearch || undefined,
            sortBy: "currentDeadlineAt",
            sortOrder: "asc",
          },
          { signal: controller.signal },
        );
        if (!active || controller.signal.aborted) return;
        setAssignments(res.data || []);
        setAssignmentsMeta(
          res.meta || { page: 1, limit: PAGE_SIZE, total: 0, totalPages: 1 },
        );
        if (res.summary) setAssignmentsSummary(res.summary);
        setAssignmentsError("");
      } catch (err) {
        if (!active || controller.signal.aborted) return;
        setAssignmentsError(
          err instanceof Error
            ? err.message
            : tr("Failed to load assignments.", "Не удалось загрузить задания."),
        );
      } finally {
        if (active && !controller.signal.aborted) setAssignmentsLoading(false);
      }
    }

    void loadAssignments();
    return () => {
      active = false;
      controller.abort();
    };
  }, [
    page,
    statusFilter,
    deadlinePreset,
    studentFilter,
    deadlineFrom,
    deadlineTo,
    debouncedSearch,
    assignmentsTick,
    tr,
  ]);

  // Load My Tasks (assigned Student Requests + private Meeting Follow-ups + Personal Tasks)
  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    async function loadMyTasks() {
      setTasksLoading(true);
      try {
        const res = await meetingsApi.getPersonalTasksWorkspace(
          {
            status: taskStatusFilter,
            source: taskSourceFilter,
            search: debouncedTaskSearch || undefined,
            sortBy: "deadline",
          },
          { signal: controller.signal },
        );
        if (!active || controller.signal.aborted) return;
        setMyTasks(res.items || []);
        if (res.summary) setMyTasksSummary(res.summary);
        setTasksError("");
      } catch (err) {
        if (!active || controller.signal.aborted) return;
        setTasksError(
          err instanceof Error
            ? err.message
            : tr("Failed to load tasks.", "Не удалось загрузить задачи."),
        );
      } finally {
        if (active && !controller.signal.aborted) setTasksLoading(false);
      }
    }

    void loadMyTasks();
    return () => {
      active = false;
      controller.abort();
    };
  }, [taskStatusFilter, taskSourceFilter, debouncedTaskSearch, tasksTick, tr]);

  const hasActiveAssignmentFilters = Boolean(
    debouncedSearch ||
      statusFilter !== "ALL" ||
      deadlinePreset !== "ALL" ||
      studentFilter ||
      deadlineFrom ||
      deadlineTo,
  );

  const handleClearAssignmentFilters = () => {
    setSearchInput("");
    setDebouncedSearch("");
    setStatusFilter("ALL");
    setDeadlinePreset("ALL");
    setStudentFilter("");
    setDeadlineFrom("");
    setDeadlineTo("");
    setPage(1);
  };

  // --- Student Assignment Actions ---

  async function openAssignmentDetails(item) {
    setModalError("");
    setReviewFeedback("");
    setCommentBody("");
    setDetailTarget(item);
    setDetailRefreshing(true);
    try {
      const fresh = await assignmentsApi.getById(item.id);
      if (fresh) {
        setDetailTarget((prev) => (prev?.id === item.id ? fresh : prev));
      }
    } catch {
      // keep existing row snapshot
    } finally {
      setDetailRefreshing(false);
    }
  }

  function openEditAssignmentModal(item) {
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

  async function handleEditAssignmentSubmit(e) {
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
        setAssignments((prev) =>
          prev.map((a) => (a.id === updated.id ? { ...a, ...updated } : a)),
        );
        if (detailTarget?.id === updated.id) {
          setDetailTarget(updated);
        }
      }
      setEditTarget(null);
      setFeedback({
        type: "success",
        text: tr("Assignment updated.", "Задание обновлено."),
      });
      reloadAssignments();
    } catch (err) {
      setModalError(
        err instanceof Error
          ? err.message
          : tr("Failed to update assignment.", "Не удалось обновить задание."),
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleReviewDecision(decision, extra = {}) {
    if (
      !detailTarget ||
      !detailTarget.canManage ||
      detailTarget.rawStatus === "APPROVED"
    ) {
      return;
    }
    setBusy(true);
    setModalError("");
    try {
      await assignmentsApi.createReview(detailTarget.id, {
        decision,
        feedback: reviewFeedback,
        rejectionReason: extra.rejectionReason,
        overrideReason: extra.overrideReason,
        submissionId: detailTarget.latestSubmission?.id,
      });
      setDetailTarget(null);
      setReviewFeedback("");
      setFeedback({
        type: "success",
        text:
          decision === "APPROVED"
            ? tr("Assignment accepted.", "Задание принято.")
            : decision === "NOT_ACCEPTED"
              ? tr("Assignment marked Not Accepted.", "Задание отмечено как «Не принято».")
              : decision === "REVISION_REQUIRED"
                ? tr("Revision requested.", "Отправлено на доработку.")
                : tr("Marked under review.", "Статус: на проверке."),
      });
      reloadAssignments();
    } catch (err) {
      setModalError(
        err instanceof Error
          ? err.message
          : tr("Failed to save review.", "Не удалось сохранить проверку."),
      );
      reloadAssignments();
      assignmentsApi.getById(detailTarget.id).then(setDetailTarget).catch(() => {});
    } finally {
      setBusy(false);
    }
  }

  async function handlePostComment(e) {
    e.preventDefault();
    if (!detailTarget || !detailTarget.canManage || !commentBody.trim()) return;
    setBusy(true);
    setModalError("");
    try {
      await assignmentsApi.addComment(detailTarget.id, {
        body: commentBody,
        reviewId: detailTarget.latestReview?.id,
      });
      setCommentBody("");
      const fresh = await assignmentsApi.getById(detailTarget.id);
      setDetailTarget(fresh);
      reloadAssignments();
    } catch (err) {
      setModalError(
        err instanceof Error
          ? err.message
          : tr("Failed to post comment.", "Не удалось отправить комментарий."),
      );
    } finally {
      setBusy(false);
    }
  }

  async function openHistoryModal(item) {
    setHistoryModal({ item, data: null, loading: true });
    try {
      const data = await assignmentsApi.getHistory(item.id);
      setHistoryModal({ item, data, loading: false });
    } catch {
      setHistoryModal({ item, data: null, loading: false });
    }
  }

  async function confirmArchiveAssignment() {
    if (!archiveTarget) return;
    setBusy(true);
    try {
      await assignmentsApi.archive(archiveTarget.id);
      setArchiveTarget(null);
      setFeedback({
        type: "success",
        text: tr("Assignment archived.", "Задание перемещено в архив."),
      });
      reloadAssignments();
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : tr("Failed to archive assignment.", "Не удалось архивировать задание."),
      });
      setArchiveTarget(null);
    } finally {
      setBusy(false);
    }
  }

  // --- My Tasks Actions (with optimistic completion toggle + rollback on failure) ---

  async function handleToggleTaskComplete(item) {
    if (!item?.taskId || !item.canToggleStatus) return;
    const prevTasks = myTasks;
    const prevSummary = myTasksSummary;
    const nextCompleted = !item.isCompleted;
    const nextStatus = nextCompleted ? "COMPLETED" : "PENDING";

    // Optimistic UI update
    setMyTasks((list) =>
      list.map((t) =>
        t.id === item.id
          ? {
              ...t,
              isCompleted: nextCompleted,
              status: nextStatus,
              rawStatus: nextStatus,
              isOverdue: nextCompleted ? false : t.isOverdue,
            }
          : t,
      ),
    );
    setMyTasksSummary((s) => ({
      ...s,
      open: Math.max(0, (s.open ?? 0) + (nextCompleted ? -1 : 1)),
    }));

    try {
      await meetingsApi.updateStaffTask(item.taskId, { status: nextStatus });
      reloadTasks();
    } catch (err) {
      // Roll back optimistic state on error
      setMyTasks(prevTasks);
      setMyTasksSummary(prevSummary);
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : tr("Failed to update task status.", "Не удалось обновить статус задачи."),
      });
    }
  }

  async function handleSavePersonalTask(payload) {
    setBusy(true);
    setModalError("");
    try {
      if (payload.id) {
        await meetingsApi.updateStaffTask(payload.id, {
          title: payload.title,
          description: payload.description,
          dueAt: payload.dueAt,
          priority: payload.priority,
          status: payload.status,
          studentId: payload.studentId,
        });
        setFeedback({
          type: "success",
          text: tr("Task updated.", "Задача обновлена."),
        });
      } else {
        await meetingsApi.createStaffTask({
          title: payload.title,
          description: payload.description?.trim() || undefined,
          dueAt: payload.dueAt || undefined,
          priority: payload.priority,
          status: payload.status,
          studentId: payload.studentId || undefined,
        });
        setFeedback({
          type: "success",
          text: tr("Personal task created.", "Личная задача создана."),
        });
      }
      setTaskEditorState(null);
      reloadTasks();
    } catch (err) {
      setModalError(
        err instanceof Error
          ? err.message
          : tr("Could not save task.", "Не удалось сохранить задачу."),
      );
    } finally {
      setBusy(false);
    }
  }

  async function confirmDeletePersonalTask() {
    if (!deleteTaskTarget?.taskId) return;
    setBusy(true);
    try {
      await meetingsApi.deleteStaffTask(deleteTaskTarget.taskId);
      setDeleteTaskTarget(null);
      setFeedback({
        type: "success",
        text: tr("Task deleted.", "Задача удалена."),
      });
      reloadTasks();
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : tr("Failed to delete task.", "Не удалось удалить задачу."),
      });
      setDeleteTaskTarget(null);
    } finally {
      setBusy(false);
    }
  }

  async function handleReviewStudentRequest(decision) {
    if (!reviewRequestTarget?.requestId || busy) return;
    setBusy(true);
    setModalError("");
    try {
      await requestsApi.review(reviewRequestTarget.requestId, {
        decision,
        feedback: requestReviewFeedback,
      });
      setReviewRequestTarget(null);
      setRequestReviewFeedback("");
      setFeedback({
        type: "success",
        text:
          decision === "APPROVED"
            ? tr("Student request approved.", "Запрос студента одобрен.")
            : tr("Revision requested on student request.", "Отправлен запрос на доработку."),
      });
      reloadTasks();
    } catch (err) {
      setModalError(
        err instanceof Error
          ? err.message
          : tr("Failed to review request.", "Не удалось обработать запрос."),
      );
    } finally {
      setBusy(false);
    }
  }

  const openTasksCount =
    myTasksSummary.open ??
    (myTasksSummary.byStatus?.PENDING ?? 0) +
      (myTasksSummary.byStatus?.IN_PROGRESS ?? 0);

  return (
    <div className={styles.workspace}>
      <AssignmentsHeader
        activeTab={activeTab}
        canCreateAssignment={writableStudents.length > 0}
        onCreateAssignment={() => setShowCreateWizard(true)}
        onAddTask={() => {
          setModalError("");
          setTaskEditorState({ editingTask: null });
        }}
        tr={tr}
      />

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
            aria-label={tr("Dismiss message", "Закрыть уведомление")}
          >
            <X size={15} />
          </button>
        </div>
      )}

      <GoogleCalendarConnectPanel returnPath={`${basePath}/assignments`} />

      <WorkspaceSummaryCards
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        assignmentsSummary={assignmentsSummary}
        tasksSummary={myTasksSummary}
        tr={tr}
      />

      <WorkspaceTabs
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        assignmentsCount={assignmentsSummary.total ?? 0}
        myTasksCount={openTasksCount}
        tr={tr}
      />

      {activeTab === "assignments" ? (
        <StudentAssignmentsTab
          assignments={assignments}
          meta={assignmentsMeta}
          students={accessibleStudents}
          basePath={basePath}
          viewerTimezone={viewerTimezone}
          locale={locale}
          loading={assignmentsLoading}
          error={assignmentsError}
          searchInput={searchInput}
          onSearchChange={setSearchInput}
          statusFilter={statusFilter}
          onStatusChange={(val) => {
            setStatusFilter(val);
            setPage(1);
          }}
          deadlinePreset={deadlinePreset}
          onDeadlinePresetChange={(val) => {
            setDeadlinePreset(val);
            setPage(1);
          }}
          studentFilter={studentFilter}
          onStudentFilterChange={(val) => {
            setStudentFilter(val);
            setPage(1);
          }}
          deadlineFrom={deadlineFrom}
          onDeadlineFromChange={(val) => {
            setDeadlineFrom(val);
            setPage(1);
          }}
          deadlineTo={deadlineTo}
          onDeadlineToChange={(val) => {
            setDeadlineTo(val);
            setPage(1);
          }}
          onClearFilters={handleClearAssignmentFilters}
          hasActiveFilters={hasActiveAssignmentFilters}
          onPageChange={setPage}
          onRetry={reloadAssignments}
          onOpenDetails={openAssignmentDetails}
          onEdit={openEditAssignmentModal}
          onOpenHistory={openHistoryModal}
          onArchive={setArchiveTarget}
          tr={tr}
          translateStatus={translateStatus}
        />
      ) : (
        <MyTasksTab
          items={myTasks}
          summary={myTasksSummary}
          basePath={basePath}
          viewerTimezone={viewerTimezone}
          locale={locale}
          lang={lang}
          loading={tasksLoading}
          busy={busy}
          error={tasksError}
          statusFilter={taskStatusFilter}
          onStatusFilterChange={setTaskStatusFilter}
          sourceFilter={taskSourceFilter}
          onSourceFilterChange={setTaskSourceFilter}
          searchInput={taskSearchInput}
          onSearchChange={setTaskSearchInput}
          onClearFilters={() => {
            setTaskStatusFilter("ALL");
            setTaskSourceFilter("ALL");
            setTaskSearchInput("");
            setDebouncedTaskSearch("");
          }}
          onRetry={reloadTasks}
          onToggleComplete={handleToggleTaskComplete}
          onInspect={setTaskDetailTarget}
          onEdit={(item) => {
            setModalError("");
            setTaskEditorState({ editingTask: item });
          }}
          onDeleteRequest={setDeleteTaskTarget}
          onReviewStudentRequest={(item) => {
            setModalError("");
            setRequestReviewFeedback("");
            setReviewRequestTarget(item);
          }}
          onAddTask={() => {
            setModalError("");
            setTaskEditorState({ editingTask: null });
          }}
          tr={tr}
        />
      )}

      {/* Create / Distribute Assignment Wizard (preserves Task Bank access without cluttering top-level tabs) */}
      {showCreateWizard && (
        <AssignmentDistributionWizard
          open={showCreateWizard}
          role={isMentor ? "MENTOR" : "CURATOR"}
          mode={isMentor ? "mentor" : "curator"}
          students={writableStudents}
          categories={categories}
          initialTemplate={null}
          onClose={() => setShowCreateWizard(false)}
          onSuccess={(res) => {
            setShowCreateWizard(false);
            setFeedback({
              type: "success",
              text: tr(
                `Assigned to ${res.assignedCount} student(s).`,
                `Задание назначено студентам (${res.assignedCount}).`,
              ),
            });
            reloadAssignments();
          }}
        />
      )}

      {/* Assignment Details & Review Modal (progressive disclosure) */}
      {detailTarget && (
        <AssignmentReviewModal
          target={detailTarget}
          onClose={() => setDetailTarget(null)}
          canReview={Boolean(detailTarget.canManage)}
          readOnlyReason={tr(
            "You have read-only access to this assignment.",
            "Доступ к этому заданию только для просмотра.",
          )}
          reviewFeedback={reviewFeedback}
          setReviewFeedback={setReviewFeedback}
          commentBody={commentBody}
          setCommentBody={setCommentBody}
          modalError={modalError}
          busy={busy}
          refreshing={detailRefreshing}
          onReviewDecision={handleReviewDecision}
          onPostComment={handlePostComment}
          bannerNode={
            detailTarget.canManage &&
            detailTarget.rawStatus !== "APPROVED" &&
            !detailTarget.isArchived ? (
              <div
                style={{
                  display: "flex",
                  justifyContent: "flex-end",
                  gap: 8,
                }}
              >
                <button
                  type="button"
                  className={styles.secondaryBtn}
                  onClick={() => openEditAssignmentModal(detailTarget)}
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

      {/* Edit Assignment Modal (multiline description + deadline editing) */}
      {editTarget && (
        <AssignmentEditModal
          target={editTarget}
          editForm={editForm}
          setEditForm={setEditForm}
          viewerTimezone={viewerTimezone}
          busy={busy}
          error={modalError}
          onSubmit={handleEditAssignmentSubmit}
          onClose={() => setEditTarget(null)}
          tr={tr}
          translateStatus={translateStatus}
        />
      )}

      {/* Assignment Audit History Modal */}
      {historyModal && (
        <AssignmentHistoryModal
          historyModal={historyModal}
          onClose={() => setHistoryModal(null)}
          locale={locale}
          tr={tr}
        />
      )}

      {/* Confirm Archive Assignment */}
      {archiveTarget && (
        <ConfirmDialog
          title={tr("Archive Assignment", "Архивировать задание")}
          message={tr(
            `Archive "${archiveTarget.title}" for ${archiveTarget.studentName || "this student"}? It can be restored later from Archive.`,
            `Архивировать задание «${archiveTarget.title}»? Его можно будет восстановить позже из архива.`,
          )}
          confirmLabel={tr("Archive", "В архив")}
          danger
          onCancel={() => setArchiveTarget(null)}
          onConfirm={confirmArchiveAssignment}
        />
      )}

      {/* Personal Task Create / Edit Modal */}
      {taskEditorState && (
        <TaskEditorModal
          editingTask={taskEditorState.editingTask}
          students={accessibleStudents}
          viewerTimezone={viewerTimezone}
          busy={busy}
          error={modalError}
          onSave={handleSavePersonalTask}
          onClose={() => setTaskEditorState(null)}
          tr={tr}
        />
      )}

      {/* Task Detail Modal */}
      {taskDetailTarget && (
        <TaskDetailModal
          item={taskDetailTarget}
          basePath={basePath}
          viewerTimezone={viewerTimezone}
          locale={locale}
          lang={lang}
          busy={busy}
          onClose={() => setTaskDetailTarget(null)}
          onEdit={(item) => {
            setModalError("");
            setTaskEditorState({ editingTask: item });
          }}
          onToggleComplete={handleToggleTaskComplete}
          onDeleteRequest={setDeleteTaskTarget}
          onReviewStudentRequest={(item) => {
            setModalError("");
            setRequestReviewFeedback("");
            setReviewRequestTarget(item);
          }}
          tr={tr}
        />
      )}

      {/* Confirm Delete Personal Task (never deletes Student Requests or Meetings) */}
      {deleteTaskTarget && (
        <ConfirmDialog
          title={tr("Delete Task", "Удалить задачу")}
          message={
            deleteTaskTarget.sourceType === "MEETING_FOLLOW_UP"
              ? tr(
                  `Delete personal follow-up task "${deleteTaskTarget.title}"? The related meeting record will not be affected.`,
                  `Удалить личную задачу «${deleteTaskTarget.title}»? Связанная встреча останется без изменений.`,
                )
              : tr(
                  `Delete personal task "${deleteTaskTarget.title}"? This action removes it from your personal task list.`,
                  `Удалить личную задачу «${deleteTaskTarget.title}» из вашего списка?`,
                )
          }
          confirmLabel={tr("Delete Task", "Удалить задачу")}
          danger
          onCancel={() => setDeleteTaskTarget(null)}
          onConfirm={confirmDeletePersonalTask}
        />
      )}

      {/* Student Request Review Modal (live synchronized with Student Requests) */}
      {reviewRequestTarget && (
        <Modal
          title={reviewRequestTarget.title}
          subtitle={`${tr("Student Request", "Запрос студента")} · ${
            reviewRequestTarget.studentName || ""
          }`}
          onClose={() => setReviewRequestTarget(null)}
          maxWidth={520}
        >
          <div className={styles.modalForm}>
            {modalError && (
              <div className={`${styles.banner} ${styles.bannerError}`} role="alert">
                <span>{modalError}</span>
              </div>
            )}

            {reviewRequestTarget.description && (
              <div className={styles.detailBlock}>
                {reviewRequestTarget.description}
              </div>
            )}

            <div className={styles.field}>
              <label htmlFor="req-review-feedback">
                {tr("Feedback for student (optional)", "Комментарий для студента (опционально)")}
              </label>
              <textarea
                id="req-review-feedback"
                rows={3}
                value={requestReviewFeedback}
                onChange={(e) => setRequestReviewFeedback(e.target.value)}
                placeholder={tr(
                  "Add approval notes or requested revisions...",
                  "Добавьте комментарий к одобрению или правкам...",
                )}
              />
            </div>

            <div className={styles.modalFooter}>
              <button
                type="button"
                className={styles.secondaryBtn}
                disabled={busy}
                onClick={() => setReviewRequestTarget(null)}
              >
                {tr("Cancel", "Отмена")}
              </button>
              <button
                type="button"
                className={styles.secondaryBtn}
                style={{ color: "var(--wise-warning-text)" }}
                disabled={busy}
                onClick={() => void handleReviewStudentRequest("REVISION_REQUIRED")}
              >
                <RotateCcw size={14} aria-hidden="true" />
                <span>{tr("Request Revision", "На доработку")}</span>
              </button>
              <button
                type="button"
                className={styles.primaryBtn}
                disabled={busy}
                onClick={() => void handleReviewStudentRequest("APPROVED")}
              >
                <CheckCircle2 size={14} aria-hidden="true" />
                <span>{tr("Approve Request", "Одобрить запрос")}</span>
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
