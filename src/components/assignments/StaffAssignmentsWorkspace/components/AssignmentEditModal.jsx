"use client";

import { Modal } from "../../../../app/admin/components/AdminUI";
import {
  ASSIGNMENT_STATUS_OPTIONS,
  PRIORITY_OPTIONS,
} from "../../../../lib/apiMappers";
import styles from "../StaffAssignmentsWorkspace.module.css";

/**
 * Clean editor modal for updating an owned Student Assignment:
 * preserves multiline descriptions, personal instructions, deadline editing with reschedule reason,
 * priority, status, and resubmission toggle.
 */
export default function AssignmentEditModal({
  target,
  editForm,
  setEditForm,
  viewerTimezone,
  busy = false,
  error = "",
  onSubmit,
  onClose,
  tr,
  translateStatus,
}) {
  if (!target) return null;

  return (
    <Modal
      title={tr("Edit Assignment", "Редактировать задание")}
      subtitle={target.studentName || ""}
      onClose={onClose}
      maxWidth={560}
    >
      <form className={styles.modalForm} onSubmit={onSubmit}>
        {error && (
          <div className={`${styles.banner} ${styles.bannerError}`} role="alert">
            <span>{error}</span>
          </div>
        )}

        <div className={styles.field}>
          <label htmlFor="edit-assignment-title">
            {tr("Title", "Название")} *
          </label>
          <input
            id="edit-assignment-title"
            type="text"
            required
            maxLength={200}
            value={editForm.title}
            onChange={(e) => setEditForm({ ...editForm, title: e.target.value })}
          />
        </div>

        <div className={styles.field}>
          <label htmlFor="edit-assignment-description">
            {tr("Description", "Описание")}
          </label>
          <textarea
            id="edit-assignment-description"
            rows={4}
            maxLength={5000}
            value={editForm.description}
            onChange={(e) =>
              setEditForm({ ...editForm, description: e.target.value })
            }
            placeholder={tr(
              "Detailed assignment instructions and expectations...",
              "Подробное описание задания и требования...",
            )}
            style={{ whiteSpace: "pre-wrap" }}
          />
        </div>

        <div className={styles.field}>
          <label htmlFor="edit-assignment-personal-note">
            {tr("Personal Instruction (optional)", "Персональная инструкция (опционально)")}
          </label>
          <textarea
            id="edit-assignment-personal-note"
            rows={2}
            maxLength={3000}
            value={editForm.personalInstruction}
            onChange={(e) =>
              setEditForm({
                ...editForm,
                personalInstruction: e.target.value,
              })
            }
          />
        </div>

        <div className={styles.fieldRow2}>
          <div className={styles.field}>
            <label htmlFor="edit-assignment-deadline">
              {tr("Deadline", "Дедлайн")}
            </label>
            <input
              id="edit-assignment-deadline"
              type="datetime-local"
              value={editForm.currentDeadlineAt}
              onChange={(e) =>
                setEditForm({
                  ...editForm,
                  currentDeadlineAt: e.target.value,
                })
              }
            />
            <span className={styles.fieldHint}>{viewerTimezone}</span>
          </div>

          <div className={styles.field}>
            <label htmlFor="edit-assignment-priority">
              {tr("Priority", "Приоритет")}
            </label>
            <select
              id="edit-assignment-priority"
              value={editForm.priority}
              onChange={(e) =>
                setEditForm({ ...editForm, priority: e.target.value })
              }
            >
              {PRIORITY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {translateStatus(opt.label)}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className={styles.fieldRow2}>
          <div className={styles.field}>
            <label htmlFor="edit-assignment-status">
              {tr("Status", "Статус")}
            </label>
            <select
              id="edit-assignment-status"
              value={editForm.status}
              onChange={(e) =>
                setEditForm({ ...editForm, status: e.target.value })
              }
            >
              {ASSIGNMENT_STATUS_OPTIONS.filter(
                (o) => o.value !== "APPROVED" && o.value !== "NOT_ACCEPTED",
              ).map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {translateStatus(opt.label)}
                </option>
              ))}
            </select>
          </div>

          <div className={styles.field}>
            <label htmlFor="edit-assignment-reschedule-reason">
              {tr("Deadline Change Reason (optional)", "Причина переноса (опционально)")}
            </label>
            <input
              id="edit-assignment-reschedule-reason"
              type="text"
              maxLength={500}
              value={editForm.rescheduleReason}
              onChange={(e) =>
                setEditForm({
                  ...editForm,
                  rescheduleReason: e.target.value,
                })
              }
              placeholder={tr("If changing deadline...", "Если меняете дедлайн...")}
            />
          </div>
        </div>

        <label
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 8,
            fontSize: "0.84rem",
            color: "var(--wise-text-secondary)",
            cursor: "pointer",
          }}
        >
          <input
            type="checkbox"
            checked={editForm.allowResubmission}
            onChange={(e) =>
              setEditForm({
                ...editForm,
                allowResubmission: e.target.checked,
              })
            }
          />
          <span>{tr("Allow student resubmissions", "Разрешить повторную сдачу")}</span>
        </label>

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
            disabled={busy || !editForm.title.trim()}
          >
            {tr("Save Changes", "Сохранить изменения")}
          </button>
        </div>
      </form>
    </Modal>
  );
}
