"use client";

import { useState } from "react";
import { Modal } from "../../../../../app/admin/components/AdminUI";
import {
  dateTimeLocalToIso,
  isoToDateTimeLocal,
} from "../../../../../lib/deadlineUtils";
import styles from "../../AdminAssignmentsWorkspace.module.css";

/**
 * Dedicated Staff Operational Task editor for Admin (CURATOR or MENTOR).
 * Explicitly identifies the intended staff owner and role — never confused with student homework.
 */
export default function StaffTaskEditorModal({
  role,
  editingTask = null,
  staffMembers = [],
  students = [],
  viewerTimezone,
  busy = false,
  error = "",
  onSubmit,
  onClose,
  tr,
}) {
  const isMentor = role === "MENTOR";
  const isEdit = Boolean(editingTask);

  const [ownerUserId, setOwnerUserId] = useState(
    editingTask?.ownerUserId || staffMembers[0]?.userId || "",
  );
  const [title, setTitle] = useState(editingTask?.title || "");
  const [description, setDescription] = useState(editingTask?.description || "");
  const [dueAtLocal, setDueAtLocal] = useState(
    editingTask?.deadlineAt
      ? isoToDateTimeLocal(editingTask.deadlineAt, viewerTimezone)
      : "",
  );
  const [priority, setPriority] = useState(editingTask?.priority || "MEDIUM");
  const [status, setStatus] = useState(editingTask?.status || "PENDING");
  const [studentId, setStudentId] = useState(editingTask?.studentId || "");

  const modalTitle = isEdit
    ? tr("Edit Staff Task", "Редактировать задачу сотрудника")
    : isMentor
      ? tr("Add Mentor Task", "Добавить задачу ментору")
      : tr("Add Curator Task", "Добавить задачу куратору");

  const modalSubtitle = isMentor
    ? tr(
        "Operational task for a mentor — never shown as student homework.",
        "Рабочая задача ментора — не отображается как домашнее задание студента.",
      )
    : tr(
        "Operational task for a curator — never shown as student homework.",
        "Рабочая задача куратора — не отображается как домашнее задание студента.",
      );

  function handleFormSubmit(e) {
    e.preventDefault();
    if (!title.trim()) return;
    if (!isEdit && !ownerUserId) return;
    onSubmit({
      ownerUserId,
      ownerRole: role,
      title: title.trim(),
      description: description.trim() ? description : null,
      dueAt: dueAtLocal ? dateTimeLocalToIso(dueAtLocal, viewerTimezone) : null,
      priority,
      status,
      studentId: studentId || null,
    });
  }

  return (
    <Modal
      title={modalTitle}
      subtitle={modalSubtitle}
      onClose={onClose}
      maxWidth={540}
    >
      <form className={styles.modalForm} onSubmit={handleFormSubmit}>
        {error && (
          <div className={`${styles.banner} ${styles.bannerError}`} role="alert">
            <span>{error}</span>
          </div>
        )}

        {!isEdit && (
          <div className={styles.field}>
            <label htmlFor="admin-staff-task-owner">
              {isMentor ? tr("Mentor", "Ментор") : tr("Curator", "Куратор")} *
            </label>
            <select
              id="admin-staff-task-owner"
              required
              value={ownerUserId}
              onChange={(e) => setOwnerUserId(e.target.value)}
            >
              <option value="">
                {isMentor
                  ? tr("Select mentor...", "Выберите ментора...")
                  : tr("Select curator...", "Выберите куратора...")}
              </option>
              {staffMembers
                .filter((m) => Boolean(m.userId))
                .map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.name} {m.email ? `(${m.email})` : ""}
                  </option>
                ))}
            </select>
          </div>
        )}

        <div className={styles.field}>
          <label htmlFor="admin-staff-task-title">
            {tr("Title", "Название")} *
          </label>
          <input
            id="admin-staff-task-title"
            type="text"
            required
            maxLength={200}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={tr(
              "e.g. Review university shortlist and prepare feedback",
              "Например: Проверить список университетов и подготовить обратную связь",
            )}
          />
        </div>

        <div className={styles.field}>
          <label htmlFor="admin-staff-task-desc">
            {tr("Description", "Описание")}
          </label>
          <textarea
            id="admin-staff-task-desc"
            rows={4}
            maxLength={5000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={tr(
              "Optional details or checklist notes...",
              "Дополнительные детали или заметки...",
            )}
          />
        </div>

        <div className={styles.fieldRow}>
          <div className={styles.field}>
            <label htmlFor="admin-staff-task-due">
              {tr("Deadline", "Дедлайн")} ({viewerTimezone})
            </label>
            <input
              id="admin-staff-task-due"
              type="datetime-local"
              value={dueAtLocal}
              onChange={(e) => setDueAtLocal(e.target.value)}
            />
          </div>

          <div className={styles.field}>
            <label htmlFor="admin-staff-task-priority">
              {tr("Priority", "Приоритет")}
            </label>
            <select
              id="admin-staff-task-priority"
              value={priority}
              onChange={(e) => setPriority(e.target.value)}
            >
              <option value="HIGH">{tr("High Priority", "Высокий")}</option>
              <option value="MEDIUM">{tr("Medium Priority", "Средний")}</option>
              <option value="LOW">{tr("Low Priority", "Низкий")}</option>
            </select>
          </div>
        </div>

        <div className={styles.fieldRow}>
          <div className={styles.field}>
            <label htmlFor="admin-staff-task-status">
              {tr("Status", "Статус")}
            </label>
            <select
              id="admin-staff-task-status"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              <option value="PENDING">{tr("Pending", "Ожидает")}</option>
              <option value="IN_PROGRESS">{tr("In Progress", "В работе")}</option>
              <option value="COMPLETED">{tr("Completed", "Выполнено")}</option>
            </select>
          </div>

          <div className={styles.field}>
            <label htmlFor="admin-staff-task-student">
              {tr("Related Student (optional)", "Связанный студент (опционально)")}
            </label>
            <select
              id="admin-staff-task-student"
              value={studentId}
              onChange={(e) => setStudentId(e.target.value)}
            >
              <option value="">{tr("None", "Не выбран")}</option>
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className={styles.modalFooter}>
          <button
            type="button"
            className={styles.secondaryBtn}
            disabled={busy}
            onClick={onClose}
          >
            {tr("Cancel", "Отмена")}
          </button>
          <button type="submit" className={styles.primaryBtn} disabled={busy}>
            {isEdit
              ? tr("Save Changes", "Сохранить")
              : tr("Create Task", "Создать задачу")}
          </button>
        </div>
      </form>
    </Modal>
  );
}
