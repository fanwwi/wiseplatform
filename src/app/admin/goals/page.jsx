"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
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

const goalStatuses = [
  "Not Started",
  "In Progress",
  "Ready for Review",
  "Completed",
  "On Hold",
];

const emptyGoalForm = {
  title: "",
  description: "",
  studentId: "",
  curatorId: "",
  stage: "Discovery",
  priority: "High",
  weight: 20,
  targetDate: "2026-12-20",
  progress: 20,
  status: "In Progress",
  completionCriteria: "",
  milestonesText: "",
  notes: "",
};

export default function AdminGoalsPage() {
  const {
    goals,
    students,
    curators,
    assignments,
    addGoal,
    updateGoal,
    toggleGoalMilestone,
    confirmGoalCompletion,
  } = useAdmin();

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
  const readyCount = goals.filter(
    (g) => g.status === "Ready for Review" || g.status === "In Progress",
  ).length;

  function openCreate() {
    const firstStu = students.find((s) => s.status === "Active") || students[0];
    setForm({
      ...emptyGoalForm,
      studentId: firstStu?.id || "",
      curatorId: firstStu?.curatorId || curators[0]?.id || "",
    });
    setShowCreateModal(true);
  }

  function openEdit(goal) {
    setForm({
      title: goal.title,
      description: goal.description || "",
      studentId: goal.studentId,
      curatorId: goal.curatorId || "",
      stage: goal.stage,
      priority: goal.priority,
      weight: goal.weight ?? 20,
      targetDate: goal.targetDate,
      progress: goal.progress,
      status: goal.status,
      completionCriteria: goal.completionCriteria || "",
      milestonesText: (goal.milestones || []).map((m) => m.title).join("\n"),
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
            WEIGHTED ROADMAPS &amp; MILESTONES
          </div>
          <h1>Goals &amp; Plans</h1>
          <p>
            Manage individual admission roadmaps, goal weights, milestones, and
            curator/admin completion confirmation.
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
            <span>In Progress / Ready for Review</span>
            <strong>{readyCount}</strong>
          </div>
        </div>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.success}`}>
            <CheckCircle2 size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>Confirmed Completed</span>
            <strong>{completedCount}</strong>
          </div>
        </div>
      </section>

      <section className={styles.panelFlush}>
        <div className={styles.toolbar}>
          <div className={styles.filterGroup}>
            {["All", ...goalStatuses].map((tab) => (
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
                  <th>Goal Title &amp; Curator</th>
                  <th>Student</th>
                  <th>Stage</th>
                  <th>Weight</th>
                  <th>Priority</th>
                  <th>Target Date</th>
                  <th>Status</th>
                  <th style={{ textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredGoals.map((goal) => {
                  const student = students.find((s) => s.id === goal.studentId);
                  const cur = curators.find((c) => c.id === goal.curatorId);
                  return (
                    <tr key={goal.id}>
                      <td>
                        <div className={styles.personMeta}>
                          <strong>{goal.title}</strong>
                          <span>
                            {cur ? `Curator: ${cur.name}` : "Unassigned"} ·{" "}
                            {(goal.milestones || []).filter((m) => m.completed).length}/
                            {(goal.milestones || []).length} milestones
                          </span>
                        </div>
                      </td>
                      <td>
                        {student ? (
                          <Link
                            href={`/admin/students/${student.id}`}
                            className={styles.viewAll}
                          >
                            {student.name}
                          </Link>
                        ) : (
                          "Unknown"
                        )}
                      </td>
                      <td>
                        <span className={`${styles.badge} ${styles.badgeBlue}`}>
                          {goal.stage}
                        </span>
                      </td>
                      <td>
                        <strong>{goal.weight ?? 20}%</strong>
                      </td>
                      <td>
                        <StatusBadge value={goal.priority} />
                      </td>
                      <td>{goal.targetDate}</td>
                      <td>
                        <StatusBadge value={goal.status} />
                      </td>
                      <td>
                        <div className={styles.rowActions}>
                          {goal.status !== "Completed" && (
                            <button
                              type="button"
                              className={styles.smallButton}
                              style={{ color: "#199565", borderColor: "#bfe8d4" }}
                              onClick={() => confirmGoalCompletion(goal.id)}
                            >
                              <CheckCircle2 size={13} />
                              Confirm
                            </button>
                          )}
                          <button
                            type="button"
                            className={styles.iconActionBtn}
                            title="View goal details"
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
          subtitle="Weighted goals determine the student's overall progress when confirmed."
          onClose={() => {
            setShowCreateModal(false);
            setEditTarget(null);
          }}
          maxWidth={580}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!form.title.trim()) return;
              const lines = form.milestonesText
                .split("\n")
                .map((l) => l.trim())
                .filter(Boolean);
              const payload = {
                title: form.title,
                description: form.description,
                studentId: form.studentId,
                curatorId: form.curatorId,
                stage: form.stage,
                priority: form.priority,
                weight: Number(form.weight || 20),
                targetDate: form.targetDate,
                progress: Number(form.progress || 0),
                status: form.status,
                completionCriteria: form.completionCriteria,
                notes: form.notes,
                milestones: lines.map((line, i) => ({
                  id: editTarget?.milestones?.[i]?.id || `m-${Date.now()}-${i}`,
                  title: line,
                  completed: editTarget?.milestones?.[i]?.completed || false,
                  dueDate: form.targetDate,
                })),
              };
              if (editTarget) {
                updateGoal(editTarget.id, payload);
                setEditTarget(null);
              } else {
                addGoal(payload);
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
                <label>Responsible Curator</label>
                <select
                  value={form.curatorId}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, curatorId: e.target.value }))
                  }
                >
                  <option value="">Unassigned</option>
                  {curators.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className={styles.formGrid}>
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
              <div className={styles.formField}>
                <label>Status</label>
                <select
                  value={form.status}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, status: e.target.value }))
                  }
                >
                  {goalStatuses.map((s) => (
                    <option key={s} value={s}>
                      {s}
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
                <label>Weight (%)</label>
                <input
                  type="number"
                  min="5"
                  max="100"
                  value={form.weight}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, weight: e.target.value }))
                  }
                />
              </div>
            </div>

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
              <label>Completion Criteria</label>
              <input
                value={form.completionCriteria}
                onChange={(e) =>
                  setForm((p) => ({ ...p, completionCriteria: e.target.value }))
                }
                placeholder="Required verification criteria..."
              />
            </div>

            <div className={styles.formField}>
              <label>Milestones (one per line)</label>
              <textarea
                value={form.milestonesText}
                onChange={(e) =>
                  setForm((p) => ({ ...p, milestonesText: e.target.value }))
                }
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
          } · ${viewTarget.stage} · Weight ${viewTarget.weight ?? 20}%`}
          onClose={() => setViewTarget(null)}
          maxWidth={540}
        >
          <div className={styles.listStack}>
            <div className={styles.listRow}>
              <span style={{ color: "#7d8ba0", fontSize: 13 }}>Status</span>
              <StatusBadge value={viewTarget.status} />
            </div>
            <div className={styles.listRow}>
              <span style={{ color: "#7d8ba0", fontSize: 13 }}>Target Date</span>
              <strong style={{ fontSize: 13 }}>{viewTarget.targetDate}</strong>
            </div>
            <div className={styles.listRow}>
              <span style={{ color: "#7d8ba0", fontSize: 13 }}>Completion Criteria</span>
              <strong style={{ fontSize: 12.5, textAlign: "right" }}>
                {viewTarget.completionCriteria || "—"}
              </strong>
            </div>
          </div>

          {(viewTarget.milestones || []).length > 0 && (
            <div style={{ marginTop: 14 }}>
              <strong style={{ display: "block", fontSize: 12.5, marginBottom: 6 }}>
                Milestones
              </strong>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {viewTarget.milestones.map((m) => (
                  <label
                    key={m.id}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      padding: "6px 10px",
                      borderRadius: 8,
                      border: "1px solid #e8edf5",
                      fontSize: 12.5,
                      cursor: "pointer",
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={m.completed}
                      onChange={() => {
                        toggleGoalMilestone(viewTarget.id, m.id);
                        setViewTarget((prev) =>
                          prev
                            ? {
                                ...prev,
                                milestones: prev.milestones.map((item) =>
                                  item.id === m.id
                                    ? { ...item, completed: !item.completed }
                                    : item,
                                ),
                              }
                            : null,
                        );
                      }}
                    />
                    <span>{m.title}</span>
                  </label>
                ))}
              </div>
            </div>
          )}

          {assignments.filter((a) => a.goalId === viewTarget.id).length > 0 && (
            <div style={{ marginTop: 14 }}>
              <strong style={{ display: "block", fontSize: 12.5, marginBottom: 6 }}>
                Related Assignments
              </strong>
              {assignments
                .filter((a) => a.goalId === viewTarget.id)
                .map((a) => (
                  <div
                    key={a.id}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      fontSize: 12.5,
                      padding: "6px 0",
                    }}
                  >
                    <span>{a.title}</span>
                    <StatusBadge value={a.status} />
                  </div>
                ))}
            </div>
          )}

          {viewTarget.status !== "Completed" && (
            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.primaryButton}
                style={{ background: "#199565" }}
                onClick={() => {
                  confirmGoalCompletion(viewTarget.id);
                  setViewTarget(null);
                }}
              >
                <CheckCircle2 size={15} />
                Confirm Goal Completion
              </button>
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}
