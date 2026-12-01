"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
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
  UserCheck,
  Plus,
  ExternalLink,
  MessageSquareWarning,
  CheckCircle2,
  CalendarPlus,
  Eye,
  ShieldAlert,
  ArrowUpRight,
  Lock,
} from "lucide-react";

import styles from "../../Admin.module.css";
import { computeDaysLate, useAdmin } from "../../context/AdminContext";
import { Modal, StatusBadge } from "../../components/AdminUI";

const profileTabs = [
  { id: "overview", label: "Overview", icon: UserRound },
  { id: "goals", label: "Goals & Plan", icon: Target },
  { id: "assignments", label: "Assignments", icon: ClipboardList },
  { id: "deadlines", label: "Deadlines", icon: CalendarClock },
  { id: "documents", label: "Documents & Essays", icon: FileText },
  { id: "universities", label: "Universities", icon: GraduationCap },
  { id: "resources", label: "Resources", icon: BookOpen },
  { id: "activity", label: "Activity History", icon: History },
  { id: "issues", label: "Issues & Feedback", icon: MessageSquareWarning },
  { id: "notes", label: "Internal Notes", icon: StickyNote },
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

export default function AdminStudentProfilePage() {
  const params = useParams();
  const studentId = params?.id;
  const {
    students,
    curators,
    assignments,
    goals,
    resources,
    deadlines,
    activities,
    settings,
    updateStudent,
    assignCuratorToStudent,
    addStudentNote,
    addStudentUniversity,
    updateStudentUniversity,
    addStudentDocument,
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
    addResource,
  } = useAdmin();

  const student = students.find((s) => s.id === studentId);
  const [activeTab, setActiveTab] = useState("overview");

  // Modals
  const [showEditModal, setShowEditModal] = useState(false);
  const [showUniModal, setShowUniModal] = useState(false);
  const [showDocModal, setShowDocModal] = useState(false);
  const [showGoalModal, setShowGoalModal] = useState(false);
  const [editingGoal, setEditingGoal] = useState(null);
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [reviewTarget, setReviewTarget] = useState(null);
  const [reviewFeedback, setReviewFeedback] = useState("");
  const [rescheduleTarget, setRescheduleTarget] = useState(null); // { kind: 'deadline' | 'assignment', item }
  const [rescheduleDate, setRescheduleDate] = useState("");
  const [rescheduleReason, setRescheduleReason] = useState("");
  const [showIssueModal, setShowIssueModal] = useState(false);
  const [showResourceModal, setShowResourceModal] = useState(false);
  const [noteInput, setNoteInput] = useState("");
  const [noteAdminOnly, setNoteAdminOnly] = useState(false);

  const [editForm, setEditForm] = useState({
    name: "",
    email: "",
    phone: "",
    city: "",
    country: "",
    targetCountry: "United States",
    major: "",
    grade: "Grade 11",
    graduationYear: "2027",
    gpa: "",
    gradingScale: "4.0 Scale",
    satScore: "",
    ieltsScore: "",
    toeflScore: "",
    group: "",
    cycle: "Fall 2027",
    curatorId: "",
  });

  const [uniForm, setUniForm] = useState({
    name: "",
    country: "USA",
    intendedProgram: "",
    applicationType: "Early Action",
    deadline: "2027-01-05",
    status: "Shortlisted",
  });

  const [docForm, setDocForm] = useState({
    name: "",
    type: "Transcript",
    status: "Verified",
  });

  const [goalForm, setGoalForm] = useState({
    title: "",
    description: "",
    stage: "Essays & Docs",
    priority: "High",
    weight: 20,
    targetDate: "2026-12-20",
    progress: 25,
    status: "In Progress",
    completionCriteria: "",
    curatorId: "",
    milestonesText: "",
  });

  const [assignForm, setAssignForm] = useState({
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

  const [resForm, setResForm] = useState({
    title: "",
    description: "",
    category: "Applications",
    type: "Guide",
    url: "https://",
  });

  const curator = curators.find((c) => c.id === student?.curatorId);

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

  const issuesList = student?.issues || [];
  const activeIssues = issuesList.filter(
    (iss) => iss.status === "Open" || iss.status === "In Progress",
  );
  const closedIssues = issuesList.filter(
    (iss) => iss.status === "Resolved" || iss.status === "Closed",
  );

  const totalGoalWeight = studentGoals.reduce(
    (sum, g) => sum + Number(g.weight || 0),
    0,
  );
  const confirmedGoalWeight = studentGoals
    .filter((g) => g.status === "Completed")
    .reduce((sum, g) => sum + Number(g.weight || 0), 0);

  if (!student) {
    return (
      <div className={styles.panel}>
        <div className={styles.emptyState}>
          <UserRound size={32} />
          <h3>Student not found</h3>
          <p>The requested student profile does not exist.</p>
          <Link href="/admin/students" className={styles.primaryButton}>
            <ArrowLeft size={16} />
            Back to students
          </Link>
        </div>
      </div>
    );
  }

  function openEdit() {
    setEditForm({
      name: student.name,
      email: student.email,
      phone: student.phone || "",
      city: student.city || "",
      country: student.country || "",
      targetCountry: student.targetCountry,
      major: student.major,
      grade: student.grade || "",
      graduationYear: student.graduationYear || "2027",
      gpa: student.gpa || "",
      gradingScale: student.gradingScale || "4.0 Scale",
      satScore: student.satScore || "",
      ieltsScore: student.ieltsScore || "",
      toeflScore: student.toeflScore || "",
      group: student.group || "",
      cycle: student.cycle,
      curatorId: student.curatorId || "",
    });
    setShowEditModal(true);
  }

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
      curatorId: student.curatorId || curators[0]?.id || "",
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
      curatorId: g.curatorId || student.curatorId || "",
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
      curatorId: goalForm.curatorId,
      milestones: milestoneLines.map((line, i) => ({
        id: editingGoal?.milestones?.[i]?.id || `m-${Date.now()}-${i}`,
        title: line,
        completed: editingGoal?.milestones?.[i]?.completed || false,
        dueDate: goalForm.targetDate,
      })),
    };

    if (editingGoal) {
      updateGoal(editingGoal.id, payload);
    } else {
      addGoal({ ...payload, studentId: student.id });
    }
    setShowGoalModal(false);
  }

  function handleEditSubmit(e) {
    e.preventDefault();
    updateStudent(student.id, {
      ...editForm,
      curatorId: editForm.curatorId || null,
    });
    setShowEditModal(false);
  }

  function handleNoteSubmit(e) {
    e.preventDefault();
    if (!noteInput.trim()) return;
    addStudentNote(
      student.id,
      noteInput,
      settings.adminName,
      "Admin",
      noteAdminOnly,
    );
    setNoteInput("");
    setNoteAdminOnly(false);
  }

  const currentOverdueDeadlines = studentDeadlines.filter(
    (d) => !d.completed && computeDaysLate(d.date, "") > 0,
  );
  const historicalOverdueDeadlines = studentDeadlines.filter(
    (d) => d.historicalOverdue || (d.completed && computeDaysLate(d.date, d.actualSubmittedAt) > 0),
  );

  return (
    <div>
      <div style={{ marginBottom: 14 }}>
        <Link href="/admin/students" className={styles.viewAll}>
          <ArrowLeft size={15} />
          Back to Students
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
              style={{ width: 56, height: 56, fontSize: 18, borderRadius: 14 }}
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
                {activeIssues.length > 0 && (
                  <span className={`${styles.badge} ${styles.badgeDanger}`}>
                    {activeIssues.length} active issue{activeIssues.length > 1 ? "s" : ""}
                  </span>
                )}
              </div>
              <p
                style={{
                  margin: "5px 0 0",
                  color: "#64748b",
                  fontSize: 13,
                }}
              >
                {student.major} · Target: {student.targetCountry} · Group:{" "}
                {student.group || "General"}
              </p>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
            <div style={{ textAlign: "right" }}>
              <span style={{ fontSize: 11, color: "#7d8ba0" }}>
                Weighted Progress ({confirmedGoalWeight}/{totalGoalWeight || 100}%)
              </span>
              <div style={{ fontSize: 22, fontWeight: 750, color: "#1769ea" }}>
                {student.progress}%
              </div>
            </div>

            <select
              aria-label="Quick assign curator"
              className={styles.selectInput}
              value={student.curatorId || ""}
              onChange={(e) => assignCuratorToStudent(student.id, e.target.value)}
            >
              <option value="">Unassigned Curator</option>
              {curators.map((c) => (
                <option key={c.id} value={c.id}>
                  Curator: {c.name}
                </option>
              ))}
            </select>

            <button
              type="button"
              className={styles.primaryButton}
              onClick={openEdit}
            >
              <Pencil size={15} />
              Edit profile
            </button>
          </div>
        </div>
      </section>

      {/* 10 Tabs */}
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

      {/* TAB 1: OVERVIEW */}
      {activeTab === "overview" && (
        <div className={styles.twoColGrid}>
          <section className={styles.panel}>
            <div className={styles.panelHeader}>
              <div>
                <h2>Personal &amp; Contact Information</h2>
                <p>Student identity, curator assignment, and enrollment details</p>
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
                <span style={{ color: "#7d8ba0", fontSize: 13 }}>
                  <UserCheck size={14} style={{ verticalAlign: "-2px", marginRight: 6 }} />
                  Assigned Curator
                </span>
                {curator ? (
                  <Link href="/admin/curators" className={styles.viewAll}>
                    {curator.name}
                    <ArrowUpRight size={13} />
                  </Link>
                ) : (
                  <strong style={{ fontSize: 13, color: "#d94a4a" }}>
                    Unassigned
                  </strong>
                )}
              </div>
              <div className={styles.listRow}>
                <span style={{ color: "#7d8ba0", fontSize: 13 }}>
                  Program Start &amp; Grad Year
                </span>
                <strong style={{ fontSize: 13 }}>
                  {student.programStartDate || student.joinedDate} · Class of{" "}
                  {student.graduationYear || "2027"}
                </strong>
              </div>
            </div>
          </section>

          <section className={styles.panel}>
            <div className={styles.panelHeader}>
              <div>
                <h2>Academic Profile &amp; Activities</h2>
                <p>GPA, grading scale, standardized tests, and schools</p>
              </div>
            </div>
            <div className={styles.listStack}>
              <div className={styles.listRow}>
                <span style={{ color: "#7d8ba0", fontSize: 13 }}>Current Grade</span>
                <strong style={{ fontSize: 13 }}>{student.grade || "—"}</strong>
              </div>
              <div className={styles.listRow}>
                <span style={{ color: "#7d8ba0", fontSize: 13 }}>GPA &amp; Scale</span>
                <strong style={{ fontSize: 13 }}>
                  {student.gpa || "—"} ({student.gradingScale || "4.0 Scale"})
                </strong>
              </div>
              <div className={styles.listRow}>
                <span style={{ color: "#7d8ba0", fontSize: 13 }}>SAT / IELTS / TOEFL</span>
                <strong style={{ fontSize: 13 }}>
                  SAT {student.satScore || "—"} · IELTS {student.ieltsScore || "—"} · TOEFL{" "}
                  {student.toeflScore || "—"}
                </strong>
              </div>
              <div className={styles.listRow}>
                <span style={{ color: "#7d8ba0", fontSize: 13 }}>Schools</span>
                <strong style={{ fontSize: 13 }}>
                  {(student.schools || []).map((s) => s.name).join(", ") || "—"}
                </strong>
              </div>
              <div className={styles.listRow}>
                <span style={{ color: "#7d8ba0", fontSize: 13 }}>
                  Extracurriculars &amp; Awards
                </span>
                <strong style={{ fontSize: 13 }}>
                  {(student.activitiesList || []).length} recorded entries
                </strong>
              </div>
              <div className={styles.listRow}>
                <span style={{ color: "#7d8ba0", fontSize: 13 }}>
                  Active Assignments / Confirmed Goals
                </span>
                <strong style={{ fontSize: 13 }}>
                  {studentAssignments.length} tasks · {student.completedGoalsCount || 0}/
                  {student.goalsCount || 0} goals
                </strong>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: GOALS & PLAN */}
      {activeTab === "goals" && (
        <section className={styles.panelFlush}>
          <div className={styles.panelHeader} style={{ padding: "20px 22px 0" }}>
            <div>
              <h2>Goals &amp; Individual Admission Plan</h2>
              <p>
                Overall progress ({student.progress}%) is calculated from weights of
                curator/admin-confirmed goals.
              </p>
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
              <p>Add weighted long-term goals to build the admission roadmap.</p>
            </div>
          ) : (
            <div style={{ padding: 20, display: "flex", flexDirection: "column", gap: 12 }}>
              {studentGoals.map((g) => {
                const respCurator = curators.find((c) => c.id === g.curatorId);
                const linkedAsgs = studentAssignments.filter(
                  (a) => a.goalId === g.id || (g.relatedAssignmentIds || []).includes(a.id),
                );
                return (
                  <div
                    key={g.id}
                    style={{
                      padding: 16,
                      borderRadius: 12,
                      border: "1px solid #e8edf5",
                      background: "#fbfdff",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "flex-start",
                        gap: 12,
                        flexWrap: "wrap",
                      }}
                    >
                      <div>
                        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                          <strong style={{ fontSize: 15, color: "#172b4d" }}>
                            {g.title}
                          </strong>
                          <span className={`${styles.badge} ${styles.badgeBlue}`}>
                            {g.stage}
                          </span>
                          <span className={`${styles.badge} ${styles.badgePurple}`}>
                            Weight: {g.weight || 0}%
                          </span>
                          <StatusBadge value={g.priority} />
                          <StatusBadge value={g.status} />
                        </div>
                        {g.description && (
                          <p style={{ margin: "6px 0 0", fontSize: 13, color: "#475569" }}>
                            {g.description}
                          </p>
                        )}
                        <div style={{ marginTop: 6, fontSize: 12, color: "#64748b", display: "flex", gap: 14, flexWrap: "wrap" }}>
                          <span>Target Date: {g.targetDate}</span>
                          <span>
                            Responsible Curator: {respCurator ? respCurator.name : "Unassigned"}
                          </span>
                          {g.confirmedBy && (
                            <span style={{ color: "#199565", fontWeight: 600 }}>
                              Confirmed by {g.confirmedBy} ({g.confirmedAt})
                            </span>
                          )}
                        </div>
                        {g.completionCriteria && (
                          <div style={{ marginTop: 6, fontSize: 12, color: "#334155" }}>
                            <strong>Completion Criteria:</strong> {g.completionCriteria}
                          </div>
                        )}
                      </div>

                      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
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
                            style={{ background: "#199565", height: 32, padding: "0 12px", fontSize: 12 }}
                            onClick={() => confirmGoalCompletion(g.id)}
                          >
                            <CheckCircle2 size={13} />
                            Confirm Goal Completion
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Milestones */}
                    {(g.milestones || []).length > 0 && (
                      <div style={{ marginTop: 12, paddingTop: 10, borderTop: "1px solid #eef2f8" }}>
                        <strong style={{ fontSize: 11.5, color: "#64748b", display: "block", marginBottom: 6 }}>
                          MILESTONES
                        </strong>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                          {g.milestones.map((m) => (
                            <label
                              key={m.id}
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 6,
                                padding: "5px 10px",
                                borderRadius: 8,
                                border: "1px solid #e2e8f0",
                                background: m.completed ? "#eefaf3" : "#ffffff",
                                fontSize: 12,
                                cursor: "pointer",
                              }}
                            >
                              <input
                                type="checkbox"
                                checked={m.completed}
                                onChange={() => toggleGoalMilestone(g.id, m.id)}
                              />
                              <span
                                style={{
                                  textDecoration: m.completed ? "line-through" : "none",
                                  color: m.completed ? "#199565" : "#334155",
                                }}
                              >
                                {m.title}
                              </span>
                            </label>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Linked Assignments */}
                    {linkedAsgs.length > 0 && (
                      <div style={{ marginTop: 10, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 12 }}>
                        <span style={{ color: "#64748b", fontWeight: 600 }}>Related Assignments:</span>
                        {linkedAsgs.map((a) => (
                          <button
                            key={a.id}
                            type="button"
                            className={styles.smallButton}
                            onClick={() => {
                              setReviewTarget(a);
                              setReviewFeedback(a.feedback || "");
                            }}
                          >
                            {a.title} ({a.status})
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* TAB 3: ASSIGNMENTS */}
      {activeTab === "assignments" && (
        <section className={styles.panelFlush}>
          <div className={styles.panelHeader} style={{ padding: "20px 22px 0" }}>
            <div>
              <h2>Student Assignments &amp; Submissions</h2>
              <p>
                Independent tasks for {student.name}. Editing a task here does not
                affect other students.
              </p>
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <Link href="/admin/assignments" className={styles.secondaryButton}>
                Assignments Library
              </Link>
              <button
                type="button"
                className={styles.primaryButton}
                onClick={() => {
                  setAssignForm({
                    title: "",
                    description: "",
                    personalInstruction: "",
                    category: settings.assignmentCategories[0] || "Essay Writing",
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
          </div>

          {studentAssignments.length === 0 ? (
            <div className={styles.emptyState}>
              <ClipboardList size={28} />
              <h3>No assignments yet</h3>
              <p>Assign a personalized task to this student.</p>
            </div>
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Title &amp; Instruction</th>
                    <th>Category</th>
                    <th>Attempts</th>
                    <th>Revisions</th>
                    <th>Deadline</th>
                    <th>Status</th>
                    <th style={{ textAlign: "right" }}>Review</th>
                  </tr>
                </thead>
                <tbody>
                  {studentAssignments.map((a) => (
                    <tr key={a.id}>
                      <td>
                        <div className={styles.personMeta}>
                          <strong>{a.title}</strong>
                          <span>
                            {a.personalInstruction || a.description || "Standard instructions"}
                          </span>
                        </div>
                      </td>
                      <td>{a.category}</td>
                      <td>{(a.submissions || []).length}</td>
                      <td>{a.revisionCount || 0}</td>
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
                            Submissions ({(a.submissions || []).length})
                          </button>
                          <button
                            type="button"
                            className={styles.iconActionBtn}
                            title="Reschedule deadline"
                            onClick={() => {
                              setRescheduleTarget({ kind: "assignment", item: a });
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

      {/* TAB 4: DEADLINES & COMPLIANCE HISTORY */}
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
                <span>Total Reschedules</span>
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
            <div className={styles.panelHeader} style={{ padding: "20px 22px 0" }}>
              <div>
                <h2>Deadline Compliance &amp; Reschedule History</h2>
                <p>
                  Tracks initial deadline, current deadline, actual submission date,
                  days late, reschedule count &amp; reasons
                </p>
              </div>
            </div>

            {studentDeadlines.length === 0 ? (
              <div className={styles.emptyState}>
                <CalendarClock size={28} />
                <h3>No deadlines scheduled</h3>
              </div>
            ) : (
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>Milestone / Deadline</th>
                      <th>Initial Deadline</th>
                      <th>Current Deadline</th>
                      <th>Actual Submitted</th>
                      <th>Days Late</th>
                      <th>Reschedules &amp; Reason</th>
                      <th>Status</th>
                      <th style={{ textAlign: "right" }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {studentDeadlines.map((d) => {
                      const daysLate = computeDaysLate(
                        d.date,
                        d.completed ? d.actualSubmittedAt || "2026-12-01" : "",
                      );
                      return (
                        <tr key={d.id}>
                          <td>
                            <div className={styles.personMeta}>
                              <strong>{d.title}</strong>
                              <span>{d.category}</span>
                            </div>
                          </td>
                          <td>{d.initialDate || d.date}</td>
                          <td>
                            <strong>{d.date}</strong>
                          </td>
                          <td>{d.actualSubmittedAt || "—"}</td>
                          <td>
                            {daysLate > 0 ? (
                              <span className={`${styles.badge} ${styles.badgeDanger}`}>
                                {daysLate}d late
                              </span>
                            ) : (
                              <span style={{ color: "#199565", fontSize: 12 }}>On time</span>
                            )}
                          </td>
                          <td>
                            <div className={styles.personMeta}>
                              <strong>{d.rescheduleCount || 0}x rescheduled</strong>
                              <span>{d.rescheduleReason || "—"}</span>
                            </div>
                          </td>
                          <td>
                            <StatusBadge
                              value={
                                d.completed
                                  ? "Completed"
                                  : daysLate > 0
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
                                  setRescheduleTarget({ kind: "deadline", item: d });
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
            )}
          </section>
        </div>
      )}

      {/* TAB 5: DOCUMENTS & ESSAYS */}
      {activeTab === "documents" && (
        <section className={styles.panelFlush}>
          <div className={styles.panelHeader} style={{ padding: "20px 22px 0" }}>
            <div>
              <h2>Documents &amp; Essays</h2>
              <p>Transcripts, test certificates, and essay drafts</p>
            </div>
            <button
              type="button"
              className={styles.smallButton}
              onClick={() => setShowDocModal(true)}
            >
              <Plus size={14} />
              Add document
            </button>
          </div>
          {(student.documents || []).length === 0 ? (
            <div className={styles.emptyState}>
              <FileText size={28} />
              <h3>No documents uploaded</h3>
              <p>Record student transcripts or test score certificates here.</p>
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
                    <th style={{ textAlign: "right" }}>Action</th>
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

      {/* TAB 6: UNIVERSITIES */}
      {activeTab === "universities" && (
        <section className={styles.panelFlush}>
          <div className={styles.panelHeader} style={{ padding: "20px 22px 0" }}>
            <div>
              <h2>Target Universities</h2>
              <p>Shortlisted institutions, intended programs, and application rounds</p>
            </div>
            <button
              type="button"
              className={styles.smallButton}
              onClick={() => setShowUniModal(true)}
            >
              <Plus size={14} />
              Add university
            </button>
          </div>
          {(student.universities || []).length === 0 ? (
            <div className={styles.emptyState}>
              <GraduationCap size={28} />
              <h3>No universities shortlisted</h3>
              <p>Add target institutions to monitor application deadlines.</p>
            </div>
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>University</th>
                    <th>Country</th>
                    <th>Intended Program</th>
                    <th>App Type</th>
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
                        <select
                          aria-label={`Status for ${u.name}`}
                          className={styles.selectInput}
                          value={u.status}
                          onChange={(e) =>
                            updateStudentUniversity(student.id, u.id, {
                              status: e.target.value,
                            })
                          }
                        >
                          <option value="Researching">Researching</option>
                          <option value="Shortlisted">Shortlisted</option>
                          <option value="Applying">Applying</option>
                          <option value="Submitted">Submitted</option>
                          <option value="Accepted">Accepted</option>
                          <option value="Waitlisted">Waitlisted</option>
                          <option value="Rejected">Rejected</option>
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

      {/* TAB 7: RESOURCES */}
      {activeTab === "resources" && (
        <section className={styles.panelFlush}>
          <div className={styles.panelHeader} style={{ padding: "20px 22px 0" }}>
            <div>
              <h2>Assigned Resources</h2>
              <p>
                Materials visible to {student.name} (All Students, {student.group},
                or Individual)
              </p>
            </div>
            <button
              type="button"
              className={styles.smallButton}
              onClick={() => setShowResourceModal(true)}
            >
              <Plus size={14} />
              Assign Personal Resource
            </button>
          </div>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Title</th>
                  <th>Category</th>
                  <th>Type</th>
                  <th>Audience</th>
                  <th style={{ textAlign: "right" }}>Link</th>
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
                    <td>
                      <span className={`${styles.badge} ${styles.badgeBlue}`}>
                        {r.audienceTarget}
                      </span>
                    </td>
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

      {/* TAB 8: ACTIVITY HISTORY */}
      {activeTab === "activity" && (
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <div>
              <h2>Activity History</h2>
              <p>Complete chronological log for {student.name}</p>
            </div>
          </div>
          {studentActivities.length === 0 ? (
            <p style={{ fontSize: 13, color: "#7d8ba0" }}>
              No recent activity recorded for this student.
            </p>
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
                  <span className={`${styles.badge} ${styles.badgeMuted}`}>
                    {act.category || act.type}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* TAB 9: ISSUES & FEEDBACK */}
      {activeTab === "issues" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <section className={styles.panel}>
            <div className={styles.panelHeader}>
              <div>
                <h2>Active Issues &amp; Escalations ({activeIssues.length})</h2>
                <p>
                  Log missed meetings, broken agreements, repeated resubmissions, and
                  internal curator comments. Resolved issues move to closed history
                  and are never deleted.
                </p>
              </div>
              <button
                type="button"
                className={styles.primaryButton}
                onClick={() => setShowIssueModal(true)}
              >
                <Plus size={14} />
                Log Student Issue
              </button>
            </div>

            {activeIssues.length === 0 ? (
              <p style={{ margin: 0, fontSize: 13, color: "#7d8ba0" }}>
                No active issues for {student.name}.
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
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "flex-start",
                        gap: 12,
                        flexWrap: "wrap",
                      }}
                    >
                      <div>
                        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                          <strong style={{ fontSize: 14, color: "#172b4d" }}>
                            {iss.title}
                          </strong>
                          <span className={`${styles.badge} ${styles.badgeDanger}`}>
                            {iss.category}
                          </span>
                          <StatusBadge value={iss.severity} />
                          <StatusBadge value={iss.status} />
                        </div>
                        <p style={{ margin: "6px 0", fontSize: 13, color: "#334155" }}>
                          {iss.description}
                        </p>
                        {iss.curatorComment && (
                          <div style={{ fontSize: 12.5, color: "#475569" }}>
                            <strong>Internal Curator Comment:</strong> {iss.curatorComment}
                          </div>
                        )}
                        <span style={{ display: "block", marginTop: 4, fontSize: 11.5, color: "#94a3b8" }}>
                          Reported by {iss.reportedBy} on {iss.createdAt}
                        </span>
                      </div>

                      <div style={{ display: "flex", gap: 8 }}>
                        <button
                          type="button"
                          className={styles.smallButton}
                          onClick={() =>
                            updateStudentIssue(student.id, iss.id, {
                              status: "In Progress",
                            })
                          }
                        >
                          In Progress
                        </button>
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
                          Resolve &amp; Close
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className={styles.panel}>
            <div className={styles.panelHeader}>
              <div>
                <h2>Closed &amp; Resolved Issues History ({closedIssues.length})</h2>
                <p>Permanent record retained for audit and mentorship continuity</p>
              </div>
            </div>

            {closedIssues.length === 0 ? (
              <p style={{ margin: 0, fontSize: 13, color: "#7d8ba0" }}>
                No closed issues recorded yet.
              </p>
            ) : (
              <div className={styles.listStack}>
                {closedIssues.map((iss) => (
                  <div className={styles.listRow} key={iss.id}>
                    <div>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <strong style={{ fontSize: 13.5, color: "#172b4d" }}>
                          {iss.title}
                        </strong>
                        <span className={`${styles.badge} ${styles.badgeMuted}`}>
                          {iss.category}
                        </span>
                        <StatusBadge value={iss.status} />
                      </div>
                      <p style={{ margin: "4px 0", fontSize: 12.5, color: "#475569" }}>
                        {iss.description}
                      </p>
                      {iss.curatorComment && (
                        <small style={{ color: "#334155" }}>
                          Resolution note: {iss.curatorComment}
                        </small>
                      )}
                    </div>
                    <span style={{ fontSize: 11.5, color: "#94a3b8", whiteSpace: "nowrap" }}>
                      Closed {iss.resolvedAt || iss.createdAt}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 10: INTERNAL NOTES */}
      {activeTab === "notes" && (
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <div>
              <h2>Internal Admin &amp; Curator Notes</h2>
              <p>
                <Lock size={12} style={{ verticalAlign: "-1px", marginRight: 4 }} />
                Strictly confidential staff notes — never visible to the student.
              </p>
            </div>
          </div>

          <form
            onSubmit={handleNoteSubmit}
            style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 18 }}
          >
            <div style={{ display: "flex", gap: 10 }}>
              <input
                style={{
                  flex: 1,
                  height: 40,
                  padding: "0 12px",
                  border: "1px solid #e8edf5",
                  borderRadius: 9,
                  fontSize: 13,
                }}
                placeholder="Write an internal note about this student..."
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
              />
              <button type="submit" className={styles.primaryButton}>
                Add note
              </button>
            </div>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 12.5, color: "#475569", cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={noteAdminOnly}
                onChange={(e) => setNoteAdminOnly(e.target.checked)}
              />
              Admin-only note (hidden from curators)
            </label>
          </form>

          {(student.internalNotes || []).length === 0 ? (
            <p style={{ color: "#7d8ba0", fontSize: 13 }}>
              No internal notes recorded yet.
            </p>
          ) : (
            <div className={styles.listStack}>
              {student.internalNotes.map((note) => (
                <div className={styles.listRow} key={note.id}>
                  <div>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        marginBottom: 4,
                      }}
                    >
                      <strong style={{ fontSize: 13, color: "#172b4d" }}>
                        {note.author}
                      </strong>
                      <span className={`${styles.badge} ${styles.badgeMuted}`}>
                        {note.role}
                      </span>
                      {note.adminOnly && (
                        <span className={`${styles.badge} ${styles.badgeDanger}`}>
                          Admin Only
                        </span>
                      )}
                      <span style={{ fontSize: 11.5, color: "#94a3b8" }}>
                        {note.createdAt}
                      </span>
                    </div>
                    <p
                      style={{
                        margin: 0,
                        fontSize: 13,
                        color: "#334155",
                        lineHeight: 1.5,
                      }}
                    >
                      {note.text}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* MODAL: Edit Profile */}
      {showEditModal && (
        <Modal
          title={`Edit Profile — ${student.name}`}
          subtitle="Update personal, academic, and curator assignment details."
          onClose={() => setShowEditModal(false)}
          maxWidth={600}
        >
          <form onSubmit={handleEditSubmit}>
            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>Full Name</label>
                <input
                  required
                  value={editForm.name}
                  onChange={(e) =>
                    setEditForm((p) => ({ ...p, name: e.target.value }))
                  }
                />
              </div>
              <div className={styles.formField}>
                <label>Email</label>
                <input
                  type="email"
                  required
                  value={editForm.email}
                  onChange={(e) =>
                    setEditForm((p) => ({ ...p, email: e.target.value }))
                  }
                />
              </div>
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>Phone</label>
                <input
                  value={editForm.phone}
                  onChange={(e) =>
                    setEditForm((p) => ({ ...p, phone: e.target.value }))
                  }
                />
              </div>
              <div className={styles.formField}>
                <label>Intended Major</label>
                <input
                  value={editForm.major}
                  onChange={(e) =>
                    setEditForm((p) => ({ ...p, major: e.target.value }))
                  }
                />
              </div>
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>GPA</label>
                <input
                  value={editForm.gpa}
                  onChange={(e) =>
                    setEditForm((p) => ({ ...p, gpa: e.target.value }))
                  }
                />
              </div>
              <div className={styles.formField}>
                <label>SAT / IELTS / TOEFL</label>
                <div style={{ display: "flex", gap: 6 }}>
                  <input
                    placeholder="SAT"
                    value={editForm.satScore}
                    onChange={(e) =>
                      setEditForm((p) => ({ ...p, satScore: e.target.value }))
                    }
                  />
                  <input
                    placeholder="IELTS"
                    value={editForm.ieltsScore}
                    onChange={(e) =>
                      setEditForm((p) => ({ ...p, ieltsScore: e.target.value }))
                    }
                  />
                  <input
                    placeholder="TOEFL"
                    value={editForm.toeflScore}
                    onChange={(e) =>
                      setEditForm((p) => ({ ...p, toeflScore: e.target.value }))
                    }
                  />
                </div>
              </div>
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>Assigned Curator</label>
                <select
                  value={editForm.curatorId}
                  onChange={(e) =>
                    setEditForm((p) => ({ ...p, curatorId: e.target.value }))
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
              <div className={styles.formField}>
                <label>Group</label>
                <select
                  value={editForm.group}
                  onChange={(e) =>
                    setEditForm((p) => ({ ...p, group: e.target.value }))
                  }
                >
                  {settings.groups.map((g) => (
                    <option key={g.id} value={g.name}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setShowEditModal(false)}
              >
                Cancel
              </button>
              <button type="submit" className={styles.primaryButton}>
                Save profile
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* MODAL: Add / Edit Goal */}
      {showGoalModal && (
        <Modal
          title={editingGoal ? "Edit Goal" : "Add Long-Term Goal"}
          subtitle="Goals contribute to overall student progress via their weight when confirmed."
          onClose={() => setShowGoalModal(false)}
          maxWidth={560}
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
                placeholder="e.g. Finalize Personal Statement & Supplementals"
              />
            </div>

            <div className={styles.formField}>
              <label>Description</label>
              <textarea
                value={goalForm.description}
                onChange={(e) =>
                  setGoalForm((p) => ({ ...p, description: e.target.value }))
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
                <label>Priority</label>
                <select
                  value={goalForm.priority}
                  onChange={(e) =>
                    setGoalForm((p) => ({ ...p, priority: e.target.value }))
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
                  value={goalForm.weight}
                  onChange={(e) =>
                    setGoalForm((p) => ({ ...p, weight: e.target.value }))
                  }
                />
              </div>
            </div>

            <div className={styles.formGrid}>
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
              <div className={styles.formField}>
                <label>Responsible Curator</label>
                <select
                  value={goalForm.curatorId}
                  onChange={(e) =>
                    setGoalForm((p) => ({ ...p, curatorId: e.target.value }))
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
                placeholder="What must be verified before confirming completion?"
              />
            </div>

            <div className={styles.formField}>
              <label>Milestones (one per line)</label>
              <textarea
                value={goalForm.milestonesText}
                onChange={(e) =>
                  setGoalForm((p) => ({ ...p, milestonesText: e.target.value }))
                }
                placeholder="Outline approved&#10;First draft submitted&#10;Final polish verified"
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
                {editingGoal ? "Save Goal" : "Create Goal"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* MODAL: Assign Task Directly to Student */}
      {showAssignModal && (
        <Modal
          title={`Assign Task to ${student.name}`}
          subtitle="Creates an individual assignment instance linked to this student."
          onClose={() => setShowAssignModal(false)}
          maxWidth={540}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!assignForm.title.trim()) return;
              assignTaskToStudents({
                title: assignForm.title,
                description: assignForm.description,
                category: assignForm.category,
                priority: assignForm.priority,
                curatorId: student.curatorId || "",
                goalId: assignForm.goalId,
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
              <label>Assignment Title *</label>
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
                <label>Priority</label>
                <select
                  value={assignForm.priority}
                  onChange={(e) =>
                    setAssignForm((p) => ({ ...p, priority: e.target.value }))
                  }
                >
                  <option value="High">High</option>
                  <option value="Medium">Medium</option>
                  <option value="Low">Low</option>
                </select>
              </div>
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>Individual Deadline</label>
                <input
                  type="date"
                  value={assignForm.deadline}
                  onChange={(e) =>
                    setAssignForm((p) => ({ ...p, deadline: e.target.value }))
                  }
                />
              </div>
              <div className={styles.formField}>
                <label>Link to Long-Term Goal</label>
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
              <label>General Description</label>
              <textarea
                value={assignForm.description}
                onChange={(e) =>
                  setAssignForm((p) => ({ ...p, description: e.target.value }))
                }
              />
            </div>

            <div className={styles.formField}>
              <label>Personal Instruction for {student.name}</label>
              <textarea
                value={assignForm.personalInstruction}
                onChange={(e) =>
                  setAssignForm((p) => ({
                    ...p,
                    personalInstruction: e.target.value,
                  }))
                }
                placeholder="Specific guidance only for this student..."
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

      {/* MODAL: View Submission Attempts & Review */}
      {reviewTarget && (
        <Modal
          title={`Submissions & Review — ${reviewTarget.title}`}
          subtitle={`${student.name} · Deadline: ${reviewTarget.deadline}`}
          onClose={() => setReviewTarget(null)}
          maxWidth={640}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {(reviewTarget.submissions || []).length === 0 ? (
              <p style={{ margin: 0, fontSize: 13, color: "#64748b" }}>
                No submission attempts uploaded yet.
              </p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 10, maxHeight: 240, overflowY: "auto" }}>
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
                        style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12, color: "#1769ea" }}
                      >
                        <ExternalLink size={12} /> {sub.externalLink}
                      </a>
                    )}
                    {(sub.attachments || []).length > 0 && (
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
                        {sub.attachments.map((att) => (
                          <span key={att.id} className={`${styles.badge} ${styles.badgeBlue}`}>
                            {att.name} ({att.size})
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {(reviewTarget.reviews || []).length > 0 && (
              <div>
                <strong style={{ display: "block", fontSize: 12.5, marginBottom: 6 }}>
                  Review History
                </strong>
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  {reviewTarget.reviews.map((rev) => (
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
                      <div style={{ color: "#475569", marginTop: 2 }}>{rev.feedback}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className={styles.formField} style={{ marginBottom: 0 }}>
              <label>Feedback</label>
              <textarea
                value={reviewFeedback}
                onChange={(e) => setReviewFeedback(e.target.value)}
                placeholder="Write review feedback..."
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
                    feedback: reviewFeedback || "Approved.",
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

      {/* MODAL: Reschedule Deadline */}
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
                );
              } else {
                rescheduleDeadline(
                  rescheduleTarget.item.id,
                  rescheduleDate,
                  rescheduleReason,
                );
              }
              setRescheduleTarget(null);
            }}
          >
            <div className={styles.formField}>
              <label>New Deadline Date *</label>
              <input
                type="date"
                required
                value={rescheduleDate}
                onChange={(e) => setRescheduleDate(e.target.value)}
              />
            </div>
            <div className={styles.formField}>
              <label>Reason for Reschedule *</label>
              <textarea
                required
                value={rescheduleReason}
                onChange={(e) => setRescheduleReason(e.target.value)}
                placeholder="Document why the deadline is being extended..."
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
                Save New Deadline
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* MODAL: Log Issue */}
      {showIssueModal && (
        <Modal
          title={`Log Student Issue — ${student.name}`}
          subtitle="Internal record of missed meetings, broken agreements, or resubmission issues."
          onClose={() => setShowIssueModal(false)}
          maxWidth={500}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!issueForm.title.trim()) return;
              addStudentIssue(student.id, {
                ...issueForm,
                reportedBy: curator?.name || settings.adminName,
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
                <label>Issue Type</label>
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
              <label>Issue Title *</label>
              <input
                required
                value={issueForm.title}
                onChange={(e) =>
                  setIssueForm((p) => ({ ...p, title: e.target.value }))
                }
                placeholder="e.g. Missed weekly mentorship check-in"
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
              <label>Internal Curator Comment</label>
              <textarea
                value={issueForm.curatorComment}
                onChange={(e) =>
                  setIssueForm((p) => ({ ...p, curatorComment: e.target.value }))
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

      {/* MODAL: Add University */}
      {showUniModal && (
        <Modal
          title="Add Target University"
          onClose={() => setShowUniModal(false)}
          maxWidth={480}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!uniForm.name.trim()) return;
              addStudentUniversity(student.id, {
                ...uniForm,
                major: uniForm.intendedProgram,
              });
              setShowUniModal(false);
            }}
          >
            <div className={styles.formField}>
              <label>University Name *</label>
              <input
                required
                value={uniForm.name}
                onChange={(e) =>
                  setUniForm((p) => ({ ...p, name: e.target.value }))
                }
              />
            </div>
            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>Country</label>
                <input
                  value={uniForm.country}
                  onChange={(e) =>
                    setUniForm((p) => ({ ...p, country: e.target.value }))
                  }
                />
              </div>
              <div className={styles.formField}>
                <label>Application Type</label>
                <select
                  value={uniForm.applicationType}
                  onChange={(e) =>
                    setUniForm((p) => ({
                      ...p,
                      applicationType: e.target.value,
                    }))
                  }
                >
                  <option value="Early Action">Early Action</option>
                  <option value="Early Decision">Early Decision</option>
                  <option value="Regular Decision">Regular Decision</option>
                  <option value="UCAS">UCAS</option>
                </select>
              </div>
            </div>
            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>Intended Program</label>
                <input
                  value={uniForm.intendedProgram}
                  onChange={(e) =>
                    setUniForm((p) => ({
                      ...p,
                      intendedProgram: e.target.value,
                    }))
                  }
                />
              </div>
              <div className={styles.formField}>
                <label>Deadline</label>
                <input
                  type="date"
                  value={uniForm.deadline}
                  onChange={(e) =>
                    setUniForm((p) => ({ ...p, deadline: e.target.value }))
                  }
                />
              </div>
            </div>
            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setShowUniModal(false)}
              >
                Cancel
              </button>
              <button type="submit" className={styles.primaryButton}>
                Add university
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* MODAL: Add Document */}
      {showDocModal && (
        <Modal
          title="Add Student Document / Essay"
          onClose={() => setShowDocModal(false)}
          maxWidth={440}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!docForm.name.trim()) return;
              addStudentDocument(student.id, docForm);
              setDocForm({ name: "", type: "Transcript", status: "Verified" });
              setShowDocModal(false);
            }}
          >
            <div className={styles.formField}>
              <label>Document Title *</label>
              <input
                required
                value={docForm.name}
                onChange={(e) =>
                  setDocForm((p) => ({ ...p, name: e.target.value }))
                }
              />
            </div>
            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>Type</label>
                <select
                  value={docForm.type}
                  onChange={(e) =>
                    setDocForm((p) => ({ ...p, type: e.target.value }))
                  }
                >
                  <option value="Transcript">Transcript</option>
                  <option value="Test Score">Test Score</option>
                  <option value="Essay">Essay</option>
                  <option value="Recommendation">Recommendation</option>
                </select>
              </div>
              <div className={styles.formField}>
                <label>Status</label>
                <select
                  value={docForm.status}
                  onChange={(e) =>
                    setDocForm((p) => ({ ...p, status: e.target.value }))
                  }
                >
                  <option value="Verified">Verified</option>
                  <option value="Pending">Pending</option>
                  <option value="Under Review">Under Review</option>
                </select>
              </div>
            </div>
            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setShowDocModal(false)}
              >
                Cancel
              </button>
              <button type="submit" className={styles.primaryButton}>
                Save document
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* MODAL: Assign Personal Resource */}
      {showResourceModal && (
        <Modal
          title={`Assign Resource to ${student.name}`}
          onClose={() => setShowResourceModal(false)}
          maxWidth={480}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!resForm.title.trim()) return;
              addResource({
                ...resForm,
                visibility: "Published",
                audienceType: "Individual Student",
                audienceTarget: student.name,
              });
              setResForm({
                title: "",
                description: "",
                category: "Applications",
                type: "Guide",
                url: "https://",
              });
              setShowResourceModal(false);
            }}
          >
            <div className={styles.formField}>
              <label>Resource Title *</label>
              <input
                required
                value={resForm.title}
                onChange={(e) =>
                  setResForm((p) => ({ ...p, title: e.target.value }))
                }
              />
            </div>
            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>Category</label>
                <select
                  value={resForm.category}
                  onChange={(e) =>
                    setResForm((p) => ({ ...p, category: e.target.value }))
                  }
                >
                  {settings.resourceCategories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div className={styles.formField}>
                <label>Type</label>
                <select
                  value={resForm.type}
                  onChange={(e) =>
                    setResForm((p) => ({ ...p, type: e.target.value }))
                  }
                >
                  <option value="PDF">PDF</option>
                  <option value="Video">Video</option>
                  <option value="Article">Article</option>
                  <option value="Link">Link</option>
                  <option value="Guide">Guide</option>
                </select>
              </div>
            </div>
            <div className={styles.formField}>
              <label>URL</label>
              <input
                type="url"
                value={resForm.url}
                onChange={(e) =>
                  setResForm((p) => ({ ...p, url: e.target.value }))
                }
              />
            </div>
            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setShowResourceModal(false)}
              >
                Cancel
              </button>
              <button type="submit" className={styles.primaryButton}>
                Assign Resource
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
