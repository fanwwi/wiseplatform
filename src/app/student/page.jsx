"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  UserRound,
  Mail,
  MapPin,
  GraduationCap,
  Calendar,
  Pencil,
  Plus,
  Trash2,
  ExternalLink,
  Award,
  BookOpen,
  ClipboardList,
  Target,
  CalendarDays,
  Bell,
  ShieldCheck,
  Building2,
  Briefcase,
  FlaskConical,
  FolderGit2,
  Link2,
  Camera,
  CheckCircle2,
  ArrowUpRight,
} from "lucide-react";

import Sidebar from "./dashboard/components/Sidebar";
import Header from "./dashboard/components/Header";
import styles from "./StudentProfile.module.css";
import adminStyles from "../admin/Admin.module.css";
import { useAdmin } from "../admin/context/AdminContext";
import { Modal, StatusBadge } from "../admin/components/AdminUI";

const ACTIVITY_CATEGORIES = [
  "All",
  "Extracurricular Activities",
  "Projects",
  "Research",
  "Work Experience",
  "Awards & Honors",
  "External Links",
];

const APP_TYPES = [
  "Early Action",
  "Early Decision",
  "Regular Decision",
  "UCAS",
  "Rolling",
];

const APP_STATUSES = [
  "Researching",
  "Shortlisted",
  "Applying",
  "Submitted",
  "Accepted",
  "Waitlisted",
  "Rejected",
];

export default function StudentMyProfilePage() {
  const {
    students,
    curators,
    goals,
    assignments,
    deadlines,
    notifications,
    toast,
    updateStudent,
    addStudentSchool,
    deleteStudentSchool,
    addStudentAcademicRecord,
    addStudentOtherTest,
    deleteStudentOtherTest,
    addStudentActivityItem,
    updateStudentActivityItem,
    deleteStudentActivityItem,
    addStudentUniversity,
    updateStudentUniversity,
    deleteStudentUniversity,
  } = useAdmin();

  const student = students.find((s) => s.id === "stu-1") || students[0];
  const curator = curators.find((c) => c.id === student?.curatorId);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [activityFilter, setActivityFilter] = useState("All");
  const [showPersonalModal, setShowPersonalModal] = useState(false);
  const [showAcademicModal, setShowAcademicModal] = useState(false);
  const [showSchoolModal, setShowSchoolModal] = useState(false);
  const [showRecordModal, setShowRecordModal] = useState(false);
  const [showTestModal, setShowTestModal] = useState(false);
  const [showActivityModal, setShowActivityModal] = useState(false);
  const [editingActivity, setEditingActivity] = useState(null);
  const [showUniModal, setShowUniModal] = useState(false);
  const [editingUni, setEditingUni] = useState(null);

  const [personalForm, setPersonalForm] = useState({
    name: "",
    phone: "",
    country: "",
    city: "",
    targetCountriesText: "",
    major: "",
    grade: "",
    graduationYear: "",
  });

  const [academicForm, setAcademicForm] = useState({
    gpa: "",
    gradingScale: "",
    satScore: "",
    ieltsScore: "",
    toeflScore: "",
  });

  const [schoolForm, setSchoolForm] = useState({
    name: "",
    location: "",
    years: "",
    curriculum: "",
  });

  const [recordForm, setRecordForm] = useState({
    term: "",
    gpa: "",
    rank: "",
  });

  const [testForm, setTestForm] = useState({
    name: "",
    score: "",
    date: "2026-11-15",
  });

  const [activityForm, setActivityForm] = useState({
    category: "Extracurricular Activities",
    title: "",
    role: "",
    period: "",
    impact: "",
    link: "",
  });

  const [uniForm, setUniForm] = useState({
    name: "",
    country: "USA",
    intendedProgram: "",
    applicationType: "Early Action",
    deadline: "2027-01-05",
    status: "Shortlisted",
  });

  const studentGoals = useMemo(
    () => goals.filter((g) => g.studentId === student?.id),
    [goals, student],
  );

  const studentAssignments = useMemo(
    () =>
      assignments.filter(
        (a) =>
          !a.archived &&
          (a.studentId === student?.id ||
            a.assignedStudentIds?.includes(student?.id)),
      ),
    [assignments, student],
  );

  const studentDeadlines = useMemo(
    () => deadlines.filter((d) => d.studentId === student?.id && !d.completed),
    [deadlines, student],
  );

  const unreadNotifications = useMemo(
    () =>
      notifications.filter(
        (n) =>
          !n.read &&
          (n.targetRole === "All" ||
            (n.targetRole === "Student" && n.studentId === student?.id)),
      ).length,
    [notifications, student],
  );

  const filteredActivities = useMemo(() => {
    const list = student?.activitiesList || [];
    if (activityFilter === "All") return list;
    return list.filter((item) => item.category === activityFilter);
  }, [student, activityFilter]);

  if (!student) return null;

  function openPersonalEdit() {
    setPersonalForm({
      name: student.name,
      phone: student.phone || "",
      country: student.country || "",
      city: student.city || "",
      targetCountriesText: (
        student.targetCountries || [student.targetCountry].filter(Boolean)
      ).join(", "),
      major: student.major || "",
      grade: student.grade || "",
      graduationYear: student.graduationYear || "2027",
    });
    setShowPersonalModal(true);
  }

  function openAcademicEdit() {
    setAcademicForm({
      gpa: student.gpa || "",
      gradingScale: student.gradingScale || "4.0 Scale",
      satScore: student.satScore || "",
      ieltsScore: student.ieltsScore || "",
      toeflScore: student.toeflScore || "",
    });
    setShowAcademicModal(true);
  }

  function openAddActivity() {
    setEditingActivity(null);
    setActivityForm({
      category:
        activityFilter === "All" ? "Extracurricular Activities" : activityFilter,
      title: "",
      role: "",
      period: "",
      impact: "",
      link: "",
    });
    setShowActivityModal(true);
  }

  function openEditActivity(item) {
    setEditingActivity(item);
    setActivityForm({
      category: item.category,
      title: item.title,
      role: item.role || "",
      period: item.period || "",
      impact: item.impact || "",
      link: item.link || "",
    });
    setShowActivityModal(true);
  }

  function openAddUni() {
    setEditingUni(null);
    setUniForm({
      name: "",
      country: "USA",
      intendedProgram: "",
      applicationType: "Early Action",
      deadline: "2027-01-05",
      status: "Shortlisted",
    });
    setShowUniModal(true);
  }

  function openEditUni(uni) {
    setEditingUni(uni);
    setUniForm({
      name: uni.name,
      country: uni.country,
      intendedProgram: uni.intendedProgram || uni.major || "",
      applicationType: uni.applicationType || "Regular Decision",
      deadline: uni.deadline || "2027-01-15",
      status: uni.status || "Shortlisted",
    });
    setShowUniModal(true);
  }

  function handlePhotoUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    updateStudent(student.id, { photoUrl: url });
  }

  const targetCountries =
    student.targetCountries && student.targetCountries.length > 0
      ? student.targetCountries
      : [student.targetCountry].filter(Boolean);

  return (
    <div className={styles.dashboardLayout}>
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      <main className={styles.mainArea}>
        <Header onMenuClick={() => setSidebarOpen(true)} />

        <div className={styles.page}>
          {/* Page Header & Quick Links */}
          <div className={styles.pageHeader}>
            <div>
              <span className={styles.eyebrow}>
                <UserRound size={13} />
                MY STUDENT PROFILE
              </span>
              <h1>My Profile</h1>
              <p>
                Manage your personal details, academic background, activities, and
                university shortlist.
              </p>
            </div>

            <div className={styles.quickLinks}>
              <Link href="/student/assignments" className={styles.quickLink}>
                <ClipboardList size={14} />
                Assignments ({studentAssignments.length})
              </Link>
              <Link href="/student/profile?tab=goals" className={styles.quickLink}>
                <Target size={14} />
                Goals ({studentGoals.length})
              </Link>
              <Link
                href="/student/profile?tab=deadlines"
                className={styles.quickLink}
              >
                <CalendarDays size={14} />
                Deadlines ({studentDeadlines.length})
              </Link>
              <Link href="/student/messages" className={styles.quickLink}>
                <Bell size={14} />
                Notifications ({unreadNotifications})
              </Link>
            </div>
          </div>

          {/* Profile Hero Card */}
          <section className={styles.heroCard}>
            <div className={styles.heroLeft}>
              <label
                className={styles.avatarBox}
                title="Upload profile photo"
              >
                {student.photoUrl ? (
                  <img src={student.photoUrl} alt={student.name} />
                ) : (
                  student.initials
                )}
                <input
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoUpload}
                  style={{ display: "none" }}
                />
              </label>

              <div>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    flexWrap: "wrap",
                  }}
                >
                  <h2
                    style={{
                      margin: 0,
                      fontSize: 22,
                      fontWeight: 750,
                      color: "#172b4d",
                    }}
                  >
                    {student.name}
                  </h2>
                  <StatusBadge value={student.status} />
                  <span
                    className={`${adminStyles.badge} ${adminStyles.badgeBlue}`}
                  >
                    {student.cycle}
                  </span>
                </div>

                <div className={styles.heroMetaRow}>
                  <span>
                    <Mail size={13} /> {student.email}
                  </span>
                  <span>
                    <MapPin size={13} /> {student.city ? `${student.city}, ` : ""}
                    {student.country}
                  </span>
                  <span>
                    <GraduationCap size={13} /> {student.grade} · Class of{" "}
                    {student.graduationYear || "2027"}
                  </span>
                  <span>
                    <Calendar size={13} /> Started{" "}
                    {student.programStartDate || student.joinedDate}
                  </span>
                </div>
              </div>
            </div>

            <div className={styles.heroRight}>
              <div className={styles.progressBox}>
                <div className={styles.progressBoxTop}>
                  <span>Weighted Goals Progress</span>
                  <strong>{student.progress}%</strong>
                </div>
                <div className={styles.progressTrack}>
                  <div
                    className={styles.progressFill}
                    style={{ width: `${student.progress}%` }}
                  />
                </div>
              </div>

              <button
                type="button"
                className={adminStyles.primaryButton}
                onClick={openPersonalEdit}
              >
                <Pencil size={15} />
                Edit Personal Info
              </button>
            </div>
          </section>

          <div className={styles.sectionGrid}>
            {/* SECTION 1: Personal Information */}
            <section className={`${styles.card} ${styles.col7}`}>
              <div className={styles.cardHeader}>
                <div>
                  <h2>Personal Information</h2>
                  <p>
                    Allowed personal details can be updated; program cycle &amp;
                    curator are managed by WISE
                  </p>
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  <label
                    className={adminStyles.smallButton}
                    style={{ cursor: "pointer" }}
                  >
                    <Camera size={13} />
                    Photo
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handlePhotoUpload}
                      style={{ display: "none" }}
                    />
                  </label>
                  <button
                    type="button"
                    className={adminStyles.smallButton}
                    onClick={openPersonalEdit}
                  >
                    <Pencil size={13} />
                    Edit
                  </button>
                </div>
              </div>

              <div className={styles.infoGrid}>
                <div className={styles.infoField}>
                  <span>Full Name</span>
                  <strong>{student.name}</strong>
                </div>
                <div className={styles.infoField}>
                  <span>Email (Read-Only)</span>
                  <strong>{student.email}</strong>
                </div>
                <div className={styles.infoField}>
                  <span>Country of Residence</span>
                  <strong>
                    {student.city ? `${student.city}, ` : ""}
                    {student.country}
                  </strong>
                </div>
                <div className={styles.infoField}>
                  <span>Target Countries</span>
                  <div className={styles.tagList}>
                    {targetCountries.map((c) => (
                      <span className={styles.tag} key={c}>
                        {c}
                      </span>
                    ))}
                  </div>
                </div>
                <div className={styles.infoField}>
                  <span>Intended Major</span>
                  <strong>{student.major}</strong>
                </div>
                <div className={styles.infoField}>
                  <span>Current Grade &amp; Graduation Year</span>
                  <strong>
                    {student.grade} · {student.graduationYear || "2027"}
                  </strong>
                </div>
                <div className={styles.infoField}>
                  <span>Admission Cycle</span>
                  <strong>{student.cycle}</strong>
                </div>
                <div className={styles.infoField}>
                  <span>Program Start Date</span>
                  <strong>{student.programStartDate || student.joinedDate}</strong>
                </div>
              </div>

              <div className={styles.subSection}>
                <div className={styles.subHeader}>
                  <h3>Assigned Curator</h3>
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      fontSize: 11.5,
                      color: "#64748b",
                    }}
                  >
                    <ShieldCheck size={13} color="#1769ea" />
                    Managed by Administration
                  </span>
                </div>

                {curator ? (
                  <div className={styles.itemCard}>
                    <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                      <div className={adminStyles.avatarSm}>
                        {curator.initials}
                      </div>
                      <div className={styles.itemBody}>
                        <strong>{curator.name}</strong>
                        <p>
                          {curator.specialization} · {curator.email}
                        </p>
                      </div>
                    </div>
                    <Link
                      href="/student/messages"
                      className={adminStyles.smallButton}
                    >
                      Notifications
                      <ArrowUpRight size={13} />
                    </Link>
                  </div>
                ) : (
                  <p style={{ margin: 0, fontSize: 13, color: "#7d8ba0" }}>
                    A curator will be assigned shortly.
                  </p>
                )}
              </div>
            </section>

            {/* SECTION 2: Academic Background */}
            <section className={`${styles.card} ${styles.col5}`}>
              <div className={styles.cardHeader}>
                <div>
                  <h2>Academic Background</h2>
                  <p>Schools, GPA, grading scale, and standardized test scores</p>
                </div>
                <button
                  type="button"
                  className={adminStyles.smallButton}
                  onClick={openAcademicEdit}
                >
                  <Pencil size={13} />
                  Update Scores
                </button>
              </div>

              <div className={styles.infoGrid} style={{ marginBottom: 14 }}>
                <div className={styles.infoField}>
                  <span>Cumulative GPA</span>
                  <strong>{student.gpa || "—"}</strong>
                </div>
                <div className={styles.infoField}>
                  <span>Grading Scale</span>
                  <strong>{student.gradingScale || "4.0 Scale"}</strong>
                </div>
              </div>

              <div className={styles.scoreRow}>
                <div className={styles.scoreCard}>
                  <span>SAT</span>
                  <strong>{student.satScore || "—"}</strong>
                </div>
                <div className={styles.scoreCard}>
                  <span>IELTS</span>
                  <strong>{student.ieltsScore || "—"}</strong>
                </div>
                <div className={styles.scoreCard}>
                  <span>TOEFL</span>
                  <strong>{student.toeflScore || "—"}</strong>
                </div>
              </div>

              {/* Schools */}
              <div className={styles.subSection}>
                <div className={styles.subHeader}>
                  <h3>Schools</h3>
                  <button
                    type="button"
                    className={adminStyles.smallButton}
                    onClick={() => setShowSchoolModal(true)}
                  >
                    <Plus size={13} />
                    Add School
                  </button>
                </div>
                {(student.schools || []).length === 0 ? (
                  <p style={{ margin: 0, fontSize: 12.5, color: "#7d8ba0" }}>
                    No schools added yet.
                  </p>
                ) : (
                  <div className={styles.itemStack}>
                    {student.schools.map((sch) => (
                      <div className={styles.itemCard} key={sch.id}>
                        <div className={styles.itemBody}>
                          <strong>{sch.name}</strong>
                          <p>
                            {sch.curriculum} · {sch.location}
                          </p>
                          <small>{sch.years}</small>
                        </div>
                        <button
                          type="button"
                          className={`${adminStyles.iconActionBtn} ${adminStyles.iconActionDanger}`}
                          aria-label={`Delete ${sch.name}`}
                          onClick={() => deleteStudentSchool(student.id, sch.id)}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Academic Records */}
              <div className={styles.subSection}>
                <div className={styles.subHeader}>
                  <h3>Academic Records</h3>
                  <button
                    type="button"
                    className={adminStyles.smallButton}
                    onClick={() => setShowRecordModal(true)}
                  >
                    <Plus size={13} />
                    Add Record
                  </button>
                </div>
                {(student.academicRecords || []).length === 0 ? (
                  <p style={{ margin: 0, fontSize: 12.5, color: "#7d8ba0" }}>
                    No term records added yet.
                  </p>
                ) : (
                  <div className={styles.itemStack}>
                    {student.academicRecords.map((rec) => (
                      <div className={styles.itemCard} key={rec.id}>
                        <div className={styles.itemBody}>
                          <strong>{rec.term}</strong>
                          <p>
                            GPA: {rec.gpa} {rec.rank ? `· Rank: ${rec.rank}` : ""}
                          </p>
                        </div>
                        <StatusBadge value={rec.status || "Pending"} />
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Other Test Scores */}
              <div className={styles.subSection}>
                <div className={styles.subHeader}>
                  <h3>Other Test Scores (AP / IB / Olympiads)</h3>
                  <button
                    type="button"
                    className={adminStyles.smallButton}
                    onClick={() => setShowTestModal(true)}
                  >
                    <Plus size={13} />
                    Add Test
                  </button>
                </div>
                {(student.otherTests || []).length === 0 ? (
                  <p style={{ margin: 0, fontSize: 12.5, color: "#7d8ba0" }}>
                    No additional exam scores added.
                  </p>
                ) : (
                  <div className={styles.itemStack}>
                    {student.otherTests.map((t) => (
                      <div className={styles.itemCard} key={t.id}>
                        <div className={styles.itemBody}>
                          <strong>
                            {t.name} — {t.score}
                          </strong>
                          <small>{t.date}</small>
                        </div>
                        <button
                          type="button"
                          className={`${adminStyles.iconActionBtn} ${adminStyles.iconActionDanger}`}
                          aria-label={`Delete ${t.name}`}
                          onClick={() => deleteStudentOtherTest(student.id, t.id)}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>

            {/* SECTION 3: Activities & Achievements */}
            <section className={`${styles.card} ${styles.col12}`}>
              <div className={styles.cardHeader}>
                <div>
                  <h2>Activities &amp; Achievements</h2>
                  <p>
                    Extracurriculars, projects, research, work experience, awards,
                    and external portfolio links
                  </p>
                </div>
                <button
                  type="button"
                  className={adminStyles.primaryButton}
                  onClick={openAddActivity}
                >
                  <Plus size={15} />
                  Add Activity / Achievement
                </button>
              </div>

              <div
                className={adminStyles.filterGroup}
                style={{ marginBottom: 16 }}
              >
                {ACTIVITY_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    className={`${adminStyles.filterPill} ${
                      activityFilter === cat ? adminStyles.filterPillActive : ""
                    }`}
                    onClick={() => setActivityFilter(cat)}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              {filteredActivities.length === 0 ? (
                <div className={adminStyles.emptyState}>
                  <Award size={28} />
                  <h3>No entries in this category</h3>
                  <p>Add projects, research, awards, or external links.</p>
                </div>
              ) : (
                <div className={styles.activityCards}>
                  {filteredActivities.map((item) => (
                    <div className={styles.itemCard} key={item.id}>
                      <div className={styles.itemBody} style={{ flex: 1 }}>
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 8,
                            marginBottom: 4,
                            flexWrap: "wrap",
                          }}
                        >
                          <span
                            className={`${adminStyles.badge} ${adminStyles.badgeBlue}`}
                          >
                            {item.category}
                          </span>
                          {item.period && <small style={{ margin: 0 }}>{item.period}</small>}
                        </div>
                        <strong>{item.title}</strong>
                        {item.role && (
                          <small style={{ color: "#1769ea", fontWeight: 600 }}>
                            {item.role}
                          </small>
                        )}
                        <p>{item.impact}</p>
                        {item.link && (
                          <a
                            href={item.link}
                            target="_blank"
                            rel="noreferrer"
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 4,
                              marginTop: 6,
                              fontSize: 12,
                              color: "#1769ea",
                              fontWeight: 600,
                              textDecoration: "none",
                            }}
                          >
                            <ExternalLink size={12} />
                            Open Link
                          </a>
                        )}
                      </div>

                      <div className={adminStyles.rowActions}>
                        <button
                          type="button"
                          className={adminStyles.iconActionBtn}
                          aria-label={`Edit ${item.title}`}
                          onClick={() => openEditActivity(item)}
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          type="button"
                          className={`${adminStyles.iconActionBtn} ${adminStyles.iconActionDanger}`}
                          aria-label={`Delete ${item.title}`}
                          onClick={() =>
                            deleteStudentActivityItem(student.id, item.id)
                          }
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* SECTION 4: Universities */}
            <section className={`${styles.card} ${styles.col12}`}>
              <div className={styles.cardHeader}>
                <div>
                  <h2>My Universities</h2>
                  <p>
                    Target institutions, intended programs, application types, and
                    deadlines
                  </p>
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  <Link
                    href="/student/universities"
                    className={adminStyles.secondaryButton}
                  >
                    <Building2 size={14} />
                    Explore Universities
                  </Link>
                  <button
                    type="button"
                    className={adminStyles.primaryButton}
                    onClick={openAddUni}
                  >
                    <Plus size={15} />
                    Add University
                  </button>
                </div>
              </div>

              {(student.universities || []).length === 0 ? (
                <div className={adminStyles.emptyState}>
                  <GraduationCap size={28} />
                  <h3>No universities added yet</h3>
                  <p>Build your target university list to track deadlines.</p>
                </div>
              ) : (
                <div className={styles.uniGrid}>
                  {student.universities.map((uni) => (
                    <div className={styles.uniCard} key={uni.id}>
                      <div className={styles.uniTop}>
                        <strong>{uni.name}</strong>
                        <StatusBadge value={uni.status} />
                      </div>

                      <div className={styles.uniMeta}>
                        <span>Country: {uni.country}</span>
                        <span>
                          Intended Program:{" "}
                          {uni.intendedProgram || uni.major || "—"}
                        </span>
                        <span>
                          Application Type: {uni.applicationType || "Regular Decision"}
                        </span>
                        <span>Deadline: {uni.deadline}</span>
                      </div>

                      <div
                        style={{
                          display: "flex",
                          justifyContent: "flex-end",
                          gap: 6,
                          marginTop: 4,
                        }}
                      >
                        <button
                          type="button"
                          className={adminStyles.smallButton}
                          onClick={() => openEditUni(uni)}
                        >
                          <Pencil size={12} />
                          Edit
                        </button>
                        <button
                          type="button"
                          className={`${adminStyles.iconActionBtn} ${adminStyles.iconActionDanger}`}
                          aria-label={`Remove ${uni.name}`}
                          onClick={() =>
                            deleteStudentUniversity(student.id, uni.id)
                          }
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      </main>

      {/* Modal: Edit Personal Info */}
      {showPersonalModal && (
        <Modal
          title="Edit Personal Information"
          subtitle="Update your allowed profile details. Cycle and curator are managed by WISE."
          onClose={() => setShowPersonalModal(false)}
          maxWidth={560}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const parsedCountries = personalForm.targetCountriesText
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean);
              updateStudent(student.id, {
                name: personalForm.name,
                phone: personalForm.phone,
                country: personalForm.country,
                city: personalForm.city,
                targetCountries: parsedCountries,
                targetCountry: parsedCountries[0] || student.targetCountry,
                major: personalForm.major,
                grade: personalForm.grade,
                graduationYear: personalForm.graduationYear,
              });
              setShowPersonalModal(false);
            }}
          >
            <div className={adminStyles.formGrid}>
              <div className={adminStyles.formField}>
                <label>Full Name *</label>
                <input
                  required
                  value={personalForm.name}
                  onChange={(e) =>
                    setPersonalForm((p) => ({ ...p, name: e.target.value }))
                  }
                />
              </div>
              <div className={adminStyles.formField}>
                <label>Phone</label>
                <input
                  value={personalForm.phone}
                  onChange={(e) =>
                    setPersonalForm((p) => ({ ...p, phone: e.target.value }))
                  }
                />
              </div>
            </div>

            <div className={adminStyles.formGrid}>
              <div className={adminStyles.formField}>
                <label>Country of Residence</label>
                <input
                  value={personalForm.country}
                  onChange={(e) =>
                    setPersonalForm((p) => ({ ...p, country: e.target.value }))
                  }
                />
              </div>
              <div className={adminStyles.formField}>
                <label>City</label>
                <input
                  value={personalForm.city}
                  onChange={(e) =>
                    setPersonalForm((p) => ({ ...p, city: e.target.value }))
                  }
                />
              </div>
            </div>

            <div className={adminStyles.formField}>
              <label>Target Countries (comma-separated)</label>
              <input
                value={personalForm.targetCountriesText}
                onChange={(e) =>
                  setPersonalForm((p) => ({
                    ...p,
                    targetCountriesText: e.target.value,
                  }))
                }
                placeholder="United States, Canada, United Kingdom"
              />
            </div>

            <div className={adminStyles.formGrid}>
              <div className={adminStyles.formField}>
                <label>Intended Major</label>
                <input
                  value={personalForm.major}
                  onChange={(e) =>
                    setPersonalForm((p) => ({ ...p, major: e.target.value }))
                  }
                />
              </div>
              <div className={adminStyles.formField}>
                <label>Current Grade &amp; Grad Year</label>
                <div style={{ display: "flex", gap: 8 }}>
                  <input
                    value={personalForm.grade}
                    onChange={(e) =>
                      setPersonalForm((p) => ({ ...p, grade: e.target.value }))
                    }
                    placeholder="Grade 11"
                  />
                  <input
                    value={personalForm.graduationYear}
                    onChange={(e) =>
                      setPersonalForm((p) => ({
                        ...p,
                        graduationYear: e.target.value,
                      }))
                    }
                    placeholder="2027"
                  />
                </div>
              </div>
            </div>

            <div className={adminStyles.modalActions}>
              <button
                type="button"
                className={adminStyles.secondaryButton}
                onClick={() => setShowPersonalModal(false)}
              >
                Cancel
              </button>
              <button type="submit" className={adminStyles.primaryButton}>
                Save Changes
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Modal: Update Academic GPA & Main Scores */}
      {showAcademicModal && (
        <Modal
          title="Update Academic Scores"
          subtitle="Update your GPA, grading scale, SAT, IELTS, or TOEFL scores."
          onClose={() => setShowAcademicModal(false)}
          maxWidth={480}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              updateStudent(student.id, academicForm);
              setShowAcademicModal(false);
            }}
          >
            <div className={adminStyles.formGrid}>
              <div className={adminStyles.formField}>
                <label>GPA</label>
                <input
                  value={academicForm.gpa}
                  onChange={(e) =>
                    setAcademicForm((p) => ({ ...p, gpa: e.target.value }))
                  }
                  placeholder="3.92 / 4.0"
                />
              </div>
              <div className={adminStyles.formField}>
                <label>Grading Scale</label>
                <select
                  value={academicForm.gradingScale}
                  onChange={(e) =>
                    setAcademicForm((p) => ({
                      ...p,
                      gradingScale: e.target.value,
                    }))
                  }
                >
                  <option value="4.0 Unweighted Scale">4.0 Unweighted Scale</option>
                  <option value="4.0 Weighted Scale">4.0 Weighted Scale</option>
                  <option value="5.0 Scale">5.0 Scale</option>
                  <option value="100-Point Scale">100-Point Scale</option>
                </select>
              </div>
            </div>

            <div className={adminStyles.formGrid}>
              <div className={adminStyles.formField}>
                <label>SAT Score</label>
                <input
                  value={academicForm.satScore}
                  onChange={(e) =>
                    setAcademicForm((p) => ({ ...p, satScore: e.target.value }))
                  }
                  placeholder="e.g. 1490"
                />
              </div>
              <div className={adminStyles.formField}>
                <label>IELTS Score</label>
                <input
                  value={academicForm.ieltsScore}
                  onChange={(e) =>
                    setAcademicForm((p) => ({
                      ...p,
                      ieltsScore: e.target.value,
                    }))
                  }
                  placeholder="e.g. 7.5"
                />
              </div>
            </div>

            <div className={adminStyles.formField}>
              <label>TOEFL iBT Score</label>
              <input
                value={academicForm.toeflScore}
                onChange={(e) =>
                  setAcademicForm((p) => ({ ...p, toeflScore: e.target.value }))
                }
                placeholder="e.g. 108"
              />
            </div>

            <div className={adminStyles.modalActions}>
              <button
                type="button"
                className={adminStyles.secondaryButton}
                onClick={() => setShowAcademicModal(false)}
              >
                Cancel
              </button>
              <button type="submit" className={adminStyles.primaryButton}>
                Save Scores
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Modal: Add School */}
      {showSchoolModal && (
        <Modal
          title="Add School"
          onClose={() => setShowSchoolModal(false)}
          maxWidth={460}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!schoolForm.name.trim()) return;
              addStudentSchool(student.id, schoolForm);
              setSchoolForm({ name: "", location: "", years: "", curriculum: "" });
              setShowSchoolModal(false);
            }}
          >
            <div className={adminStyles.formField}>
              <label>School Name *</label>
              <input
                required
                value={schoolForm.name}
                onChange={(e) =>
                  setSchoolForm((p) => ({ ...p, name: e.target.value }))
                }
              />
            </div>
            <div className={adminStyles.formGrid}>
              <div className={adminStyles.formField}>
                <label>Location</label>
                <input
                  value={schoolForm.location}
                  onChange={(e) =>
                    setSchoolForm((p) => ({ ...p, location: e.target.value }))
                  }
                />
              </div>
              <div className={adminStyles.formField}>
                <label>Years Attended</label>
                <input
                  value={schoolForm.years}
                  onChange={(e) =>
                    setSchoolForm((p) => ({ ...p, years: e.target.value }))
                  }
                  placeholder="2023 – 2027"
                />
              </div>
            </div>
            <div className={adminStyles.formField}>
              <label>Curriculum / Diploma</label>
              <input
                value={schoolForm.curriculum}
                onChange={(e) =>
                  setSchoolForm((p) => ({ ...p, curriculum: e.target.value }))
                }
                placeholder="e.g. IB Diploma / National Honors"
              />
            </div>
            <div className={adminStyles.modalActions}>
              <button
                type="button"
                className={adminStyles.secondaryButton}
                onClick={() => setShowSchoolModal(false)}
              >
                Cancel
              </button>
              <button type="submit" className={adminStyles.primaryButton}>
                Add School
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Modal: Add Academic Record */}
      {showRecordModal && (
        <Modal
          title="Add Academic Record"
          onClose={() => setShowRecordModal(false)}
          maxWidth={440}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!recordForm.term.trim()) return;
              addStudentAcademicRecord(student.id, recordForm);
              setRecordForm({ term: "", gpa: "", rank: "" });
              setShowRecordModal(false);
            }}
          >
            <div className={adminStyles.formField}>
              <label>Term / Year *</label>
              <input
                required
                value={recordForm.term}
                onChange={(e) =>
                  setRecordForm((p) => ({ ...p, term: e.target.value }))
                }
                placeholder="e.g. Grade 11 Spring Semester"
              />
            </div>
            <div className={adminStyles.formGrid}>
              <div className={adminStyles.formField}>
                <label>Term GPA *</label>
                <input
                  required
                  value={recordForm.gpa}
                  onChange={(e) =>
                    setRecordForm((p) => ({ ...p, gpa: e.target.value }))
                  }
                  placeholder="3.95 / 4.0"
                />
              </div>
              <div className={adminStyles.formField}>
                <label>Class Rank</label>
                <input
                  value={recordForm.rank}
                  onChange={(e) =>
                    setRecordForm((p) => ({ ...p, rank: e.target.value }))
                  }
                  placeholder="Top 5%"
                />
              </div>
            </div>
            <div className={adminStyles.modalActions}>
              <button
                type="button"
                className={adminStyles.secondaryButton}
                onClick={() => setShowRecordModal(false)}
              >
                Cancel
              </button>
              <button type="submit" className={adminStyles.primaryButton}>
                Save Record
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Modal: Add Other Test */}
      {showTestModal && (
        <Modal
          title="Add Standardized / Subject Test"
          onClose={() => setShowTestModal(false)}
          maxWidth={440}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!testForm.name.trim() || !testForm.score.trim()) return;
              addStudentOtherTest(student.id, testForm);
              setTestForm({ name: "", score: "", date: "2026-11-15" });
              setShowTestModal(false);
            }}
          >
            <div className={adminStyles.formField}>
              <label>Exam Name *</label>
              <input
                required
                value={testForm.name}
                onChange={(e) =>
                  setTestForm((p) => ({ ...p, name: e.target.value }))
                }
                placeholder="e.g. AP Physics C / ACT / Duolingo"
              />
            </div>
            <div className={adminStyles.formGrid}>
              <div className={adminStyles.formField}>
                <label>Score *</label>
                <input
                  required
                  value={testForm.score}
                  onChange={(e) =>
                    setTestForm((p) => ({ ...p, score: e.target.value }))
                  }
                  placeholder="e.g. 5 / 5"
                />
              </div>
              <div className={adminStyles.formField}>
                <label>Test Date</label>
                <input
                  type="date"
                  value={testForm.date}
                  onChange={(e) =>
                    setTestForm((p) => ({ ...p, date: e.target.value }))
                  }
                />
              </div>
            </div>
            <div className={adminStyles.modalActions}>
              <button
                type="button"
                className={adminStyles.secondaryButton}
                onClick={() => setShowTestModal(false)}
              >
                Cancel
              </button>
              <button type="submit" className={adminStyles.primaryButton}>
                Add Test Score
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Modal: Add / Edit Activity & Achievement */}
      {showActivityModal && (
        <Modal
          title={
            editingActivity
              ? "Edit Activity / Achievement"
              : "Add Activity / Achievement"
          }
          onClose={() => setShowActivityModal(false)}
          maxWidth={520}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!activityForm.title.trim()) return;
              if (editingActivity) {
                updateStudentActivityItem(
                  student.id,
                  editingActivity.id,
                  activityForm,
                );
              } else {
                addStudentActivityItem(student.id, activityForm);
              }
              setShowActivityModal(false);
            }}
          >
            <div className={adminStyles.formGrid}>
              <div className={adminStyles.formField}>
                <label>Category</label>
                <select
                  value={activityForm.category}
                  onChange={(e) =>
                    setActivityForm((p) => ({ ...p, category: e.target.value }))
                  }
                >
                  {ACTIVITY_CATEGORIES.filter((c) => c !== "All").map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
              <div className={adminStyles.formField}>
                <label>Period / Year</label>
                <input
                  value={activityForm.period}
                  onChange={(e) =>
                    setActivityForm((p) => ({ ...p, period: e.target.value }))
                  }
                  placeholder="e.g. 2025 – Present"
                />
              </div>
            </div>

            <div className={adminStyles.formGrid}>
              <div className={adminStyles.formField}>
                <label>Title *</label>
                <input
                  required
                  value={activityForm.title}
                  onChange={(e) =>
                    setActivityForm((p) => ({ ...p, title: e.target.value }))
                  }
                />
              </div>
              <div className={adminStyles.formField}>
                <label>Role / Position</label>
                <input
                  value={activityForm.role}
                  onChange={(e) =>
                    setActivityForm((p) => ({ ...p, role: e.target.value }))
                  }
                />
              </div>
            </div>

            <div className={adminStyles.formField}>
              <label>Description &amp; Impact</label>
              <textarea
                value={activityForm.impact}
                onChange={(e) =>
                  setActivityForm((p) => ({ ...p, impact: e.target.value }))
                }
                placeholder="Quantify achievements, leadership, or outcomes..."
              />
            </div>

            <div className={adminStyles.formField}>
              <label>External Link (optional)</label>
              <input
                type="url"
                value={activityForm.link}
                onChange={(e) =>
                  setActivityForm((p) => ({ ...p, link: e.target.value }))
                }
                placeholder="https://..."
              />
            </div>

            <div className={adminStyles.modalActions}>
              <button
                type="button"
                className={adminStyles.secondaryButton}
                onClick={() => setShowActivityModal(false)}
              >
                Cancel
              </button>
              <button type="submit" className={adminStyles.primaryButton}>
                {editingActivity ? "Save Changes" : "Add Entry"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Modal: Add / Edit University */}
      {showUniModal && (
        <Modal
          title={editingUni ? "Edit Target University" : "Add Target University"}
          onClose={() => setShowUniModal(false)}
          maxWidth={500}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!uniForm.name.trim()) return;
              const payload = {
                ...uniForm,
                major: uniForm.intendedProgram,
              };
              if (editingUni) {
                updateStudentUniversity(student.id, editingUni.id, payload);
              } else {
                addStudentUniversity(student.id, payload);
              }
              setShowUniModal(false);
            }}
          >
            <div className={adminStyles.formField}>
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

            <div className={adminStyles.formGrid}>
              <div className={adminStyles.formField}>
                <label>Country</label>
                <input
                  value={uniForm.country}
                  onChange={(e) =>
                    setUniForm((p) => ({ ...p, country: e.target.value }))
                  }
                />
              </div>
              <div className={adminStyles.formField}>
                <label>Intended Program</label>
                <input
                  value={uniForm.intendedProgram}
                  onChange={(e) =>
                    setUniForm((p) => ({
                      ...p,
                      intendedProgram: e.target.value,
                    }))
                  }
                  placeholder="B.S. in Computer Science"
                />
              </div>
            </div>

            <div className={adminStyles.formGrid}>
              <div className={adminStyles.formField}>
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
                  {APP_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div className={adminStyles.formField}>
                <label>Application Status</label>
                <select
                  value={uniForm.status}
                  onChange={(e) =>
                    setUniForm((p) => ({ ...p, status: e.target.value }))
                  }
                >
                  {APP_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className={adminStyles.formField}>
              <label>Application Deadline</label>
              <input
                type="date"
                value={uniForm.deadline}
                onChange={(e) =>
                  setUniForm((p) => ({ ...p, deadline: e.target.value }))
                }
              />
            </div>

            <div className={adminStyles.modalActions}>
              <button
                type="button"
                className={adminStyles.secondaryButton}
                onClick={() => setShowUniModal(false)}
              >
                Cancel
              </button>
              <button type="submit" className={adminStyles.primaryButton}>
                {editingUni ? "Save Changes" : "Add University"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {toast && (
        <div className={adminStyles.toast} role="status" aria-live="polite">
          <CheckCircle2 size={17} color="#4ade80" />
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
}
