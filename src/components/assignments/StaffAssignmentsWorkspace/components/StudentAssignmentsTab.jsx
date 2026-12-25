"use client";

import { useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import { ASSIGNMENT_STATUS_OPTIONS } from "../../../../lib/apiMappers";
import styles from "../StaffAssignmentsWorkspace.module.css";
import StudentAssignmentRow from "./StudentAssignmentRow";
import WorkspaceSkeleton from "./WorkspaceSkeleton";

export default function StudentAssignmentsTab({
  assignments,
  meta,
  students,
  basePath,
  viewerTimezone,
  locale,
  loading,
  error,
  searchInput,
  onSearchChange,
  statusFilter,
  onStatusChange,
  deadlinePreset,
  onDeadlinePresetChange,
  studentFilter,
  onStudentFilterChange,
  deadlineFrom,
  onDeadlineFromChange,
  deadlineTo,
  onDeadlineToChange,
  onClearFilters,
  hasActiveFilters,
  onPageChange,
  onRetry,
  onOpenDetails,
  onEdit,
  onOpenHistory,
  onArchive,
  tr,
  translateStatus,
}) {
  const [filtersOpen, setFiltersOpen] = useState(false);

  const secondaryFilterCount =
    (studentFilter ? 1 : 0) + (deadlineFrom ? 1 : 0) + (deadlineTo ? 1 : 0);

  return (
    <section
      id="panel-student-assignments"
      role="tabpanel"
      aria-labelledby="tab-student-assignments"
      className={styles.panel}
    >
      {/* Compact Primary Filter Bar: Search | Status | Deadline | Expandable Filters */}
      <div className={styles.toolbar}>
        <div className={styles.searchWrap}>
          <Search size={15} className={styles.searchIcon} aria-hidden="true" />
          <input
            type="search"
            className={styles.searchInput}
            value={searchInput}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={tr(
              "Search by assignment or student...",
              "Поиск по заданию или студенту...",
            )}
            aria-label={tr("Search assignments", "Поиск заданий")}
          />
        </div>

        <div className={styles.toolbarGroup}>
          <select
            className={styles.selectInput}
            aria-label={tr("Filter by status", "Фильтр по статусу")}
            value={statusFilter}
            onChange={(e) => onStatusChange(e.target.value)}
          >
            <option value="ALL">{tr("All statuses", "Все статусы")}</option>
            {ASSIGNMENT_STATUS_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {translateStatus(opt.label)}
              </option>
            ))}
          </select>

          <select
            className={styles.selectInput}
            aria-label={tr("Filter by deadline", "Фильтр по дедлайну")}
            value={deadlinePreset}
            onChange={(e) => onDeadlinePresetChange(e.target.value)}
          >
            <option value="ALL">{tr("All deadlines", "Все сроки")}</option>
            <option value="OVERDUE">{tr("Overdue", "Просрочено")}</option>
            <option value="TODAY">{tr("Due today", "Сегодня")}</option>
            <option value="THIS_WEEK">{tr("Due this week", "На этой неделе")}</option>
            <option value="NEXT_30_DAYS">{tr("Next 30 days", "Ближайшие 30 дней")}</option>
          </select>

          <button
            type="button"
            className={`${styles.secondaryBtn} ${
              filtersOpen || secondaryFilterCount > 0 ? styles.secondaryBtnActive : ""
            }`}
            aria-expanded={filtersOpen}
            onClick={() => setFiltersOpen((prev) => !prev)}
          >
            <SlidersHorizontal size={14} aria-hidden="true" />
            <span>
              {tr("Filters", "Фильтры")}
              {secondaryFilterCount > 0 ? ` (${secondaryFilterCount})` : ""}
            </span>
          </button>
        </div>
      </div>

      {/* Expandable Secondary Filters: Accessible Student Filter & Custom Date Range */}
      {filtersOpen && (
        <div className={styles.expandableFilters}>
          <div className={styles.filterField}>
            <label className={styles.filterLabel} htmlFor="staff-assign-student-filter">
              {tr("Student", "Студент")}
            </label>
            <select
              id="staff-assign-student-filter"
              className={styles.selectInput}
              value={studentFilter}
              onChange={(e) => onStudentFilterChange(e.target.value)}
            >
              <option value="">{tr("All my students", "Все мои студенты")}</option>
              {students.map((stu) => (
                <option key={stu.id} value={stu.id}>
                  {stu.name || stu.fullName}
                </option>
              ))}
            </select>
          </div>

          <div className={styles.filterField}>
            <label className={styles.filterLabel} htmlFor="staff-assign-date-from">
              {tr("Deadline from", "Дедлайн с")}
            </label>
            <input
              id="staff-assign-date-from"
              type="date"
              className={styles.dateInput}
              value={deadlineFrom}
              onChange={(e) => onDeadlineFromChange(e.target.value)}
            />
          </div>

          <div className={styles.filterField}>
            <label className={styles.filterLabel} htmlFor="staff-assign-date-to">
              {tr("Deadline to", "Дедлайн по")}
            </label>
            <input
              id="staff-assign-date-to"
              type="date"
              className={styles.dateInput}
              value={deadlineTo}
              onChange={(e) => onDeadlineToChange(e.target.value)}
            />
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              className={styles.clearFiltersBtn}
              onClick={onClearFilters}
            >
              {tr("Reset filters", "Сбросить фильтры")}
            </button>
          )}
        </div>
      )}

      {/* Body: Error / Loading Skeleton / Empty / Desktop Table + Mobile Cards */}
      {error ? (
        <div className={styles.emptyState}>
          <p className={styles.emptyTitle}>
            {tr("Could not load assignments", "Не удалось загрузить задания")}
          </p>
          <p className={styles.emptySubtitle}>{error}</p>
          <button type="button" className={styles.secondaryBtn} onClick={onRetry}>
            {tr("Try again", "Повторить")}
          </button>
        </div>
      ) : loading && assignments.length === 0 ? (
        <WorkspaceSkeleton rows={5} />
      ) : assignments.length === 0 ? (
        <div className={styles.emptyState}>
          <div className={styles.emptyIcon} aria-hidden="true">
            <ClipboardList size={20} />
          </div>
          <h3 className={styles.emptyTitle}>
            {hasActiveFilters
              ? tr("No matching assignments", "Подходящих заданий не найдено")
              : tr("No assignments yet", "Заданий пока нет")}
          </h3>
          <p className={styles.emptySubtitle}>
            {hasActiveFilters
              ? tr(
                  "Try adjusting your search or filter criteria.",
                  "Попробуйте изменить поисковый запрос или параметры фильтра.",
                )
              : tr(
                  "Assignments for your assigned students will appear here.",
                  "Здесь будут отображаться задания ваших закреплённых студентов.",
                )}
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              className={styles.secondaryBtn}
              onClick={onClearFilters}
            >
              {tr("Clear filters", "Сбросить фильтры")}
            </button>
          )}
        </div>
      ) : (
        <>
          <table className={styles.desktopList}>
            <thead>
              <tr>
                <th>{tr("Assignment / Student", "Задание / Студент")}</th>
                <th>{tr("Deadline", "Дедлайн")}</th>
                <th>{tr("Status", "Статус")}</th>
                <th>{tr("Action", "Действие")}</th>
              </tr>
            </thead>
            <tbody>
              {assignments.map((item) => (
                <StudentAssignmentRow
                  key={item.id}
                  assignment={item}
                  basePath={basePath}
                  viewerTimezone={viewerTimezone}
                  locale={locale}
                  variant="desktop"
                  onOpenDetails={onOpenDetails}
                  onEdit={onEdit}
                  onOpenHistory={onOpenHistory}
                  onArchive={onArchive}
                  tr={tr}
                  translateStatus={translateStatus}
                />
              ))}
            </tbody>
          </table>

          <div className={styles.mobileList}>
            {assignments.map((item) => (
              <StudentAssignmentRow
                key={item.id}
                assignment={item}
                basePath={basePath}
                viewerTimezone={viewerTimezone}
                locale={locale}
                variant="mobile"
                onOpenDetails={onOpenDetails}
                onEdit={onEdit}
                onOpenHistory={onOpenHistory}
                onArchive={onArchive}
                tr={tr}
                translateStatus={translateStatus}
              />
            ))}
          </div>

          {meta.totalPages > 1 && (
            <div className={styles.pagination}>
              <span className={styles.paginationInfo}>
                {tr(
                  `Page ${meta.page} of ${meta.totalPages} · ${meta.total} total`,
                  `Стр. ${meta.page} из ${meta.totalPages} · всего ${meta.total}`,
                )}
              </span>
              <div className={styles.paginationButtons}>
                <button
                  type="button"
                  className={styles.secondaryBtn}
                  disabled={meta.page <= 1}
                  onClick={() => onPageChange(Math.max(1, meta.page - 1))}
                >
                  <ChevronLeft size={14} aria-hidden="true" />
                  <span>{tr("Previous", "Назад")}</span>
                </button>
                <button
                  type="button"
                  className={styles.secondaryBtn}
                  disabled={meta.page >= meta.totalPages}
                  onClick={() => onPageChange(Math.min(meta.totalPages, meta.page + 1))}
                >
                  <span>{tr("Next", "Далее")}</span>
                  <ChevronRight size={14} aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
