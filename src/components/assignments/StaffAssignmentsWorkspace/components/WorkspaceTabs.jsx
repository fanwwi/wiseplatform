"use client";

import styles from "../StaffAssignmentsWorkspace.module.css";

/**
 * Clean, understated two-tab navigation bar with semantic ARIA roles and keyboard support.
 */
export default function WorkspaceTabs({
  activeTab,
  onSelectTab,
  assignmentsCount,
  myTasksCount,
  tr,
}) {
  const handleKeyDown = (e) => {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      onSelectTab(activeTab === "assignments" ? "my-tasks" : "assignments");
    }
  };

  return (
    <div
      className={styles.tabsBar}
      role="tablist"
      aria-label={tr("Assignments sections", "Разделы заданий")}
      onKeyDown={handleKeyDown}
    >
      <button
        id="tab-student-assignments"
        type="button"
        role="tab"
        aria-selected={activeTab === "assignments"}
        aria-controls="panel-student-assignments"
        tabIndex={activeTab === "assignments" ? 0 : -1}
        className={`${styles.tabBtn} ${
          activeTab === "assignments" ? styles.tabBtnActive : ""
        }`}
        onClick={() => onSelectTab("assignments")}
      >
        <span>{tr("Student Assignments", "Задания студентов")}</span>
        <span className={styles.tabCount}>{assignmentsCount}</span>
      </button>

      <button
        id="tab-my-tasks"
        type="button"
        role="tab"
        aria-selected={activeTab === "my-tasks"}
        aria-controls="panel-my-tasks"
        tabIndex={activeTab === "my-tasks" ? 0 : -1}
        className={`${styles.tabBtn} ${
          activeTab === "my-tasks" ? styles.tabBtnActive : ""
        }`}
        onClick={() => onSelectTab("my-tasks")}
      >
        <span>{tr("My Tasks", "Мои задачи")}</span>
        <span className={styles.tabCount}>{myTasksCount}</span>
      </button>
    </div>
  );
}
