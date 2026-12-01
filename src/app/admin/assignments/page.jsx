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
  Pencil,
  Users,
  Eye,
  Archive,
  FileText,
} from "lucide-react";

import styles from "../Admin.module.css";
import { useAdmin } from "../context/AdminContext";
import { ConfirmDialog, Modal, StatusBadge } from "../components/AdminUI";

const assignmentStatuses = [
  "All",
  "Draft",
  "Assigned",
  "In Progress",
  "Submitted",
  "Under Review",
  "Revision Required",
  "Completed",
  "Overdue",
];

const emptyForm = {
  title: "",
  description: "",
  category: "Essay Writing",
  curatorId: "",
  priority: "Medium",
  deadline: "2026-12-15",
  status: "Assigned",
  assignedStudentIds: [],
};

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
    settings,
    addAssignment,
    updateAssignment,
    archiveAssignment,
  } = useAdmin();

  const [statusFilter, setStatusFilter] = useState(
    initialStatus && assignmentStatuses.includes(initialStatus)
      ? initialStatus
      : "All",
  );
  const [showArchived, setShowArchived] = useState(false);
  const [search, setSearch] = useState("");
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editTarget, setEditTarget] = useState(null);
  const [assignTarget, setAssignTarget] = useState(null);
  const [selectedStudentIds, setSelectedStudentIds] = useState([]);
  const [submissionTarget, setSubmissionTarget] = useState(null);
  const [reviewStatus, setReviewStatus] = useState("Completed");
  const [reviewFeedback, setReviewFeedback] = useState("");
  const [archiveConfirm, setArchiveConfirm] = useState(null);
  const [form, setForm] = useState(emptyForm);

  const visiblePool = useMemo(
    () => assignments.filter((a) => Boolean(a.archived) === showArchived),
    [assignments, showArchived],
  );

  const filteredAssignments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return visiblePool.filter((item) => {
      const studentNames = (item.assignedStudentIds || [])
        .map((id) => students.find((s) => s.id === id)?.name || "")
        .join(" ");
      const matchesStatus =
        statusFilter === "All" || item.status === statusFilter;
      const matchesSearch =
        !q ||
        item.title.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        studentNames.toLowerCase().includes(q);
      return matchesStatus && matchesSearch;
    });
  }, [visiblePool, students, statusFilter, search]);

  const activePool = assignments.filter((a) => !a.archived);
  const counts = {
    total: activePool.length,
    pending: activePool.filter((a) =>
      ["Submitted", "Under Review", "Revision Required"].includes(a.status),
    ).length,
    completed: activePool.filter((a) => a.status === "Completed").length,
    overdue: activePool.filter((a) => a.status === "Overdue").length,
  };

  function openCreate() {
    setForm({
      ...emptyForm,
      category: settings.assignmentCategories[0] || "Essay Writing",
      curatorId: curators[0]?.id || "",
    });
    setShowCreateModal(true);
  }

  function openEdit(item) {
    setForm({
      title: item.title,
      description: item.description || "",
      category: item.category,
      curatorId: item.curatorId || "",
      priority: item.priority,
      deadline: item.deadline,
      status: item.status,
      assignedStudentIds: item.assignedStudentIds || [],
    });
    setEditTarget(item);
  }

  function openAssignStudents(item) {
    setSelectedStudentIds(item.assignedStudentIds || []);
    setAssignTarget(item);
  }

  function openSubmission(item) {
    setSubmissionTarget(item);
    setReviewStatus(item.status);
    setReviewFeedback(item.feedback || "");
  }

  function toggleStudent(id) {
    setSelectedStudentIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }

  function renderAssignedNames(ids = []) {
    if (!ids || ids.length === 0) {
      return <span style={{ color: "#94a3b8" }}>Unassigned</span>;
    }
    const names = ids
      .map((id) => students.find((s) => s.id === id)?.name)
      .filter(Boolean);
    if (names.length <= 2) return names.join(", ");
    return `${names[0]}, ${names[1]} +${names.length - 2}`;
  }

  return (
    <div>
      <section className={styles.pageHeader}>
        <div>
          <div className={styles.eyebrow}>
            <span className={styles.eyebrowDot} />
            CURRICULUM &amp; SUBMISSIONS
          </div>
          <h1>Assignments</h1>
          <p>
            Create tasks, assign cohorts, review student submissions, and manage
            all 8 workflow stages.
          </p>
        </div>

        <div className={styles.headerActions}>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={() => setShowArchived((p) => !p)}
          >
            <Archive size={15} />
            {showArchived ? "Active assignments" : "Archived"}
          </button>
          <button type="button" className={styles.primaryButton} onClick={openCreate}>
            <Plus size={16} />
            Create assignment
          </button>
        </div>
      </section>

      <section className={styles.statsGrid4}>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.primary}`}>
            <ClipboardList size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>Active Assignments</span>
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
            <span>Completed</span>
            <strong>{counts.completed}</strong>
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
            {assignmentStatuses.map((tab) => {
              const count =
                tab === "All"
                  ? visiblePool.length
                  : visiblePool.filter((a) => a.status === tab).length;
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
              placeholder="Search title, category, student..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>

        {filteredAssignments.length === 0 ? (
          <div className={styles.emptyState}>
            <ClipboardList size={30} />
            <h3>No assignments in this view</h3>
            <p>Change status filter or create a new assignment.</p>
          </div>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Title</th>
                  <th>Category</th>
                  <th>Assigned Students</th>
                  <th>Priority</th>
                  <th>Deadline</th>
                  <th>Status</th>
                  <th style={{ textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredAssignments.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <div className={styles.personMeta}>
                        <strong>{item.title}</strong>
                        <span>
                          {curators.find((c) => c.id === item.curatorId)?.name ||
                            "No reviewer"}
                        </span>
                      </div>
                    </td>
                    <td>{item.category}</td>
                    <td>{renderAssignedNames(item.assignedStudentIds)}</td>
                    <td>
                      <StatusBadge value={item.priority} />
                    </td>
                    <td>{item.deadline}</td>
                    <td>
                      <StatusBadge value={item.status} />
                    </td>
                    <td>
                      <div className={styles.rowActions}>
                        <button
                          type="button"
                          className={styles.smallButton}
                          onClick={() => openSubmission(item)}
                        >
                          <Eye size={13} />
                          Submission
                        </button>
                        <button
                          type="button"
                          className={styles.iconActionBtn}
                          title="Assign to students"
                          onClick={() => openAssignStudents(item)}
                        >
                          <Users size={14} />
                        </button>
                        <button
                          type="button"
                          className={styles.iconActionBtn}
                          title="Edit assignment"
                          onClick={() => openEdit(item)}
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          type="button"
                          className={`${styles.iconActionBtn} ${
                            !item.archived ? styles.iconActionDanger : ""
                          }`}
                          title={item.archived ? "Restore" : "Archive assignment"}
                          onClick={() => setArchiveConfirm(item)}
                        >
                          <Archive size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Create / Edit Assignment Modal */}
      {(showCreateModal || editTarget) && (
        <Modal
          title={editTarget ? "Edit Assignment" : "Create Assignment"}
          subtitle="Configure task details, deadline, priority, and workflow status."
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
                updateAssignment(editTarget.id, form);
                setEditTarget(null);
              } else {
                addAssignment(form);
                setShowCreateModal(false);
              }
            }}
          >
            <div className={styles.formField}>
              <label>Title *</label>
              <input
                required
                value={form.title}
                onChange={(e) =>
                  setForm((p) => ({ ...p, title: e.target.value }))
                }
                placeholder="e.g. UCAS Personal Statement Draft"
              />
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>Category</label>
                <select
                  value={form.category}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, category: e.target.value }))
                  }
                >
                  {settings.assignmentCategories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
              <div className={styles.formField}>
                <label>Reviewer Curator</label>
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
                  {assignmentStatuses
                    .filter((s) => s !== "All")
                    .map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                </select>
              </div>
            </div>

            <div className={styles.formField}>
              <label>Deadline</label>
              <input
                type="date"
                value={form.deadline}
                onChange={(e) =>
                  setForm((p) => ({ ...p, deadline: e.target.value }))
                }
              />
            </div>

            <div className={styles.formField}>
              <label>Instructions</label>
              <textarea
                value={form.description}
                onChange={(e) =>
                  setForm((p) => ({ ...p, description: e.target.value }))
                }
                placeholder="Expectations, formatting, and deliverables..."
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
                {editTarget ? "Save changes" : "Create assignment"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Assign to Students Modal */}
      {assignTarget && (
        <Modal
          title={`Assign to Students`}
          subtitle={assignTarget.title}
          onClose={() => setAssignTarget(null)}
        >
          <div className={styles.checkListBox}>
            {students
              .filter((s) => s.status === "Active")
              .map((stu) => (
                <label className={styles.checkListItem} key={stu.id}>
                  <span
                    style={{ display: "flex", alignItems: "center", gap: 10 }}
                  >
                    <input
                      type="checkbox"
                      checked={selectedStudentIds.includes(stu.id)}
                      onChange={() => toggleStudent(stu.id)}
                    />
                    <strong>{stu.name}</strong>
                  </span>
                  <span style={{ fontSize: 12, color: "#7d8ba0" }}>
                    {stu.group}
                  </span>
                </label>
              ))}
          </div>

          <div className={styles.modalActions}>
            <button
              type="button"
              className={styles.secondaryButton}
              onClick={() => setAssignTarget(null)}
            >
              Cancel
            </button>
            <button
              type="button"
              className={styles.primaryButton}
              onClick={() => {
                updateAssignment(assignTarget.id, {
                  assignedStudentIds: selectedStudentIds,
                  status:
                    assignTarget.status === "Draft" &&
                    selectedStudentIds.length > 0
                      ? "Assigned"
                      : assignTarget.status,
                });
                setAssignTarget(null);
              }}
            >
              Save assignment ({selectedStudentIds.length})
            </button>
          </div>
        </Modal>
      )}

      {/* View Submission & Review Modal */}
      {submissionTarget && (
        <Modal
          title="View Submission"
          subtitle={`${submissionTarget.title} · ${renderAssignedNames(
            submissionTarget.assignedStudentIds,
          )}`}
          onClose={() => setSubmissionTarget(null)}
          maxWidth={580}
        >
          <div
            style={{
              padding: 14,
              borderRadius: 11,
              background: "#f8fafd",
              border: "1px solid #e8edf5",
              marginBottom: 16,
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                fontSize: 12,
                color: "#7d8ba0",
                marginBottom: 8,
              }}
            >
              <span>
                Submitted:{" "}
                {submissionTarget.submittedAt || "Not yet submitted"}
              </span>
              {submissionTarget.submissionFile && (
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 5,
                    color: "#1769ea",
                    fontWeight: 600,
                  }}
                >
                  <FileText size={13} />
                  {submissionTarget.submissionFile}
                </span>
              )}
            </div>
            <p
              style={{
                margin: 0,
                fontSize: 13,
                color: "#27364b",
                lineHeight: 1.55,
              }}
            >
              {submissionTarget.submissionText ||
                "No student submission text uploaded yet."}
            </p>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              updateAssignment(submissionTarget.id, {
                status: reviewStatus,
                feedback: reviewFeedback,
              });
              setSubmissionTarget(null);
            }}
          >
            <div className={styles.formField}>
              <label>Update Status</label>
              <select
                value={reviewStatus}
                onChange={(e) => setReviewStatus(e.target.value)}
              >
                {assignmentStatuses
                  .filter((s) => s !== "All")
                  .map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
              </select>
            </div>
            <div className={styles.formField}>
              <label>Review Feedback</label>
              <textarea
                value={reviewFeedback}
                onChange={(e) => setReviewFeedback(e.target.value)}
                placeholder="Write feedback for the student..."
              />
            </div>

            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setSubmissionTarget(null)}
              >
                Close
              </button>
              <button type="submit" className={styles.primaryButton}>
                Save review
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Archive Confirmation */}
      {archiveConfirm && (
        <ConfirmDialog
          title={
            archiveConfirm.archived
              ? "Restore Assignment?"
              : "Archive Assignment?"
          }
          message={
            archiveConfirm.archived
              ? `Restore "${archiveConfirm.title}" back to the active assignments workspace.`
              : `Archiving "${archiveConfirm.title}" removes it from active assignment queues while keeping submission history.`
          }
          confirmLabel={archiveConfirm.archived ? "Restore" : "Archive"}
          danger={!archiveConfirm.archived}
          onCancel={() => setArchiveConfirm(null)}
          onConfirm={() => {
            archiveAssignment(archiveConfirm.id, !archiveConfirm.archived);
            setArchiveConfirm(null);
          }}
        />
      )}
    </div>
  );
}
