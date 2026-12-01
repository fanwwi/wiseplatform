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
} from "lucide-react";

import styles from "../../Admin.module.css";
import { useAdmin } from "../../context/AdminContext";
import { Modal, StatusBadge } from "../../components/AdminUI";

const profileTabs = [
  { id: "overview", label: "Overview", icon: UserRound },
  { id: "assignments", label: "Assignments", icon: ClipboardList },
  { id: "goals", label: "Goals & Plans", icon: Target },
  { id: "universities", label: "Universities", icon: GraduationCap },
  { id: "resources", label: "Resources", icon: BookOpen },
  { id: "deadlines", label: "Deadlines", icon: CalendarClock },
  { id: "documents", label: "Documents", icon: FileText },
  { id: "notes", label: "Internal Notes", icon: StickyNote },
  { id: "activity", label: "Activity", icon: History },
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
    addStudentNote,
    addStudentUniversity,
    addStudentDocument,
    addGoal,
    toggleDeadlineComplete,
  } = useAdmin();

  const student = students.find((s) => s.id === studentId);
  const [activeTab, setActiveTab] = useState("overview");
  const [showEditModal, setShowEditModal] = useState(false);
  const [showUniModal, setShowUniModal] = useState(false);
  const [showDocModal, setShowDocModal] = useState(false);
  const [showGoalModal, setShowGoalModal] = useState(false);
  const [noteInput, setNoteInput] = useState("");

  const [editForm, setEditForm] = useState(() => ({
    name: student?.name || "",
    email: student?.email || "",
    phone: student?.phone || "",
    city: student?.city || "",
    country: student?.country || "",
    targetCountry: student?.targetCountry || "United States",
    major: student?.major || "",
    grade: student?.grade || "Grade 11",
    gpa: student?.gpa || "",
    satScore: student?.satScore || "",
    ieltsScore: student?.ieltsScore || "",
    group: student?.group || "",
    cycle: student?.cycle || "Fall 2027",
    curatorId: student?.curatorId || "",
    progress: student?.progress ?? 0,
  }));

  const [uniForm, setUniForm] = useState({
    name: "",
    country: "USA",
    major: "",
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
    stage: "Essays & Docs",
    priority: "High",
    targetDate: "2026-12-20",
    progress: 25,
  });

  const curator = curators.find((c) => c.id === student?.curatorId);

  const studentAssignments = useMemo(
    () =>
      assignments.filter(
        (a) => !a.archived && a.assignedStudentIds?.includes(studentId),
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
        r.audienceType === "All Students" ||
        (r.audienceType === "Group" && r.audienceTarget === student.group) ||
        (r.audienceType === "Individual Student" &&
          r.audienceTarget === student.name),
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
      gpa: student.gpa || "",
      satScore: student.satScore || "",
      ieltsScore: student.ieltsScore || "",
      group: student.group || "",
      cycle: student.cycle,
      curatorId: student.curatorId || "",
      progress: student.progress,
    });
    setShowEditModal(true);
  }

  function handleEditSubmit(e) {
    e.preventDefault();
    updateStudent(student.id, {
      ...editForm,
      curatorId: editForm.curatorId || null,
      progress: Number(editForm.progress),
    });
    setShowEditModal(false);
  }

  function handleNoteSubmit(e) {
    e.preventDefault();
    if (!noteInput.trim()) return;
    addStudentNote(student.id, noteInput);
    setNoteInput("");
  }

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

          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <div style={{ textAlign: "right" }}>
              <span style={{ fontSize: 11, color: "#7d8ba0" }}>
                Overall Progress
              </span>
              <div style={{ fontSize: 22, fontWeight: 750, color: "#1769ea" }}>
                {student.progress}%
              </div>
            </div>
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

      {/* 9 Tabs */}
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
              className={`${styles.tabBtn} ${
                active ? styles.tabBtnActive : ""
              }`}
              onClick={() => setActiveTab(tab.id)}
            >
              <Icon size={15} />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      {activeTab === "overview" && (
        <div className={styles.twoColGrid}>
          <section className={styles.panel}>
            <div className={styles.panelHeader}>
              <div>
                <h2>Personal &amp; Contact Information</h2>
                <p>Student identity and enrollment metadata</p>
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
                  Location
                </span>
                <strong style={{ fontSize: 13 }}>
                  {student.city ? `${student.city}, ` : ""}
                  {student.country}
                </strong>
              </div>
              <div className={styles.listRow}>
                <span style={{ color: "#7d8ba0", fontSize: 13 }}>
                  <UserCheck size={14} style={{ verticalAlign: "-2px", marginRight: 6 }} />
                  Assigned Curator
                </span>
                <strong style={{ fontSize: 13, color: "#1769ea" }}>
                  {curator ? curator.name : "Unassigned"}
                </strong>
              </div>
              <div className={styles.listRow}>
                <span style={{ color: "#7d8ba0", fontSize: 13 }}>Joined Date</span>
                <strong style={{ fontSize: 13 }}>{student.joinedDate}</strong>
              </div>
            </div>
          </section>

          <section className={styles.panel}>
            <div className={styles.panelHeader}>
              <div>
                <h2>Academic Profile</h2>
                <p>Grades, standardized tests, and admission readiness</p>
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
                <span style={{ color: "#7d8ba0", fontSize: 13 }}>SAT Score</span>
                <strong style={{ fontSize: 13 }}>{student.satScore || "—"}</strong>
              </div>
              <div className={styles.listRow}>
                <span style={{ color: "#7d8ba0", fontSize: 13 }}>IELTS Score</span>
                <strong style={{ fontSize: 13 }}>{student.ieltsScore || "—"}</strong>
              </div>
              <div className={styles.listRow}>
                <span style={{ color: "#7d8ba0", fontSize: 13 }}>
                  Active Assignments
                </span>
                <strong style={{ fontSize: 13 }}>
                  {studentAssignments.length}
                </strong>
              </div>
            </div>
          </section>
        </div>
      )}

      {activeTab === "assignments" && (
        <section className={styles.panelFlush}>
          <div className={styles.panelHeader} style={{ padding: "20px 22px 0" }}>
            <div>
              <h2>Student Assignments</h2>
              <p>Tasks assigned to {student.name}</p>
            </div>
            <Link href="/admin/assignments" className={styles.viewAll}>
              Open Assignments Manager
            </Link>
          </div>
          {studentAssignments.length === 0 ? (
            <div className={styles.emptyState}>
              <ClipboardList size={28} />
              <h3>No assignments yet</h3>
              <p>Assign tasks to this student from the Assignments module.</p>
            </div>
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Title</th>
                    <th>Category</th>
                    <th>Priority</th>
                    <th>Deadline</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {studentAssignments.map((a) => (
                    <tr key={a.id}>
                      <td>
                        <strong>{a.title}</strong>
                      </td>
                      <td>{a.category}</td>
                      <td>
                        <StatusBadge value={a.priority} />
                      </td>
                      <td>{a.deadline}</td>
                      <td>
                        <StatusBadge value={a.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {activeTab === "goals" && (
        <section className={styles.panelFlush}>
          <div className={styles.panelHeader} style={{ padding: "20px 22px 0" }}>
            <div>
              <h2>Goals &amp; Roadmap</h2>
              <p>Individual milestones tracked for {student.name}</p>
            </div>
            <button
              type="button"
              className={styles.smallButton}
              onClick={() => setShowGoalModal(true)}
            >
              <Plus size={14} />
              Add goal
            </button>
          </div>
          {studentGoals.length === 0 ? (
            <div className={styles.emptyState}>
              <Target size={28} />
              <h3>No goals defined</h3>
              <p>Add a milestone goal to begin tracking roadmap progress.</p>
            </div>
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Goal Title</th>
                    <th>Admission Stage</th>
                    <th>Priority</th>
                    <th>Target Date</th>
                    <th>Progress</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {studentGoals.map((g) => (
                    <tr key={g.id}>
                      <td>
                        <strong>{g.title}</strong>
                      </td>
                      <td>{g.stage}</td>
                      <td>
                        <StatusBadge value={g.priority} />
                      </td>
                      <td>{g.targetDate}</td>
                      <td>
                        <div className={styles.progressMiniWrap}>
                          <div className={styles.progressMiniTrack}>
                            <div
                              className={styles.progressMiniFill}
                              style={{ width: `${g.progress}%` }}
                            />
                          </div>
                          <span className={styles.progressMiniLabel}>
                            {g.progress}%
                          </span>
                        </div>
                      </td>
                      <td>
                        <StatusBadge value={g.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {activeTab === "universities" && (
        <section className={styles.panelFlush}>
          <div className={styles.panelHeader} style={{ padding: "20px 22px 0" }}>
            <div>
              <h2>Target Universities</h2>
              <p>Shortlisted institutions for {student.name}</p>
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
                    <th>Major</th>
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
                      <td>{u.major}</td>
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

      {activeTab === "resources" && (
        <section className={styles.panelFlush}>
          <div className={styles.panelHeader} style={{ padding: "20px 22px 0" }}>
            <div>
              <h2>Assigned Resources</h2>
              <p>
                Materials visible to {student.name} (All Students,{" "}
                {student.group}, or Individual)
              </p>
            </div>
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

      {activeTab === "deadlines" && (
        <section className={styles.panelFlush}>
          <div className={styles.panelHeader} style={{ padding: "20px 22px 0" }}>
            <div>
              <h2>Student Deadlines</h2>
              <p>Scheduled milestones and upcoming dates</p>
            </div>
          </div>
          {studentDeadlines.length === 0 ? (
            <div className={styles.emptyState}>
              <CalendarClock size={28} />
              <h3>No deadlines scheduled</h3>
              <p>Add deadlines from the Deadlines module.</p>
            </div>
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Deadline</th>
                    <th>Category</th>
                    <th>Due Date</th>
                    <th>Status</th>
                    <th style={{ textAlign: "right" }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {studentDeadlines.map((d) => (
                    <tr key={d.id}>
                      <td>
                        <strong>{d.title}</strong>
                      </td>
                      <td>{d.category}</td>
                      <td>{d.date}</td>
                      <td>
                        <StatusBadge
                          value={
                            d.completed
                              ? "Completed"
                              : d.urgent
                                ? "Urgent"
                                : "In Progress"
                          }
                        />
                      </td>
                      <td style={{ textAlign: "right" }}>
                        <button
                          type="button"
                          className={styles.smallButton}
                          onClick={() => toggleDeadlineComplete(d.id)}
                        >
                          {d.completed ? "Reopen" : "Mark done"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {activeTab === "documents" && (
        <section className={styles.panelFlush}>
          <div className={styles.panelHeader} style={{ padding: "20px 22px 0" }}>
            <div>
              <h2>Documents &amp; Files</h2>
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
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {activeTab === "notes" && (
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <div>
              <h2>Internal Admin &amp; Curator Notes</h2>
              <p>Private staff observations (not visible to student)</p>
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
              placeholder="Write an internal note about this student..."
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
            />
            <button type="submit" className={styles.primaryButton}>
              Add note
            </button>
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

      {activeTab === "activity" && (
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <div>
              <h2>Activity Timeline</h2>
              <p>Recent actions and updates related to {student.name}</p>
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
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Edit Profile Modal */}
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
                <label>SAT / IELTS</label>
                <div style={{ display: "flex", gap: 8 }}>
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

            <div className={styles.formField}>
              <label>Overall Progress ({editForm.progress}%)</label>
              <input
                type="range"
                min="0"
                max="100"
                value={editForm.progress}
                onChange={(e) =>
                  setEditForm((p) => ({ ...p, progress: e.target.value }))
                }
                style={{ minHeight: "auto", padding: 0 }}
              />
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

      {/* Add University Modal */}
      {showUniModal && (
        <Modal
          title="Add Target University"
          onClose={() => setShowUniModal(false)}
          maxWidth={460}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!uniForm.name.trim()) return;
              addStudentUniversity(student.id, uniForm);
              setUniForm({
                name: "",
                country: "USA",
                major: "",
                deadline: "2027-01-05",
                status: "Shortlisted",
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
                placeholder="e.g. Stanford University"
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
                <label>Status</label>
                <select
                  value={uniForm.status}
                  onChange={(e) =>
                    setUniForm((p) => ({ ...p, status: e.target.value }))
                  }
                >
                  <option value="Researching">Researching</option>
                  <option value="Shortlisted">Shortlisted</option>
                  <option value="Applying">Applying</option>
                </select>
              </div>
            </div>
            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>Major</label>
                <input
                  value={uniForm.major}
                  onChange={(e) =>
                    setUniForm((p) => ({ ...p, major: e.target.value }))
                  }
                  placeholder="Computer Science"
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

      {/* Add Document Modal */}
      {showDocModal && (
        <Modal
          title="Add Student Document"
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
              <label>File / Document Title *</label>
              <input
                required
                value={docForm.name}
                onChange={(e) =>
                  setDocForm((p) => ({ ...p, name: e.target.value }))
                }
                placeholder="e.g. SAT Score Report 1490.pdf"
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
                <label>Verification</label>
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

      {/* Add Goal Modal */}
      {showGoalModal && (
        <Modal
          title="Add Student Goal"
          onClose={() => setShowGoalModal(false)}
          maxWidth={460}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!goalForm.title.trim()) return;
              addGoal({ ...goalForm, studentId: student.id });
              setGoalForm({
                title: "",
                stage: "Essays & Docs",
                priority: "High",
                targetDate: "2026-12-20",
                progress: 25,
              });
              setShowGoalModal(false);
            }}
          >
            <div className={styles.formField}>
              <label>Goal Title *</label>
              <input
                required
                value={goalForm.title}
                onChange={(e) =>
                  setGoalForm((p) => ({ ...p, title: e.target.value }))
                }
                placeholder="e.g. Finalize Personal Statement"
              />
            </div>
            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>Admission Stage</label>
                <select
                  value={goalForm.stage}
                  onChange={(e) =>
                    setGoalForm((p) => ({ ...p, stage: e.target.value }))
                  }
                >
                  <option value="Discovery">Discovery</option>
                  <option value="Profile Building">Profile Building</option>
                  <option value="Testing">Testing</option>
                  <option value="Shortlisting">Shortlisting</option>
                  <option value="Essays & Docs">Essays &amp; Docs</option>
                  <option value="Submission">Submission</option>
                </select>
              </div>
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
                <label>Progress (%)</label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={goalForm.progress}
                  onChange={(e) =>
                    setGoalForm((p) => ({ ...p, progress: e.target.value }))
                  }
                />
              </div>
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
                Add goal
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
