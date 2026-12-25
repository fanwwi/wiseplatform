"use client";

import Link from "next/link";
import {
  ArrowRightLeft,
  Calendar,
  Check,
  CheckCircle2,
  ExternalLink,
  Eye,
  Pencil,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { formatDeadlineDateTime } from "../../../../../lib/deadlineUtils";
import ContextualMenu from "../../../StaffAssignmentsWorkspace/components/ContextualMenu";
import WorkspaceStatusBadge from "../../../StaffAssignmentsWorkspace/components/WorkspaceStatusBadge";
import styles from "../../AdminAssignmentsWorkspace.module.css";

function getInitials(name = "") {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || "")
      .join("") || "ST"
  );
}

/**
 * Renders one staff operational task row (desktop table + compact mobile card).
 */
export default function StaffTaskRow({
  item,
  viewerTimezone,
  locale,
  lang,
  busy = false,
  onInspect,
  onToggleComplete,
  onEdit,
  onDeleteRequest,
  onReviewRequest,
  onReassignRequest,
  tr,
  variant = "desktop",
}) {
  const isStudentRequest = item.sourceType === "STUDENT_REQUEST";
  const isMeetingFollowUp = item.sourceType === "MEETING_FOLLOW_UP";

  const sourceLabel = isStudentRequest
    ? tr("Student Request", "Запрос студента")
    : isMeetingFollowUp
      ? tr("Meeting Follow-up", "После встречи")
      : tr("Personal Task", "Личная задача");

  const priorityClass =
    item.priority === "HIGH"
      ? styles.priorityHigh
      : item.priority === "LOW"
        ? styles.priorityLow
        : styles.priorityMedium;

  const priorityLabel =
    item.priority === "HIGH"
      ? tr("High", "Высокий")
      : item.priority === "LOW"
        ? tr("Low", "Низкий")
        : tr("Medium", "Средний");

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

  const categoryName =
    lang === "ru"
      ? item.requestCategoryNameRu || item.requestCategoryName
      : item.requestCategoryName;

  const menuItems = [
    {
      label: tr("View Details", "Подробнее"),
      icon: Eye,
      onClick: () => onInspect(item),
    },
    ...(item.canEdit
      ? [
          {
            label: tr("Edit Task", "Редактировать"),
            icon: Pencil,
            onClick: () => onEdit(item),
          },
          {
            label: item.isCompleted
              ? tr("Reopen Task", "Вернуть в работу")
              : tr("Mark as Complete", "Отметить выполненной"),
            icon: item.isCompleted ? RotateCcw : CheckCircle2,
            onClick: () => onToggleComplete(item),
          },
        ]
      : []),
    ...(isStudentRequest && item.canReviewRequest
      ? [
          {
            label: tr("Review Request", "Проверить запрос"),
            icon: CheckCircle2,
            onClick: () => onReviewRequest(item),
          },
        ]
      : []),
    ...(isStudentRequest
      ? [
          {
            label: tr("Reassign Request", "Переназначить запрос"),
            icon: ArrowRightLeft,
            onClick: () => onReassignRequest(item),
          },
        ]
      : []),
    ...(isStudentRequest && item.requestHref
      ? [
          {
            label: tr("Open Original Request", "Открыть запрос"),
            icon: ExternalLink,
            href: item.requestHref,
          },
        ]
      : []),
    ...(item.meetingId
      ? [
          {
            label: tr("Open Meeting", "Открыть встречу"),
            icon: Calendar,
            href: `/admin/meetings?meetingId=${item.meetingId}`,
          },
        ]
      : []),
    ...(item.canDelete
      ? [
          {
            label: tr("Delete Task", "Удалить задачу"),
            icon: Trash2,
            danger: true,
            onClick: () => onDeleteRequest(item),
          },
        ]
      : []),
  ];

  const ownerInitials = item.ownerInitials || getInitials(item.ownerName);

  if (variant === "mobile") {
    return (
      <div
        className={`${styles.mobileCard} ${item.isCompleted ? styles.rowMuted : ""}`}
        onClick={() => onInspect(item)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onInspect(item);
          }
        }}
      >
        <div className={styles.mobileCardTop}>
          <div style={{ display: "flex", alignItems: "flex-start", gap: 9, minWidth: 0 }}>
            {item.canEdit && (
              <button
                type="button"
                className={`${styles.checkBtn} ${item.isCompleted ? styles.checkBtnDone : ""}`}
                disabled={busy}
                aria-label={
                  item.isCompleted
                    ? tr("Reopen task", "Вернуть в работу")
                    : tr("Mark task as complete", "Отметить выполненной")
                }
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleComplete(item);
                }}
              >
                {item.isCompleted && <Check size={12} aria-hidden="true" />}
              </button>
            )}
            <div className={styles.primaryCell}>
              <span
                className={`${styles.itemTitle} ${item.isCompleted ? styles.itemTitleDone : ""}`}
              >
                {item.title}
              </span>
              <div className={styles.itemMeta}>
                <span className={styles.metaTag}>{sourceLabel}</span>
                {categoryName && <span className={styles.metaTag}>{categoryName}</span>}
              </div>
            </div>
          </div>

          <div onClick={(e) => e.stopPropagation()}>
            <ContextualMenu
              items={menuItems}
              ariaLabel={tr("Task actions", "Действия с задачей")}
            />
          </div>
        </div>

        <div className={styles.itemMeta}>
          <span>{item.ownerName}</span>
          {item.studentName && <span>· {item.studentName}</span>}
          {item.meetingTitle && <span>· {item.meetingTitle}</span>}
        </div>

        <div className={styles.mobileCardFooter}>
          <span
            className={`${styles.deadlineText} ${
              item.isOverdue
                ? styles.deadlineOverdue
                : item.isUpcoming
                  ? styles.deadlineUpcoming
                  : ""
            }`}
          >
            {deadlineText}
          </span>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span className={`${styles.priorityTag} ${priorityClass}`}>
              {priorityLabel}
            </span>
            <WorkspaceStatusBadge rawStatus={statusRaw} label={statusLabel} />
          </div>
        </div>
      </div>
    );
  }

  return (
    <tr
      className={`${styles.rowInteractive} ${item.isCompleted ? styles.rowMuted : ""}`}
      onClick={() => onInspect(item)}
    >
      <td>
        <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
          {item.canEdit ? (
            <button
              type="button"
              className={`${styles.checkBtn} ${item.isCompleted ? styles.checkBtnDone : ""}`}
              disabled={busy}
              aria-label={
                item.isCompleted
                  ? tr("Reopen task", "Вернуть в работу")
                  : tr("Mark task as complete", "Отметить выполненной")
              }
              onClick={(e) => {
                e.stopPropagation();
                onToggleComplete(item);
              }}
              style={{ marginTop: 2 }}
            >
              {item.isCompleted && <Check size={12} aria-hidden="true" />}
            </button>
          ) : (
            <span style={{ width: 20, flexShrink: 0 }} aria-hidden="true" />
          )}

          <div className={styles.primaryCell}>
            <span
              className={`${styles.itemTitle} ${item.isCompleted ? styles.itemTitleDone : ""}`}
            >
              {item.title}
            </span>
            <div className={styles.itemMeta}>
              <span className={styles.metaTag}>{sourceLabel}</span>
              {categoryName && <span className={styles.metaTag}>{categoryName}</span>}
              {item.studentName && (
                <Link
                  href={`/admin/students/${item.studentId}`}
                  className={styles.personLink}
                  style={{ fontSize: "0.76rem", fontWeight: 500 }}
                  onClick={(e) => e.stopPropagation()}
                >
                  {item.studentName}
                </Link>
              )}
              {item.meetingTitle && (
                <Link
                  href={`/admin/meetings?meetingId=${item.meetingId}`}
                  className={styles.personLink}
                  style={{ fontSize: "0.76rem", fontWeight: 500 }}
                  onClick={(e) => e.stopPropagation()}
                >
                  {item.meetingTitle}
                </Link>
              )}
            </div>
          </div>
        </div>
      </td>

      <td>
        <div className={styles.personCell}>
          <span className={styles.avatar} aria-hidden="true">
            {ownerInitials}
          </span>
          <div className={styles.personInfo}>
            <span className={styles.personName}>{item.ownerName}</span>
            {item.ownerEmail && (
              <span className={styles.personSub}>{item.ownerEmail}</span>
            )}
          </div>
        </div>
      </td>

      <td>
        <span
          className={`${styles.deadlineText} ${
            item.isOverdue
              ? styles.deadlineOverdue
              : item.isUpcoming
                ? styles.deadlineUpcoming
                : ""
          }`}
        >
          {deadlineText}
        </span>
      </td>

      <td>
        <span className={`${styles.priorityTag} ${priorityClass}`}>
          {priorityLabel}
        </span>
      </td>

      <td>
        <WorkspaceStatusBadge rawStatus={statusRaw} label={statusLabel} />
      </td>

      <td onClick={(e) => e.stopPropagation()}>
        <div className={styles.actionsCell}>
          <ContextualMenu
            items={menuItems}
            ariaLabel={tr("Task actions", "Действия с задачей")}
          />
        </div>
      </td>
    </tr>
  );
}
