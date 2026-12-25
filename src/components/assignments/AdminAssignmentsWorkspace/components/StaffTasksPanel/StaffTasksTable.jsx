"use client";

import { ChevronLeft, ChevronRight, ClipboardCheck } from "lucide-react";
import WorkspaceSkeleton from "../../../StaffAssignmentsWorkspace/components/WorkspaceSkeleton";
import styles from "../../AdminAssignmentsWorkspace.module.css";
import StaffTaskRow from "./StaffTaskRow";

/**
 * Clean desktop table + mobile card list for Admin Curator Tasks / Mentor Tasks.
 */
export default function StaffTasksTable({
  role,
  items,
  meta,
  loading,
  error,
  viewerTimezone,
  locale,
  lang,
  busy = false,
  onRetry,
  onPageChange,
  onInspect,
  onToggleComplete,
  onEdit,
  onDeleteRequest,
  onReviewRequest,
  onReassignRequest,
  tr,
}) {
  const isMentor = role === "MENTOR";
  const ownerColLabel = isMentor
    ? tr("Mentor", "Ментор")
    : tr("Curator", "Куратор");
  const emptyTitle = isMentor
    ? tr("No mentor tasks found.", "Задачи менторов не найдены.")
    : tr("No curator tasks found.", "Задачи кураторов не найдены.");
  const emptyHint = isMentor
    ? tr(
        "Mentor personal tasks, assigned Student Requests, and private meeting follow-ups will appear here.",
        "Здесь отображаются личные задачи менторов, назначенные им запросы студентов и задачи после встреч.",
      )
    : tr(
        "Curator personal tasks, assigned Student Requests, and private meeting follow-ups will appear here.",
        "Здесь отображаются личные задачи кураторов, назначенные им запросы студентов и задачи после встреч.",
      );

  if (error) {
    return (
      <div className={styles.emptyState}>
        <p className={styles.emptyTitle}>
          {tr("Could not load staff tasks", "Не удалось загрузить задачи")}
        </p>
        <p className={styles.emptyBody}>{error}</p>
        <button
          type="button"
          className={styles.secondaryBtn}
          onClick={onRetry}
          style={{ marginTop: 8 }}
        >
          {tr("Retry", "Повторить")}
        </button>
      </div>
    );
  }

  if (loading && items.length === 0) {
    return <WorkspaceSkeleton rows={5} />;
  }

  if (items.length === 0) {
    return (
      <div className={styles.emptyState}>
        <ClipboardCheck size={28} strokeWidth={1.6} aria-hidden="true" />
        <p className={styles.emptyTitle}>{emptyTitle}</p>
        <p className={styles.emptyBody}>{emptyHint}</p>
      </div>
    );
  }

  return (
    <>
      <div className={styles.desktopList}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>{tr("Task", "Задача")}</th>
              <th>{ownerColLabel}</th>
              <th>{tr("Deadline", "Дедлайн")}</th>
              <th>{tr("Priority", "Приоритет")}</th>
              <th>{tr("Status", "Статус")}</th>
              <th style={{ textAlign: "right" }}>{tr("Actions", "Действия")}</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <StaffTaskRow
                key={item.id}
                item={item}
                viewerTimezone={viewerTimezone}
                locale={locale}
                lang={lang}
                busy={busy}
                onInspect={onInspect}
                onToggleComplete={onToggleComplete}
                onEdit={onEdit}
                onDeleteRequest={onDeleteRequest}
                onReviewRequest={onReviewRequest}
                onReassignRequest={onReassignRequest}
                tr={tr}
                variant="desktop"
              />
            ))}
          </tbody>
        </table>
      </div>

      <div className={styles.mobileList}>
        {items.map((item) => (
          <StaffTaskRow
            key={item.id}
            item={item}
            viewerTimezone={viewerTimezone}
            locale={locale}
            lang={lang}
            busy={busy}
            onInspect={onInspect}
            onToggleComplete={onToggleComplete}
            onEdit={onEdit}
            onDeleteRequest={onDeleteRequest}
            onReviewRequest={onReviewRequest}
            onReassignRequest={onReassignRequest}
            tr={tr}
            variant="mobile"
          />
        ))}
      </div>

      {meta.totalPages > 1 && (
        <div className={styles.paginationBar}>
          <span>
            {tr(
              `Page ${meta.page} of ${meta.totalPages} (${meta.total} tasks)`,
              `Страница ${meta.page} из ${meta.totalPages} (всего: ${meta.total})`,
            )}
          </span>
          <div className={styles.paginationBtns}>
            <button
              type="button"
              className={styles.secondaryBtn}
              disabled={!meta.hasPreviousPage}
              onClick={() => onPageChange(Math.max(1, meta.page - 1))}
            >
              <ChevronLeft size={14} aria-hidden="true" />
              <span>{tr("Previous", "Назад")}</span>
            </button>
            <button
              type="button"
              className={styles.secondaryBtn}
              disabled={!meta.hasNextPage}
              onClick={() => onPageChange(meta.page + 1)}
            >
              <span>{tr("Next", "Далее")}</span>
              <ChevronRight size={14} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </>
  );
}
