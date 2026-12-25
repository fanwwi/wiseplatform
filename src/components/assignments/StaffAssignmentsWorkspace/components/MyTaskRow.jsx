"use client";

import Link from "next/link";
import {
  Calendar,
  Check,
  CheckCircle2,
  ExternalLink,
  Eye,
  Inbox,
  MessageSquare,
  Pencil,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { formatDeadlineDateTime } from "../../../../lib/deadlineUtils";
import styles from "../StaffAssignmentsWorkspace.module.css";
import ContextualMenu from "./ContextualMenu";
import WorkspaceStatusBadge from "./WorkspaceStatusBadge";

function getPriorityInfo(priority, tr) {
  const key = String(priority || "MEDIUM").toUpperCase();
  if (key === "HIGH") {
    return {
      label: tr("High Priority", "Высокий приоритет"),
      className: styles.priorityHigh,
    };
  }
  if (key === "LOW") {
    return {
      label: tr("Low Priority", "Низкий приоритет"),
      className: styles.priorityLow,
    };
  }
  return {
    label: tr("Medium Priority", "Средний приоритет"),
    className: styles.priorityMedium,
  };
}

export default function MyTaskRow({
  item,
  basePath,
  viewerTimezone,
  locale,
  lang,
  busy,
  onToggleComplete,
  onInspect,
  onEdit,
  onDeleteRequest,
  onReviewStudentRequest,
  tr,
}) {
  const isStudentRequest = item.sourceType === "STUDENT_REQUEST";
  const isMeetingFollowUp = item.sourceType === "MEETING_FOLLOW_UP";
  const priorityInfo = getPriorityInfo(item.priority, tr);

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
    : null;

  const menuItems = isStudentRequest
    ? [
        {
          key: "view",
          label: tr("View Details", "Подробнее"),
          icon: Eye,
          onClick: () => onInspect(item),
        },
        item.canReviewRequest
          ? {
              key: "review",
              label: tr("Review Request", "Рассмотреть запрос"),
              icon: MessageSquare,
              onClick: () => onReviewStudentRequest(item),
            }
          : null,
        item.requestHref
          ? {
              key: "open-request",
              label: tr("Open Student Request", "Открыть запрос"),
              icon: ExternalLink,
              href: item.requestHref,
            }
          : null,
      ]
    : [
        {
          key: "view",
          label: tr("View Details", "Подробнее"),
          icon: Eye,
          onClick: () => onInspect(item),
        },
        item.canEdit
          ? {
              key: "edit",
              label: tr("Edit Task", "Редактировать задачу"),
              icon: Pencil,
              onClick: () => onEdit(item),
            }
          : null,
        item.canToggleStatus
          ? {
              key: "toggle",
              label: item.isCompleted
                ? tr("Reopen Task", "Вернуть в работу")
                : tr("Mark as Complete", "Отметить выполненной"),
              icon: item.isCompleted ? RotateCcw : CheckCircle2,
              onClick: () => onToggleComplete(item),
            }
          : null,
        isMeetingFollowUp && item.meetingId
          ? {
              key: "open-meeting",
              label: tr("Open Related Meeting", "Открыть встречу"),
              icon: Calendar,
              href: `${basePath}/meetings`,
            }
          : null,
        item.canDelete ? { divider: true } : null,
        item.canDelete
          ? {
              key: "delete",
              label: tr("Delete Task", "Удалить задачу"),
              icon: Trash2,
              danger: true,
              onClick: () => onDeleteRequest(item),
            }
          : null,
      ];

  return (
    <article
      className={`${styles.taskRow} ${
        item.isCompleted ? styles.taskRowCompleted : ""
      }`}
    >
      <div className={styles.taskLeft}>
        {item.canToggleStatus ? (
          <button
            type="button"
            className={`${styles.taskCheckBtn} ${
              item.isCompleted ? styles.taskCheckBtnDone : ""
            }`}
            disabled={busy}
            aria-label={
              item.isCompleted
                ? tr(`Reopen "${item.title}"`, `Вернуть задачу «${item.title}»`)
                : tr(
                    `Mark "${item.title}" complete`,
                    `Отметить «${item.title}» выполненной`,
                  )
            }
            aria-pressed={item.isCompleted}
            onClick={() => onToggleComplete(item)}
          >
            {item.isCompleted && <Check size={12} strokeWidth={2.75} aria-hidden="true" />}
          </button>
        ) : (
          <span
            className={`${styles.taskRequestIndicator} ${
              item.isCompleted ? styles.taskRequestIndicatorDone : ""
            }`}
            title={sourceLabel}
            aria-hidden="true"
          >
            {item.isCompleted ? <Check size={12} /> : <Inbox size={12} />}
          </span>
        )}

        <div className={styles.taskBody}>
          <button
            type="button"
            className={`${styles.taskTitleBtn} ${
              item.isCompleted ? styles.taskTitleDone : ""
            }`}
            onClick={() =>
              isStudentRequest && item.canReviewRequest
                ? onReviewStudentRequest(item)
                : onInspect(item)
            }
          >
            {item.title}
          </button>

          <div className={styles.taskSourceLine}>
            <span className={styles.sourceLabel}>{sourceLabel}</span>
            {categoryName && (
              <>
                <span aria-hidden="true">·</span>
                <span>{categoryName}</span>
              </>
            )}
            {item.studentId && item.studentName && (
              <>
                <span aria-hidden="true">·</span>
                <Link
                  href={`${basePath}/students/${item.studentId}`}
                  className={styles.inlineLink}
                >
                  {item.studentName}
                </Link>
              </>
            )}
            {isMeetingFollowUp && item.meetingTitle && (
              <>
                <span aria-hidden="true">·</span>
                <Link href={`${basePath}/meetings`} className={styles.inlineLink}>
                  {item.meetingTitle}
                </Link>
              </>
            )}
          </div>

          <div className={styles.taskMetaLine}>
            <span className={priorityInfo.className}>{priorityInfo.label}</span>
            {formattedDeadline && (
              <>
                <span aria-hidden="true">·</span>
                <span
                  className={
                    item.isOverdue
                      ? styles.deadlineOverdue
                      : item.isUpcoming
                        ? styles.deadlineSoon
                        : undefined
                  }
                >
                  {item.isOverdue
                    ? `${tr("Overdue", "Просрочено")} (${formattedDeadline})`
                    : `${tr("Due", "Срок")} ${formattedDeadline}`}
                </span>
              </>
            )}
            {item.isCompleted && (
              <>
                <span aria-hidden="true">·</span>
                <span>{tr("Completed", "Выполнено")}</span>
              </>
            )}
          </div>
        </div>
      </div>

      <div className={styles.taskRight}>
        {isStudentRequest && (
          <WorkspaceStatusBadge
            rawStatus={item.isCompleted ? "COMPLETED" : item.isOverdue ? "OVERDUE" : "SUBMITTED"}
            label={
              item.isCompleted
                ? tr("Approved", "Одобрено")
                : item.rawStatus === "REVISION_REQUIRED"
                  ? tr("Revision Sent", "На доработке")
                  : item.rawStatus === "RESUBMITTED"
                    ? tr("Resubmitted", "Повторно")
                    : tr("Pending Review", "На проверке")
            }
          />
        )}

        <ContextualMenu
          items={menuItems}
          ariaLabel={tr("Task actions", "Действия с задачей")}
        />
      </div>
    </article>
  );
}
