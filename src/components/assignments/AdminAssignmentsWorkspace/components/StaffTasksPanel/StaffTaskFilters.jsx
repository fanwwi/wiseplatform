"use client";

import { Search, SlidersHorizontal, X } from "lucide-react";
import styles from "../../AdminAssignmentsWorkspace.module.css";

/**
 * Compact filter toolbar for Admin Curator Tasks / Mentor Tasks.
 * Strictly scopes the staff selector to users of the configured role (CURATOR or MENTOR).
 */
export default function StaffTaskFilters({
  role,
  staffMembers,
  ownerFilter,
  onOwnerFilterChange,
  statusFilter,
  onStatusFilterChange,
  sourceFilter,
  onSourceFilterChange,
  priorityFilter,
  onPriorityFilterChange,
  deadlineFrom,
  onDeadlineFromChange,
  deadlineTo,
  onDeadlineToChange,
  searchInput,
  onSearchChange,
  showAdvanced,
  onToggleAdvanced,
  onResetFilters,
  tr,
}) {
  const isMentor = role === "MENTOR";
  const allStaffLabel = isMentor
    ? tr("All Mentors", "Все менторы")
    : tr("All Curators", "Все кураторы");
  const searchPlaceholder = isMentor
    ? tr("Search task, mentor, or student...", "Поиск задачи, ментора или студента...")
    : tr("Search task, curator, or student...", "Поиск задачи, куратора или студента...");

  const hasFilters = Boolean(
    ownerFilter ||
      statusFilter !== "ALL" ||
      sourceFilter !== "ALL" ||
      priorityFilter ||
      deadlineFrom ||
      deadlineTo ||
      searchInput.trim(),
  );

  const activeAdvancedCount =
    (sourceFilter !== "ALL" ? 1 : 0) +
    (priorityFilter ? 1 : 0) +
    (deadlineFrom || deadlineTo ? 1 : 0);

  return (
    <div className={styles.toolbar}>
      <div className={styles.toolbarRow}>
        <div className={styles.searchWrap}>
          <Search size={15} className={styles.searchIcon} aria-hidden="true" />
          <input
            type="search"
            className={styles.searchInput}
            value={searchInput}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
          />
        </div>

        <select
          className={styles.selectInput}
          value={ownerFilter}
          onChange={(e) => onOwnerFilterChange(e.target.value)}
          aria-label={allStaffLabel}
        >
          <option value="">{allStaffLabel}</option>
          {staffMembers.map((member) => (
            <option key={member.id} value={member.id}>
              {member.name}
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
          <option value="OPEN">{tr("Open / Active", "Активные")}</option>
          <option value="PENDING">{tr("Pending", "Ожидает")}</option>
          <option value="IN_PROGRESS">{tr("In Progress", "В работе")}</option>
          <option value="OVERDUE">{tr("Overdue", "Просрочено")}</option>
          <option value="COMPLETED">{tr("Completed", "Выполнено")}</option>
        </select>

        <button
          type="button"
          className={`${styles.secondaryBtn} ${showAdvanced || activeAdvancedCount > 0 ? styles.secondaryBtnActive : ""}`}
          onClick={onToggleAdvanced}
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
            value={sourceFilter}
            onChange={(e) => onSourceFilterChange(e.target.value)}
            aria-label={tr("Filter by task source", "Источник задачи")}
          >
            <option value="ALL">{tr("All Sources", "Все источники")}</option>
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

          <select
            className={styles.selectInput}
            value={priorityFilter}
            onChange={(e) => onPriorityFilterChange(e.target.value)}
            aria-label={tr("Filter by priority", "Приоритет")}
          >
            <option value="">{tr("All Priorities", "Все приоритеты")}</option>
            <option value="HIGH">{tr("High Priority", "Высокий приоритет")}</option>
            <option value="MEDIUM">{tr("Medium Priority", "Средний приоритет")}</option>
            <option value="LOW">{tr("Low Priority", "Низкий приоритет")}</option>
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
        </div>
      )}
    </div>
  );
}
