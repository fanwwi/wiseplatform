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
import { useLanguage } from "../../i18n/LanguageContext";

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
  const { tr, translateStatus } = useLanguage();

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
                {tr("MY STUDENT PROFILE", "МОЙ ПРОФИЛЬ СТУДЕНТА")}
              </span>
              <h1>{tr("My Profile", "Мой профиль")}</h1>
              <p>
                {tr(
                  "Manage your personal details, academic background, activities, and university shortlist.",
                  "Управляйте личными данными, академическим профилем, активностями и списком университетов.",
                )}
              </p>
            </div>

            <div className={styles.quickLinks}>
              <Link href="/student/assignments" className={styles.quickLink}>
                <ClipboardList size={14} />
                {tr("Assignments", "Задания")} ({studentAssignments.length})
              </Link>
              <Link href="/student/profile?tab=goals" className={styles.quickLink}>
                <Target size={14} />
                {tr("Goals", "Цели")} ({studentGoals.length})
              </Link>
              <Link
                href="/student/profile?tab=deadlines"
                className={styles.quickLink}
              >
                <CalendarDays size={14} />
                {tr("Deadlines", "Дедлайны")} ({studentDeadlines.length})
              </Link>
              <Link href="/student/messages" className={styles.quickLink}>
                <Bell size={14} />
                {tr("Notifications", "Уведомления")} ({unreadNotifications})
              </Link>
            </div>
          </div>

          {/* Profile Hero Card */}
          <section className={styles.heroCard}>
            <div className={styles.heroLeft}>
              <label
                className={styles.avatarBox}
                title={tr("Upload profile photo", "Загрузить фото профиля")}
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
                    <GraduationCap size={13} /> {student.grade} · {tr("Class of", "Выпуск")}{" "}
                    {student.graduationYear || "2027"}
                  </span>
                  <span>
                    <Calendar size={13} /> {tr("Started", "Старт")}{" "}
                    {student.programStartDate || student.joinedDate}
                  </span>
                </div>
              </div>
            </div>

            <div className={styles.heroRight}>
              <div className={styles.progressBox}>
                <div className={styles.progressBoxTop}>
                  <span>{tr("Weighted Goals Progress", "Прогресс по целям")}</span>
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
                {tr("Edit Personal Info", "Редактировать данные")}
              </button>
            </div>
          </section>

          <div className={styles.sectionGrid}>
            {/* SECTION 1: Personal Information */}
            <section className={`${styles.card} ${styles.col7}`}>
              <div className={styles.cardHeader}>
                <div>
                  <h2>{tr("Personal Information", "Личная информация")}</h2>
                  <p>
                    {tr(
                      "Allowed personal details can be updated; program cycle & curator are managed by WISE",
                      "Разрешённые данные можно редактировать; цикл и куратор назначаются WISE",
                    )}
                  </p>
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  <label
                    className={adminStyles.smallButton}
                    style={{ cursor: "pointer" }}
                  >
                    <Camera size={13} />
                    {tr("Photo", "Фото")}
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
                    {tr("Edit", "Изменить")}
                  </button>
                </div>
              </div>

              <div className={styles.infoGrid}>
                <div className={styles.infoField}>
                  <span>{tr("Full Name", "Полное имя")}</span>
                  <strong>{student.name}</strong>
                </div>
                <div className={styles.infoField}>
                  <span>{tr("Email (Read-Only)", "Email (только чтение)")}</span>
                  <strong>{student.email}</strong>
                </div>
                <div className={styles.infoField}>
                  <span>{tr("Country of Residence", "Страна проживания")}</span>
                  <strong>
                    {student.city ? `${student.city}, ` : ""}
                    {student.country}
                  </strong>
                </div>
                <div className={styles.infoField}>
                  <span>{tr("Target Countries", "Целевые страны")}</span>
                  <div className={styles.tagList}>
                    {targetCountries.map((c) => (
                      <span className={styles.tag} key={c}>
                        {c}
                      </span>
                    ))}
                  </div>
                </div>
                <div className={styles.infoField}>
                  <span>{tr("Intended Major", "Целевая специальность")}</span>
                  <strong>{student.major}</strong>
                </div>
                <div className={styles.infoField}>
                  <span>{tr("Current Grade & Graduation Year", "Класс и год выпуска")}</span>
                  <strong>
                    {student.grade} · {student.graduationYear || "2027"}
                  </strong>
                </div>
                <div className={styles.infoField}>
                  <span>{tr("Admission Cycle", "Цикл поступления")}</span>
                  <strong>{student.cycle}</strong>
                </div>
                <div className={styles.infoField}>
                  <span>{tr("Program Start Date", "Дата начала программы")}</span>
                  <strong>{student.programStartDate || student.joinedDate}</strong>
                </div>
              </div>

              <div className={styles.subSection}>
                <div className={styles.subHeader}>
                  <h3>{tr("Assigned Curator", "Назначенный куратор")}</h3>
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
                    {tr("Managed by Administration", "Назначается администрацией")}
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
                      {tr("Notifications", "Уведомления")}
                      <ArrowUpRight size={13} />
                    </Link>
                  </div>
                ) : (
                  <p style={{ margin: 0, fontSize: 13, color: "#7d8ba0" }}>
                    {tr("A curator will be assigned shortly.", "Куратор будет назначен в ближайшее время.")}
                  </p>
                )}
              </div>
            </section>

            {/* SECTION 2: Academic Background */}
            <section className={`${styles.card} ${styles.col5}`}>
              <div className={styles.cardHeader}>
                <div>
                  <h2>{tr("Academic Background", "Академическая подготовка")}</h2>
                  <p>{tr("Schools, GPA, grading scale, and standardized test scores", "Школы, GPA, система оценивания и результаты экзаменов")}</p>
                </div>
                <button
                  type="button"
                  className={adminStyles.smallButton}
                  onClick={openAcademicEdit}
                >
                  <Pencil size={13} />
                  {tr("Update Scores", "Обновить баллы")}
                </button>
              </div>

              <div className={styles.infoGrid} style={{ marginBottom: 14 }}>
                <div className={styles.infoField}>
                  <span>{tr("Cumulative GPA", "Средний балл (GPA)")}</span>
                  <strong>{student.gpa || "—"}</strong>
                </div>
                <div className={styles.infoField}>
                  <span>{tr("Grading Scale", "Шкала оценивания")}</span>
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
                  <h3>{tr("Schools", "Учебные заведения")}</h3>
                  <button
                    type="button"
                    className={adminStyles.smallButton}
                    onClick={() => setShowSchoolModal(true)}
                  >
                    <Plus size={13} />
                    {tr("Add School", "Добавить школу")}
                  </button>
                </div>
                {(student.schools || []).length === 0 ? (
                  <p style={{ margin: 0, fontSize: 12.5, color: "#7d8ba0" }}>
                    {tr("No schools added yet.", "Школы пока не добавлены.")}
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
                          aria-label={tr(`Delete ${sch.name}`, `Удалить ${sch.name}`)}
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
                  <h3>{tr("Academic Records", "Академические выписки")}</h3>
                  <button
                    type="button"
                    className={adminStyles.smallButton}
                    onClick={() => setShowRecordModal(true)}
                  >
                    <Plus size={13} />
                    {tr("Add Record", "Добавить запись")}
                  </button>
                </div>
                {(student.academicRecords || []).length === 0 ? (
                  <p style={{ margin: 0, fontSize: 12.5, color: "#7d8ba0" }}>
                    {tr("No term records added yet.", "Записи по семестрам пока не добавлены.")}
                  </p>
                ) : (
                  <div className={styles.itemStack}>
                    {student.academicRecords.map((rec) => (
                      <div className={styles.itemCard} key={rec.id}>
                        <div className={styles.itemBody}>
                          <strong>{rec.term}</strong>
                          <p>
                            GPA: {rec.gpa} {rec.rank ? `· ${tr("Rank", "Рейтинг")}: ${rec.rank}` : ""}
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
                  <h3>{tr("Other Test Scores (AP / IB / Olympiads)", "Другие тесты (AP / IB / Олимпиады)")}</h3>
                  <button
                    type="button"
                    className={adminStyles.smallButton}
                    onClick={() => setShowTestModal(true)}
                  >
                    <Plus size={13} />
                    {tr("Add Test", "Добавить тест")}
                  </button>
                </div>
                {(student.otherTests || []).length === 0 ? (
                  <p style={{ margin: 0, fontSize: 12.5, color: "#7d8ba0" }}>
                    {tr("No additional exam scores added.", "Дополнительные экзамены пока не добавлены.")}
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
                  <h2>{tr("Activities & Achievements", "Активности и достижения")}</h2>
                  <p>
                    {tr(
                      "Extracurriculars, projects, research, work experience, awards, and external portfolio links",
                      "Внеучебная деятельность, проекты, исследования, опыт работы, награды и ссылки на портфолио",
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  className={adminStyles.primaryButton}
                  onClick={openAddActivity}
                >
                  <Plus size={15} />
                  {tr("Add Activity / Achievement", "Добавить активность")}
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
                    {translateStatus(cat)}
                  </button>
                ))}
              </div>

              {filteredActivities.length === 0 ? (
                <div className={adminStyles.emptyState}>
                  <Award size={28} />
                  <h3>{tr("No entries in this category", "В этой категории пока нет записей")}</h3>
                  <p>{tr("Add projects, research, awards, or external links.", "Добавьте проекты, исследования, награды или ссылки.")}</p>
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
                            {translateStatus(item.category)}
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
                            {tr("Open Link", "Открыть ссылку")}
                          </a>
                        )}
                      </div>

                      <div className={adminStyles.rowActions}>
                        <button
                          type="button"
                          className={adminStyles.iconActionBtn}
                          aria-label={tr(`Edit ${item.title}`, `Редактировать ${item.title}`)}
                          onClick={() => openEditActivity(item)}
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          type="button"
                          className={`${adminStyles.iconActionBtn} ${adminStyles.iconActionDanger}`}
                          aria-label={tr(`Delete ${item.title}`, `Удалить ${item.title}`)}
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
                  <h2>{tr("My Universities", "Мои университеты")}</h2>
                  <p>
                    {tr(
                      "Target institutions, intended programs, application types, and deadlines",
                      "Целевые вузы, выбранные программы, типы подачи и дедлайны",
                    )}
                  </p>
                </div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <Link
                    href="/student/universities"
                    className={adminStyles.secondaryButton}
                  >
                    <Building2 size={14} />
                    {tr("Explore Universities", "Каталог вузов")}
                  </Link>
                  <button
                    type="button"
                    className={adminStyles.primaryButton}
                    onClick={openAddUni}
                  >
                    <Plus size={15} />
                    {tr("Add University", "Добавить вуз")}
                  </button>
                </div>
              </div>

              {(student.universities || []).length === 0 ? (
                <div className={adminStyles.emptyState}>
                  <GraduationCap size={28} />
                  <h3>{tr("No universities added yet", "Университеты пока не добавлены")}</h3>
                  <p>{tr("Build your target university list to track deadlines.", "Соберите список целевых вузов для контроля дедлайнов.")}</p>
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
                        <span>{tr("Country:", "Страна:")} {uni.country}</span>
                        <span>
                          {tr("Intended Program:", "Программа:")}{" "}
                          {uni.intendedProgram || uni.major || "—"}
                        </span>
                        <span>
                          {tr("Application Type:", "Тип подачи:")} {translateStatus(uni.applicationType || "Regular Decision")}
                        </span>
                        <span>{tr("Deadline:", "Дедлайн:")} {uni.deadline}</span>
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
                          {tr("Edit", "Изменить")}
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
          title={tr("Edit Personal Information", "Редактировать личные данные")}
          subtitle={tr(
            "Update your allowed profile details. Cycle and curator are managed by WISE.",
            "Обновите разрешённые поля профиля. Цикл и куратор управляются WISE.",
          )}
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
                <label>{tr("Full Name *", "Полное имя *")}</label>
                <input
                  required
                  value={personalForm.name}
                  onChange={(e) =>
                    setPersonalForm((p) => ({ ...p, name: e.target.value }))
                  }
                />
              </div>
              <div className={adminStyles.formField}>
                <label>{tr("Phone", "Телефон")}</label>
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
                <label>{tr("Country of Residence", "Страна проживания")}</label>
                <input
                  value={personalForm.country}
                  onChange={(e) =>
                    setPersonalForm((p) => ({ ...p, country: e.target.value }))
                  }
                />
              </div>
              <div className={adminStyles.formField}>
                <label>{tr("City", "Город")}</label>
                <input
                  value={personalForm.city}
                  onChange={(e) =>
                    setPersonalForm((p) => ({ ...p, city: e.target.value }))
                  }
                />
              </div>
            </div>

            <div className={adminStyles.formField}>
              <label>{tr("Target Countries (comma-separated)", "Целевые страны (через запятую)")}</label>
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
                <label>{tr("Intended Major", "Целевая специальность")}</label>
                <input
                  value={personalForm.major}
                  onChange={(e) =>
                    setPersonalForm((p) => ({ ...p, major: e.target.value }))
                  }
                />
              </div>
              <div className={adminStyles.formField}>
                <label>{tr("Current Grade & Grad Year", "Класс и год выпуска")}</label>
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
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={adminStyles.primaryButton}>
                {tr("Save Changes", "Сохранить изменения")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Modal: Update Academic GPA & Main Scores */}
      {showAcademicModal && (
        <Modal
          title={tr("Update Academic Scores", "Обновить академические баллы")}
          subtitle={tr(
            "Update your GPA, grading scale, SAT, IELTS, or TOEFL scores.",
            "Обновите свой GPA, систему оценивания и баллы SAT, IELTS или TOEFL.",
          )}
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
                <label>{tr("Grading Scale", "Шкала оценивания")}</label>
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
                <label>{tr("SAT Score", "Балл SAT")}</label>
                <input
                  value={academicForm.satScore}
                  onChange={(e) =>
                    setAcademicForm((p) => ({ ...p, satScore: e.target.value }))
                  }
                  placeholder={tr("e.g. 1490", "напр. 1490")}
                />
              </div>
              <div className={adminStyles.formField}>
                <label>{tr("IELTS Score", "Балл IELTS")}</label>
                <input
                  value={academicForm.ieltsScore}
                  onChange={(e) =>
                    setAcademicForm((p) => ({
                      ...p,
                      ieltsScore: e.target.value,
                    }))
                  }
                  placeholder={tr("e.g. 7.5", "напр. 7.5")}
                />
              </div>
            </div>

            <div className={adminStyles.formField}>
              <label>{tr("TOEFL iBT Score", "Балл TOEFL iBT")}</label>
              <input
                value={academicForm.toeflScore}
                onChange={(e) =>
                  setAcademicForm((p) => ({ ...p, toeflScore: e.target.value }))
                }
                placeholder={tr("e.g. 108", "напр. 108")}
              />
            </div>

            <div className={adminStyles.modalActions}>
              <button
                type="button"
                className={adminStyles.secondaryButton}
                onClick={() => setShowAcademicModal(false)}
              >
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={adminStyles.primaryButton}>
                {tr("Save Scores", "Сохранить баллы")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Modal: Add School */}
      {showSchoolModal && (
        <Modal
          title={tr("Add School", "Добавить учебное заведение")}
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
              <label>{tr("School Name *", "Название школы *")}</label>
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
                <label>{tr("Location", "Город / Страна")}</label>
                <input
                  value={schoolForm.location}
                  onChange={(e) =>
                    setSchoolForm((p) => ({ ...p, location: e.target.value }))
                  }
                />
              </div>
              <div className={adminStyles.formField}>
                <label>{tr("Years Attended", "Годы обучения")}</label>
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
              <label>{tr("Curriculum / Diploma", "Программа / Аттестат")}</label>
              <input
                value={schoolForm.curriculum}
                onChange={(e) =>
                  setSchoolForm((p) => ({ ...p, curriculum: e.target.value }))
                }
                placeholder={tr("e.g. IB Diploma / National Honors", "напр. IB Diploma / Аттестат с отличием")}
              />
            </div>
            <div className={adminStyles.modalActions}>
              <button
                type="button"
                className={adminStyles.secondaryButton}
                onClick={() => setShowSchoolModal(false)}
              >
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={adminStyles.primaryButton}>
                {tr("Add School", "Добавить школу")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Modal: Add Academic Record */}
      {showRecordModal && (
        <Modal
          title={tr("Add Academic Record", "Добавить академическую запись")}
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
              <label>{tr("Term / Year *", "Семестр / Год *")}</label>
              <input
                required
                value={recordForm.term}
                onChange={(e) =>
                  setRecordForm((p) => ({ ...p, term: e.target.value }))
                }
                placeholder={tr("e.g. Grade 11 Spring Semester", "напр. 11 класс, весна")}
              />
            </div>
            <div className={adminStyles.formGrid}>
              <div className={adminStyles.formField}>
                <label>{tr("Term GPA *", "GPA за период *")}</label>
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
                <label>{tr("Class Rank", "Рейтинг в классе")}</label>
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
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={adminStyles.primaryButton}>
                {tr("Save Record", "Сохранить запись")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Modal: Add Other Test */}
      {showTestModal && (
        <Modal
          title={tr("Add Standardized / Subject Test", "Добавить предметный / доп. экзамен")}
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
              <label>{tr("Exam Name *", "Название экзамена *")}</label>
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
                <label>{tr("Score *", "Результат *")}</label>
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
                <label>{tr("Test Date", "Дата экзамена")}</label>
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
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={adminStyles.primaryButton}>
                {tr("Add Test Score", "Добавить балл")}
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
              ? tr("Edit Activity / Achievement", "Редактировать активность / достижение")
              : tr("Add Activity / Achievement", "Добавить активность / достижение")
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
                <label>{tr("Category", "Категория")}</label>
                <select
                  value={activityForm.category}
                  onChange={(e) =>
                    setActivityForm((p) => ({ ...p, category: e.target.value }))
                  }
                >
                  {ACTIVITY_CATEGORIES.filter((c) => c !== "All").map((cat) => (
                    <option key={cat} value={cat}>
                      {translateStatus(cat)}
                    </option>
                  ))}
                </select>
              </div>
              <div className={adminStyles.formField}>
                <label>{tr("Period / Year", "Период / Год")}</label>
                <input
                  value={activityForm.period}
                  onChange={(e) =>
                    setActivityForm((p) => ({ ...p, period: e.target.value }))
                  }
                  placeholder={tr("e.g. 2025 – Present", "напр. 2025 – н.в.")}
                />
              </div>
            </div>

            <div className={adminStyles.formGrid}>
              <div className={adminStyles.formField}>
                <label>{tr("Title *", "Название *")}</label>
                <input
                  required
                  value={activityForm.title}
                  onChange={(e) =>
                    setActivityForm((p) => ({ ...p, title: e.target.value }))
                  }
                />
              </div>
              <div className={adminStyles.formField}>
                <label>{tr("Role / Position", "Роль / Позиция")}</label>
                <input
                  value={activityForm.role}
                  onChange={(e) =>
                    setActivityForm((p) => ({ ...p, role: e.target.value }))
                  }
                />
              </div>
            </div>

            <div className={adminStyles.formField}>
              <label>{tr("Description & Impact", "Описание и результат")}</label>
              <textarea
                value={activityForm.impact}
                onChange={(e) =>
                  setActivityForm((p) => ({ ...p, impact: e.target.value }))
                }
                placeholder={tr("Quantify achievements, leadership, or outcomes...", "Опишите достижения, лидерство или измеримый вклад...")}
              />
            </div>

            <div className={adminStyles.formField}>
              <label>{tr("External Link (optional)", "Внешняя ссылка (опционально)")}</label>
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
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={adminStyles.primaryButton}>
                {editingActivity ? tr("Save Changes", "Сохранить изменения") : tr("Add Entry", "Добавить")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Modal: Add / Edit University */}
      {showUniModal && (
        <Modal
          title={editingUni ? tr("Edit Target University", "Редактировать целевой вуз") : tr("Add Target University", "Добавить целевой вуз")}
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
              <label>{tr("University Name *", "Название университета *")}</label>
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
                <label>{tr("Country", "Страна")}</label>
                <input
                  value={uniForm.country}
                  onChange={(e) =>
                    setUniForm((p) => ({ ...p, country: e.target.value }))
                  }
                />
              </div>
              <div className={adminStyles.formField}>
                <label>{tr("Intended Program", "Выбранная программа")}</label>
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
                <label>{tr("Application Type", "Тип подачи")}</label>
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
                      {translateStatus(t)}
                    </option>
                  ))}
                </select>
              </div>
              <div className={adminStyles.formField}>
                <label>{tr("Application Status", "Статус заявки")}</label>
                <select
                  value={uniForm.status}
                  onChange={(e) =>
                    setUniForm((p) => ({ ...p, status: e.target.value }))
                  }
                >
                  {APP_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {translateStatus(s)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className={adminStyles.formField}>
              <label>{tr("Application Deadline", "Дедлайн подачи")}</label>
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
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={adminStyles.primaryButton}>
                {editingUni ? tr("Save Changes", "Сохранить изменения") : tr("Add University", "Добавить вуз")}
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
