"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, RotateCcw } from "lucide-react";
import { ConfirmDialog, Modal } from "../../../../../app/admin/components/AdminUI";
import { adminAssignmentsApi } from "../../../../../lib/services/adminAssignmentsApi";
import { requestsApi } from "../../../../../lib/services/requestsApi";
import styles from "../../AdminAssignmentsWorkspace.module.css";
import StaffTaskDetailsModal from "./StaffTaskDetailsModal";
import StaffTaskEditorModal from "./StaffTaskEditorModal";
import StaffTaskFilters from "./StaffTaskFilters";
import StaffTasksTable from "./StaffTasksTable";

const PAGE_SIZE = 20;

/**
 * Reusable Admin Staff Tasks panel configured by role ("CURATOR" or "MENTOR").
 * Displays strictly operational tasks owned by staff of that role:
 *  - Personal Tasks
 *  - Assigned Student Requests
 *  - Private Meeting Follow-ups
 * Never displays student homework or tasks belonging to the other staff role.
 */
export default function StaffTasksPanel({
  role,
  staffMembers,
  curators,
  mentors,
  students,
  viewerTimezone,
  locale,
  lang,
  reloadSignal = 0,
  createOpen = false,
  onCloseCreate,
  onMutated,
  onFeedback,
  tr,
}) {
  const isMentor = role === "MENTOR";

  const [items, setItems] = useState([]);
  const [meta, setMeta] = useState({
    page: 1,
    limit: PAGE_SIZE,
    total: 0,
    totalPages: 1,
    hasNextPage: false,
    hasPreviousPage: false,
  });
  const [page, setPage] = useState(1);
  const [ownerFilter, setOwnerFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [sourceFilter, setSourceFilter] = useState("ALL");
  const [priorityFilter, setPriorityFilter] = useState("");
  const [deadlineFrom, setDeadlineFrom] = useState("");
  const [deadlineTo, setDeadlineTo] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [showAdvanced, setShowAdvanced] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [localTick, setLocalTick] = useState(0);
  const [busy, setBusy] = useState(false);
  const [modalError, setModalError] = useState("");

  // Modals
  const [detailTarget, setDetailTarget] = useState(null);
  const [editorState, setEditorState] = useState(null); // { editingTask: null | item }
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [reviewRequestTarget, setReviewRequestTarget] = useState(null);
  const [requestReviewFeedback, setRequestReviewFeedback] = useState("");
  const [reassignTarget, setReassignTarget] = useState(null);
  const [reassignRole, setReassignRole] = useState(role);
  const [reassignProfileId, setReassignProfileId] = useState("");
  const [reassignReason, setReassignReason] = useState("");

  // Debounce search
  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === debouncedSearch) return;
    const t = setTimeout(() => {
      setDebouncedSearch(trimmed);
      setPage(1);
    }, 260);
    return () => clearTimeout(t);
  }, [searchInput, debouncedSearch]);

  const activeEditorState = editorState || (createOpen ? { editingTask: null } : null);
  const closeEditor = () => {
    setEditorState(null);
    onCloseCreate?.();
  };

  const reload = useCallback(() => {
    setLocalTick((n) => n + 1);
  }, []);

  // Load role-scoped operational tasks from backend
  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    async function load() {
      setLoading(true);
      try {
        const res = await adminAssignmentsApi.listStaffTasks(
          role,
          {
            page,
            limit: PAGE_SIZE,
            curatorId: !isMentor && ownerFilter ? ownerFilter : undefined,
            mentorId: isMentor && ownerFilter ? ownerFilter : undefined,
            status: statusFilter,
            priority: priorityFilter || undefined,
            source: sourceFilter,
            deadlineFrom: deadlineFrom || undefined,
            deadlineTo: deadlineTo || undefined,
            search: debouncedSearch || undefined,
          },
          { signal: controller.signal },
        );
        if (!active || controller.signal.aborted) return;
        setItems(res.data);
        setMeta(res.meta);
        setError("");
      } catch (err) {
        if (!active || controller.signal.aborted) return;
        setError(
          err instanceof Error
            ? err.message
            : tr("Failed to load staff tasks.", "Не удалось загрузить задачи."),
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
  }, [
    role,
    isMentor,
    page,
    ownerFilter,
    statusFilter,
    sourceFilter,
    priorityFilter,
    deadlineFrom,
    deadlineTo,
    debouncedSearch,
    localTick,
    reloadSignal,
    tr,
  ]);

  function notifyAndRefresh(text) {
    onFeedback?.({ type: "success", text });
    reload();
    onMutated?.();
  }

  async function handleToggleComplete(item) {
    if (!item?.taskId) return;
    setBusy(true);
    try {
      const nextStatus = item.isCompleted ? "PENDING" : "COMPLETED";
      await adminAssignmentsApi.updateStaffTask(item.taskId, {
        status: nextStatus,
        isCompleted: !item.isCompleted,
      });
      if (detailTarget?.id === item.id) {
        setDetailTarget((prev) =>
          prev
            ? {
                ...prev,
                status: nextStatus,
                isCompleted: !item.isCompleted,
                isOverdue: !item.isCompleted ? false : prev.isOverdue,
              }
            : null,
        );
      }
      notifyAndRefresh(
        !item.isCompleted
          ? tr("Task marked as completed.", "Задача отмечена выполненной.")
          : tr("Task reopened.", "Задача возвращена в работу."),
      );
    } catch (err) {
      onFeedback?.({
        type: "error",
        text: err instanceof Error ? err.message : tr("Update failed.", "Ошибка обновления."),
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveTask(payload) {
    setBusy(true);
    setModalError("");
    try {
      if (activeEditorState?.editingTask?.taskId) {
        await adminAssignmentsApi.updateStaffTask(
          activeEditorState.editingTask.taskId,
          payload,
        );
        closeEditor();
        setDetailTarget(null);
        notifyAndRefresh(tr("Staff task updated.", "Задача обновлена."));
      } else {
        await adminAssignmentsApi.createStaffTask(payload);
        closeEditor();
        notifyAndRefresh(tr("Staff task created.", "Задача создана."));
      }
    } catch (err) {
      setModalError(
        err instanceof Error ? err.message : tr("Failed to save task.", "Не удалось сохранить задачу."),
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteTask() {
    if (!deleteTarget?.taskId) return;
    setBusy(true);
    try {
      await adminAssignmentsApi.deleteStaffTask(deleteTarget.taskId);
      setDeleteTarget(null);
      setDetailTarget(null);
      notifyAndRefresh(tr("Staff task archived.", "Задача удалена."));
    } catch (err) {
      onFeedback?.({
        type: "error",
        text: err instanceof Error ? err.message : tr("Delete failed.", "Ошибка удаления."),
      });
      setDeleteTarget(null);
    } finally {
      setBusy(false);
    }
  }

  async function handleReviewRequest(decision) {
    if (!reviewRequestTarget?.requestId) return;
    setBusy(true);
    setModalError("");
    try {
      await requestsApi.review(reviewRequestTarget.requestId, {
        decision,
        feedback: requestReviewFeedback.trim() || undefined,
      });
      setReviewRequestTarget(null);
      setDetailTarget(null);
      setRequestReviewFeedback("");
      notifyAndRefresh(
        decision === "APPROVED"
          ? tr("Student Request approved.", "Запрос студента одобрен.")
          : tr("Revision requested on Student Request.", "Запрос отправлен на доработку."),
      );
    } catch (err) {
      setModalError(
        err instanceof Error ? err.message : tr("Review failed.", "Ошибка проверки."),
      );
    } finally {
      setBusy(false);
    }
  }

  function openReassignModal(item) {
    setModalError("");
    setReassignTarget(item);
    setReassignRole(item.ownerRole || role);
    setReassignProfileId(item.ownerProfileId || "");
    setReassignReason("");
  }

  async function handleReassignRequest(e) {
    e.preventDefault();
    if (!reassignTarget?.requestId || !reassignProfileId) return;
    setBusy(true);
    setModalError("");
    try {
      await requestsApi.reassign(reassignTarget.requestId, {
        targetRole: reassignRole,
        curatorId: reassignRole === "CURATOR" ? reassignProfileId : undefined,
        mentorId: reassignRole === "MENTOR" ? reassignProfileId : undefined,
        reason: reassignReason.trim() || undefined,
      });
      setReassignTarget(null);
      setDetailTarget(null);
      notifyAndRefresh(tr("Student Request reassigned.", "Запрос студента переназначен."));
    } catch (err) {
      setModalError(
        err instanceof Error
          ? err.message
          : tr("Reassignment failed.", "Не удалось переназначить запрос."),
      );
    } finally {
      setBusy(false);
    }
  }

  const reassignCandidates = reassignRole === "MENTOR" ? mentors : curators;

  return (
    <section className={styles.panel}>
      <StaffTaskFilters
        role={role}
        staffMembers={staffMembers}
        ownerFilter={ownerFilter}
        onOwnerFilterChange={(val) => {
          setOwnerFilter(val);
          setPage(1);
        }}
        statusFilter={statusFilter}
        onStatusFilterChange={(val) => {
          setStatusFilter(val);
          setPage(1);
        }}
        sourceFilter={sourceFilter}
        onSourceFilterChange={(val) => {
          setSourceFilter(val);
          setPage(1);
        }}
        priorityFilter={priorityFilter}
        onPriorityFilterChange={(val) => {
          setPriorityFilter(val);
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
        searchInput={searchInput}
        onSearchChange={setSearchInput}
        showAdvanced={showAdvanced}
        onToggleAdvanced={() => setShowAdvanced((v) => !v)}
        onResetFilters={() => {
          setOwnerFilter("");
          setStatusFilter("ALL");
          setSourceFilter("ALL");
          setPriorityFilter("");
          setDeadlineFrom("");
          setDeadlineTo("");
          setSearchInput("");
          setDebouncedSearch("");
          setPage(1);
        }}
        tr={tr}
      />

      <StaffTasksTable
        role={role}
        items={items}
        meta={meta}
        loading={loading}
        error={error}
        viewerTimezone={viewerTimezone}
        locale={locale}
        lang={lang}
        busy={busy}
        onRetry={reload}
        onPageChange={setPage}
        onInspect={setDetailTarget}
        onToggleComplete={handleToggleComplete}
        onEdit={(item) => {
          setModalError("");
          setEditorState({ editingTask: item });
        }}
        onDeleteRequest={setDeleteTarget}
        onReviewRequest={(item) => {
          setModalError("");
          setRequestReviewFeedback("");
          setReviewRequestTarget(item);
        }}
        onReassignRequest={openReassignModal}
        tr={tr}
      />

      {detailTarget && (
        <StaffTaskDetailsModal
          item={detailTarget}
          viewerTimezone={viewerTimezone}
          locale={locale}
          lang={lang}
          busy={busy}
          onClose={() => setDetailTarget(null)}
          onEdit={(item) => {
            setModalError("");
            setEditorState({ editingTask: item });
          }}
          onToggleComplete={handleToggleComplete}
          onDeleteRequest={setDeleteTarget}
          onReviewRequest={(item) => {
            setModalError("");
            setRequestReviewFeedback("");
            setReviewRequestTarget(item);
          }}
          onReassignRequest={openReassignModal}
          tr={tr}
        />
      )}

      {activeEditorState && (
        <StaffTaskEditorModal
          role={role}
          editingTask={activeEditorState.editingTask}
          staffMembers={staffMembers}
          students={students}
          viewerTimezone={viewerTimezone}
          busy={busy}
          error={modalError}
          onSubmit={handleSaveTask}
          onClose={closeEditor}
          tr={tr}
        />
      )}

      {deleteTarget && (
        <ConfirmDialog
          title={tr("Delete Staff Task", "Удалить задачу")}
          message={tr(
            `Archive "${deleteTarget.title}"? Underlying meetings or student records will not be affected.`,
            `Архивировать задачу «${deleteTarget.title}»? Связанные встречи и данные студентов не будут удалены.`,
          )}
          confirmLabel={tr("Delete Task", "Удалить")}
          danger
          busy={busy}
          onConfirm={handleDeleteTask}
          onCancel={() => setDeleteTarget(null)}
        />
      )}

      {reviewRequestTarget && (
        <Modal
          title={tr("Review Student Request", "Проверить запрос студента")}
          subtitle={`${reviewRequestTarget.title}${reviewRequestTarget.studentName ? ` · ${reviewRequestTarget.studentName}` : ""}`}
          onClose={() => setReviewRequestTarget(null)}
          maxWidth={500}
        >
          <div className={styles.modalForm}>
            {modalError && (
              <div className={`${styles.banner} ${styles.bannerError}`} role="alert">
                <span>{modalError}</span>
              </div>
            )}
            {reviewRequestTarget.description && (
              <div className={styles.detailDescription}>
                {reviewRequestTarget.description}
              </div>
            )}
            <div className={styles.field}>
              <label htmlFor="admin-req-review-feedback">
                {tr("Feedback for student (optional)", "Комментарий для студента (опционально)")}
              </label>
              <textarea
                id="admin-req-review-feedback"
                rows={3}
                value={requestReviewFeedback}
                onChange={(e) => setRequestReviewFeedback(e.target.value)}
                placeholder={tr(
                  "Add approval notes or requested revisions...",
                  "Добавьте комментарий к одобрению или доработке...",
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
                disabled={busy}
                onClick={() => void handleReviewRequest("REVISION_REQUIRED")}
              >
                <RotateCcw size={14} aria-hidden="true" />
                <span>{tr("Request Revision", "На доработку")}</span>
              </button>
              <button
                type="button"
                className={styles.primaryBtn}
                disabled={busy}
                onClick={() => void handleReviewRequest("APPROVED")}
              >
                <CheckCircle2 size={14} aria-hidden="true" />
                <span>{tr("Approve Request", "Одобрить")}</span>
              </button>
            </div>
          </div>
        </Modal>
      )}

      {reassignTarget && (
        <Modal
          title={tr("Reassign Student Request", "Переназначить запрос студента")}
          subtitle={reassignTarget.title}
          onClose={() => setReassignTarget(null)}
          maxWidth={480}
        >
          <form className={styles.modalForm} onSubmit={handleReassignRequest}>
            {modalError && (
              <div className={`${styles.banner} ${styles.bannerError}`} role="alert">
                <span>{modalError}</span>
              </div>
            )}

            <div className={styles.field}>
              <label htmlFor="reassign-target-role">
                {tr("Target Role", "Роль исполнителя")} *
              </label>
              <select
                id="reassign-target-role"
                value={reassignRole}
                onChange={(e) => {
                  const next = e.target.value;
                  setReassignRole(next);
                  const list = next === "MENTOR" ? mentors : curators;
                  setReassignProfileId(list[0]?.id || "");
                }}
              >
                <option value="CURATOR">{tr("Curator", "Куратор")}</option>
                <option value="MENTOR">{tr("Mentor", "Ментор")}</option>
              </select>
            </div>

            <div className={styles.field}>
              <label htmlFor="reassign-target-staff">
                {reassignRole === "MENTOR"
                  ? tr("Assign to Mentor", "Назначить ментору")
                  : tr("Assign to Curator", "Назначить куратору")}{" "}
                *
              </label>
              <select
                id="reassign-target-staff"
                required
                value={reassignProfileId}
                onChange={(e) => setReassignProfileId(e.target.value)}
              >
                <option value="">{tr("Select staff member...", "Выберите сотрудника...")}</option>
                {reassignCandidates.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} {m.email ? `(${m.email})` : ""}
                  </option>
                ))}
              </select>
            </div>

            <div className={styles.field}>
              <label htmlFor="reassign-reason">
                {tr("Reason (optional)", "Причина (опционально)")}
              </label>
              <input
                id="reassign-reason"
                type="text"
                maxLength={500}
                value={reassignReason}
                onChange={(e) => setReassignReason(e.target.value)}
                placeholder={tr(
                  "e.g. Workload balancing",
                  "Например: перераспределение нагрузки",
                )}
              />
            </div>

            <div className={styles.modalFooter}>
              <button
                type="button"
                className={styles.secondaryBtn}
                disabled={busy}
                onClick={() => setReassignTarget(null)}
              >
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={styles.primaryBtn} disabled={busy}>
                {tr("Reassign Request", "Переназначить")}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </section>
  );
}
