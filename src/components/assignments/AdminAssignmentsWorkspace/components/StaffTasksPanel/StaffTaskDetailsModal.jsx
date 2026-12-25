"use client";

import Link from "next/link";
import {
  ArrowRightLeft,
  Calendar,
  CheckCircle2,
  ExternalLink,
  Pencil,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { Modal } from "../../../../../app/admin/components/AdminUI";
import { formatDeadlineDateTime } from "../../../../../lib/deadlineUtils";
import { toSafeExternalUrl } from "../../../../../lib/urlSafety";
import WorkspaceStatusBadge from "../../../StaffAssignmentsWorkspace/components/WorkspaceStatusBadge";
import styles from "../../AdminAssignmentsWorkspace.module.css";

/**
 * Progressive-disclosure detail modal for viewing a Curator or Mentor operational task
 * (Personal Task, Meeting Follow-up, or assigned Student Request).
 */
export default function StaffTaskDetailsModal({
  item,
  viewerTimezone,
  locale,
  lang,
  busy = false,
  onClose,
  onEdit,
  onToggleComplete,
  onDeleteRequest,
  onReviewRequest,
  onReassignRequest,
  tr,
}) {
  if (!item) return null;

  const isStudentRequest = item.sourceType === "STUDENT_REQUEST";
  const isMeetingFollowUp = item.sourceType === "MEETING_FOLLOW_UP";
  const sourceLabel = isStudentRequest
    ? tr("Student Request", "Запрос студента")
    : isMeetingFollowUp
      ? tr("Meeting Follow-up", "После встречи")
      : tr("Personal Task", "Личная задача");

  const ownerRoleLabel =
    item.ownerRole === "MENTOR"
      ? tr("Mentor", "Ментор")
      : tr("Curator", "Куратор");

  const categoryName =
    lang === "ru"
      ? item.requestCategoryNameRu || item.requestCategoryName
      : item.requestCategoryName;

  const deadlineText = item.deadlineAt
    ? formatDeadlineDateTime(item.deadlineAt, {
        locale,
        timeZone: viewerTimezone,
      })
    : tr("No deadline", "Без срока");

  const statusRaw = item.isOverdue && !item.isCompleted ? "OVERDUE" : item.status;
  const statusLabel = item.isCompleted
    ? tr("Completed", "Выполнено")
    : item.isOverdue
      ? tr("Overdue", "Просрочено")
      : item.status === "IN_PROGRESS"
        ? tr("In Progress", "В работе")
        : tr("Pending", "Ожидает");

  return (
    <Modal
      title={item.title}
      subtitle={`${sourceLabel} · ${ownerRoleLabel}: ${item.ownerName}`}
      onClose={onClose}
      maxWidth={560}
    >
      <div className={styles.modalForm}>
        <div className={styles.detailMetaStrip}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <WorkspaceStatusBadge rawStatus={statusRaw} label={statusLabel} />
            {categoryName && <span className={styles.metaTag}>{categoryName}</span>}
          </div>
          <span
            className={`${styles.deadlineText} ${
              item.isOverdue ? styles.deadlineOverdue : ""
            }`}
          >
            {deadlineText}
          </span>
        </div>

        <div className={styles.itemMeta} style={{ fontSize: "0.84rem" }}>
          <span>
            <strong>{ownerRoleLabel}:</strong> {item.ownerName}
            {item.ownerEmail ? ` (${item.ownerEmail})` : ""}
          </span>
          {item.studentName && (
            <span>
              · <strong>{tr("Student", "Студент")}:</strong>{" "}
              <Link
                href={`/admin/students/${item.studentId}`}
                className={styles.personLink}
              >
                {item.studentName}
              </Link>
            </span>
          )}
          {item.meetingId && (
            <span>
              · <strong>{tr("Meeting", "Встреча")}:</strong>{" "}
              <Link
                href={`/admin/meetings?meetingId=${item.meetingId}`}
                className={styles.personLink}
              >
                <Calendar size={12} style={{ verticalAlign: "middle", marginRight: 3 }} />
                {item.meetingTitle || tr("View Meeting", "Открыть встречу")}
              </Link>
            </span>
          )}
        </div>

        {item.description && (
          <div className={styles.detailDescription}>{item.description}</div>
        )}

        {item.notes && item.notes !== item.description && (
          <div className={styles.detailDescription}>
            <div style={{ fontSize: "0.76rem", fontWeight: 600, color: "var(--wise-muted)", marginBottom: 4 }}>
              {isStudentRequest
                ? tr("Review Feedback", "Комментарий проверки")
                : tr("Notes", "Заметки")}
            </div>
            {item.notes}
          </div>
        )}

        {isStudentRequest && item.requestLinks?.length > 0 && (
          <div className={styles.field}>
            <label>{tr("Submitted Links", "Прикреплённые ссылки")}</label>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {item.requestLinks.map((lnk, idx) => {
                const safeHref = toSafeExternalUrl(lnk?.url);
                if (!safeHref) return null;
                return (
                  <a
                    key={`${safeHref}-${idx}`}
                    href={safeHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={styles.personLink}
                    style={{ display: "inline-flex", alignItems: "center", gap: 5 }}
                  >
                    <ExternalLink size={13} aria-hidden="true" />
                    <span>{lnk.title || safeHref}</span>
                  </a>
                );
              })}
            </div>
          </div>
        )}

        <div className={styles.modalFooter}>
          {item.canEdit && (
            <>
              <button
                type="button"
                className={`${styles.secondaryBtn} ${styles.dangerBtn}`}
                disabled={busy}
                onClick={() => onDeleteRequest(item)}
              >
                <Trash2 size={14} aria-hidden="true" />
                <span>{tr("Delete", "Удалить")}</span>
              </button>
              <button
                type="button"
                className={styles.secondaryBtn}
                disabled={busy}
                onClick={() => onEdit(item)}
              >
                <Pencil size={14} aria-hidden="true" />
                <span>{tr("Edit", "Редактировать")}</span>
              </button>
              <button
                type="button"
                className={styles.primaryBtn}
                disabled={busy}
                onClick={() => onToggleComplete(item)}
              >
                {item.isCompleted ? (
                  <>
                    <RotateCcw size={14} aria-hidden="true" />
                    <span>{tr("Reopen Task", "Вернуть в работу")}</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 size={14} aria-hidden="true" />
                    <span>{tr("Mark as Complete", "Отметить выполненной")}</span>
                  </>
                )}
              </button>
            </>
          )}

          {isStudentRequest && (
            <>
              <button
                type="button"
                className={styles.secondaryBtn}
                disabled={busy}
                onClick={() => onReassignRequest(item)}
              >
                <ArrowRightLeft size={14} aria-hidden="true" />
                <span>{tr("Reassign", "Переназначить")}</span>
              </button>
              {item.requestHref && (
                <Link href={item.requestHref} className={styles.secondaryBtn}>
                  <ExternalLink size={14} aria-hidden="true" />
                  <span>{tr("Open Request", "Открыть запрос")}</span>
                </Link>
              )}
              {item.canReviewRequest && (
                <button
                  type="button"
                  className={styles.primaryBtn}
                  disabled={busy}
                  onClick={() => onReviewRequest(item)}
                >
                  <CheckCircle2 size={14} aria-hidden="true" />
                  <span>{tr("Review Request", "Проверить запрос")}</span>
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}
