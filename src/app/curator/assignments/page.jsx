"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ClipboardList,
  Clock3,
  CheckCircle2,
  AlertCircle,
  Search,
  Eye,
  FileText,
  ExternalLink,
  Layers,
  Send,
} from "lucide-react";

import styles from "../../admin/Admin.module.css";
import { useAdmin } from "../../admin/context/AdminContext";
import { Modal, StatusBadge } from "../../admin/components/AdminUI";

const assignmentStatuses = [
  "All",
  "Assigned",
  "In Progress",
  "Submitted",
  "Under Review",
  "Revision Required",
  "Approved",
  "Overdue",
];

export default function CuratorAssignmentsPage() {
  const {
    currentCurator,
    students,
    assignments,
    assignmentTemplates,
    goals,
    settings,
    assignTaskToStudents,
    reviewAssignment,
  } = useAdmin();

  const [viewTab, setViewTab] = useState("assigned"); // 'assigned' | 'templates'
  const [statusFilter, setStatusFilter] = useState("All");
  const [search, setSearch] = useState("");

  const [reviewTarget, setReviewTarget] = useState(null);
  const [reviewFeedback, setReviewFeedback] = useState("");

  const [assignModalTpl, setAssignModalTpl] = useState(null);
  const [assignForm, setAssignForm] = useState({
    title: "",
    description: "",
    category: "Essay Writing",
    priority: "Medium",
    goalId: "",
    defaultDeadline: "2026-12-18",
  });
  const [selectedIds, setSelectedIds] = useState([]);
  const [studentConfigs, setStudentConfigs] = useState({});

  const myStudents = useMemo(
    () =>
      students.filter(
        (s) => s.curatorId === currentCurator?.id && s.status === "Active",
      ),
    [students, currentCurator],
  );
  const myStudentIds = useMemo(
    () => new Set(myStudents.map((s) => s.id)),
    [myStudents],
  );

  const myAssignments = useMemo(
    () =>
      assignments.filter(
        (a) =>
          !a.archived &&
          (a.curatorId === currentCurator?.id || myStudentIds.has(a.studentId)),
      ),
    [assignments, currentCurator, myStudentIds],
  );

  const filteredAssignments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return myAssignments.filter((item) => {
      const stuId = item.studentId || item.assignedStudentIds?.[0];
      const stuName = students.find((s) => s.id === stuId)?.name || "";
      const matchesStatus =
        statusFilter === "All" || item.status === statusFilter;
      const matchesSearch =
        !q ||
        item.title.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        stuName.toLowerCase().includes(q);
      return matchesStatus && matchesSearch;
    });
  }, [myAssignments, students, statusFilter, search]);

  const activeTemplates = useMemo(() => {
    const q = search.trim().toLowerCase();
    return assignmentTemplates
      .filter((t) => !t.archived)
      .filter(
        (t) =>
          !q ||
          t.title.toLowerCase().includes(q) ||
          t.category.toLowerCase().includes(q),
      );
  }, [assignmentTemplates, search]);

  const myGoals = useMemo(
    () => goals.filter((g) => myStudentIds.has(g.studentId)),
    [goals, myStudentIds],
  );

  function openAssignFromLibrary(tpl = null) {
    setAssignForm({
      title: tpl?.title || "",
      description: tpl?.description || "",
      category:
        tpl?.category || settings.assignmentCategories[0] || "Essay Writing",
      priority: tpl?.priority || "Medium",
      goalId: "",
      defaultDeadline: "2026-12-18",
    });
    setSelectedIds([]);
    setStudentConfigs({});
    setAssignModalTpl(tpl || { id: "" });
  }

  function toggleStudent(stuId) {
    setSelectedIds((prev) => {
      if (prev.includes(stuId)) return prev.filter((id) => id !== stuId);
      setStudentConfigs((cfgs) => ({
        ...cfgs,
        [stuId]: cfgs[stuId] || {
          deadline: assignForm.defaultDeadline,
          personalInstruction: "",
        },
      }));
      return [...prev, stuId];
    });
  }

  if (!currentCurator) return null;

  const counts = {
    total: myAssignments.length,
    pending: myAssignments.filter((a) =>
      ["Submitted", "Under Review", "Revision Required"].includes(a.status),
    ).length,
    approved: myAssignments.filter((a) => a.status === "Approved").length,
    overdue: myAssignments.filter((a) => a.status === "Overdue").length,
  };

  return (
    <div>
      <section className={styles.pageHeader}>
        <div>
          <div className={styles.eyebrow}>
            <span className={styles.eyebrowDot} />
            CURATOR REVIEW &amp; ASSIGNMENT QUEUE
          </div>
          <h1>Assignments &amp; Reviews</h1>
          <p>
            Review submissions from your assigned students and assign tasks
            from the Admin-curated library.
          </p>
        </div>

        <button
          type="button"
          className={styles.primaryButton}
          onClick={() => openAssignFromLibrary(null)}
        >
          <Send size={15} />
          Assign to My Students
        </button>
      </section>

      <section className={styles.statsGrid4}>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.primary}`}>
            <ClipboardList size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>My Students&apos; Tasks</span>
            <strong>{counts.total}</strong>
          </div>
        </div>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.warning}`}>
            <Clock3 size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>Pending My Review</span>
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

      <div className={styles.tabsBar} role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={viewTab === "assigned"}
          className={`${styles.tabBtn} ${
            viewTab === "assigned" ? styles.tabBtnActive : ""
          }`}
          onClick={() => setViewTab("assigned")}
        >
          <ClipboardList size={15} />
          My Student Assignments ({myAssignments.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={viewTab === "templates"}
          className={`${styles.tabBtn} ${
            viewTab === "templates" ? styles.tabBtnActive : ""
          }`}
          onClick={() => setViewTab("templates")}
        >
          <Layers size={15} />
          Available Library Templates ({activeTemplates.length})
        </button>
      </div>

      {viewTab === "assigned" && (
        <section className={styles.panelFlush}>
          <div className={styles.toolbar}>
            <div className={styles.filterGroup}>
              {assignmentStatuses.map((tab) => (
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
                placeholder="Search task or assigned student..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>

          {filteredAssignments.length === 0 ? (
            <div className={styles.emptyState}>
              <ClipboardList size={28} />
              <h3>No matching assignments</h3>
            </div>
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Assignment</th>
                    <th>Student</th>
                    <th>Attempts</th>
                    <th>Deadline</th>
                    <th>Status</th>
                    <th style={{ textAlign: "right" }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredAssignments.map((item) => {
                    const stuId = item.studentId || item.assignedStudentIds?.[0];
                    const stu = students.find((s) => s.id === stuId);
                    return (
                      <tr key={item.id}>
                        <td>
                          <div className={styles.personMeta}>
                            <strong>{item.title}</strong>
                            <span>
                              {item.personalInstruction || item.category}
                            </span>
                          </div>
                        </td>
                        <td>
                          {stu ? (
                            <Link
                              href={`/curator/students/${stu.id}`}
                              className={styles.viewAll}
                            >
                              {stu.name}
                            </Link>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td>{(item.submissions || []).length}</td>
                        <td>{item.deadline}</td>
                        <td>
                          <StatusBadge value={item.status} />
                        </td>
                        <td style={{ textAlign: "right" }}>
                          <button
                            type="button"
                            className={styles.smallButton}
                            onClick={() => {
                              setReviewTarget(item);
                              setReviewFeedback(item.feedback || "");
                            }}
                          >
                            <Eye size={13} />
                            Review
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {viewTab === "templates" && (
        <section className={styles.panelFlush}>
          <div className={styles.toolbar}>
            <span style={{ fontSize: 13, color: "#64748b" }}>
              Read-only template library managed by Admin. Select any template to
              assign to your students.
            </span>
            <div className={styles.searchInputWrap}>
              <Search size={15} />
              <input
                type="text"
                placeholder="Search templates..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>

          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Template</th>
                  <th>Category</th>
                  <th>Priority</th>
                  <th>Default Days</th>
                  <th style={{ textAlign: "right" }}>Assign</th>
                </tr>
              </thead>
              <tbody>
                {activeTemplates.map((tpl) => (
                  <tr key={tpl.id}>
                    <td>
                      <div className={styles.personMeta}>
                        <strong>{tpl.title}</strong>
                        <span>{tpl.description}</span>
                      </div>
                    </td>
                    <td>{tpl.category}</td>
                    <td>
                      <StatusBadge value={tpl.priority} />
                    </td>
                    <td>{tpl.defaultDays} days</td>
                    <td style={{ textAlign: "right" }}>
                      <button
                        type="button"
                        className={styles.smallButton}
                        onClick={() => openAssignFromLibrary(tpl)}
                      >
                        <Send size={13} />
                        Assign to My Students
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Assign to My Students Modal */}
      {assignModalTpl && (
        <Modal
          title="Assign Task to My Students"
          subtitle="You can only assign tasks to students in your own mentorship roster."
          onClose={() => setAssignModalTpl(null)}
          maxWidth={680}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!assignForm.title.trim() || selectedIds.length === 0) return;
              assignTaskToStudents({
                templateId: assignModalTpl.id || "",
                title: assignForm.title,
                description: assignForm.description,
                category: assignForm.category,
                priority: assignForm.priority,
                curatorId: currentCurator.id,
                goalId: assignForm.goalId,
                assignedBy: currentCurator.name,
                studentConfigs: selectedIds.map((sid) => ({
                  studentId: sid,
                  deadline:
                    studentConfigs[sid]?.deadline || assignForm.defaultDeadline,
                  personalInstruction:
                    studentConfigs[sid]?.personalInstruction || "",
                })),
              });
              setAssignModalTpl(null);
            }}
          >
            <div className={styles.formField}>
              <label>Task Title *</label>
              <input
                required
                value={assignForm.title}
                onChange={(e) =>
                  setAssignForm((p) => ({ ...p, title: e.target.value }))
                }
              />
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>Category</label>
                <select
                  value={assignForm.category}
                  onChange={(e) =>
                    setAssignForm((p) => ({ ...p, category: e.target.value }))
                  }
                >
                  {settings.assignmentCategories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div className={styles.formField}>
                <label>Link to Student Goal (optional)</label>
                <select
                  value={assignForm.goalId}
                  onChange={(e) =>
                    setAssignForm((p) => ({ ...p, goalId: e.target.value }))
                  }
                >
                  <option value="">None</option>
                  {myGoals.map((g) => {
                    const stu = myStudents.find((s) => s.id === g.studentId);
                    return (
                      <option key={g.id} value={g.id}>
                        {stu?.name}: {g.title}
                      </option>
                    );
                  })}
                </select>
              </div>
            </div>

            <div className={styles.formField}>
              <label>
                Select Assigned Students ({selectedIds.length} selected)
              </label>
              <div
                style={{
                  maxHeight: 210,
                  overflowY: "auto",
                  border: "1px solid #e8edf5",
                  borderRadius: 10,
                  padding: 10,
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
                }}
              >
                {myStudents.map((stu) => {
                  const checked = selectedIds.includes(stu.id);
                  const cfg = studentConfigs[stu.id] || {
                    deadline: assignForm.defaultDeadline,
                    personalInstruction: "",
                  };
                  return (
                    <div
                      key={stu.id}
                      style={{
                        padding: 10,
                        borderRadius: 9,
                        border: "1px solid #edf2f8",
                        background: checked ? "#f5f9ff" : "#fff",
                      }}
                    >
                      <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleStudent(stu.id)}
                        />
                        <strong style={{ fontSize: 13 }}>{stu.name}</strong>
                        <span style={{ fontSize: 12, color: "#64748b" }}>
                          ({stu.major})
                        </span>
                      </label>
                      {checked && (
                        <div style={{ display: "grid", gridTemplateColumns: "150px 1fr", gap: 8, marginTop: 8 }}>
                          <input
                            type="date"
                            value={cfg.deadline}
                            onChange={(e) =>
                              setStudentConfigs((prev) => ({
                                ...prev,
                                [stu.id]: { ...cfg, deadline: e.target.value },
                              }))
                            }
                          />
                          <input
                            type="text"
                            placeholder={`Personal instruction for ${stu.name}...`}
                            value={cfg.personalInstruction}
                            onChange={(e) =>
                              setStudentConfigs((prev) => ({
                                ...prev,
                                [stu.id]: {
                                  ...cfg,
                                  personalInstruction: e.target.value,
                                },
                              }))
                            }
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setAssignModalTpl(null)}
              >
                Cancel
              </button>
              <button
                type="submit"
                className={styles.primaryButton}
                disabled={selectedIds.length === 0}
              >
                Assign ({selectedIds.length})
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Review Submission Modal */}
      {reviewTarget && (
        <Modal
          title={`Review: ${reviewTarget.title}`}
          subtitle={`Deadline: ${reviewTarget.deadline}`}
          onClose={() => setReviewTarget(null)}
          maxWidth={620}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {(reviewTarget.submissions || []).length === 0 ? (
              <p style={{ margin: 0, fontSize: 13, color: "#64748b" }}>
                No submission attempts uploaded yet.
              </p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 10, maxHeight: 220, overflowY: "auto" }}>
                {reviewTarget.submissions.map((sub) => (
                  <div
                    key={sub.id}
                    style={{
                      padding: 12,
                      borderRadius: 10,
                      background: "#f8fafd",
                      border: "1px solid #e8edf5",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5, color: "#64748b", marginBottom: 6 }}>
                      <strong>Attempt #{sub.attemptNumber}</strong>
                      <span>{sub.submittedAt}</span>
                    </div>
                    <p style={{ margin: "0 0 6px", fontSize: 13, color: "#1e293b" }}>
                      {sub.text || "No text response."}
                    </p>
                    {sub.externalLink && (
                      <a
                        href={sub.externalLink}
                        target="_blank"
                        rel="noreferrer"
                        style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12, color: "#1769ea" }}
                      >
                        <ExternalLink size={12} /> {sub.externalLink}
                      </a>
                    )}
                    {(sub.attachments || []).length > 0 && (
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
                        {sub.attachments.map((att) => (
                          <span key={att.id} className={`${styles.badge} ${styles.badgeBlue}`}>
                            <FileText size={11} style={{ marginRight: 4 }} />
                            {att.name}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            <div className={styles.formField} style={{ marginBottom: 0 }}>
              <label>Curator Feedback</label>
              <textarea
                value={reviewFeedback}
                onChange={(e) => setReviewFeedback(e.target.value)}
                placeholder="Write constructive feedback..."
              />
            </div>

            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setReviewTarget(null)}
              >
                Close
              </button>
              <button
                type="button"
                className={styles.primaryButton}
                style={{ background: "#dc5252" }}
                onClick={() => {
                  reviewAssignment(reviewTarget.id, {
                    decision: "Revision Required",
                    feedback: reviewFeedback,
                    reviewerName: currentCurator.name,
                  });
                  setReviewTarget(null);
                }}
              >
                Request Revision
              </button>
              <button
                type="button"
                className={styles.primaryButton}
                style={{ background: "#199565" }}
                onClick={() => {
                  reviewAssignment(reviewTarget.id, {
                    decision: "Approved",
                    feedback: reviewFeedback || "Approved by curator.",
                    reviewerName: currentCurator.name,
                  });
                  setReviewTarget(null);
                }}
              >
                Approve
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
