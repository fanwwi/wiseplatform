"use client";

import { useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  FolderOpen,
  History,
  Search,
  SlidersHorizontal,
  Tag,
  X,
} from "lucide-react";
import { ASSIGNMENT_STATUS_OPTIONS } from "../../../../lib/apiMappers";
import WorkspaceSkeleton from "../../StaffAssignmentsWorkspace/components/WorkspaceSkeleton";
import styles from "../AdminAssignmentsWorkspace.module.css";
import AdminStudentAssignmentRow from "./AdminStudentAssignmentRow";

/**
 * Tab 1 — Students: displays exclusively student-facing assignments/homework.
 * Keeps primary filters clean and tucks secondary Admin filters & Bank/History tools cleanly away.
 */
export default function AdminStudentsTab({
  items,
  meta,
  loading,
  error,
  students,
  curators,
  mentors,
  categories,
  viewerTimezone,
  locale,
  // Filter state
  searchInput,
  onSearchChange,
  statusFilter,
  onStatusFilterChange,
  studentFilter,
  onStudentFilterChange,
  ownerRoleFilter,
  onOwnerRoleFilterChange,
  curatorFilter,
  onCuratorFilterChange,
  mentorFilter,
  onMentorFilterChange,
  categoryFilter,
  onCategoryFilterChange,
  deadlineFrom,
  onDeadlineFromChange,
  deadlineTo,
  onDeadlineToChange,
  overdueOnlyFilter,
  onOverdueOnlyChange,
  showArchived,
  onShowArchivedChange,
  onResetFilters,
  onPageChange,
  onRetry,
  // Actions
  onOpenReview,
  onOpenEdit,
  onOpenHistory,
  onToggleArchive,
  onOpenBankModal,
  onOpenCategoriesModal,
  onOpenDistributionHistoryModal,
  tr,
  translateStatus,
}) {
  const [showAdvanced, setShowAdvanced] = useState(false);

  const hasFilters = Boolean(
    searchInput.trim() ||
      statusFilter !== "ALL" ||
      studentFilter ||
      ownerRoleFilter !== "ALL" ||
      curatorFilter ||
      mentorFilter ||
      categoryFilter ||
      deadlineFrom ||
      deadlineTo ||
      overdueOnlyFilter ||
      showArchived,
  );

  const activeAdvancedCount =
    (curatorFilter ? 1 : 0) +
    (mentorFilter ? 1 : 0) +
    (categoryFilter ? 1 : 0) +
    (deadlineFrom || deadlineTo ? 1 : 0) +
    (overdueOnlyFilter ? 1 : 0) +
    (showArchived ? 1 : 0);

  return (
    <section className={styles.panel}>
      <div className={styles.toolbar}>
        <div className={styles.toolbarRow}>
          <div className={styles.searchWrap}>
            <Search size={15} className={styles.searchIcon} aria-hidden="true" />
            <input
              type="search"
              className={styles.searchInput}
              value={searchInput}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={tr(
                "Search student or assignment title...",
                "Поиск студента или задания...",
              )}
              aria-label={tr(
                "Search student or assignment title",
                "Поиск студента или задания",
              )}
            />
          </div>

          <select
            className={styles.selectInput}
            value={studentFilter}
            onChange={(e) => onStudentFilterChange(e.target.value)}
            aria-label={tr("Filter by student", "Фильтр по студенту")}
          >
            <option value="">{tr("All Students", "Все студенты")}</option>
            {students.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>

          <select
            className={styles.selectInput}
            value={statusFilter}
            onChange={(e) => onStatusFilterChange(e.target.value)}
            aria-label={tr("Filter by status", "Фильтр по статусу")}
          >
            <option value="ALL">{tr("All Statuses", "Все статусы")}</option>
            {ASSIGNMENT_STATUS_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {translateStatus(opt.label)}
              </option>
            ))}
          </select>

          <select
            className={styles.selectInput}
            value={ownerRoleFilter}
            onChange={(e) => onOwnerRoleFilterChange(e.target.value)}
            aria-label={tr("Filter by creator role", "Фильтр по роли автора")}
          >
            <option value="ALL">{tr("All Creators", "Все авторы")}</option>
            <option value="CURATOR">{tr("Assigned by Curator", "От куратора")}</option>
            <option value="MENTOR">{tr("Assigned by Mentor", "От ментора")}</option>
            <option value="ADMIN">{tr("Assigned by Admin", "От администратора")}</option>
          </select>

          <button
            type="button"
            className={`${styles.secondaryBtn} ${showAdvanced || activeAdvancedCount > 0 ? styles.secondaryBtnActive : ""}`}
            onClick={() => setShowAdvanced((v) => !v)}
            aria-expanded={showAdvanced}
          >
            <SlidersHorizontal size={14} aria-hidden="true" />
            <span>{tr("Filters", "Фильтры")}</span>
            {activeAdvancedCount > 0 && (
              <span className={styles.tabBadge}>{activeAdvancedCount}</span>
            )}
          </button>

          {hasFilters && (
            <button
              type="button"
              className={styles.clearBtn}
              onClick={onResetFilters}
            >
              <X size={13} aria-hidden="true" />
              <span>{tr("Reset", "Сбросить")}</span>
            </button>
          )}
        </div>

        {showAdvanced && (
          <div className={styles.advancedFilters}>
            <select
              className={styles.selectInput}
              value={categoryFilter}
              onChange={(e) => onCategoryFilterChange(e.target.value)}
              aria-label={tr("Filter by category", "Категория")}
            >
              <option value="">{tr("All Categories", "Все категории")}</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>

            <select
              className={styles.selectInput}
              value={curatorFilter}
              onChange={(e) => onCuratorFilterChange(e.target.value)}
              aria-label={tr("Filter by curator", "Куратор")}
            >
              <option value="">{tr("All Curators", "Все кураторы")}</option>
              {curators.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>

            <select
              className={styles.selectInput}
              value={mentorFilter}
              onChange={(e) => onMentorFilterChange(e.target.value)}
              aria-label={tr("Filter by mentor", "Ментор")}
            >
              <option value="">{tr("All Mentors", "Все менторы")}</option>
              {mentors.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>

            <label className={styles.inlineLabel}>
              <span>{tr("From:", "С:")}</span>
              <input
                type="date"
                className={styles.dateInput}
                value={deadlineFrom}
                onChange={(e) => onDeadlineFromChange(e.target.value)}
                aria-label={tr("Deadline from", "Дедлайн с")}
              />
            </label>

            <label className={styles.inlineLabel}>
              <span>{tr("To:", "По:")}</span>
              <input
                type="date"
                className={styles.dateInput}
                value={deadlineTo}
                onChange={(e) => onDeadlineToChange(e.target.value)}
                aria-label={tr("Deadline to", "Дедлайн по")}
              />
            </label>

            <label className={styles.checkboxLabel}>
              <input
                type="checkbox"
                checked={overdueOnlyFilter}
                onChange={(e) => onOverdueOnlyChange(e.target.checked)}
              />
              <span>{tr("Overdue Only", "Только просроченные")}</span>
            </label>

            <label className={styles.checkboxLabel}>
              <input
                type="checkbox"
                checked={showArchived}
                onChange={(e) => onShowArchivedChange(e.target.checked)}
              />
              <span>{tr("Show Archived", "Показать архив")}</span>
            </label>

            <div style={{ marginLeft: "auto", display: "flex", gap: 6, flexWrap: "wrap" }}>
              <button
                type="button"
                className={styles.secondaryBtn}
                onClick={onOpenBankModal}
              >
                <FolderOpen size={13} aria-hidden="true" />
                <span>{tr("Assignment Bank", "Банк заданий")}</span>
              </button>
              <button
                type="button"
                className={styles.secondaryBtn}
                onClick={onOpenCategoriesModal}
              >
                <Tag size={13} aria-hidden="true" />
                <span>{tr("Categories", "Категории")}</span>
              </button>
              <button
                type="button"
                className={styles.secondaryBtn}
                onClick={onOpenDistributionHistoryModal}
              >
                <History size={13} aria-hidden="true" />
                <span>{tr("Distribution History", "История")}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {error ? (
        <div className={styles.emptyState}>
          <p className={styles.emptyTitle}>
            {tr("Could not load student assignments", "Не удалось загрузить задания студентов")}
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
      ) : loading && items.length === 0 ? (
        <WorkspaceSkeleton rows={6} />
      ) : items.length === 0 ? (
        <div className={styles.emptyState}>
          <ClipboardList size={28} strokeWidth={1.6} aria-hidden="true" />
          <p className={styles.emptyTitle}>
            {tr("No student assignments found.", "Задания студентов не найдены.")}
          </p>
          <p className={styles.emptyBody}>
            {hasFilters
              ? tr(
                  "Try adjusting or resetting your filters.",
                  "Попробуйте изменить или сбросить фильтры.",
                )
              : tr(
                  "Student-facing assignments created by Admins, Curators, or Mentors will appear here.",
                  "Здесь отображаются задания для студентов от администраторов, кураторов и менторов.",
                )}
          </p>
        </div>
      ) : (
        <>
          <div className={styles.desktopList}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>{tr("Assignment", "Задание")}</th>
                  <th>{tr("Student", "Студент")}</th>
                  <th>{tr("Creator & Role", "Автор и роль")}</th>
                  <th>{tr("Deadline", "Дедлайн")}</th>
                  <th>{tr("Status", "Статус")}</th>
                  <th style={{ textAlign: "right" }}>{tr("Actions", "Действия")}</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <AdminStudentAssignmentRow
                    key={item.id}
                    item={item}
                    viewerTimezone={viewerTimezone}
                    locale={locale}
                    onOpenReview={onOpenReview}
                    onOpenEdit={onOpenEdit}
                    onOpenHistory={onOpenHistory}
                    onToggleArchive={onToggleArchive}
                    tr={tr}
                    translateStatus={translateStatus}
                    variant="desktop"
                  />
                ))}
              </tbody>
            </table>
          </div>

          <div className={styles.mobileList}>
            {items.map((item) => (
              <AdminStudentAssignmentRow
                key={item.id}
                item={item}
                viewerTimezone={viewerTimezone}
                locale={locale}
                onOpenReview={onOpenReview}
                onOpenEdit={onOpenEdit}
                onOpenHistory={onOpenHistory}
                onToggleArchive={onToggleArchive}
                tr={tr}
                translateStatus={translateStatus}
                variant="mobile"
              />
            ))}
          </div>

          {meta.totalPages > 1 && (
            <div className={styles.paginationBar}>
              <span>
                {tr(
                  `Page ${meta.page} of ${meta.totalPages} (${meta.total} assignments)`,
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
      )}
    </section>
  );
}
