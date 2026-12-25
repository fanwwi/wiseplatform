"use client";

import Link from "next/link";
import {
  Archive,
  ChevronRight,
  Eye,
  History,
  MessageSquare,
  Pencil,
} from "lucide-react";
import { deriveInitials } from "../../../../lib/apiMappers";
import {
  formatDeadlineDateTime,
  getDeadlineUrgency,
} from "../../../../lib/deadlineUtils";
import styles from "../StaffAssignmentsWorkspace.module.css";
import ContextualMenu from "./ContextualMenu";
import WorkspaceStatusBadge from "./WorkspaceStatusBadge";

function needsAttentionReview(rawStatus) {
  return (
    rawStatus === "SUBMITTED" ||
    rawStatus === "REQUIRES_CHECK" ||
    rawStatus === "UNDER_REVIEW"
  );
}

export default function StudentAssignmentRow({
  assignment,
  basePath,
  viewerTimezone,
  locale,
  variant = "desktop", // "desktop" | "mobile"
  onOpenDetails,
  onEdit,
  onOpenHistory,
  onArchive,
  tr,
  translateStatus,
}) {
  const canManage = Boolean(assignment.canManage);
  const isApproved = assignment.rawStatus === "APPROVED";
  const urgency = getDeadlineUrgency(assignment);
  const attemptsCount = assignment.submissions?.length ?? 0;
  const awaitingReview = needsAttentionReview(assignment.rawStatus);
  const studentInitials = deriveInitials(assignment.studentName || "S");

  const deadlineIso = assignment.currentDeadlineAt || assignment.deadline;
  const formattedDeadline = deadlineIso
    ? formatDeadlineDateTime(deadlineIso, {
        locale,
        timeZone: viewerTimezone,
      })
    : "—";

  const statusLabel = translateStatus(
    assignment.isOverdue && assignment.rawStatus !== "OVERDUE"
      ? "Overdue"
      : assignment.status,
  );
  const badgeRawStatus =
    assignment.isOverdue && assignment.rawStatus !== "OVERDUE"
      ? "OVERDUE"
      : assignment.rawStatus;

  const menuItems = [
    {
      key: "open",
      label:
        canManage && awaitingReview
          ? tr("Review Submission", "Проверить работу")
          : tr("Open Details", "Открыть детали"),
      icon: canManage && awaitingReview ? MessageSquare : Eye,
      onClick: () => onOpenDetails(assignment),
    },
    canManage && !isApproved && !assignment.isArchived
      ? {
          key: "edit",
          label: tr("Edit Assignment", "Редактировать"),
          icon: Pencil,
          onClick: () => onEdit(assignment),
        }
      : null,
    {
      key: "history",
      label: tr("View History", "История"),
      icon: History,
      onClick: () => onOpenHistory(assignment),
    },
    canManage && !assignment.isArchived
      ? { divider: true }
      : null,
    canManage && !assignment.isArchived
      ? {
          key: "archive",
          label: tr("Archive", "В архив"),
          icon: Archive,
          danger: true,
          onClick: () => onArchive(assignment),
        }
      : null,
  ];

  const handleRowKeyDown = (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onOpenDetails(assignment);
    }
  };

  if (variant === "mobile") {
    return (
      <article
        className={styles.mobileCard}
        tabIndex={0}
        onClick={() => onOpenDetails(assignment)}
        onKeyDown={handleRowKeyDown}
      >
        <div className={styles.mobileCardTop}>
          <div className={styles.assignmentPrimary}>
            <div className={styles.assignmentTitleRow}>
              <span className={styles.assignmentTitle}>{assignment.title}</span>
              {assignment.category && (
                <span className={styles.categoryTag}>{assignment.category}</span>
              )}
            </div>
            <div className={styles.studentMeta}>
              <span className={styles.avatar} aria-hidden="true">
                {studentInitials}
              </span>
              <Link
                href={`${basePath}/students/${assignment.studentId}`}
                className={styles.studentName}
                onClick={(e) => e.stopPropagation()}
              >
                {assignment.studentName || tr("Student", "Студент")}
              </Link>
            </div>
          </div>

          <ContextualMenu
            items={menuItems}
            ariaLabel={tr("Assignment actions", "Действия с заданием")}
          />
        </div>

        <div className={styles.mobileCardBottom}>
          <span
            className={`${styles.deadlineText} ${
              urgency.isOverdue
                ? styles.deadlineOverdue
                : urgency.isUpcoming
                  ? styles.deadlineSoon
                  : ""
            }`}
          >
            {formattedDeadline}
          </span>

          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            <WorkspaceStatusBadge rawStatus={badgeRawStatus} label={statusLabel} />
            {awaitingReview && (
              <span className={styles.submissionHint}>
                <span className={styles.reviewCueDot} aria-hidden="true" />
                {tr("Needs review", "Нужна проверка")}
              </span>
            )}
          </div>
        </div>
      </article>
    );
  }

  return (
    <tr
      className={styles.assignmentRow}
      tabIndex={0}
      onClick={() => onOpenDetails(assignment)}
      onKeyDown={handleRowKeyDown}
    >
      <td>
        <div className={styles.assignmentPrimary}>
          <div className={styles.assignmentTitleRow}>
            <span className={styles.assignmentTitle}>{assignment.title}</span>
            {assignment.category && (
              <span className={styles.categoryTag}>{assignment.category}</span>
            )}
          </div>
          <div className={styles.studentMeta}>
            <span className={styles.avatar} aria-hidden="true">
              {studentInitials}
            </span>
            <Link
              href={`${basePath}/students/${assignment.studentId}`}
              className={styles.studentName}
              onClick={(e) => e.stopPropagation()}
            >
              {assignment.studentName || tr("Student", "Студент")}
            </Link>
          </div>
        </div>
      </td>

      <td>
        <div className={styles.deadlineCell}>
          <span
            className={`${styles.deadlineText} ${
              urgency.isOverdue
                ? styles.deadlineOverdue
                : urgency.isUpcoming
                  ? styles.deadlineSoon
                  : ""
            }`}
          >
            {formattedDeadline}
          </span>
          {urgency.isUpcoming && !urgency.isOverdue && (
            <span className={styles.deadlineHint}>
              {tr("Due soon", "Скоро срок")}
            </span>
          )}
        </div>
      </td>

      <td>
        <div className={styles.statusCell}>
          <WorkspaceStatusBadge rawStatus={badgeRawStatus} label={statusLabel} />
          {awaitingReview ? (
            <span className={styles.submissionHint}>
              <span className={styles.reviewCueDot} aria-hidden="true" />
              {attemptsCount > 0
                ? tr(
                    `Submitted · ${attemptsCount} attempt${attemptsCount === 1 ? "" : "s"}`,
                    `Сдано · попыток: ${attemptsCount}`,
                  )
                : tr("Awaiting review", "Ожидает проверки")}
            </span>
          ) : attemptsCount > 0 ? (
            <span className={styles.submissionHint}>
              {tr(
                `${attemptsCount} submission${attemptsCount === 1 ? "" : "s"}`,
                `Попыток: ${attemptsCount}`,
              )}
            </span>
          ) : null}
        </div>
      </td>

      <td>
        <div className={styles.actionCell}>
          <ContextualMenu
            items={menuItems}
            ariaLabel={tr("Assignment actions", "Действия с заданием")}
          />
          <button
            type="button"
            className={styles.iconBtn}
            aria-label={tr("Open assignment details", "Открыть детали задания")}
            onClick={(e) => {
              e.stopPropagation();
              onOpenDetails(assignment);
            }}
          >
            <ChevronRight size={16} aria-hidden="true" />
          </button>
        </div>
      </td>
    </tr>
  );
}
