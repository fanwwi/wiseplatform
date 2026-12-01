"use client";

import { useMemo, useState } from "react";
import {
  Target,
  CheckCircle2,
  Clock3,
  Layers,
  Plus,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";

import styles from "../Admin.module.css";
import { useAdmin } from "../context/AdminContext";

export default function AdminGoalsPage() {
  const {
    goals,
    goalTemplates,
    students,
    addGoal,
    updateGoal,
    addGoalTemplate,
  } = useAdmin();

  const [activeTab, setActiveTab] = useState("plans");
  const [statusFilter, setStatusFilter] = useState("All");
  const [search, setSearch] = useState("");
  const [showAddGoalModal, setShowAddGoalModal] = useState(false);
  const [showTemplateModal, setShowTemplateModal] = useState(false);
  const [editGoal, setEditGoal] = useState(null);
  const [editProgress, setEditProgress] = useState(0);

  const [goalForm, setGoalForm] = useState({
    title: "",
    studentId: students[0]?.id || "",
    category: "Foundation",
    progress: 20,
    targetDate: "2026-12-28",
  });

  const [templateForm, setTemplateForm] = useState({
    title: "",
    category: "Essays",
    defaultWeeks: 4,
    description: "",
  });

  const filteredGoals = useMemo(() => {
    const q = search.trim().toLowerCase();
    return goals.filter((goal) => {
      const studentName =
        students.find((s) => s.id === goal.studentId)?.name || "";
      const matchesStatus =
        statusFilter === "All" || goal.status === statusFilter;
      const matchesSearch =
        !q ||
        goal.title.toLowerCase().includes(q) ||
        goal.category.toLowerCase().includes(q) ||
        studentName.toLowerCase().includes(q);
      return matchesStatus && matchesSearch;
    });
  }, [goals, students, statusFilter, search]);

  const completedGoalsCount = goals.filter(
    (g) => g.status === "Completed",
  ).length;
  const inProgressCount = goals.filter(
    (g) => g.status === "In Progress",
  ).length;

  function handleAddGoal(e) {
    e.preventDefault();
    if (!goalForm.title.trim()) return;
    addGoal(goalForm);
    setGoalForm((prev) => ({ ...prev, title: "" }));
    setShowAddGoalModal(false);
  }

  function handleAddTemplate(e) {
    e.preventDefault();
    if (!templateForm.title.trim()) return;
    addGoalTemplate(templateForm);
    setTemplateForm({
      title: "",
      category: "Essays",
      defaultWeeks: 4,
      description: "",
    });
    setShowTemplateModal(false);
  }

  function handleSaveGoalProgress(e) {
    e.preventDefault();
    if (!editGoal) return;
    updateGoal(editGoal.id, { progress: Number(editProgress) });
    setEditGoal(null);
  }

  return (
    <div>
      <section className={styles.pageHeader}>
        <div>
          <div className={styles.eyebrow}>
            <span className={styles.eyebrowDot} />
            ROADMAPS &amp; MILESTONES
          </div>
          <h1>Goals &amp; Plans</h1>
          <p>
            Track individual student milestones and standardize admissions
            roadmap templates.
          </p>
        </div>

        <div className={styles.headerActions}>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={() => setShowTemplateModal(true)}
          >
            <Layers size={15} />
            New template
          </button>
          <button
            type="button"
            className={styles.primaryButton}
            onClick={() => setShowAddGoalModal(true)}
          >
            <Plus size={16} />
            Add student goal
          </button>
        </div>
      </section>

      <section className={styles.statsGrid3}>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.primary}`}>
            <Target size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>Active Student Goals</span>
            <strong>{goals.length}</strong>
          </div>
        </div>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.success}`}>
            <CheckCircle2 size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>Completed Milestones</span>
            <strong>{completedGoalsCount}</strong>
          </div>
        </div>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.warning}`}>
            <Clock3 size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>In Progress</span>
            <strong>{inProgressCount}</strong>
          </div>
        </div>
      </section>

      {/* Tabs Switch */}
      <div
        style={{
          display: "flex",
          gap: 8,
          marginBottom: 16,
        }}
      >
        <button
          type="button"
          className={`${styles.filterPill} ${
            activeTab === "plans" ? styles.filterPillActive : ""
          }`}
          style={{
            background: activeTab === "plans" ? "#eaf2ff" : "#ffffff",
            border: "1px solid #e8edf5",
          }}
          onClick={() => setActiveTab("plans")}
        >
          Student Plans ({goals.length})
        </button>
        <button
          type="button"
          className={`${styles.filterPill} ${
            activeTab === "templates" ? styles.filterPillActive : ""
          }`}
          style={{
            background: activeTab === "templates" ? "#eaf2ff" : "#ffffff",
            border: "1px solid #e8edf5",
          }}
          onClick={() => setActiveTab("templates")}
        >
          Roadmap Templates ({goalTemplates.length})
        </button>
      </div>

      {activeTab === "plans" ? (
        <section className={styles.panelFlush}>
          <div className={styles.toolbar}>
            <div className={styles.filterGroup}>
              {["All", "Completed", "In Progress", "Not Started"].map((tab) => (
                <button
                  key={tab}
                  type="button"
                  className={`${styles.filterPill} ${
                    statusFilter === tab ? styles.filterPillActive : ""
                  }`}
                  onClick={() => setStatusFilter(tab)}
                >
                  {tab}
                </button>
              ))}
            </div>

            <div className={styles.searchInputWrap}>
              <Search size={15} />
              <input
                type="text"
                placeholder="Search goal or student..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>

          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Milestone Goal</th>
                  <th>Student</th>
                  <th>Category</th>
                  <th>Target Date</th>
                  <th>Progress</th>
                  <th>Status</th>
                  <th style={{ textAlign: "right" }}>Update</th>
                </tr>
              </thead>
              <tbody>
                {filteredGoals.map((goal) => {
                  const student = students.find((s) => s.id === goal.studentId);
                  return (
                    <tr key={goal.id}>
                      <td>
                        <strong style={{ color: "#172b4d" }}>
                          {goal.title}
                        </strong>
                      </td>
                      <td>{student?.name || "Unknown"}</td>
                      <td>{goal.category}</td>
                      <td>{goal.targetDate}</td>
                      <td>
                        <div className={styles.progressMiniWrap}>
                          <div className={styles.progressMiniTrack}>
                            <div
                              className={styles.progressMiniFill}
                              style={{
                                width: `${goal.progress}%`,
                                background:
                                  goal.progress === 100 ? "#199565" : "#1769ea",
                              }}
                            />
                          </div>
                          <span className={styles.progressMiniLabel}>
                            {goal.progress}%
                          </span>
                        </div>
                      </td>
                      <td>
                        <span
                          className={`${styles.badge} ${
                            goal.status === "Completed"
                              ? styles.badgeSuccess
                              : goal.status === "In Progress"
                                ? styles.badgeBlue
                                : styles.badgeMuted
                          }`}
                        >
                          {goal.status}
                        </span>
                      </td>
                      <td>
                        <div className={styles.rowActions}>
                          <button
                            type="button"
                            className={styles.smallButton}
                            onClick={() => {
                              setEditGoal(goal);
                              setEditProgress(goal.progress);
                            }}
                          >
                            <SlidersHorizontal size={13} />
                            Adjust
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ) : (
        <section className={styles.twoColGrid}>
          {goalTemplates.map((tpl) => (
            <article className={styles.cardBox} key={tpl.id}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <span className={`${styles.badge} ${styles.badgeBlue}`}>
                  {tpl.category}
                </span>
                <span style={{ fontSize: 12, color: "#7d8ba0" }}>
                  ~{tpl.defaultWeeks} weeks
                </span>
              </div>
              <div>
                <h3
                  style={{
                    margin: "0 0 6px",
                    color: "#172b4d",
                    fontSize: 16,
                  }}
                >
                  {tpl.title}
                </h3>
                <p
                  style={{
                    margin: 0,
                    color: "#64748b",
                    fontSize: 13,
                    lineHeight: 1.5,
                  }}
                >
                  {tpl.description}
                </p>
              </div>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  paddingTop: 10,
                  borderTop: "1px solid #f0f3f8",
                  fontSize: 12,
                  color: "#7d8ba0",
                }}
              >
                <span>Used by {tpl.activeStudentsUsing} active students</span>
                <button
                  type="button"
                  className={styles.smallButton}
                  onClick={() => {
                    setGoalForm((prev) => ({
                      ...prev,
                      title: tpl.title,
                      category: tpl.category,
                    }));
                    setShowAddGoalModal(true);
                  }}
                >
                  Assign to student
                </button>
              </div>
            </article>
          ))}
        </section>
      )}

      {/* Add Student Goal Modal */}
      {showAddGoalModal && (
        <div
          className={styles.modalOverlay}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setShowAddGoalModal(false);
          }}
        >
          <form className={styles.modal} onSubmit={handleAddGoal}>
            <div className={styles.modalHeader}>
              <div>
                <h2>Add Goal to Student Plan</h2>
                <p>Assign a milestone target to an enrolled student.</p>
              </div>
              <button
                type="button"
                className={styles.modalClose}
                onClick={() => setShowAddGoalModal(false)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <div className={styles.formField}>
              <label>Goal Title *</label>
              <input
                required
                value={goalForm.title}
                onChange={(e) =>
                  setGoalForm((prev) => ({ ...prev, title: e.target.value }))
                }
                placeholder="e.g. Complete SAT Mock Diagnostics"
              />
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>Student</label>
                <select
                  value={goalForm.studentId}
                  onChange={(e) =>
                    setGoalForm((prev) => ({
                      ...prev,
                      studentId: e.target.value,
                    }))
                  }
                >
                  {students
                    .filter((s) => s.status === "Active")
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                </select>
              </div>

              <div className={styles.formField}>
                <label>Category</label>
                <select
                  value={goalForm.category}
                  onChange={(e) =>
                    setGoalForm((prev) => ({
                      ...prev,
                      category: e.target.value,
                    }))
                  }
                >
                  <option value="Foundation">Foundation</option>
                  <option value="Tests">Tests</option>
                  <option value="Essays">Essays</option>
                  <option value="Research">Research</option>
                  <option value="Portfolio">Portfolio</option>
                  <option value="Financial Aid">Financial Aid</option>
                </select>
              </div>
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>Initial Progress (%)</label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={goalForm.progress}
                  onChange={(e) =>
                    setGoalForm((prev) => ({
                      ...prev,
                      progress: e.target.value,
                    }))
                  }
                />
              </div>
              <div className={styles.formField}>
                <label>Target Date</label>
                <input
                  type="date"
                  value={goalForm.targetDate}
                  onChange={(e) =>
                    setGoalForm((prev) => ({
                      ...prev,
                      targetDate: e.target.value,
                    }))
                  }
                />
              </div>
            </div>

            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setShowAddGoalModal(false)}
              >
                Cancel
              </button>
              <button type="submit" className={styles.primaryButton}>
                <Plus size={16} />
                Add goal
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add Template Modal */}
      {showTemplateModal && (
        <div
          className={styles.modalOverlay}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setShowTemplateModal(false);
          }}
        >
          <form className={styles.modal} onSubmit={handleAddTemplate}>
            <div className={styles.modalHeader}>
              <div>
                <h2>Create Goal Template</h2>
                <p>Reusable milestone blueprint for student cohorts.</p>
              </div>
              <button
                type="button"
                className={styles.modalClose}
                onClick={() => setShowTemplateModal(false)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <div className={styles.formField}>
              <label>Template Title *</label>
              <input
                required
                value={templateForm.title}
                onChange={(e) =>
                  setTemplateForm((prev) => ({
                    ...prev,
                    title: e.target.value,
                  }))
                }
                placeholder="e.g. Early Action Application Pack"
              />
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>Category</label>
                <input
                  value={templateForm.category}
                  onChange={(e) =>
                    setTemplateForm((prev) => ({
                      ...prev,
                      category: e.target.value,
                    }))
                  }
                />
              </div>
              <div className={styles.formField}>
                <label>Duration (Weeks)</label>
                <input
                  type="number"
                  min="1"
                  max="24"
                  value={templateForm.defaultWeeks}
                  onChange={(e) =>
                    setTemplateForm((prev) => ({
                      ...prev,
                      defaultWeeks: e.target.value,
                    }))
                  }
                />
              </div>
            </div>

            <div className={styles.formField}>
              <label>Description</label>
              <textarea
                value={templateForm.description}
                onChange={(e) =>
                  setTemplateForm((prev) => ({
                    ...prev,
                    description: e.target.value,
                  }))
                }
                placeholder="Describe expected outcomes..."
              />
            </div>

            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setShowTemplateModal(false)}
              >
                Cancel
              </button>
              <button type="submit" className={styles.primaryButton}>
                Create template
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Adjust Goal Modal */}
      {editGoal && (
        <div
          className={styles.modalOverlay}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setEditGoal(null);
          }}
        >
          <form className={styles.modal} onSubmit={handleSaveGoalProgress}>
            <div className={styles.modalHeader}>
              <div>
                <h2>Update Goal Progress</h2>
                <p>{editGoal.title}</p>
              </div>
              <button
                type="button"
                className={styles.modalClose}
                onClick={() => setEditGoal(null)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <div className={styles.formField}>
              <label>Completion ({editProgress}%)</label>
              <input
                type="range"
                min="0"
                max="100"
                step="5"
                value={editProgress}
                onChange={(e) => setEditProgress(e.target.value)}
                style={{ minHeight: "auto", padding: 0 }}
              />
            </div>

            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setEditGoal(null)}
              >
                Cancel
              </button>
              <button type="submit" className={styles.primaryButton}>
                Save progress
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
