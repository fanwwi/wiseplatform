"use client";

import Link from "next/link";
import {
  Calendar,
  CheckCircle2,
  ExternalLink,
  Pencil,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { Modal } from "../../../../app/admin/components/AdminUI";
import { formatDeadlineDateTime } from "../../../../lib/deadlineUtils";
import { toSafeExternalUrl } from "../../../../lib/urlSafety";
import styles from "../StaffAssignmentsWorkspace.module.css";
import WorkspaceStatusBadge from "./WorkspaceStatusBadge";

/**
 * Clean progressive-disclosure detail modal for viewing a Personal Task,
 * Meeting Follow-up Task, or assigned Student Request.
 */
export default function TaskDetailModal({
  item,
  basePath,
  viewerTimezone,
  locale,
  lang,
  busy = false,
  onClose,
  onEdit,
  onToggleComplete,
  onDeleteRequest,
  onReviewStudentRequest,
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

  const categoryName =
    lang === "ru"
      ? item.requestCategoryNameRu || item.requestCategoryName
      : item.requestCategoryName;

  const formattedDeadline = item.deadlineAt
    ? formatDeadlineDateTime(item.deadlineAt, {
        locale,
        timeZone: viewerTimezone,
      })
    : tr("No deadline", "Без срока");

  return (
    <Modal
      title={item.title}
      subtitle={sourceLabel}
      onClose={onClose}
      maxWidth={540}
    >
      <div className={styles.modalForm}>
        <div className={styles.detailMetaStrip}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <WorkspaceStatusBadge
              rawStatus={item.isCompleted ? "COMPLETED" : item.isOverdue ? "OVERDUE" : item.status}
              label={
                item.isCompleted
                  ? tr("Completed", "Выполнено")
                  : item.isOverdue
                    ? tr("Overdue", "Просрочено")
                    : item.status === "IN_PROGRESS"
                      ? tr("In Progress", "В работе")
                      : tr("Pending", "Ожидает")
              }
            />
            {categoryName && <span className={styles.categoryTag}>{categoryName}</span>}
          </div>
          <span className={item.isOverdue ? styles.deadlineOverdue : styles.deadlineText}>
            {formattedDeadline}
          </span>
        </div>

        {(item.studentName || item.meetingTitle) && (
          <div className={styles.taskSourceLine}>
            {item.studentId && item.studentName && (
              <span>
                {tr("Student", "Студент")}:{" "}
                <Link
                  href={`${basePath}/students/${item.studentId}`}
                  className={styles.inlineLink}
                  onClick={onClose}
                >
                  {item.studentName}
                </Link>
              </span>
            )}
            {item.studentName && item.meetingTitle && <span aria-hidden="true">·</span>}
            {isMeetingFollowUp && item.meetingTitle && (
              <span>
                <Calendar size={12} style={{ verticalAlign: "-1px", marginRight: 4 }} />
                <Link
                  href={`${basePath}/meetings`}
                  className={styles.inlineLink}
                  onClick={onClose}
                >
                  {item.meetingTitle}
                </Link>
              </span>
            )}
          </div>
        )}

        {item.description ? (
          <div className={styles.detailBlock}>{item.description}</div>
        ) : (
          <p className={styles.fieldHint}>
            {tr("No description provided.", "Описание не указано.")}
          </p>
        )}

        {item.notes && item.notes !== item.description && (
          <div className={styles.detailBlock}>
            <strong>
              {isStudentRequest
                ? tr("Review feedback:", "Комментарий:")
                : tr("Notes:", "Заметки:")}
            </strong>
            {"\n"}
            {item.notes}
          </div>
        )}

        {isStudentRequest && Array.isArray(item.requestLinks) && item.requestLinks.length > 0 && (
          <div className={styles.field}>
            <label>{tr("Attached Links", "Прикреплённые ссылки")}</label>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {item.requestLinks.map((link, idx) => {
                const safe = toSafeExternalUrl(link?.url);
                if (!safe) return null;
                return (
                  <a
                    key={idx}
                    href={safe}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={styles.inlineLink}
                    style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: "0.84rem" }}
                  >
                    <ExternalLink size={13} />
                    <span>{link.title || link.url}</span>
                  </a>
                );
              })}
            </div>
          </div>
        )}

        <div className={styles.modalFooter}>
          {isStudentRequest ? (
            <>
              {item.requestHref && (
                <Link
                  href={item.requestHref}
                  className={styles.secondaryBtn}
                  onClick={onClose}
                >
                  <ExternalLink size={14} />
                  <span>{tr("Open Student Request", "Открыть запрос")}</span>
                </Link>
              )}
              {item.canReviewRequest && (
                <button
                  type="button"
                  className={styles.primaryBtn}
                  onClick={() => {
                    onClose();
                    onReviewStudentRequest(item);
                  }}
                >
                  {tr("Review Request", "Рассмотреть запрос")}
                </button>
              )}
            </>
          ) : (
            <>
              {item.canDelete && (
                <button
                  type="button"
                  className={styles.secondaryBtn}
                  style={{ color: "var(--wise-danger-text)", marginRight: "auto" }}
                  disabled={busy}
                  onClick={() => {
                    onClose();
                    onDeleteRequest(item);
                  }}
                >
                  <Trash2 size={14} />
                  <span>{tr("Delete Task", "Удалить задачу")}</span>
                </button>
              )}
              {item.canEdit && (
                <button
                  type="button"
                  className={styles.secondaryBtn}
                  disabled={busy}
                  onClick={() => {
                    onClose();
                    onEdit(item);
                  }}
                >
                  <Pencil size={14} />
                  <span>{tr("Edit Task", "Редактировать задачу")}</span>
                </button>
              )}
              {item.canToggleStatus && (
                <button
                  type="button"
                  className={styles.primaryBtn}
                  disabled={busy}
                  onClick={() => {
                    onToggleComplete(item);
                    onClose();
                  }}
                >
                  {item.isCompleted ? <RotateCcw size={14} /> : <CheckCircle2 size={14} />}
                  <span>
                    {item.isCompleted
                      ? tr("Reopen Task", "Вернуть в работу")
                      : tr("Mark as Complete", "Отметить выполненной")}
                  </span>
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}
