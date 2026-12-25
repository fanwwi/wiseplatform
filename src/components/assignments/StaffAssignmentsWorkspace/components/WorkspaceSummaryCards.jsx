"use client";

import styles from "../StaffAssignmentsWorkspace.module.css";

/**
 * Exactly two compact summary cards scoped strictly to the authenticated staff member:
 * 1. Student Assignments (with awaiting review / due this week secondary line)
 * 2. My Tasks (with due this week / overdue secondary line)
 */
export default function WorkspaceSummaryCards({
  activeTab,
  onSelectTab,
  assignmentsSummary,
  tasksSummary,
  tr,
}) {
  const totalAssignments = assignmentsSummary?.total ?? 0;
  const awaitingReview = assignmentsSummary?.pendingReview ?? 0;
  const assignmentsDueThisWeek = assignmentsSummary?.dueThisWeek ?? 0;

  const openTasks =
    tasksSummary?.open ??
    (tasksSummary?.byStatus?.PENDING ?? 0) +
      (tasksSummary?.byStatus?.IN_PROGRESS ?? 0);
  const tasksDueThisWeek = tasksSummary?.dueThisWeek ?? 0;
  const tasksOverdue = tasksSummary?.byStatus?.OVERDUE ?? 0;

  return (
    <section
      className={styles.summaryGrid}
      aria-label={tr("Workspace summary", "Сводка рабочего пространства")}
    >
      <button
        type="button"
        className={`${styles.summaryCard} ${
          activeTab === "assignments" ? styles.summaryCardActive : ""
        }`}
        onClick={() => onSelectTab("assignments")}
      >
        <div className={styles.summaryTop}>
          <span className={styles.summaryLabel}>
            {tr("Student Assignments", "Задания студентов")}
          </span>
          <strong className={styles.summaryValue}>{totalAssignments}</strong>
        </div>
        <div className={styles.summaryMeta}>
          <span className={awaitingReview > 0 ? styles.summaryHighlight : undefined}>
            {tr("Awaiting Review", "Ожидают проверки")}: {awaitingReview}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {tr("Due This Week", "На этой неделе")}: {assignmentsDueThisWeek}
          </span>
        </div>
      </button>

      <button
        type="button"
        className={`${styles.summaryCard} ${
          activeTab === "my-tasks" ? styles.summaryCardActive : ""
        }`}
        onClick={() => onSelectTab("my-tasks")}
      >
        <div className={styles.summaryTop}>
          <span className={styles.summaryLabel}>
            {tr("My Tasks", "Мои задачи")}
          </span>
          <strong className={styles.summaryValue}>{openTasks}</strong>
        </div>
        <div className={styles.summaryMeta}>
          <span>
            {tr("Due This Week", "На этой неделе")}: {tasksDueThisWeek}
          </span>
          {tasksOverdue > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span className={styles.summaryDanger}>
                {tr("Overdue", "Просрочено")}: {tasksOverdue}
              </span>
            </>
          )}
        </div>
      </button>
    </section>
  );
}
