"use client";

import { CheckCircle2, Search } from "lucide-react";
import styles from "../StaffAssignmentsWorkspace.module.css";
import MyTaskRow from "./MyTaskRow";
import WorkspaceSkeleton from "./WorkspaceSkeleton";

export default function MyTasksTab({
  items,
  summary,
  basePath,
  viewerTimezone,
  locale,
  lang,
  loading,
  busy,
  error,
  statusFilter,
  onStatusFilterChange,
  sourceFilter,
  onSourceFilterChange,
  searchInput,
  onSearchChange,
  onClearFilters,
  onRetry,
  onToggleComplete,
  onInspect,
  onEdit,
  onDeleteRequest,
  onReviewStudentRequest,
  onAddTask,
  tr,
}) {
  const hasActiveFilters =
    statusFilter !== "ALL" || sourceFilter !== "ALL" || Boolean(searchInput.trim());

  const statusOptions = [
    { id: "ALL", label: tr("All", "Все") },
    { id: "OPEN", label: tr("In Progress", "В работе") },
    { id: "COMPLETED", label: tr("Completed", "Выполнено") },
    {
      id: "OVERDUE",
      label: tr("Overdue", "Просрочено"),
      count: summary?.byStatus?.OVERDUE ?? 0,
    },
  ];

  return (
    <section
      id="panel-my-tasks"
      role="tabpanel"
      aria-labelledby="tab-my-tasks"
      className={styles.panel}
    >
      {/* Compact Filters: All | In Progress | Completed | Overdue + Search + Secondary Source Filter */}
      <div className={styles.toolbar}>
        <div
          className={styles.segmentedGroup}
          role="group"
          aria-label={tr("Filter tasks by status", "Фильтр задач по статусу")}
        >
          {statusOptions.map((opt) => (
            <button
              key={opt.id}
              type="button"
              className={`${styles.segmentBtn} ${
                statusFilter === opt.id ? styles.segmentBtnActive : ""
              }`}
              aria-pressed={statusFilter === opt.id}
              onClick={() => onStatusFilterChange(opt.id)}
            >
              {opt.label}
              {opt.id === "OVERDUE" && opt.count > 0 ? ` (${opt.count})` : ""}
            </button>
          ))}
        </div>

        <div className={styles.toolbarGroup}>
          <div className={styles.searchWrap}>
            <Search size={15} className={styles.searchIcon} aria-hidden="true" />
            <input
              type="search"
              className={styles.searchInput}
              value={searchInput}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={tr("Search tasks...", "Поиск задач...")}
              aria-label={tr("Search my tasks", "Поиск по моим задачам")}
            />
          </div>

          <select
            className={styles.selectInput}
            aria-label={tr("Filter by source", "Фильтр по источнику")}
            value={sourceFilter}
            onChange={(e) => onSourceFilterChange(e.target.value)}
          >
            <option value="ALL">{tr("All sources", "Все источники")}</option>
            <option value="STUDENT_REQUEST">
              {tr("Student Requests", "Запросы студентов")}
            </option>
            <option value="MEETING_FOLLOW_UP">
              {tr("Meeting Follow-ups", "После встреч")}
            </option>
            <option value="PERSONAL">
              {tr("Personal Tasks", "Личные задачи")}
            </option>
          </select>
        </div>
      </div>

      {error ? (
        <div className={styles.emptyState}>
          <p className={styles.emptyTitle}>
            {tr("Could not load tasks", "Не удалось загрузить задачи")}
          </p>
          <p className={styles.emptySubtitle}>{error}</p>
          <button type="button" className={styles.secondaryBtn} onClick={onRetry}>
            {tr("Try again", "Повторить")}
          </button>
        </div>
      ) : loading && items.length === 0 ? (
        <WorkspaceSkeleton rows={4} />
      ) : items.length === 0 ? (
        <div className={styles.emptyState}>
          <div className={styles.emptyIcon} aria-hidden="true">
            <CheckCircle2 size={20} />
          </div>
          <h3 className={styles.emptyTitle}>
            {hasActiveFilters
              ? tr("No matching tasks", "Подходящих задач не найдено")
              : tr("You're all caught up", "Все задачи выполнены")}
          </h3>
          <p className={styles.emptySubtitle}>
            {hasActiveFilters
              ? tr(
                  "Try switching the status filter or clearing your search.",
                  "Попробуйте изменить фильтр статуса или очистить поиск.",
                )
              : tr(
                  "Create a personal task or check your assigned student requests.",
                  "Создайте личную задачу или проверьте назначенные вам запросы студентов.",
                )}
          </p>
          {hasActiveFilters ? (
            <button
              type="button"
              className={styles.secondaryBtn}
              onClick={onClearFilters}
            >
              {tr("Clear filters", "Сбросить фильтры")}
            </button>
          ) : (
            <button type="button" className={styles.secondaryBtn} onClick={onAddTask}>
              {tr("Add Task", "Добавить задачу")}
            </button>
          )}
        </div>
      ) : (
        <div className={styles.taskList}>
          {items.map((item) => (
            <MyTaskRow
              key={item.id}
              item={item}
              basePath={basePath}
              viewerTimezone={viewerTimezone}
              locale={locale}
              lang={lang}
              busy={busy}
              onToggleComplete={onToggleComplete}
              onInspect={onInspect}
              onEdit={onEdit}
              onDeleteRequest={onDeleteRequest}
              onReviewStudentRequest={onReviewStudentRequest}
              tr={tr}
            />
          ))}
        </div>
      )}
    </section>
  );
}
