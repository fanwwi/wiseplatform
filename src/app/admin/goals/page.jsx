"use client";

import { useMemo, useState } from "react";
import {
  Target,
  CheckCircle2,
  Clock3,
  Plus,
  Search,
  Eye,
  Pencil,
} from "lucide-react";

import styles from "../Admin.module.css";
import { useAdmin } from "../context/AdminContext";
import { Modal, StatusBadge } from "../components/AdminUI";

const stages = [
  "Discovery",
  "Profile Building",
  "Testing",
  "Shortlisting",
  "Essays & Docs",
  "Submission",
];

const emptyGoalForm = {
  title: "",
  studentId: "",
  stage: "Discovery",
  priority: "High",
  targetDate: "2026-12-20",
  progress: 20,
  status: "In Progress",
  notes: "",
};

export default function AdminGoalsPage() {
  const { goals, students, addGoal, updateGoal } = useAdmin();

  const [statusFilter, setStatusFilter] = useState("All");
  const [stageFilter, setStageFilter] = useState("All");
  const [search, setSearch] = useState("");
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editTarget, setEditTarget] = useState(null);
  const [viewTarget, setViewTarget] = useState(null);
  const [form, setForm] = useState(emptyGoalForm);

  const filteredGoals = useMemo(() => {
    const q = search.trim().toLowerCase();
    return goals.filter((goal) => {
      const studentName =
        students.find((s) => s.id === goal.studentId)?.name || "";
      const matchesStatus =
        statusFilter === "All" || goal.status === statusFilter;
      const matchesStage =
        stageFilter === "All" || goal.stage === stageFilter;
      const matchesSearch =
        !q ||
        goal.title.toLowerCase().includes(q) ||
        goal.stage.toLowerCase().includes(q) ||
        studentName.toLowerCase().includes(q);
      return matchesStatus && matchesStage && matchesSearch;
    });
  }, [goals, students, statusFilter, stageFilter, search]);

  const completedCount = goals.filter((g) => g.status === "Completed").length;
  const inProgressCount = goals.filter(
    (g) => g.status === "In Progress" || g.status === "Under Review",
  ).length;

  function openCreate() {
    setForm({
      ...emptyGoalForm,
      studentId: students[0]?.id || "",
    });
    setShowCreateModal(true);
  }

  function openEdit(goal) {
    setForm({
      title: goal.title,
      studentId: goal.studentId,
      stage: goal.stage,
      priority: goal.priority,
      targetDate: goal.targetDate,
      progress: goal.progress,
      status: goal.status,
      notes: goal.notes || "",
    });
    setEditTarget(goal);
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
            Manage student admission milestones, priority levels, stages, and
            completion progress.
          </p>
        </div>

        <button type="button" className={styles.primaryButton} onClick={openCreate}>
          <Plus size={16} />
          Create goal
        </button>
      </section>

      <section className={styles.statsGrid3}>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.primary}`}>
            <Target size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>Total Goals</span>
            <strong>{goals.length}</strong>
          </div>
        </div>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.warning}`}>
            <Clock3 size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>Active / Under Review</span>
            <strong>{inProgressCount}</strong>
          </div>
        </div>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.success}`}>
            <CheckCircle2 size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>Completed Goals</span>
            <strong>{completedCount}</strong>
          </div>
        </div>
      </section>

      <section className={styles.panelFlush}>
        <div className={styles.toolbar}>
          <div className={styles.filterGroup}>
            {[
              "All",
              "Not Started",
              "In Progress",
              "Under Review",
              "Completed",
            ].map((tab) => (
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

          <div className={styles.controlsRight}>
            <select
              aria-label="Filter by admission stage"
              className={styles.selectInput}
              value={stageFilter}
              onChange={(e) => setStageFilter(e.target.value)}
            >
              <option value="All">All stages</option>
              {stages.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>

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
        </div>

        {filteredGoals.length === 0 ? (
          <div className={styles.emptyState}>
            <Target size={30} />
            <h3>No goals match your filters</h3>
            <p>Adjust status or stage filters, or create a new goal.</p>
          </div>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Goal Title</th>
                  <th>Student</th>
                  <th>Admission Stage</th>
                  <th>Priority</th>
                  <th>Target Date</th>
                  <th>Progress</th>
                  <th>Status</th>
                  <th style={{ textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredGoals.map((goal) => {
                  const student = students.find((s) => s.id === goal.studentId);
                  return (
                    <tr key={goal.id}>
                      <td>
                        <strong>{goal.title}</strong>
                      </td>
                      <td>{student?.name || "Unknown"}</td>
                      <td>
                        <span className={`${styles.badge} ${styles.badgeBlue}`}>
                          {goal.stage}
                        </span>
                      </td>
                      <td>
                        <StatusBadge value={goal.priority} />
                      </td>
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
                        <StatusBadge value={goal.status} />
                      </td>
                      <td>
                        <div className={styles.rowActions}>
                          <button
                            type="button"
                            className={styles.iconActionBtn}
                            title="View goal"
                            onClick={() => setViewTarget(goal)}
                          >
                            <Eye size={14} />
                          </button>
                          <button
                            type="button"
                            className={styles.iconActionBtn}
                            title="Edit goal"
                            onClick={() => openEdit(goal)}
                          >
                            <Pencil size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {(showCreateModal || editTarget) && (
        <Modal
          title={editTarget ? "Edit Goal" : "Create Student Goal"}
          subtitle="Define milestone target, admission stage, and progress."
          onClose={() => {
            setShowCreateModal(false);
            setEditTarget(null);
          }}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!form.title.trim()) return;
              if (editTarget) {
                updateGoal(editTarget.id, form);
                setEditTarget(null);
              } else {
                addGoal(form);
                setShowCreateModal(false);
              }
            }}
          >
            <div className={styles.formField}>
              <label>Goal Title *</label>
              <input
                required
                value={form.title}
                onChange={(e) =>
                  setForm((p) => ({ ...p, title: e.target.value }))
                }
                placeholder="e.g. Complete SAT Diagnostic Exam"
              />
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>Student</label>
                <select
                  value={form.studentId}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, studentId: e.target.value }))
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
                <label>Admission Stage</label>
                <select
                  value={form.stage}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, stage: e.target.value }))
                  }
                >
                  {stages.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>Priority</label>
                <select
                  value={form.priority}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, priority: e.target.value }))
                  }
                >
                  <option value="High">High</option>
                  <option value="Medium">Medium</option>
                  <option value="Low">Low</option>
                </select>
              </div>
              <div className={styles.formField}>
                <label>Status</label>
                <select
                  value={form.status}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, status: e.target.value }))
                  }
                >
                  <option value="Not Started">Not Started</option>
                  <option value="In Progress">In Progress</option>
                  <option value="Under Review">Under Review</option>
                  <option value="Completed">Completed</option>
                </select>
              </div>
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>Target Date</label>
                <input
                  type="date"
                  value={form.targetDate}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, targetDate: e.target.value }))
                  }
                />
              </div>
              <div className={styles.formField}>
                <label>Progress ({form.progress}%)</label>
                <input
                  type="range"
                  min="0"
                  max="100"
                  step="5"
                  value={form.progress}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, progress: e.target.value }))
                  }
                  style={{ minHeight: "auto", padding: 0, marginTop: 10 }}
                />
              </div>
            </div>

            <div className={styles.formField}>
              <label>Notes</label>
              <textarea
                value={form.notes}
                onChange={(e) =>
                  setForm((p) => ({ ...p, notes: e.target.value }))
                }
                placeholder="Milestone details and deliverables..."
              />
            </div>

            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => {
                  setShowCreateModal(false);
                  setEditTarget(null);
                }}
              >
                Cancel
              </button>
              <button type="submit" className={styles.primaryButton}>
                {editTarget ? "Save changes" : "Create goal"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {viewTarget && (
        <Modal
          title={viewTarget.title}
          subtitle={`${
            students.find((s) => s.id === viewTarget.studentId)?.name || "Student"
          } · ${viewTarget.stage}`}
          onClose={() => setViewTarget(null)}
          maxWidth={480}
        >
          <div className={styles.listStack}>
            <div className={styles.listRow}>
              <span style={{ color: "#7d8ba0", fontSize: 13 }}>Priority</span>
              <StatusBadge value={viewTarget.priority} />
            </div>
            <div className={styles.listRow}>
              <span style={{ color: "#7d8ba0", fontSize: 13 }}>Status</span>
              <StatusBadge value={viewTarget.status} />
            </div>
            <div className={styles.listRow}>
              <span style={{ color: "#7d8ba0", fontSize: 13 }}>Target Date</span>
              <strong style={{ fontSize: 13 }}>{viewTarget.targetDate}</strong>
            </div>
            <div className={styles.listRow}>
              <span style={{ color: "#7d8ba0", fontSize: 13 }}>Completion</span>
              <strong style={{ fontSize: 13 }}>{viewTarget.progress}%</strong>
            </div>
          </div>
          <p
            style={{
              margin: "14px 0 0",
              padding: 12,
              borderRadius: 10,
              background: "#f8fafd",
              border: "1px solid #e8edf5",
              fontSize: 13,
              color: "#334155",
            }}
          >
            {viewTarget.notes || "No additional milestone notes."}
          </p>
        </Modal>
      )}
    </div>
  );
}
