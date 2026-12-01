"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  UserRound,
  ClipboardList,
  Target,
  GraduationCap,
  BookOpen,
  CalendarClock,
  FileText,
  StickyNote,
  History,
  Pencil,
  Mail,
  Phone,
  MapPin,
  Plus,
  ExternalLink,
  MessageSquareWarning,
  CheckCircle2,
  CalendarPlus,
  Eye,
  ShieldAlert,
  Lock,
} from "lucide-react";

import styles from "../../../admin/Admin.module.css";
import { computeDaysLate, useAdmin } from "../../../admin/context/AdminContext";
import {
  canAccessStudent,
  getVisibleInternalNotes,
} from "../../../admin/context/permissions";
import { Modal, StatusBadge } from "../../../admin/components/AdminUI";

const profileTabs = [
  { id: "overview", label: "Overview", icon: UserRound },
  { id: "goals", label: "Goals & Plan", icon: Target },
  { id: "assignments", label: "Assignments", icon: ClipboardList },
  { id: "deadlines", label: "Deadlines", icon: CalendarClock },
  { id: "documents", label: "Documents & Essays", icon: FileText },
  { id: "universities", label: "Universities", icon: GraduationCap },
  { id: "resources", label: "Resources", icon: BookOpen },
  { id: "issues", label: "Issues & Feedback", icon: MessageSquareWarning },
  { id: "notes", label: "Internal Notes", icon: StickyNote },
  { id: "activity", label: "Activity History", icon: History },
];

const GOAL_STAGES = [
  "Discovery",
  "Profile Building",
  "Testing",
  "Shortlisting",
  "Essays & Docs",
  "Submission",
];

const GOAL_STATUSES = [
  "Not Started",
  "In Progress",
  "Ready for Review",
  "Completed",
  "On Hold",
];

const ISSUE_CATEGORIES = [
  "Missed Meeting",
  "Broken Agreement",
  "Repeated Resubmission",
  "Overdue Escalation",
  "Other Issue",
];

export default function CuratorStudentProfilePage() {
  const params = useParams();
  const router = useRouter();
  const studentId = params?.id;

  const {
    authSession,
    currentCurator,
    students,
    assignments,
    assignmentTemplates,
    goals,
    resources,
    deadlines,
    activities,
    settings,
    addStudentNote,
    updateStudentDocument,
    addStudentIssue,
    updateStudentIssue,
    addGoal,
    updateGoal,
    toggleGoalMilestone,
    confirmGoalCompletion,
    assignTaskToStudents,
    reviewAssignment,
    rescheduleAssignmentDeadline,
    rescheduleDeadline,
    toggleDeadlineComplete,
  } = useAdmin();

  const student = students.find((s) => s.id === studentId);
  const allowed = canAccessStudent(authSession, student);

  useEffect(() => {
    if (authSession && !allowed) {
      router.replace("/curator/students");
    }
  }, [authSession, allowed, router]);

  const [activeTab, setActiveTab] = useState("overview");
  const [showGoalModal, setShowGoalModal] = useState(false);
  const [editingGoal, setEditingGoal] = useState(null);
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [reviewTarget, setReviewTarget] = useState(null);
  const [reviewFeedback, setReviewFeedback] = useState("");
  const [rescheduleTarget, setRescheduleTarget] = useState(null);
  const [rescheduleDate, setRescheduleDate] = useState("");
  const [rescheduleReason, setRescheduleReason] = useState("");
  const [showIssueModal, setShowIssueModal] = useState(false);
  const [noteInput, setNoteInput] = useState("");

  const [goalForm, setGoalForm] = useState({
    title: "",
    description: "",
    stage: "Essays & Docs",
    priority: "High",
    weight: 20,
    targetDate: "2026-12-20",
    progress: 0,
    status: "In Progress",
    completionCriteria: "",
    milestonesText: "",
  });

  const [assignForm, setAssignForm] = useState({
    templateId: "",
    title: "",
    description: "",
    personalInstruction: "",
    category: "Essay Writing",
    priority: "Medium",
    deadline: "2026-12-18",
    goalId: "",
  });

  const [issueForm, setIssueForm] = useState({
    category: "Missed Meeting",
    title: "",
    description: "",
    severity: "Medium",
    curatorComment: "",
  });

  const studentAssignments = useMemo(
    () =>
      assignments.filter(
        (a) =>
          !a.archived &&
          (a.studentId === studentId ||
            a.assignedStudentIds?.includes(studentId)),
      ),
    [assignments, studentId],
  );

  const studentGoals = useMemo(
    () => goals.filter((g) => g.studentId === studentId),
    [goals, studentId],
  );

  const studentResources = useMemo(() => {
    if (!student) return [];
    return resources.filter(
      (r) =>
        !r.archived &&
        r.visibility === "Published" &&
        (r.audienceType === "All Students" ||
          (r.audienceType === "Group" && r.audienceTarget === student.group) ||
          (r.audienceType === "Individual Student" &&
            r.audienceTarget === student.name)),
    );
  }, [resources, student]);

  const studentDeadlines = useMemo(
    () =>
      deadlines
        .filter((d) => d.studentId === studentId)
        .sort((a, b) => a.date.localeCompare(b.date)),
    [deadlines, studentId],
  );

  const studentActivities = useMemo(
    () =>
      activities.filter(
        (act) =>
          act.studentId === studentId ||
          (student && act.actor === student.name),
      ),
    [activities, studentId, student],
  );

  if (!allowed || !student || !currentCurator) {
    return null;
  }

  const visibleNotes = getVisibleInternalNotes(authSession, student);
  const issuesList = student.issues || [];
  const activeIssues = issuesList.filter(
    (iss) => iss.status === "Open" || iss.status === "In Progress",
  );
  const closedIssues = issuesList.filter(
    (iss) => iss.status === "Resolved" || iss.status === "Closed",
  );

  const currentOverdueDeadlines = studentDeadlines.filter(
    (d) => !d.completed && computeDaysLate(d.date, "") > 0,
  );
  const historicalOverdueDeadlines = studentDeadlines.filter(
    (d) =>
      d.historicalOverdue ||
      (d.completed && computeDaysLate(d.date, d.actualSubmittedAt) > 0),
  );

  function openCreateGoal() {
    setEditingGoal(null);
    setGoalForm({
      title: "",
      description: "",
      stage: "Essays & Docs",
      priority: "High",
      weight: 20,
      targetDate: "2026-12-20",
      progress: 0,
      status: "Not Started",
      completionCriteria: "",
      milestonesText: "",
    });
    setShowGoalModal(true);
  }

  function openEditGoal(g) {
    setEditingGoal(g);
    setGoalForm({
      title: g.title,
      description: g.description || "",
      stage: g.stage,
      priority: g.priority,
      weight: g.weight || 20,
      targetDate: g.targetDate,
      progress: g.progress,
      status: g.status,
      completionCriteria: g.completionCriteria || "",
      milestonesText: (g.milestones || []).map((m) => m.title).join("\n"),
    });
    setShowGoalModal(true);
  }

  function handleGoalSubmit(e) {
    e.preventDefault();
    if (!goalForm.title.trim()) return;
    const milestoneLines = goalForm.milestonesText
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);

    const payload = {
      title: goalForm.title,
      description: goalForm.description,
      stage: goalForm.stage,
      priority: goalForm.priority,
      weight: Number(goalForm.weight || 20),
      targetDate: goalForm.targetDate,
      progress: Number(goalForm.progress || 0),
      status: goalForm.status,
      completionCriteria: goalForm.completionCriteria,
      curatorId: currentCurator.id,
      milestones: milestoneLines.map((line, i) => ({
        id: editingGoal?.milestones?.[i]?.id || `m-${Date.now()}-${i}`,
        title: line,
        completed: editingGoal?.milestones?.[i]?.completed || false,
        dueDate: goalForm.targetDate,
      })),
    };

    if (editingGoal) {
      updateGoal(editingGoal.id, payload, currentCurator.name);
    } else {
      addGoal({ ...payload, studentId: student.id }, currentCurator.name);
    }
    setShowGoalModal(false);
  }

  function handleNoteSubmit(e) {
    e.preventDefault();
    if (!noteInput.trim()) return;
    addStudentNote(
      student.id,
      noteInput,
      currentCurator.name,
      "Curator",
      false,
    );
    setNoteInput("");
  }

  return (
    <div>
      <div style={{ marginBottom: 14 }}>
        <Link href="/curator/students" className={styles.viewAll}>
          <ArrowLeft size={15} />
          Back to My Students
        </Link>
      </div>

      {/* Header Card */}
      <section className={styles.panel} style={{ marginBottom: 18 }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 18,
            flexWrap: "wrap",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <div
              className={styles.avatarSm}
              style={{ width: 54, height: 54, fontSize: 18, borderRadius: 14 }}
            >
              {student.initials}
            </div>
            <div>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  flexWrap: "wrap",
                }}
              >
                <h1
                  style={{
                    margin: 0,
                    fontSize: 22,
                    color: "#172b4d",
                    fontWeight: 750,
                  }}
                >
                  {student.name}
                </h1>
                <StatusBadge value={student.status} />
                <span className={`${styles.badge} ${styles.badgeBlue}`}>
                  {student.cycle}
                </span>
              </div>
              <p style={{ margin: "5px 0 0", color: "#64748b", fontSize: 13 }}>
                {student.major} · Target: {student.targetCountry} · Assigned to{" "}
                {currentCurator.name}
              </p>
            </div>
          </div>

          <div style={{ textAlign: "right" }}>
            <span style={{ fontSize: 11, color: "#7d8ba0" }}>
              Weighted Goals Progress
            </span>
            <div style={{ fontSize: 22, fontWeight: 750, color: "#1769ea" }}>
              {student.progress}%
            </div>
          </div>
        </div>
      </section>

      {/* Tabs */}
      <div className={styles.tabsBar} role="tablist" aria-label="Student sections">
        {profileTabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              className={`${styles.tabBtn} ${active ? styles.tabBtnActive : ""}`}
              onClick={() => setActiveTab(tab.id)}
            >
              <Icon size={15} />
              {tab.label}
              {tab.id === "issues" && activeIssues.length > 0 && (
                <span className={styles.filterCount}>{activeIssues.length}</span>
              )}
            </button>
          );
        })}
      </div>

      {/* OVERVIEW */}
      {activeTab === "overview" && (
        <div className={styles.twoColGrid}>
          <section className={styles.panel}>
            <div className={styles.panelHeader}>
              <div>
                <h2>Student Information</h2>
                <p>Read-only identity &amp; admission details (managed by Admin)</p>
              </div>
            </div>
            <div className={styles.listStack}>
              <div className={styles.listRow}>
                <span style={{ color: "#7d8ba0", fontSize: 13 }}>
                  <Mail size={14} style={{ verticalAlign: "-2px", marginRight: 6 }} />
                  Email
                </span>
                <strong style={{ fontSize: 13 }}>{student.email}</strong>
              </div>
              <div className={styles.listRow}>
                <span style={{ color: "#7d8ba0", fontSize: 13 }}>
                  <Phone size={14} style={{ verticalAlign: "-2px", marginRight: 6 }} />
                  Phone
                </span>
                <strong style={{ fontSize: 13 }}>{student.phone || "—"}</strong>
              </div>
              <div className={styles.listRow}>
                <span style={{ color: "#7d8ba0", fontSize: 13 }}>
                  <MapPin size={14} style={{ verticalAlign: "-2px", marginRight: 6 }} />
                  Residence
                </span>
                <strong style={{ fontSize: 13 }}>
                  {student.city ? `${student.city}, ` : ""}
                  {student.country}
                </strong>
              </div>
              <div className={styles.listRow}>
                <span style={{ color: "#7d8ba0", fontSize: 13 }}>
                  Target Countries
                </span>
                <strong style={{ fontSize: 13 }}>
                  {(student.targetCountries || [student.targetCountry]).join(", ")}
                </strong>
              </div>
              <div className={styles.listRow}>
                <span style={{ color: "#7d8ba0", fontSize: 13 }}>Cohort Group</span>
                <strong style={{ fontSize: 13 }}>{student.group}</strong>
              </div>
            </div>
          </section>

          <section className={styles.panel}>
            <div className={styles.panelHeader}>
              <div>
                <h2>Academic Snapshot</h2>
                <p>Grades, test scores, and mentorship workload</p>
              </div>
            </div>
            <div className={styles.listStack}>
              <div className={styles.listRow}>
                <span style={{ color: "#7d8ba0", fontSize: 13 }}>Current Grade</span>
                <strong style={{ fontSize: 13 }}>{student.grade || "—"}</strong>
              </div>
              <div className={styles.listRow}>
                <span style={{ color: "#7d8ba0", fontSize: 13 }}>GPA</span>
                <strong style={{ fontSize: 13 }}>{student.gpa || "—"}</strong>
              </div>
              <div className={styles.listRow}>
                <span style={{ color: "#7d8ba0", fontSize: 13 }}>SAT / IELTS</span>
                <strong style={{ fontSize: 13 }}>
                  SAT {student.satScore || "—"} · IELTS {student.ieltsScore || "—"}
                </strong>
              </div>
              <div className={styles.listRow}>
                <span style={{ color: "#7d8ba0", fontSize: 13 }}>Active Tasks</span>
                <strong style={{ fontSize: 13 }}>
                  {studentAssignments.length}
                </strong>
              </div>
              <div className={styles.listRow}>
                <span style={{ color: "#7d8ba0", fontSize: 13 }}>
                  Confirmed Goals
                </span>
                <strong style={{ fontSize: 13 }}>
                  {student.completedGoalsCount || 0} / {student.goalsCount || 0}
                </strong>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* GOALS & PLAN */}
      {activeTab === "goals" && (
        <section className={styles.panelFlush}>
          <div className={styles.panelHeader} style={{ padding: "20px 22px 0" }}>
            <div>
              <h2>Goals &amp; Individual Plan</h2>
              <p>Create, update, and confirm weighted admission milestones</p>
            </div>
            <button
              type="button"
              className={styles.primaryButton}
              onClick={openCreateGoal}
            >
              <Plus size={14} />
              Add Goal
            </button>
          </div>

          {studentGoals.length === 0 ? (
            <div className={styles.emptyState}>
              <Target size={28} />
              <h3>No goals defined</h3>
            </div>
          ) : (
            <div style={{ padding: 20, display: "flex", flexDirection: "column", gap: 12 }}>
              {studentGoals.map((g) => (
                <div
                  key={g.id}
                  style={{
                    padding: 16,
                    borderRadius: 12,
                    border: "1px solid #e8edf5",
                    background: "#fbfdff",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                    <div>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <strong style={{ fontSize: 15, color: "#172b4d" }}>
                          {g.title}
                        </strong>
                        <span className={`${styles.badge} ${styles.badgeBlue}`}>
                          {g.stage}
                        </span>
                        <span className={`${styles.badge} ${styles.badgePurple}`}>
                          Weight: {g.weight || 20}%
                        </span>
                        <StatusBadge value={g.status} />
                      </div>
                      {g.description && (
                        <p style={{ margin: "6px 0 0", fontSize: 13, color: "#475569" }}>
                          {g.description}
                        </p>
                      )}
                      <small style={{ color: "#64748b" }}>
                        Target Date: {g.targetDate}
                        {g.confirmedBy ? ` · Confirmed by ${g.confirmedBy}` : ""}
                      </small>
                    </div>

                    <div style={{ display: "flex", gap: 8 }}>
                      <button
                        type="button"
                        className={styles.smallButton}
                        onClick={() => openEditGoal(g)}
                      >
                        <Pencil size={12} />
                        Edit
                      </button>
                      {g.status !== "Completed" && (
                        <button
                          type="button"
                          className={styles.primaryButton}
                          style={{ height: 32, padding: "0 12px", fontSize: 12, background: "#199565" }}
                          onClick={() =>
                            confirmGoalCompletion(g.id, currentCurator.name)
                          }
                        >
                          <CheckCircle2 size={13} />
                          Confirm Goal
                        </button>
                      )}
                    </div>
                  </div>

                  {(g.milestones || []).length > 0 && (
                    <div style={{ marginTop: 10, display: "flex", flexWrap: "wrap", gap: 8 }}>
                      {g.milestones.map((m) => (
                        <label
                          key={m.id}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 6,
                            padding: "4px 10px",
                            borderRadius: 8,
                            border: "1px solid #e2e8f0",
                            background: m.completed ? "#eefaf3" : "#fff",
                            fontSize: 12,
                            cursor: "pointer",
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={m.completed}
                            onChange={() => toggleGoalMilestone(g.id, m.id)}
                          />
                          <span>{m.title}</span>
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* ASSIGNMENTS */}
      {activeTab === "assignments" && (
        <section className={styles.panelFlush}>
          <div className={styles.panelHeader} style={{ padding: "20px 22px 0" }}>
            <div>
              <h2>Assignments &amp; Submissions</h2>
              <p>Assign tasks from the library and review {student.name}&apos;s submissions</p>
            </div>
            <button
              type="button"
              className={styles.primaryButton}
              onClick={() => {
                setAssignForm({
                  templateId: "",
                  title: "",
                  description: "",
                  personalInstruction: "",
                  category:
                    settings.assignmentCategories[0] || "Essay Writing",
                  priority: "Medium",
                  deadline: "2026-12-18",
                  goalId: studentGoals[0]?.id || "",
                });
                setShowAssignModal(true);
              }}
            >
              <Plus size={14} />
              Assign Task
            </button>
          </div>

          {studentAssignments.length === 0 ? (
            <div className={styles.emptyState}>
              <ClipboardList size={28} />
              <h3>No assignments yet</h3>
            </div>
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Title &amp; Instruction</th>
                    <th>Attempts</th>
                    <th>Deadline</th>
                    <th>Status</th>
                    <th style={{ textAlign: "right" }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {studentAssignments.map((a) => (
                    <tr key={a.id}>
                      <td>
                        <div className={styles.personMeta}>
                          <strong>{a.title}</strong>
                          <span>{a.personalInstruction || a.category}</span>
                        </div>
                      </td>
                      <td>{(a.submissions || []).length}</td>
                      <td>{a.deadline}</td>
                      <td>
                        <StatusBadge value={a.status} />
                      </td>
                      <td style={{ textAlign: "right" }}>
                        <div className={styles.rowActions}>
                          <button
                            type="button"
                            className={styles.smallButton}
                            onClick={() => {
                              setReviewTarget(a);
                              setReviewFeedback(a.feedback || "");
                            }}
                          >
                            <Eye size={13} />
                            Review
                          </button>
                          <button
                            type="button"
                            className={styles.iconActionBtn}
                            title="Reschedule deadline"
                            onClick={() => {
                              setRescheduleTarget({
                                kind: "assignment",
                                item: a,
                              });
                              setRescheduleDate(a.deadline);
                              setRescheduleReason("");
                            }}
                          >
                            <CalendarPlus size={14} />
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

      {/* DEADLINES */}
      {activeTab === "deadlines" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <section className={styles.statsGrid3}>
            <div className={styles.statCard}>
              <div className={`${styles.statIcon} ${styles.danger}`}>
                <ShieldAlert size={20} />
              </div>
              <div className={styles.statInfo}>
                <span>Current Overdue</span>
                <strong>{currentOverdueDeadlines.length}</strong>
              </div>
            </div>
            <div className={styles.statCard}>
              <div className={`${styles.statIcon} ${styles.warning}`}>
                <CalendarClock size={20} />
              </div>
              <div className={styles.statInfo}>
                <span>Historical Overdue</span>
                <strong>{historicalOverdueDeadlines.length}</strong>
              </div>
            </div>
            <div className={styles.statCard}>
              <div className={`${styles.statIcon} ${styles.primary}`}>
                <History size={20} />
              </div>
              <div className={styles.statInfo}>
                <span>Reschedules</span>
                <strong>
                  {studentDeadlines.reduce(
                    (sum, d) => sum + (d.rescheduleCount || 0),
                    0,
                  )}
                </strong>
              </div>
            </div>
          </section>

          <section className={styles.panelFlush}>
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Deadline</th>
                    <th>Initial</th>
                    <th>Current</th>
                    <th>Actual Submitted</th>
                    <th>Status</th>
                    <th style={{ textAlign: "right" }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {studentDeadlines.map((d) => {
                    const late = computeDaysLate(
                      d.date,
                      d.completed ? d.actualSubmittedAt || "2026-12-01" : "",
                    );
                    return (
                      <tr key={d.id}>
                        <td>
                          <strong>{d.title}</strong>
                        </td>
                        <td>{d.initialDate || d.date}</td>
                        <td>{d.date}</td>
                        <td>{d.actualSubmittedAt || "—"}</td>
                        <td>
                          <StatusBadge
                            value={
                              d.completed
                                ? "Completed"
                                : late > 0
                                  ? "Overdue"
                                  : d.urgent
                                    ? "Urgent"
                                    : "In Progress"
                            }
                          />
                        </td>
                        <td style={{ textAlign: "right" }}>
                          <div className={styles.rowActions}>
                            <button
                              type="button"
                              className={styles.smallButton}
                              onClick={() => {
                                setRescheduleTarget({
                                  kind: "deadline",
                                  item: d,
                                });
                                setRescheduleDate(d.date);
                                setRescheduleReason("");
                              }}
                            >
                              Reschedule
                            </button>
                            <button
                              type="button"
                              className={styles.smallButton}
                              onClick={() => toggleDeadlineComplete(d.id)}
                            >
                              {d.completed ? "Reopen" : "Done"}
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
        </div>
      )}

      {/* DOCUMENTS & ESSAYS */}
      {activeTab === "documents" && (
        <section className={styles.panelFlush}>
          <div className={styles.panelHeader} style={{ padding: "20px 22px 0" }}>
            <div>
              <h2>Documents &amp; Essays</h2>
              <p>Review and verify student transcripts, scores, and essays</p>
            </div>
          </div>
          {(student.documents || []).length === 0 ? (
            <div className={styles.emptyState}>
              <FileText size={28} />
              <h3>No documents uploaded</h3>
            </div>
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Document Name</th>
                    <th>Type</th>
                    <th>Uploaded</th>
                    <th>Verification</th>
                    <th style={{ textAlign: "right" }}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {student.documents.map((doc) => (
                    <tr key={doc.id}>
                      <td>
                        <strong>{doc.name}</strong>
                      </td>
                      <td>{doc.type}</td>
                      <td>{doc.uploadedAt}</td>
                      <td>
                        <StatusBadge value={doc.status} />
                      </td>
                      <td style={{ textAlign: "right" }}>
                        <select
                          aria-label={`Verification status for ${doc.name}`}
                          className={styles.selectInput}
                          value={doc.status}
                          onChange={(e) =>
                            updateStudentDocument(student.id, doc.id, {
                              status: e.target.value,
                            })
                          }
                        >
                          <option value="Verified">Verified</option>
                          <option value="Under Review">Under Review</option>
                          <option value="Pending">Pending</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* UNIVERSITIES */}
      {activeTab === "universities" && (
        <section className={styles.panelFlush}>
          <div className={styles.panelHeader} style={{ padding: "20px 22px 0" }}>
            <div>
              <h2>Target Universities</h2>
              <p>Student&apos;s university shortlist and application deadlines</p>
            </div>
          </div>
          {(student.universities || []).length === 0 ? (
            <div className={styles.emptyState}>
              <GraduationCap size={28} />
              <h3>No universities shortlisted</h3>
            </div>
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>University</th>
                    <th>Country</th>
                    <th>Intended Program</th>
                    <th>Type</th>
                    <th>Deadline</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {student.universities.map((u) => (
                    <tr key={u.id}>
                      <td>
                        <strong>{u.name}</strong>
                      </td>
                      <td>{u.country}</td>
                      <td>{u.intendedProgram || u.major}</td>
                      <td>{u.applicationType || "Regular Decision"}</td>
                      <td>{u.deadline}</td>
                      <td>
                        <StatusBadge value={u.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* RESOURCES (READ-ONLY) */}
      {activeTab === "resources" && (
        <section className={styles.panelFlush}>
          <div className={styles.panelHeader} style={{ padding: "20px 22px 0" }}>
            <div>
              <h2>Available Study Resources</h2>
              <p>Resources visible to {student.name} (library managed by Admin)</p>
            </div>
          </div>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Title</th>
                  <th>Category</th>
                  <th>Type</th>
                  <th style={{ textAlign: "right" }}>Open</th>
                </tr>
              </thead>
              <tbody>
                {studentResources.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <strong>{r.title}</strong>
                    </td>
                    <td>{r.category}</td>
                    <td>{r.type}</td>
                    <td style={{ textAlign: "right" }}>
                      <a
                        href={r.url}
                        target="_blank"
                        rel="noreferrer"
                        className={styles.smallButton}
                      >
                        Open <ExternalLink size={12} />
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* ISSUES & FEEDBACK */}
      {activeTab === "issues" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <section className={styles.panel}>
            <div className={styles.panelHeader}>
              <div>
                <h2>Active Issues ({activeIssues.length})</h2>
                <p>Track missed meetings, broken agreements, and repeated resubmissions</p>
              </div>
              <button
                type="button"
                className={styles.primaryButton}
                onClick={() => setShowIssueModal(true)}
              >
                <Plus size={14} />
                Log Issue
              </button>
            </div>

            {activeIssues.length === 0 ? (
              <p style={{ margin: 0, fontSize: 13, color: "#7d8ba0" }}>
                No active issues recorded.
              </p>
            ) : (
              <div className={styles.listStack}>
                {activeIssues.map((iss) => (
                  <div
                    key={iss.id}
                    style={{
                      padding: 14,
                      borderRadius: 11,
                      border: "1px solid #ffd8d8",
                      background: "#fff8f8",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                      <div>
                        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                          <strong>{iss.title}</strong>
                          <span className={`${styles.badge} ${styles.badgeDanger}`}>
                            {iss.category}
                          </span>
                          <StatusBadge value={iss.status} />
                        </div>
                        <p style={{ margin: "6px 0", fontSize: 13, color: "#334155" }}>
                          {iss.description}
                        </p>
                        {iss.curatorComment && (
                          <small style={{ color: "#475569" }}>
                            Comment: {iss.curatorComment}
                          </small>
                        )}
                      </div>
                      <button
                        type="button"
                        className={styles.primaryButton}
                        style={{ height: 32, padding: "0 12px", fontSize: 12, background: "#199565" }}
                        onClick={() =>
                          updateStudentIssue(student.id, iss.id, {
                            status: "Resolved",
                          })
                        }
                      >
                        Resolve
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className={styles.panel}>
            <div className={styles.panelHeader}>
              <div>
                <h2>Closed Issues History ({closedIssues.length})</h2>
                <p>Permanent record retained after resolution</p>
              </div>
            </div>
            {closedIssues.length === 0 ? (
              <p style={{ margin: 0, fontSize: 13, color: "#7d8ba0" }}>
                No closed issues.
              </p>
            ) : (
              <div className={styles.listStack}>
                {closedIssues.map((iss) => (
                  <div className={styles.listRow} key={iss.id}>
                    <div>
                      <strong>{iss.title}</strong>
                      <p style={{ margin: "4px 0 0", fontSize: 12.5, color: "#475569" }}>
                        {iss.description}
                      </p>
                    </div>
                    <StatusBadge value={iss.status} />
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* INTERNAL NOTES */}
      {activeTab === "notes" && (
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <div>
              <h2>Curator Internal Notes</h2>
              <p>
                <Lock size={12} style={{ verticalAlign: "-1px", marginRight: 4 }} />
                Private notes for {student.name} — never visible to the student.
              </p>
            </div>
          </div>

          <form
            onSubmit={handleNoteSubmit}
            style={{ display: "flex", gap: 10, marginBottom: 18 }}
          >
            <input
              style={{
                flex: 1,
                height: 40,
                padding: "0 12px",
                border: "1px solid #e8edf5",
                borderRadius: 9,
                fontSize: 13,
              }}
              placeholder="Write an internal curator note..."
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
            />
            <button type="submit" className={styles.primaryButton}>
              Add note
            </button>
          </form>

          {visibleNotes.length === 0 ? (
            <p style={{ color: "#7d8ba0", fontSize: 13 }}>
              No internal notes recorded yet.
            </p>
          ) : (
            <div className={styles.listStack}>
              {visibleNotes.map((note) => (
                <div className={styles.listRow} key={note.id}>
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                      <strong style={{ fontSize: 13, color: "#172b4d" }}>
                        {note.author}
                      </strong>
                      <span className={`${styles.badge} ${styles.badgeMuted}`}>
                        {note.role}
                      </span>
                      <span style={{ fontSize: 11.5, color: "#94a3b8" }}>
                        {note.createdAt}
                      </span>
                    </div>
                    <p style={{ margin: 0, fontSize: 13, color: "#334155" }}>
                      {note.text}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* ACTIVITY HISTORY */}
      {activeTab === "activity" && (
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <div>
              <h2>Activity History</h2>
              <p>Timeline of updates for {student.name}</p>
            </div>
          </div>
          {studentActivities.length === 0 ? (
            <p style={{ fontSize: 13, color: "#7d8ba0" }}>No activity yet.</p>
          ) : (
            <div className={styles.listStack}>
              {studentActivities.map((act) => (
                <div className={styles.listRow} key={act.id}>
                  <div className={styles.personMeta}>
                    <strong>
                      {act.actor}{" "}
                      <span style={{ fontWeight: 400, color: "#475569" }}>
                        {act.action}
                      </span>
                    </strong>
                    <span>{act.time}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* MODALS */}
      {showGoalModal && (
        <Modal
          title={editingGoal ? "Edit Goal" : "Add Goal"}
          onClose={() => setShowGoalModal(false)}
          maxWidth={540}
        >
          <form onSubmit={handleGoalSubmit}>
            <div className={styles.formField}>
              <label>Goal Title *</label>
              <input
                required
                value={goalForm.title}
                onChange={(e) =>
                  setGoalForm((p) => ({ ...p, title: e.target.value }))
                }
              />
            </div>
            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>Stage</label>
                <select
                  value={goalForm.stage}
                  onChange={(e) =>
                    setGoalForm((p) => ({ ...p, stage: e.target.value }))
                  }
                >
                  {GOAL_STAGES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
              <div className={styles.formField}>
                <label>Status</label>
                <select
                  value={goalForm.status}
                  onChange={(e) =>
                    setGoalForm((p) => ({ ...p, status: e.target.value }))
                  }
                >
                  {GOAL_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>Weight (%)</label>
                <input
                  type="number"
                  min="5"
                  max="100"
                  value={goalForm.weight}
                  onChange={(e) =>
                    setGoalForm((p) => ({ ...p, weight: e.target.value }))
                  }
                />
              </div>
              <div className={styles.formField}>
                <label>Target Date</label>
                <input
                  type="date"
                  value={goalForm.targetDate}
                  onChange={(e) =>
                    setGoalForm((p) => ({ ...p, targetDate: e.target.value }))
                  }
                />
              </div>
            </div>
            <div className={styles.formField}>
              <label>Completion Criteria</label>
              <input
                value={goalForm.completionCriteria}
                onChange={(e) =>
                  setGoalForm((p) => ({
                    ...p,
                    completionCriteria: e.target.value,
                  }))
                }
              />
            </div>
            <div className={styles.formField}>
              <label>Milestones (one per line)</label>
              <textarea
                value={goalForm.milestonesText}
                onChange={(e) =>
                  setGoalForm((p) => ({ ...p, milestonesText: e.target.value }))
                }
              />
            </div>
            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setShowGoalModal(false)}
              >
                Cancel
              </button>
              <button type="submit" className={styles.primaryButton}>
                Save Goal
              </button>
            </div>
          </form>
        </Modal>
      )}

      {showAssignModal && (
        <Modal
          title={`Assign Task to ${student.name}`}
          onClose={() => setShowAssignModal(false)}
          maxWidth={540}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!assignForm.title.trim()) return;
              assignTaskToStudents({
                templateId: assignForm.templateId,
                title: assignForm.title,
                description: assignForm.description,
                category: assignForm.category,
                priority: assignForm.priority,
                curatorId: currentCurator.id,
                goalId: assignForm.goalId,
                assignedBy: currentCurator.name,
                studentConfigs: [
                  {
                    studentId: student.id,
                    deadline: assignForm.deadline,
                    personalInstruction: assignForm.personalInstruction,
                  },
                ],
                targetLabel: student.name,
              });
              setShowAssignModal(false);
            }}
          >
            <div className={styles.formField}>
              <label>From Library Template (optional)</label>
              <select
                value={assignForm.templateId}
                onChange={(e) => {
                  const tpl = assignmentTemplates.find(
                    (t) => t.id === e.target.value,
                  );
                  if (tpl) {
                    setAssignForm((p) => ({
                      ...p,
                      templateId: tpl.id,
                      title: tpl.title,
                      description: tpl.description,
                      category: tpl.category,
                      priority: tpl.priority,
                    }));
                  } else {
                    setAssignForm((p) => ({ ...p, templateId: "" }));
                  }
                }}
              >
                <option value="">Custom Task</option>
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
              <label>Title *</label>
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
                <label>Deadline</label>
                <input
                  type="date"
                  value={assignForm.deadline}
                  onChange={(e) =>
                    setAssignForm((p) => ({ ...p, deadline: e.target.value }))
                  }
                />
              </div>
              <div className={styles.formField}>
                <label>Link to Goal</label>
                <select
                  value={assignForm.goalId}
                  onChange={(e) =>
                    setAssignForm((p) => ({ ...p, goalId: e.target.value }))
                  }
                >
                  <option value="">None</option>
                  {studentGoals.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className={styles.formField}>
              <label>Personal Instruction</label>
              <textarea
                value={assignForm.personalInstruction}
                onChange={(e) =>
                  setAssignForm((p) => ({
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
                onClick={() => setShowAssignModal(false)}
              >
                Cancel
              </button>
              <button type="submit" className={styles.primaryButton}>
                Assign Task
              </button>
            </div>
          </form>
        </Modal>
      )}

      {reviewTarget && (
        <Modal
          title={`Review — ${reviewTarget.title}`}
          subtitle={`${student.name} · Deadline: ${reviewTarget.deadline}`}
          onClose={() => setReviewTarget(null)}
          maxWidth={620}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {(reviewTarget.submissions || []).length === 0 ? (
              <p style={{ margin: 0, fontSize: 13, color: "#64748b" }}>
                No submission uploaded yet.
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

      {rescheduleTarget && (
        <Modal
          title="Reschedule Deadline"
          subtitle={rescheduleTarget.item.title}
          onClose={() => setRescheduleTarget(null)}
          maxWidth={440}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!rescheduleDate) return;
              if (rescheduleTarget.kind === "assignment") {
                rescheduleAssignmentDeadline(
                  rescheduleTarget.item.id,
                  rescheduleDate,
                  rescheduleReason,
                  currentCurator.name,
                );
              } else {
                rescheduleDeadline(
                  rescheduleTarget.item.id,
                  rescheduleDate,
                  rescheduleReason,
                  currentCurator.name,
                );
              }
              setRescheduleTarget(null);
            }}
          >
            <div className={styles.formField}>
              <label>New Date *</label>
              <input
                type="date"
                required
                value={rescheduleDate}
                onChange={(e) => setRescheduleDate(e.target.value)}
              />
            </div>
            <div className={styles.formField}>
              <label>Reason *</label>
              <textarea
                required
                value={rescheduleReason}
                onChange={(e) => setRescheduleReason(e.target.value)}
              />
            </div>
            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setRescheduleTarget(null)}
              >
                Cancel
              </button>
              <button type="submit" className={styles.primaryButton}>
                Save
              </button>
            </div>
          </form>
        </Modal>
      )}

      {showIssueModal && (
        <Modal
          title={`Log Issue — ${student.name}`}
          onClose={() => setShowIssueModal(false)}
          maxWidth={480}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!issueForm.title.trim()) return;
              addStudentIssue(student.id, {
                ...issueForm,
                reportedBy: currentCurator.name,
              });
              setIssueForm({
                category: "Missed Meeting",
                title: "",
                description: "",
                severity: "Medium",
                curatorComment: "",
              });
              setShowIssueModal(false);
            }}
          >
            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>Category</label>
                <select
                  value={issueForm.category}
                  onChange={(e) =>
                    setIssueForm((p) => ({ ...p, category: e.target.value }))
                  }
                >
                  {ISSUE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div className={styles.formField}>
                <label>Severity</label>
                <select
                  value={issueForm.severity}
                  onChange={(e) =>
                    setIssueForm((p) => ({ ...p, severity: e.target.value }))
                  }
                >
                  <option value="High">High</option>
                  <option value="Medium">Medium</option>
                  <option value="Low">Low</option>
                </select>
              </div>
            </div>
            <div className={styles.formField}>
              <label>Title *</label>
              <input
                required
                value={issueForm.title}
                onChange={(e) =>
                  setIssueForm((p) => ({ ...p, title: e.target.value }))
                }
              />
            </div>
            <div className={styles.formField}>
              <label>Details</label>
              <textarea
                value={issueForm.description}
                onChange={(e) =>
                  setIssueForm((p) => ({ ...p, description: e.target.value }))
                }
              />
            </div>
            <div className={styles.formField}>
              <label>Curator Comment</label>
              <textarea
                value={issueForm.curatorComment}
                onChange={(e) =>
                  setIssueForm((p) => ({
                    ...p,
                    curatorComment: e.target.value,
                  }))
                }
              />
            </div>
            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setShowIssueModal(false)}
              >
                Cancel
              </button>
              <button type="submit" className={styles.primaryButton}>
                Log Issue
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
