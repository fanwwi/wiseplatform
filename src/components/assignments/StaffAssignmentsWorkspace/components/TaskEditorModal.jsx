"use client";

import { useState } from "react";
import { Modal } from "../../../../app/admin/components/AdminUI";
import {
  dateTimeLocalToIso,
  isoToDateTimeLocal,
} from "../../../../lib/deadlineUtils";
import styles from "../StaffAssignmentsWorkspace.module.css";

/**
 * Focused, compact editor modal for creating or editing a Personal Task or Meeting Follow-up Task.
 * Related student options are strictly scoped to the authenticated staff member's accessible students.
 */
export default function TaskEditorModal({
  editingTask = null,
  students = [],
  viewerTimezone,
  busy = false,
  error = "",
  onSave,
  onClose,
  tr,
}) {
  const [title, setTitle] = useState(editingTask?.title || "");
  const [description, setDescription] = useState(editingTask?.description || "");
  const [dueAtLocal, setDueAtLocal] = useState(() =>
    isoToDateTimeLocal(editingTask?.deadlineAt, viewerTimezone),
  );
  const [priority, setPriority] = useState(editingTask?.priority || "MEDIUM");
  const [status, setStatus] = useState(editingTask?.status || "PENDING");
  const [studentId, setStudentId] = useState(editingTask?.studentId || "");

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!title.trim() || busy) return;
    const dueAt = dueAtLocal
      ? dateTimeLocalToIso(dueAtLocal, viewerTimezone)
      : null;

    onSave({
      id: editingTask?.taskId || null,
      title: title.trim(),
      description,
      dueAt,
      priority,
      status,
      studentId: studentId || null,
    });
  };

  return (
    <Modal
      title={
        editingTask
          ? tr("Edit Task", "Редактировать задачу")
          : tr("Add Task", "Добавить задачу")
      }
      subtitle={tr(
        "Private to your personal workspace — never added to student homework.",
        "Видно только вам — не добавляется в домашние задания студентов.",
      )}
      onClose={onClose}
      maxWidth={520}
    >
      <form className={styles.modalForm} onSubmit={handleSubmit}>
        {error && (
          <div className={`${styles.banner} ${styles.bannerError}`} role="alert">
            <span>{error}</span>
          </div>
        )}

        <div className={styles.field}>
          <label htmlFor="personal-task-title">
            {tr("Title", "Название")} *
          </label>
          <input
            id="personal-task-title"
            type="text"
            required
            maxLength={200}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={tr(
              "e.g. Review university list or prepare feedback",
              "Например: Проверить список вузов или подготовить обратную связь",
            )}
            autoFocus
          />
        </div>

        <div className={styles.field}>
          <label htmlFor="personal-task-description">
            {tr("Description", "Описание")}
          </label>
          <textarea
            id="personal-task-description"
            rows={4}
            maxLength={5000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={tr(
              "Add details, links, or checklist notes...",
              "Добавьте подробности, заметки или шаги...",
            )}
          />
        </div>

        <div className={styles.fieldRow2}>
          <div className={styles.field}>
            <label htmlFor="personal-task-deadline">
              {tr("Deadline", "Дедлайн")}
            </label>
            <input
              id="personal-task-deadline"
              type="datetime-local"
              value={dueAtLocal}
              onChange={(e) => setDueAtLocal(e.target.value)}
            />
            <span className={styles.fieldHint}>{viewerTimezone}</span>
          </div>

          <div className={styles.field}>
            <label htmlFor="personal-task-priority">
              {tr("Priority", "Приоритет")}
            </label>
            <select
              id="personal-task-priority"
              value={priority}
              onChange={(e) => setPriority(e.target.value)}
            >
              <option value="LOW">{tr("Low Priority", "Низкий приоритет")}</option>
              <option value="MEDIUM">{tr("Medium Priority", "Средний приоритет")}</option>
              <option value="HIGH">{tr("High Priority", "Высокий приоритет")}</option>
            </select>
          </div>
        </div>

        <div className={styles.fieldRow2}>
          <div className={styles.field}>
            <label htmlFor="personal-task-status">
              {tr("Status", "Статус")}
            </label>
            <select
              id="personal-task-status"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              <option value="PENDING">{tr("Pending", "Ожидает")}</option>
              <option value="IN_PROGRESS">{tr("In Progress", "В работе")}</option>
              <option value="COMPLETED">{tr("Completed", "Выполнено")}</option>
            </select>
          </div>

          <div className={styles.field}>
            <label htmlFor="personal-task-student">
              {tr("Related Student (optional)", "Студент (необязательно)")}
            </label>
            <select
              id="personal-task-student"
              value={studentId}
              onChange={(e) => setStudentId(e.target.value)}
            >
              <option value="">
                {tr("No related student", "Без привязки к студенту")}
              </option>
              {students.map((stu) => (
                <option key={stu.id} value={stu.id}>
                  {stu.name || stu.fullName}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className={styles.modalFooter}>
          <button
            type="button"
            className={styles.secondaryBtn}
            onClick={onClose}
            disabled={busy}
          >
            {tr("Cancel", "Отмена")}
          </button>
          <button
            type="submit"
            className={styles.primaryBtn}
            disabled={busy || !title.trim()}
          >
            {editingTask
              ? tr("Save Changes", "Сохранить")
              : tr("Add Task", "Добавить задачу")}
          </button>
        </div>
      </form>
    </Modal>
  );
}
