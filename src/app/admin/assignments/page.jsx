"use client";

import { Suspense, useMemo, useState } from "react";
import Link from "next/link";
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
  Copy,
  History,
  FolderPlus,
  ExternalLink,
  Layers,
  Send,
} from "lucide-react";

import styles from "../Admin.module.css";
import { useAdmin } from "../context/AdminContext";
import { ConfirmDialog, Modal, StatusBadge } from "../components/AdminUI";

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
    assignmentTemplates,
    assignmentHistory,
    students,
    curators,
    goals,
    settings,
    addAssignmentTemplate,
    updateAssignmentTemplate,
    duplicateAssignmentTemplate,
    archiveAssignmentTemplate,
    addAssignmentCategory,
    assignTaskToStudents,
    updateAssignment,
    archiveAssignment,
    reviewAssignment,
  } = useAdmin();

  const [viewTab, setViewTab] = useState("assigned"); // 'assigned' | 'templates' | 'history'
  const [statusFilter, setStatusFilter] = useState(
    initialStatus && assignmentStatuses.includes(initialStatus)
      ? initialStatus
      : "All",
  );
  const [showArchived, setShowArchived] = useState(false);
  const [search, setSearch] = useState("");

  // Category modal
  const [showCategoryModal, setShowCategoryModal] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState("");

  // Template Create/Edit Modal
  const [showTemplateModal, setShowTemplateModal] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState(null);
  const [templateForm, setTemplateForm] = useState({
    title: "",
    description: "",
    category: "Essay Writing",
    priority: "Medium",
    defaultDays: 7,
  });

  // Assign from Template / Custom Modal (per-student deadline, personal instruction, group select, goal link)
  const [showAssignWizard, setShowAssignWizard] = useState(false);
  const [wizardForm, setWizardForm] = useState({
    templateId: "",
    title: "",
    description: "",
    category: "Essay Writing",
    priority: "Medium",
    curatorId: "",
    goalId: "",
    defaultDeadline: "2026-12-18",
  });
  const [selectedStudentIds, setSelectedStudentIds] = useState([]);
  const [studentConfigs, setStudentConfigs] = useState({}); // { [stuId]: { deadline, personalInstruction } }

  // Edit single student assignment (isolated — does NOT affect others)
  const [editAssignmentTarget, setEditAssignmentTarget] = useState(null);
  const [editAsgForm, setEditAsgForm] = useState({
    title: "",
    description: "",
    personalInstruction: "",
    category: "Essay Writing",
    curatorId: "",
    goalId: "",
    priority: "Medium",
    deadline: "",
    status: "Assigned",
  });

  // Review Submission Modal
  const [submissionTarget, setSubmissionTarget] = useState(null);
  const [reviewFeedback, setReviewFeedback] = useState("");

  // Archive Confirmation
  const [archiveConfirm, setArchiveConfirm] = useState(null); // { kind: 'assignment' | 'template', item }

  const activeStudents = useMemo(
    () => students.filter((s) => s.status === "Active"),
    [students],
  );

  const visibleAssignments = useMemo(
    () => assignments.filter((a) => Boolean(a.archived) === showArchived),
    [assignments, showArchived],
  );

  const filteredAssignments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return visibleAssignments.filter((item) => {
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
  }, [visibleAssignments, students, statusFilter, search]);

  const filteredTemplates = useMemo(() => {
    const q = search.trim().toLowerCase();
    return assignmentTemplates
      .filter((t) => Boolean(t.archived) === showArchived)
      .filter(
        (t) =>
          !q ||
          t.title.toLowerCase().includes(q) ||
          t.category.toLowerCase().includes(q),
      );
  }, [assignmentTemplates, showArchived, search]);

  const activePool = assignments.filter((a) => !a.archived);
  const counts = {
    total: activePool.length,
    pending: activePool.filter((a) =>
      ["Submitted", "Under Review", "Revision Required"].includes(a.status),
    ).length,
    approved: activePool.filter((a) => a.status === "Approved").length,
    overdue: activePool.filter((a) => a.status === "Overdue").length,
  };

  function openCreateTemplate() {
    setEditingTemplate(null);
    setTemplateForm({
      title: "",
      description: "",
      category: settings.assignmentCategories[0] || "Essay Writing",
      priority: "Medium",
      defaultDays: 7,
    });
    setShowTemplateModal(true);
  }

  function openEditTemplate(tpl) {
    setEditingTemplate(tpl);
    setTemplateForm({
      title: tpl.title,
      description: tpl.description || "",
      category: tpl.category,
      priority: tpl.priority,
      defaultDays: tpl.defaultDays || 7,
    });
    setShowTemplateModal(true);
  }

  function openAssignWizard(tpl = null) {
    const defaultDl = "2026-12-18";
    setWizardForm({
      templateId: tpl?.id || "",
      title: tpl?.title || "",
      description: tpl?.description || "",
      category: tpl?.category || settings.assignmentCategories[0] || "Essay Writing",
      priority: tpl?.priority || "Medium",
      curatorId: "",
      goalId: "",
      defaultDeadline: defaultDl,
    });
    setSelectedStudentIds([]);
    setStudentConfigs({});
    setShowAssignWizard(true);
  }

  function toggleStudentSelection(stuId) {
    setSelectedStudentIds((prev) => {
      if (prev.includes(stuId)) {
        return prev.filter((id) => id !== stuId);
      }
      setStudentConfigs((cfgs) => ({
        ...cfgs,
        [stuId]: cfgs[stuId] || {
          deadline: wizardForm.defaultDeadline,
          personalInstruction: "",
        },
      }));
      return [...prev, stuId];
    });
  }

  function selectGroupStudents(groupName) {
    const groupIds = activeStudents
      .filter((s) => s.group === groupName)
      .map((s) => s.id);
    setSelectedStudentIds((prev) => {
      const merged = Array.from(new Set([...prev, ...groupIds]));
      setStudentConfigs((cfgs) => {
        const next = { ...cfgs };
        merged.forEach((id) => {
          if (!next[id]) {
            next[id] = {
              deadline: wizardForm.defaultDeadline,
              personalInstruction: "",
            };
          }
        });
        return next;
      });
      return merged;
    });
  }

  function openEditAssignment(item) {
    setEditAssignmentTarget(item);
    setEditAsgForm({
      title: item.title,
      description: item.description || "",
      personalInstruction: item.personalInstruction || "",
      category: item.category,
      curatorId: item.curatorId || "",
      goalId: item.goalId || "",
      priority: item.priority,
      deadline: item.deadline,
      status: item.status,
    });
  }

  return (
    <div>
      <section className={styles.pageHeader}>
        <div>
          <div className={styles.eyebrow}>
            <span className={styles.eyebrowDot} />
            CURRICULUM, TEMPLATES &amp; SUBMISSIONS
          </div>
          <h1>Assignments Library</h1>
          <p>
            Manage reusable templates, custom categories, individual student
            assignments, deadlines, and multi-attempt reviews.
          </p>
        </div>

        <div className={styles.headerActions}>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={() => setShowCategoryModal(true)}
          >
            <FolderPlus size={15} />
            New Category
          </button>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={() => setShowArchived((p) => !p)}
          >
            <Archive size={15} />
            {showArchived ? "Show Active" : "Archived"}
          </button>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={openCreateTemplate}
          >
            <Layers size={15} />
            New Template
          </button>
          <button
            type="button"
            className={styles.primaryButton}
            onClick={() => openAssignWizard(null)}
          >
            <Plus size={16} />
            Assign Task
          </button>
        </div>
      </section>

      <section className={styles.statsGrid4}>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.primary}`}>
            <ClipboardList size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>Assigned Tasks</span>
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

      {/* Main View Switcher */}
      <div className={styles.tabsBar} role="tablist" aria-label="Assignments views">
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
          Assigned Tasks ({visibleAssignments.length})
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
          Templates Library ({filteredTemplates.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={viewTab === "history"}
          className={`${styles.tabBtn} ${
            viewTab === "history" ? styles.tabBtnActive : ""
          }`}
          onClick={() => setViewTab("history")}
        >
          <History size={15} />
          Assignment History ({assignmentHistory.length})
        </button>
      </div>

      {/* VIEW 1: ASSIGNED TASKS */}
      {viewTab === "assigned" && (
        <section className={styles.panelFlush}>
          <div className={styles.toolbar}>
            <div className={styles.filterGroup}>
              {assignmentStatuses.map((tab) => {
                const count =
                  tab === "All"
                    ? visibleAssignments.length
                    : visibleAssignments.filter((a) => a.status === tab).length;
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
              <p>Change status filter or assign a new task.</p>
            </div>
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Task &amp; Personal Instruction</th>
                    <th>Student</th>
                    <th>Category &amp; Goal</th>
                    <th>Attempts</th>
                    <th>Deadline</th>
                    <th>Status</th>
                    <th style={{ textAlign: "right" }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredAssignments.map((item) => {
                    const stuId = item.studentId || item.assignedStudentIds?.[0];
                    const stu = students.find((s) => s.id === stuId);
                    const cur = curators.find((c) => c.id === item.curatorId);
                    const linkedGoal = goals.find((g) => g.id === item.goalId);
                    return (
                      <tr key={item.id}>
                        <td>
                          <div className={styles.personMeta}>
                            <strong>{item.title}</strong>
                            <span>
                              {item.personalInstruction
                                ? `Note: ${item.personalInstruction}`
                                : cur
                                  ? `Reviewer: ${cur.name}`
                                  : "No reviewer"}
                            </span>
                          </div>
                        </td>
                        <td>
                          {stu ? (
                            <Link
                              href={`/admin/students/${stu.id}`}
                              className={styles.viewAll}
                            >
                              {stu.name}
                            </Link>
                          ) : (
                            <span style={{ color: "#94a3b8" }}>Unassigned</span>
                          )}
                        </td>
                        <td>
                          <div className={styles.personMeta}>
                            <strong>{item.category}</strong>
                            <span>{linkedGoal ? linkedGoal.title : "No linked goal"}</span>
                          </div>
                        </td>
                        <td>{(item.submissions || []).length}</td>
                        <td>{item.deadline}</td>
                        <td>
                          <StatusBadge value={item.status} />
                        </td>
                        <td>
                          <div className={styles.rowActions}>
                            <button
                              type="button"
                              className={styles.smallButton}
                              onClick={() => {
                                setSubmissionTarget(item);
                                setReviewFeedback(item.feedback || "");
                              }}
                            >
                              <Eye size={13} />
                              Review
                            </button>
                            <button
                              type="button"
                              className={styles.iconActionBtn}
                              title="Edit student task (isolated)"
                              onClick={() => openEditAssignment(item)}
                            >
                              <Pencil size={14} />
                            </button>
                            <button
                              type="button"
                              className={`${styles.iconActionBtn} ${
                                !item.archived ? styles.iconActionDanger : ""
                              }`}
                              title={item.archived ? "Restore" : "Archive assignment"}
                              onClick={() =>
                                setArchiveConfirm({ kind: "assignment", item })
                              }
                            >
                              <Archive size={14} />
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
      )}

      {/* VIEW 2: TEMPLATES LIBRARY */}
      {viewTab === "templates" && (
        <section className={styles.panelFlush}>
          <div className={styles.toolbar}>
            <div style={{ fontSize: 13, color: "#64748b" }}>
              Editing a template does <strong>not</strong> modify already assigned
              student tasks.
            </div>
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

          {filteredTemplates.length === 0 ? (
            <div className={styles.emptyState}>
              <Layers size={30} />
              <h3>No templates in this view</h3>
              <p>Create an assignment template to reuse across cohorts.</p>
            </div>
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Template Title</th>
                    <th>Category</th>
                    <th>Priority</th>
                    <th>Default Window</th>
                    <th>Updated</th>
                    <th style={{ textAlign: "right" }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredTemplates.map((tpl) => (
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
                      <td>{tpl.updatedAt}</td>
                      <td>
                        <div className={styles.rowActions}>
                          <button
                            type="button"
                            className={styles.smallButton}
                            onClick={() => openAssignWizard(tpl)}
                          >
                            <Send size={13} />
                            Assign
                          </button>
                          <button
                            type="button"
                            className={styles.iconActionBtn}
                            title="Copy template"
                            onClick={() => duplicateAssignmentTemplate(tpl.id)}
                          >
                            <Copy size={14} />
                          </button>
                          <button
                            type="button"
                            className={styles.iconActionBtn}
                            title="Edit template"
                            onClick={() => openEditTemplate(tpl)}
                          >
                            <Pencil size={14} />
                          </button>
                          <button
                            type="button"
                            className={`${styles.iconActionBtn} ${
                              !tpl.archived ? styles.iconActionDanger : ""
                            }`}
                            title={tpl.archived ? "Restore template" : "Archive template"}
                            onClick={() =>
                              setArchiveConfirm({ kind: "template", item: tpl })
                            }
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
      )}

      {/* VIEW 3: ASSIGNMENT HISTORY */}
      {viewTab === "history" && (
        <section className={styles.panelFlush}>
          <div className={styles.panelHeader} style={{ padding: "20px 22px 0" }}>
            <div>
              <h2>Assignment Distribution History</h2>
              <p>Audit log of tasks assigned to individual students and groups</p>
            </div>
          </div>

          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Assignment / Template</th>
                  <th>Assigned To</th>
                  <th>Assigned By</th>
                  <th>Deadline</th>
                  <th>Linked Goal</th>
                  <th>Timestamp</th>
                </tr>
              </thead>
              <tbody>
                {assignmentHistory.map((h) => (
                  <tr key={h.id}>
                    <td>
                      <strong>{h.templateTitle}</strong>
                    </td>
                    <td>{h.targetLabel}</td>
                    <td>{h.assignedBy}</td>
                    <td>{h.deadlineSummary}</td>
                    <td>{h.goalTitle || "—"}</td>
                    <td>{h.assignedAt}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* MODAL: Create Custom Category */}
      {showCategoryModal && (
        <Modal
          title="Create Assignment Category"
          subtitle="Available immediately in templates and task assignments."
          onClose={() => setShowCategoryModal(false)}
          maxWidth={420}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newCategoryName.trim()) return;
              addAssignmentCategory(newCategoryName);
              setNewCategoryName("");
              setShowCategoryModal(false);
            }}
          >
            <div className={styles.formField}>
              <label>Category Name *</label>
              <input
                required
                value={newCategoryName}
                onChange={(e) => setNewCategoryName(e.target.value)}
                placeholder="e.g. Interview Prep"
              />
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 14 }}>
              {settings.assignmentCategories.map((c) => (
                <span key={c} className={`${styles.badge} ${styles.badgeMuted}`}>
                  {c}
                </span>
              ))}
            </div>

            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setShowCategoryModal(false)}
              >
                Cancel
              </button>
              <button type="submit" className={styles.primaryButton}>
                Add Category
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* MODAL: Create / Edit Template */}
      {showTemplateModal && (
        <Modal
          title={editingTemplate ? "Edit Assignment Template" : "Create Assignment Template"}
          subtitle="Changes only apply to future assignments created from this template."
          onClose={() => setShowTemplateModal(false)}
          maxWidth={540}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!templateForm.title.trim()) return;
              if (editingTemplate) {
                updateAssignmentTemplate(editingTemplate.id, templateForm);
              } else {
                addAssignmentTemplate(templateForm);
              }
              setShowTemplateModal(false);
            }}
          >
            <div className={styles.formField}>
              <label>Template Title *</label>
              <input
                required
                value={templateForm.title}
                onChange={(e) =>
                  setTemplateForm((p) => ({ ...p, title: e.target.value }))
                }
              />
            </div>
            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>Category</label>
                <select
                  value={templateForm.category}
                  onChange={(e) =>
                    setTemplateForm((p) => ({ ...p, category: e.target.value }))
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
                <label>Default Priority</label>
                <select
                  value={templateForm.priority}
                  onChange={(e) =>
                    setTemplateForm((p) => ({ ...p, priority: e.target.value }))
                  }
                >
                  <option value="High">High</option>
                  <option value="Medium">Medium</option>
                  <option value="Low">Low</option>
                </select>
              </div>
            </div>
            <div className={styles.formField}>
              <label>Default Duration (Days)</label>
              <input
                type="number"
                min="1"
                max="90"
                value={templateForm.defaultDays}
                onChange={(e) =>
                  setTemplateForm((p) => ({
                    ...p,
                    defaultDays: Number(e.target.value),
                  }))
                }
              />
            </div>
            <div className={styles.formField}>
              <label>Base Instructions</label>
              <textarea
                value={templateForm.description}
                onChange={(e) =>
                  setTemplateForm((p) => ({ ...p, description: e.target.value }))
                }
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
                {editingTemplate ? "Save Template" : "Create Template"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* MODAL: Assign to Students / Groups with Individual Deadlines & Personal Instructions */}
      {showAssignWizard && (
        <Modal
          title="Assign Task to Students or Groups"
          subtitle="Each selected student receives an independent assignment with custom deadline & instruction."
          onClose={() => setShowAssignWizard(false)}
          maxWidth={720}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!wizardForm.title.trim() || selectedStudentIds.length === 0) return;
              assignTaskToStudents({
                templateId: wizardForm.templateId,
                title: wizardForm.title,
                description: wizardForm.description,
                category: wizardForm.category,
                priority: wizardForm.priority,
                curatorId: wizardForm.curatorId,
                goalId: wizardForm.goalId,
                studentConfigs: selectedStudentIds.map((sid) => ({
                  studentId: sid,
                  deadline:
                    studentConfigs[sid]?.deadline || wizardForm.defaultDeadline,
                  personalInstruction:
                    studentConfigs[sid]?.personalInstruction || "",
                })),
              });
              setShowAssignWizard(false);
            }}
          >
            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>Load from Template (optional)</label>
                <select
                  value={wizardForm.templateId}
                  onChange={(e) => {
                    const tpl = assignmentTemplates.find(
                      (t) => t.id === e.target.value,
                    );
                    if (tpl) {
                      setWizardForm((p) => ({
                        ...p,
                        templateId: tpl.id,
                        title: tpl.title,
                        description: tpl.description,
                        category: tpl.category,
                        priority: tpl.priority,
                      }));
                    } else {
                      setWizardForm((p) => ({ ...p, templateId: "" }));
                    }
                  }}
                >
                  <option value="">Custom Assignment</option>
                  {assignmentTemplates
                    .filter((t) => !t.archived)
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title}
                      </option>
                    ))}
                </select>
              </div>
              <div className={styles.formField}>
                <label>Link to Long-Term Goal</label>
                <select
                  value={wizardForm.goalId}
                  onChange={(e) =>
                    setWizardForm((p) => ({ ...p, goalId: e.target.value }))
                  }
                >
                  <option value="">No goal linked</option>
                  {goals.map((g) => {
                    const stuName =
                      students.find((s) => s.id === g.studentId)?.name || "";
                    return (
                      <option key={g.id} value={g.id}>
                        {stuName}: {g.title}
                      </option>
                    );
                  })}
                </select>
              </div>
            </div>

            <div className={styles.formField}>
              <label>Assignment Title *</label>
              <input
                required
                value={wizardForm.title}
                onChange={(e) =>
                  setWizardForm((p) => ({ ...p, title: e.target.value }))
                }
              />
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>Category</label>
                <select
                  value={wizardForm.category}
                  onChange={(e) =>
                    setWizardForm((p) => ({ ...p, category: e.target.value }))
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
                <label>Default Deadline</label>
                <input
                  type="date"
                  value={wizardForm.defaultDeadline}
                  onChange={(e) =>
                    setWizardForm((p) => ({
                      ...p,
                      defaultDeadline: e.target.value,
                    }))
                  }
                />
              </div>
            </div>

            <div className={styles.formField}>
              <label>Quick-Add by Student Group</label>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {settings.groups.map((grp) => (
                  <button
                    key={grp.id}
                    type="button"
                    className={styles.smallButton}
                    onClick={() => selectGroupStudents(grp.name)}
                  >
                    <Users size={12} />
                    + {grp.name}
                  </button>
                ))}
              </div>
            </div>

            <div className={styles.formField}>
              <label>
                Select Students &amp; Set Individual Deadlines / Personal Instructions (
                {selectedStudentIds.length} selected)
              </label>
              <div
                style={{
                  maxHeight: 230,
                  overflowY: "auto",
                  border: "1px solid #e8edf5",
                  borderRadius: 10,
                  padding: 10,
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
                }}
              >
                {activeStudents.map((stu) => {
                  const checked = selectedStudentIds.includes(stu.id);
                  const cfg = studentConfigs[stu.id] || {
                    deadline: wizardForm.defaultDeadline,
                    personalInstruction: "",
                  };
                  return (
                    <div
                      key={stu.id}
                      style={{
                        padding: 10,
                        borderRadius: 9,
                        border: "1px solid #edf2f8",
                        background: checked ? "#f5f9ff" : "#ffffff",
                      }}
                    >
                      <label
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          cursor: "pointer",
                        }}
                      >
                        <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleStudentSelection(stu.id)}
                          />
                          <strong style={{ fontSize: 13 }}>{stu.name}</strong>
                        </span>
                        <span style={{ fontSize: 11.5, color: "#7d8ba0" }}>
                          {stu.group}
                        </span>
                      </label>

                      {checked && (
                        <div
                          style={{
                            display: "grid",
                            gridTemplateColumns: "150px 1fr",
                            gap: 8,
                            marginTop: 8,
                          }}
                        >
                          <input
                            type="date"
                            aria-label={`Deadline for ${stu.name}`}
                            value={cfg.deadline}
                            onChange={(e) =>
                              setStudentConfigs((prev) => ({
                                ...prev,
                                [stu.id]: { ...cfg, deadline: e.target.value },
                              }))
                            }
                            style={{
                              height: 34,
                              padding: "0 8px",
                              borderRadius: 7,
                              border: "1px solid #d5e0f0",
                              fontSize: 12,
                            }}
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
                            style={{
                              height: 34,
                              padding: "0 10px",
                              borderRadius: 7,
                              border: "1px solid #d5e0f0",
                              fontSize: 12,
                            }}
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
                onClick={() => setShowAssignWizard(false)}
              >
                Cancel
              </button>
              <button
                type="submit"
                className={styles.primaryButton}
                disabled={selectedStudentIds.length === 0}
              >
                Assign to {selectedStudentIds.length} Student
                {selectedStudentIds.length === 1 ? "" : "s"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* MODAL: Edit Single Student Assignment */}
      {editAssignmentTarget && (
        <Modal
          title="Edit Student Assignment"
          subtitle="Changes apply only to this student's assignment and do not affect others."
          onClose={() => setEditAssignmentTarget(null)}
          maxWidth={540}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              updateAssignment(editAssignmentTarget.id, editAsgForm);
              setEditAssignmentTarget(null);
            }}
          >
            <div className={styles.formField}>
              <label>Title *</label>
              <input
                required
                value={editAsgForm.title}
                onChange={(e) =>
                  setEditAsgForm((p) => ({ ...p, title: e.target.value }))
                }
              />
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>Deadline</label>
                <input
                  type="date"
                  value={editAsgForm.deadline}
                  onChange={(e) =>
                    setEditAsgForm((p) => ({ ...p, deadline: e.target.value }))
                  }
                />
              </div>
              <div className={styles.formField}>
                <label>Status</label>
                <select
                  value={editAsgForm.status}
                  onChange={(e) =>
                    setEditAsgForm((p) => ({ ...p, status: e.target.value }))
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
              <label>Personal Instruction</label>
              <textarea
                value={editAsgForm.personalInstruction}
                onChange={(e) =>
                  setEditAsgForm((p) => ({
                    ...p,
                    personalInstruction: e.target.value,
                  }))
                }
              />
            </div>

            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setEditAssignmentTarget(null)}
              >
                Cancel
              </button>
              <button type="submit" className={styles.primaryButton}>
                Save Changes
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* MODAL: View Submission & Curator Review */}
      {submissionTarget && (
        <Modal
          title={`Submission Review — ${submissionTarget.title}`}
          subtitle={`Student: ${
            students.find(
              (s) =>
                s.id ===
                (submissionTarget.studentId ||
                  submissionTarget.assignedStudentIds?.[0]),
            )?.name || "Student"
          } · Deadline: ${submissionTarget.deadline}`}
          onClose={() => setSubmissionTarget(null)}
          maxWidth={640}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {(submissionTarget.submissions || []).length === 0 ? (
              <div
                style={{
                  padding: 14,
                  borderRadius: 10,
                  background: "#f8fafd",
                  border: "1px solid #e8edf5",
                  fontSize: 13,
                  color: "#64748b",
                }}
              >
                No student submission uploaded yet.
              </div>
            ) : (
              <div>
                <strong style={{ display: "block", fontSize: 12.5, marginBottom: 8 }}>
                  Submission Attempts ({submissionTarget.submissions.length})
                </strong>
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: 10,
                    maxHeight: 240,
                    overflowY: "auto",
                  }}
                >
                  {submissionTarget.submissions.map((sub) => (
                    <div
                      key={sub.id}
                      style={{
                        padding: 12,
                        borderRadius: 10,
                        background: "#f8fafd",
                        border: "1px solid #e8edf5",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          fontSize: 11.5,
                          color: "#64748b",
                          marginBottom: 6,
                        }}
                      >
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
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 5,
                            fontSize: 12,
                            color: "#1769ea",
                          }}
                        >
                          <ExternalLink size={12} /> {sub.externalLink}
                        </a>
                      )}
                      {(sub.attachments || []).length > 0 && (
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
                          {sub.attachments.map((att) => (
                            <span
                              key={att.id}
                              className={`${styles.badge} ${styles.badgeBlue}`}
                            >
                              <FileText size={11} style={{ marginRight: 4 }} />
                              {att.name} ({att.size})
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {(submissionTarget.reviews || []).length > 0 && (
              <div>
                <strong style={{ display: "block", fontSize: 12.5, marginBottom: 6 }}>
                  Review History
                </strong>
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  {submissionTarget.reviews.map((rev) => (
                    <div
                      key={rev.id}
                      style={{
                        padding: "8px 12px",
                        borderRadius: 8,
                        border: "1px solid #e8edf5",
                        fontSize: 12,
                      }}
                    >
                      <strong>
                        {rev.reviewerName} · {rev.decision}
                      </strong>{" "}
                      <span style={{ color: "#94a3b8" }}>({rev.reviewedAt})</span>
                      <div style={{ color: "#475569", marginTop: 2 }}>
                        {rev.feedback}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className={styles.formField} style={{ marginBottom: 0 }}>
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
              <button
                type="button"
                className={styles.primaryButton}
                style={{ background: "#dc5252" }}
                onClick={() => {
                  reviewAssignment(submissionTarget.id, {
                    decision: "Revision Required",
                    feedback: reviewFeedback,
                  });
                  setSubmissionTarget(null);
                }}
              >
                Request Revision
              </button>
              <button
                type="button"
                className={styles.primaryButton}
                style={{ background: "#199565" }}
                onClick={() => {
                  reviewAssignment(submissionTarget.id, {
                    decision: "Approved",
                    feedback: reviewFeedback || "Approved.",
                  });
                  setSubmissionTarget(null);
                }}
              >
                Approve
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Archive Confirmation */}
      {archiveConfirm && (
        <ConfirmDialog
          title={
            archiveConfirm.item.archived
              ? `Restore ${archiveConfirm.kind === "template" ? "Template" : "Assignment"}?`
              : `Archive ${archiveConfirm.kind === "template" ? "Template" : "Assignment"}?`
          }
          message={`Confirm action for "${archiveConfirm.item.title}".`}
          confirmLabel={archiveConfirm.item.archived ? "Restore" : "Archive"}
          danger={!archiveConfirm.item.archived}
          onCancel={() => setArchiveConfirm(null)}
          onConfirm={() => {
            if (archiveConfirm.kind === "template") {
              archiveAssignmentTemplate(
                archiveConfirm.item.id,
                !archiveConfirm.item.archived,
              );
            } else {
              archiveAssignment(
                archiveConfirm.item.id,
                !archiveConfirm.item.archived,
              );
            }
            setArchiveConfirm(null);
          }}
        />
      )}
    </div>
  );
}
