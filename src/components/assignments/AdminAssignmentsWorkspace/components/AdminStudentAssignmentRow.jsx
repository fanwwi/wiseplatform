"use client";

import Link from "next/link";
import { Archive, History, MessageSquare, Pencil, RotateCcw } from "lucide-react";
import CreatorRoleBadge from "../../../common/CreatorRoleBadge";
import {
  formatDateTimeCompact,
  formatDeadlineDateTime,
  getDeadlineUrgency,
} from "../../../../lib/deadlineUtils";
import ContextualMenu from "../../StaffAssignmentsWorkspace/components/ContextualMenu";
import WorkspaceStatusBadge from "../../StaffAssignmentsWorkspace/components/WorkspaceStatusBadge";
import styles from "../AdminAssignmentsWorkspace.module.css";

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
 * Clean, scannable row for a student-facing assignment in Admin → Assignments → Students.
 * Keeps full descriptions and submission details inside the detail/review modal.
 */
export default function AdminStudentAssignmentRow({
  item,
  viewerTimezone,
  locale,
  onOpenReview,
  onOpenEdit,
  onOpenHistory,
  onToggleArchive,
  tr,
  translateStatus,
  variant = "desktop",
}) {
  const urgency = getDeadlineUrgency(item);
  const deadlineLabel = formatDeadlineDateTime(
    item.currentDeadlineAt || item.deadline,
    { locale, timeZone: viewerTimezone },
  );
  const createdLabel = formatDateTimeCompact(item.createdAt, {
    locale,
    timeZone: viewerTimezone,
  });

  const statusRaw =
    urgency.isOverdue && item.rawStatus !== "APPROVED" && item.rawStatus !== "NOT_ACCEPTED"
      ? "OVERDUE"
      : item.rawStatus || "ASSIGNED";

  const statusLabel =
    statusRaw === "OVERDUE"
      ? tr("Overdue", "Просрочено")
      : translateStatus(item.status);

  const submissionsCount = Array.isArray(item.submissions)
    ? item.submissions.length
    : 0;

  const menuItems = [
    {
      label:
        item.rawStatus === "APPROVED"
          ? tr("View Details", "Подробнее")
          : tr("Review Submission", "Проверить работу"),
      icon: MessageSquare,
      onClick: () => onOpenReview(item),
    },
    ...(!item.isArchived
      ? [
          {
            label: tr("Edit Assignment", "Редактировать"),
            icon: Pencil,
            onClick: () => onOpenEdit(item),
          },
        ]
      : []),
    {
      label: tr("Audit History", "История изменений"),
      icon: History,
      onClick: () => onOpenHistory(item),
    },
    {
      label: item.isArchived
        ? tr("Restore Assignment", "Восстановить")
        : tr("Archive Assignment", "Архивировать"),
      icon: item.isArchived ? RotateCcw : Archive,
      danger: !item.isArchived,
      onClick: () => onToggleArchive(item),
    },
  ];

  const studentName = item.studentName || item.studentEmail || tr("Student", "Студент");

  if (variant === "mobile") {
    return (
      <div
        className={`${styles.mobileCard} ${item.isArchived ? styles.rowMuted : ""}`}
        onClick={() => onOpenReview(item)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onOpenReview(item);
          }
        }}
      >
        <div className={styles.mobileCardTop}>
          <div className={styles.primaryCell}>
            <span className={styles.itemTitle}>{item.title}</span>
            <div className={styles.itemMeta}>
              <span>{studentName}</span>
              {item.category && <span className={styles.metaTag}>{item.category}</span>}
              {submissionsCount > 0 && (
                <span className={styles.metaTag}>
                  {submissionsCount} {tr("sub.", "сдач")}
                </span>
              )}
            </div>
          </div>

          <div onClick={(e) => e.stopPropagation()}>
            <ContextualMenu
              items={menuItems}
              ariaLabel={tr("Assignment actions", "Действия с заданием")}
            />
          </div>
        </div>

        <div className={styles.itemMeta}>
          <CreatorRoleBadge
            role={item.creatorRole || item.assignedByRole}
            name={item.assignedByName || item.creatorName}
          />
        </div>

        <div className={styles.mobileCardFooter}>
          <span
            className={`${styles.deadlineText} ${
              urgency.isOverdue
                ? styles.deadlineOverdue
                : urgency.isUpcoming
                  ? styles.deadlineUpcoming
                  : ""
            }`}
          >
            {deadlineLabel}
          </span>
          <WorkspaceStatusBadge rawStatus={statusRaw} label={statusLabel} />
        </div>
      </div>
    );
  }

  return (
    <tr
      className={`${styles.rowInteractive} ${item.isArchived ? styles.rowMuted : ""}`}
      onClick={() => onOpenReview(item)}
    >
      <td>
        <div className={styles.primaryCell}>
          <span className={styles.itemTitle}>{item.title}</span>
          <div className={styles.itemMeta}>
            {item.category && <span className={styles.metaTag}>{item.category}</span>}
            {submissionsCount > 0 && (
              <span className={styles.metaTag}>
                {submissionsCount} {tr("submission(s)", "сдач")}
              </span>
            )}
            {item.goalTitle && <span>{item.goalTitle}</span>}
          </div>
        </div>
      </td>

      <td>
        <div className={styles.personCell}>
          <span className={styles.avatar} aria-hidden="true">
            {getInitials(studentName)}
          </span>
          <div className={styles.personInfo}>
            <Link
              href={`/admin/students/${item.studentId}`}
              className={styles.personLink}
              onClick={(e) => e.stopPropagation()}
            >
              {studentName}
            </Link>
            {(item.studentCuratorName || item.studentMentorName) && (
              <span className={styles.personSub}>
                {[item.studentCuratorName, item.studentMentorName]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            )}
          </div>
        </div>
      </td>

      <td>
        <CreatorRoleBadge
          role={item.creatorRole || item.assignedByRole}
          name={item.assignedByName || item.creatorName}
        />
      </td>

      <td>
        <div className={styles.primaryCell}>
          <span
            className={`${styles.deadlineText} ${
              urgency.isOverdue
                ? styles.deadlineOverdue
                : urgency.isUpcoming
                  ? styles.deadlineUpcoming
                  : ""
            }`}
          >
            {deadlineLabel}
          </span>
          <span className={styles.personSub}>
            {tr("Created", "Создано")}: {createdLabel}
          </span>
        </div>
      </td>

      <td>
        <WorkspaceStatusBadge rawStatus={statusRaw} label={statusLabel} />
      </td>

      <td onClick={(e) => e.stopPropagation()}>
        <div className={styles.actionsCell}>
          <ContextualMenu
            items={menuItems}
            ariaLabel={tr("Assignment actions", "Действия с заданием")}
          />
        </div>
      </td>
    </tr>
  );
}
