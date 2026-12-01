"use client";

import { Suspense, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  ClipboardList,
  Clock3,
  CheckCircle2,
  AlertCircle,
  Search,
  Plus,
  MessageSquare,
  Trash2,
  X,
} from "lucide-react";

import styles from "../Admin.module.css";
import { useAdmin } from "../context/AdminContext";

const statuses = [
  "All",
  "Pending Review",
  "In Progress",
  "Needs Revision",
  "Approved",
  "Overdue",
];

function getStatusClass(status) {
  switch (status) {
    case "Approved":
      return styles.badgeSuccess;
    case "Pending Review":
      return styles.badgeBlue;
    case "Needs Revision":
      return styles.badgeWarning;
    case "Overdue":
      return styles.badgeDanger;
    default:
      return styles.badgeMuted;
  }
}

export default function AdminAssignmentsPage() {
  return (
    <Suspense fallback={null}>
      <AdminAssignmentsContent />
    </Suspense>
  );
}

function AdminAssignmentsContent() {
  const searchParams = useSearchParams();
  const initialStatus = searchParams.get("status");
  const {
    assignments,
    students,
    curators,
    addAssignment,
    updateAssignment,
    deleteAssignment,
  } = useAdmin();

  const [statusFilter, setStatusFilter] = useState(
    initialStatus && statuses.includes(initialStatus) ? initialStatus : "All",
  );
  const [search, setSearch] = useState("");
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [reviewTarget, setReviewTarget] = useState(null);
  const [reviewStatus, setReviewStatus] = useState("Approved");
  const [reviewFeedback, setReviewFeedback] = useState("");
  const [form, setForm] = useState({
    title: "",
    studentId: students[0]?.id || "",
    curatorId: curators[0]?.id || "",
    category: "Essay Writing",
    deadline: "2026-12-15",
    priority: "High",
  });

  const filteredAssignments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return assignments.filter((item) => {
      const studentName =
        students.find((s) => s.id === item.studentId)?.name || "";
      const matchesStatus =
        statusFilter === "All" || item.status === statusFilter;
      const matchesSearch =
        !q ||
        item.title.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        studentName.toLowerCase().includes(q);
      return matchesStatus && matchesSearch;
    });
  }, [assignments, students, statusFilter, search]);

  const counts = {
    total: assignments.length,
    pending: assignments.filter((a) => a.status === "Pending Review").length,
    approved: assignments.filter((a) => a.status === "Approved").length,
    overdue: assignments.filter((a) => a.status === "Overdue").length,
  };

  function handleCreate(e) {
    e.preventDefault();
    if (!form.title.trim() || !form.studentId) return;
    addAssignment(form);
    setForm((prev) => ({ ...prev, title: "" }));
    setShowCreateModal(false);
  }

  function openReview(item) {
    setReviewTarget(item);
    setReviewStatus(item.status);
    setReviewFeedback(item.feedback || "");
  }

  function handleReviewSubmit(e) {
    e.preventDefault();
    if (!reviewTarget) return;
    updateAssignment(reviewTarget.id, {
      status: reviewStatus,
      feedback: reviewFeedback,
    });
    setReviewTarget(null);
  }

  const getStudent = (id) => students.find((s) => s.id === id);
  const getCurator = (id) => curators.find((c) => c.id === id);

  return (
    <div>
      <section className={styles.pageHeader}>
        <div>
          <div className={styles.eyebrow}>
            <span className={styles.eyebrowDot} />
            CURRICULUM &amp; REVIEW
          </div>
          <h1>Assignments</h1>
          <p>
            Oversee student deliverables, review queues, curator feedback, and
            overdue tasks.
          </p>
        </div>

        <button
          type="button"
          className={styles.primaryButton}
          onClick={() => setShowCreateModal(true)}
        >
          <Plus size={16} />
          Create assignment
        </button>
      </section>

      <section className={styles.statsGrid4}>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.primary}`}>
            <ClipboardList size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>Total Assignments</span>
            <strong>{counts.total}</strong>
          </div>
        </div>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.warning}`}>
            <Clock3 size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>Pending Review</span>
            <strong>{counts.pending}</strong>
          </div>
        </div>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.success}`}>
            <CheckCircle2 size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>Approved</span>
            <strong>{counts.approved}</strong>
          </div>
        </div>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.danger}`}>
            <AlertCircle size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>Overdue</span>
            <strong>{counts.overdue}</strong>
          </div>
        </div>
      </section>

      <section className={styles.panelFlush}>
        <div className={styles.toolbar}>
          <div className={styles.filterGroup}>
            {statuses.map((tab) => {
              const count =
                tab === "All"
                  ? assignments.length
                  : assignments.filter((a) => a.status === tab).length;
              return (
                <button
                  key={tab}
                  type="button"
                  className={`${styles.filterPill} ${
                    statusFilter === tab ? styles.filterPillActive : ""
                  }`}
                  onClick={() => setStatusFilter(tab)}
                >
                  {tab}
                  <span className={styles.filterCount}>{count}</span>
                </button>
              );
            })}
          </div>

          <div className={styles.searchInputWrap}>
            <Search size={15} />
            <input
              type="text"
              placeholder="Search task or student..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>

        {filteredAssignments.length === 0 ? (
          <div className={styles.emptyState}>
            <ClipboardList size={30} />
            <h3>No assignments found</h3>
            <p>Adjust your filters or create a new assignment.</p>
          </div>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Assignment</th>
                  <th>Student</th>
                  <th>Curator</th>
                  <th>Deadline</th>
                  <th>Priority</th>
                  <th>Status</th>
                  <th style={{ textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredAssignments.map((item) => {
                  const student = getStudent(item.studentId);
                  const curator = getCurator(item.curatorId);
                  return (
                    <tr key={item.id}>
                      <td>
                        <div className={styles.personMeta}>
                          <strong>{item.title}</strong>
                          <span>{item.category}</span>
                        </div>
                      </td>
                      <td>{student?.name || "Unknown"}</td>
                      <td>
                        {curator?.name || (
                          <span style={{ color: "#c97d14", fontWeight: 600 }}>
                            Unassigned
                          </span>
                        )}
                      </td>
                      <td>{item.deadline}</td>
                      <td>
                        <span
                          className={`${styles.badge} ${
                            item.priority === "High"
                              ? styles.badgeDanger
                              : item.priority === "Medium"
                                ? styles.badgeWarning
                                : styles.badgeMuted
                          }`}
                        >
                          {item.priority}
                        </span>
                      </td>
                      <td>
                        <span
                          className={`${styles.badge} ${getStatusClass(
                            item.status,
                          )}`}
                        >
                          {item.status}
                        </span>
                      </td>
                      <td>
                        <div className={styles.rowActions}>
                          <button
                            type="button"
                            className={styles.smallButton}
                            onClick={() => openReview(item)}
                          >
                            <MessageSquare size={13} />
                            Review
                          </button>
                          <button
                            type="button"
                            className={`${styles.iconActionBtn} ${styles.iconActionDanger}`}
                            aria-label={`Delete ${item.title}`}
                            onClick={() => deleteAssignment(item.id)}
                          >
                            <Trash2 size={14} />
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

      {/* Create Assignment Modal */}
      {showCreateModal && (
        <div
          className={styles.modalOverlay}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setShowCreateModal(false);
          }}
        >
          <form className={styles.modal} onSubmit={handleCreate}>
            <div className={styles.modalHeader}>
              <div>
                <h2>Create Assignment</h2>
                <p>Assign a new task to a student and curator.</p>
              </div>
              <button
                type="button"
                className={styles.modalClose}
                onClick={() => setShowCreateModal(false)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <div className={styles.formField}>
              <label>Title *</label>
              <input
                required
                value={form.title}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, title: e.target.value }))
                }
                placeholder="e.g. Supplemental Essay — Stanford"
              />
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>Student</label>
                <select
                  value={form.studentId}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, studentId: e.target.value }))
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
                <label>Reviewer Curator</label>
                <select
                  value={form.curatorId}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, curatorId: e.target.value }))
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
                <label>Category</label>
                <select
                  value={form.category}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, category: e.target.value }))
                  }
                >
                  <option value="Essay Writing">Essay Writing</option>
                  <option value="University Research">University Research</option>
                  <option value="Test Preparation">Test Preparation</option>
                  <option value="Financial Aid">Financial Aid</option>
                  <option value="Documents">Documents</option>
                </select>
              </div>
              <div className={styles.formField}>
                <label>Priority</label>
                <select
                  value={form.priority}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, priority: e.target.value }))
                  }
                >
                  <option value="High">High</option>
                  <option value="Medium">Medium</option>
                  <option value="Low">Low</option>
                </select>
              </div>
            </div>

            <div className={styles.formField}>
              <label>Deadline</label>
              <input
                type="date"
                value={form.deadline}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, deadline: e.target.value }))
                }
              />
            </div>

            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setShowCreateModal(false)}
              >
                Cancel
              </button>
              <button type="submit" className={styles.primaryButton}>
                <Plus size={16} />
                Create assignment
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Review Modal */}
      {reviewTarget && (
        <div
          className={styles.modalOverlay}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setReviewTarget(null);
          }}
        >
          <form className={styles.modal} onSubmit={handleReviewSubmit}>
            <div className={styles.modalHeader}>
              <div>
                <h2>Review Assignment</h2>
                <p>
                  {reviewTarget.title} ·{" "}
                  {getStudent(reviewTarget.studentId)?.name}
                </p>
              </div>
              <button
                type="button"
                className={styles.modalClose}
                onClick={() => setReviewTarget(null)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <div className={styles.formField}>
              <label>Review Status</label>
              <select
                value={reviewStatus}
                onChange={(e) => setReviewStatus(e.target.value)}
              >
                <option value="Approved">Approved</option>
                <option value="Pending Review">Pending Review</option>
                <option value="Needs Revision">Needs Revision</option>
                <option value="In Progress">In Progress</option>
                <option value="Overdue">Overdue</option>
              </select>
            </div>

            <div className={styles.formField}>
              <label>Admin / Curator Feedback</label>
              <textarea
                value={reviewFeedback}
                onChange={(e) => setReviewFeedback(e.target.value)}
                placeholder="Write constructive feedback for the student..."
              />
            </div>

            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setReviewTarget(null)}
              >
                Cancel
              </button>
              <button type="submit" className={styles.primaryButton}>
                Save review
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
