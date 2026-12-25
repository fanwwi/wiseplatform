"use client";

import { Plus } from "lucide-react";
import styles from "../StaffAssignmentsWorkspace.module.css";

export default function AssignmentsHeader({
  activeTab,
  canCreateAssignment,
  onCreateAssignment,
  onAddTask,
  tr,
}) {
  return (
    <header className={styles.header}>
      <div className={styles.headerText}>
        <h1 className={styles.title}>{tr("Assignments", "Задания")}</h1>
        <p className={styles.subtitle}>
          {tr(
            "Manage your students' assignments and personal tasks.",
            "Управляйте заданиями ваших студентов и личными задачами.",
          )}
        </p>
      </div>

      {activeTab === "assignments" ? (
        <button
          type="button"
          className={styles.primaryBtn}
          disabled={!canCreateAssignment}
          onClick={onCreateAssignment}
        >
          <Plus size={16} aria-hidden="true" />
          <span>{tr("Create Assignment", "Создать задание")}</span>
        </button>
      ) : (
        <button
          type="button"
          className={styles.primaryBtn}
          onClick={onAddTask}
        >
          <Plus size={16} aria-hidden="true" />
          <span>{tr("Add Task", "Добавить задачу")}</span>
        </button>
      )}
    </header>
  );
}
