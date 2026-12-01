"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  UserRound,
  Users,
  CheckCircle2,
  Clock3,
  AlertCircle,
  TrendingUp,
  Search,
  Mail,
  Phone,
  Calendar,
  Briefcase,
  Pencil,
  History,
  Settings,
  Bell,
  ClipboardCheck,
  ExternalLink,
  FileText,
  Camera,
  CheckCheck,
  Check,
  ArrowUpRight,
  Languages,
} from "lucide-react";

import styles from "./CuratorProfile.module.css";
import adminStyles from "../../admin/Admin.module.css";
import { useAdmin } from "../../admin/context/AdminContext";
import { Modal, StatusBadge } from "../../admin/components/AdminUI";
import { useLanguage } from "../../../i18n/LanguageContext";

const curatorTabs = [
  { id: "overview", en: "Personal & Overview", ru: "Профиль и сводка", icon: UserRound },
  { id: "students", en: "My Students", ru: "Мои студенты", icon: Users },
  { id: "reviews", en: "Submissions & Reviews", ru: "Работы и проверки", icon: ClipboardCheck },
  { id: "activity", en: "My Activity", ru: "Моя активность", icon: History },
  { id: "notifications", en: "Notifications", ru: "Уведомления", icon: Bell },
  { id: "settings", en: "Settings", ru: "Настройки", icon: Settings },
];

const activityFilters = [
  { id: "all", en: "All Activity", ru: "Все события" },
  { id: "review", en: "Recently Reviewed", ru: "Недавние проверки" },
  { id: "assignment", en: "Recently Assigned", ru: "Выданные задания" },
  { id: "goal", en: "Modified Goals", ru: "Изменённые цели" },
  { id: "deadline", en: "Rescheduled Deadlines", ru: "Перенесённые дедлайны" },
  { id: "feedback", en: "Latest Feedback", ru: "Обратная связь" },
];

export default function CuratorProfilePage() {
  const {
    currentCurator,
    students,
    assignments,
    activities,
    notifications,
    updateCurator,
    reviewAssignment,
    markNotificationRead,
    markAllNotificationsRead,
  } = useAdmin();
  const { lang, setLang, tr, translateStatus } = useLanguage();

  const [activeTab, setActiveTab] = useState("overview");
  const [studentSearch, setStudentSearch] = useState("");
  const [studentStatusFilter, setStudentStatusFilter] = useState("All");
  const [studentCycleFilter, setStudentCycleFilter] = useState("All");
  const [studentIssueFilter, setStudentIssueFilter] = useState("All");
  const [activityFilter, setActivityFilter] = useState("all");
  const [notifFilter, setNotifFilter] = useState("All");

  const [showEditModal, setShowEditModal] = useState(false);
  const [reviewTarget, setReviewTarget] = useState(null);
  const [reviewFeedback, setReviewFeedback] = useState("");

  const [profileForm, setProfileForm] = useState({
    name: "",
    phone: "",
    specialization: "",
    region: "",
    bio: "",
  });

  function openEditProfile() {
    if (!currentCurator) return;
    setProfileForm({
      name: currentCurator.name,
      phone: currentCurator.phone || "",
      specialization: currentCurator.specialization || "",
      region: currentCurator.region || "",
      bio: currentCurator.bio || "",
    });
    setShowEditModal(true);
  }

  function handlePhotoUpload(e) {
    const file = e.target.files?.[0];
    if (!file || !currentCurator) return;
    const url = URL.createObjectURL(file);
    updateCurator(currentCurator.id, { photoUrl: url });
  }

  const assignedStudents = useMemo(
    () => students.filter((s) => s.curatorId === currentCurator?.id),
    [students, currentCurator],
  );

  const activeStudents = useMemo(
    () => assignedStudents.filter((s) => s.status === "Active"),
    [assignedStudents],
  );

  const completedStudents = useMemo(
    () =>
      assignedStudents.filter(
        (s) => s.status === "Archived" || s.progress === 100,
      ),
    [assignedStudents],
  );

  const myStudentIds = useMemo(
    () => new Set(assignedStudents.map((s) => s.id)),
    [assignedStudents],
  );

  const curatorAssignments = useMemo(
    () =>
      assignments.filter(
        (a) =>
          !a.archived &&
          (a.curatorId === currentCurator?.id || myStudentIds.has(a.studentId)),
      ),
    [assignments, currentCurator, myStudentIds],
  );

  const pendingReviewsList = useMemo(
    () =>
      curatorAssignments.filter((a) =>
        ["Submitted", "Under Review", "Revision Required"].includes(a.status),
      ),
    [curatorAssignments],
  );

  const overdueAssignmentsList = useMemo(
    () => curatorAssignments.filter((a) => a.status === "Overdue"),
    [curatorAssignments],
  );

  const avgStudentProgress = useMemo(() => {
    if (activeStudents.length === 0) return 0;
    return Math.round(
      activeStudents.reduce((sum, s) => sum + s.progress, 0) /
        activeStudents.length,
    );
  }, [activeStudents]);

  const studentStatsMap = useMemo(() => {
    const map = {};
    assignedStudents.forEach((stu) => {
      const stuAsgs = curatorAssignments.filter(
        (a) => a.studentId === stu.id || a.assignedStudentIds?.includes(stu.id),
      );
      map[stu.id] = {
        overdueCount: stuAsgs.filter((a) => a.status === "Overdue").length,
        pendingReviewCount: stuAsgs.filter((a) =>
          ["Submitted", "Under Review", "Revision Required"].includes(a.status),
        ).length,
      };
    });
    return map;
  }, [assignedStudents, curatorAssignments]);

  const filteredStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    return assignedStudents.filter((stu) => {
      const st = studentStatsMap[stu.id] || {
        overdueCount: 0,
        pendingReviewCount: 0,
      };
      const matchesStatus =
        studentStatusFilter === "All" || stu.status === studentStatusFilter;
      const matchesCycle =
        studentCycleFilter === "All" || stu.cycle === studentCycleFilter;
      const matchesIssue =
        studentIssueFilter === "All"
          ? true
          : studentIssueFilter === "Overdue"
            ? st.overdueCount > 0
            : st.pendingReviewCount > 0;
      const matchesQuery =
        !q ||
        stu.name.toLowerCase().includes(q) ||
        stu.country.toLowerCase().includes(q) ||
        stu.major.toLowerCase().includes(q);
      return matchesStatus && matchesCycle && matchesIssue && matchesQuery;
    });
  }, [
    assignedStudents,
    studentStatsMap,
    studentSearch,
    studentStatusFilter,
    studentCycleFilter,
    studentIssueFilter,
  ]);

  const curatorActivities = useMemo(() => {
    return activities.filter((act) => {
      const belongs =
        act.curatorId === currentCurator?.id ||
        act.actor === currentCurator?.name ||
        (act.studentId && myStudentIds.has(act.studentId));
      if (!belongs) return false;
      if (activityFilter === "all") return true;
      return (act.category || act.type) === activityFilter;
    });
  }, [activities, currentCurator, myStudentIds, activityFilter]);

  const curatorNotifications = useMemo(() => {
    return notifications.filter((n) => {
      const relevant =
        n.targetRole === "Curator" ||
        n.curatorId === currentCurator?.id ||
        (n.studentId && myStudentIds.has(n.studentId));
      if (!relevant) return false;
      if (notifFilter === "All") return true;
      if (notifFilter === "Unread") return !n.read;
      return n.type === notifFilter;
    });
  }, [notifications, currentCurator, myStudentIds, notifFilter]);

  const unreadCuratorCount = useMemo(
    () => curatorNotifications.filter((n) => !n.read).length,
    [curatorNotifications],
  );

  const uniqueCycles = useMemo(
    () => Array.from(new Set(assignedStudents.map((s) => s.cycle))),
    [assignedStudents],
  );

  if (!currentCurator) return null;

  const langPrefs = currentCurator.notificationPrefs || {
    newSubmissions: true,
    overdueAlerts: true,
    deadlineReminders: true,
    goalReviewRequests: true,
    digestFrequency: "Daily",
  };

  function togglePref(key) {
    updateCurator(currentCurator.id, {
      notificationPrefs: { ...langPrefs, [key]: !langPrefs[key] },
    });
  }

  return (
    <div>
      {/* Hero Card */}
      <section className={styles.heroCard}>
        <div className={styles.heroIdentity}>
          <label
            className={styles.avatarWrap}
            title={tr("Upload profile photo", "Загрузить фото профиля")}
            style={{ cursor: "pointer" }}
          >
            {currentCurator.photoUrl ? (
              <img
                src={currentCurator.photoUrl}
                alt={currentCurator.name}
                className={styles.avatarImg}
              />
            ) : (
              currentCurator.initials
            )}
            <input
              type="file"
              accept="image/*"
              onChange={handlePhotoUpload}
              style={{ display: "none" }}
            />
          </label>

          <div className={styles.heroInfo}>
            <div className={styles.heroNameRow}>
              <h1>{currentCurator.name}</h1>
              <StatusBadge value={currentCurator.status} />
              <span className={`${adminStyles.badge} ${adminStyles.badgeBlue}`}>
                {lang === "ru" ? "Русский" : "English"}
              </span>
            </div>

            <p className={styles.heroSpecialty}>
              {currentCurator.specialization} · {currentCurator.region}
            </p>

            <div className={styles.heroMeta}>
              <span>
                <Mail size={14} /> {currentCurator.email}
              </span>
              <span>
                <Phone size={14} /> {currentCurator.phone}
              </span>
              <span>
                <Calendar size={14} /> {tr("Joined", "В команде с")} {currentCurator.joined}
              </span>
            </div>
          </div>
        </div>

        <div className={styles.heroActions}>
          <button
            type="button"
            className={adminStyles.secondaryButton}
            onClick={() => setActiveTab("reviews")}
          >
            <ClipboardCheck size={15} />
            {tr(`Review Queue (${pendingReviewsList.length})`, `Очередь проверки (${pendingReviewsList.length})`)}
          </button>
          <button
            type="button"
            className={adminStyles.primaryButton}
            onClick={openEditProfile}
          >
            <Pencil size={15} />
            {tr("Edit My Profile", "Редактировать профиль")}
          </button>
        </div>
      </section>

      {/* Work Overview KPIs */}
      <section className={styles.overviewGrid} aria-label={tr("Work overview", "Обзор работы")}>
        <div className={styles.overviewCard}>
          <div className={styles.overviewTop}>
            <span>{tr("Assigned Students", "Назначенные студенты")}</span>
            <div className={`${styles.overviewIcon} ${styles.iconBlue}`}>
              <Users size={16} />
            </div>
          </div>
          <strong>{assignedStudents.length}</strong>
        </div>

        <div className={styles.overviewCard}>
          <div className={styles.overviewTop}>
            <span>{tr("Active Students", "Активные студенты")}</span>
            <div className={`${styles.overviewIcon} ${styles.iconGreen}`}>
              <CheckCircle2 size={16} />
            </div>
          </div>
          <strong>{activeStudents.length}</strong>
        </div>

        <div className={styles.overviewCard}>
          <div className={styles.overviewTop}>
            <span>{tr("Completed Students", "Завершили программу")}</span>
            <div className={`${styles.overviewIcon} ${styles.iconPurple}`}>
              <Briefcase size={16} />
            </div>
          </div>
          <strong>{completedStudents.length}</strong>
        </div>

        <div className={styles.overviewCard}>
          <div className={styles.overviewTop}>
            <span>{tr("Pending Reviews", "Работ на проверке")}</span>
            <div className={`${styles.overviewIcon} ${styles.iconOrange}`}>
              <Clock3 size={16} />
            </div>
          </div>
          <strong>{pendingReviewsList.length}</strong>
        </div>

        <div className={styles.overviewCard}>
          <div className={styles.overviewTop}>
            <span>{tr("Overdue Assignments", "Просроченные задания")}</span>
            <div className={`${styles.overviewIcon} ${styles.iconRed}`}>
              <AlertCircle size={16} />
            </div>
          </div>
          <strong>{overdueAssignmentsList.length}</strong>
        </div>

        <div className={styles.overviewCard}>
          <div className={styles.overviewTop}>
            <span>{tr("Avg. Student Progress", "Средний прогресс")}</span>
            <div className={`${styles.overviewIcon} ${styles.iconBlue}`}>
              <TrendingUp size={16} />
            </div>
          </div>
          <strong>{avgStudentProgress}%</strong>
        </div>
      </section>

      {/* Tabs */}
      <nav className={styles.tabsBar} role="tablist" aria-label={tr("Curator sections", "Разделы профиля куратора")}>
        {curatorTabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          const count =
            tab.id === "students"
              ? assignedStudents.length
              : tab.id === "reviews"
                ? pendingReviewsList.length
                : tab.id === "notifications"
                  ? unreadCuratorCount
                  : null;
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
              {tr(tab.en, tab.ru)}
              {count !== null && count > 0 && (
                <span className={styles.tabCount}>{count}</span>
              )}
            </button>
          );
        })}
      </nav>

      {/* TAB 1: Personal Information */}
      {activeTab === "overview" && (
        <div className={styles.twoCol}>
          <section className={styles.card}>
            <div className={styles.cardHeader}>
              <div>
                <h2>{tr("Personal Information", "Личная информация")}</h2>
                <p>{tr("Account status and student capacity are managed by Admin", "Статус аккаунта и лимит студентов управляются Администратором")}</p>
              </div>
              <button
                type="button"
                className={adminStyles.smallButton}
                onClick={openEditProfile}
              >
                <Pencil size={13} />
                {tr("Edit", "Изменить")}
              </button>
            </div>

            <div className={styles.infoGrid}>
              <div className={styles.infoBox}>
                <span>{tr("Full Name", "Полное имя")}</span>
                <strong>{currentCurator.name}</strong>
              </div>
              <div className={styles.infoBox}>
                <span>{tr("Email (Read-Only)", "Email (только чтение)")}</span>
                <strong>{currentCurator.email}</strong>
              </div>
              <div className={styles.infoBox}>
                <span>{tr("Phone", "Телефон")}</span>
                <strong>{currentCurator.phone || "—"}</strong>
              </div>
              <div className={styles.infoBox}>
                <span>{tr("Specialization", "Специализация")}</span>
                <strong>{currentCurator.specialization}</strong>
              </div>
              <div className={styles.infoBox}>
                <span>{tr("Account Status", "Статус аккаунта")}</span>
                <div style={{ marginTop: 2 }}>
                  <StatusBadge value={currentCurator.status} />
                </div>
              </div>
              <div className={styles.infoBox}>
                <span>{tr("Join Date", "Дата присоединения")}</span>
                <strong>{currentCurator.joined}</strong>
              </div>
              <div className={styles.infoBox}>
                <span>{tr("Target Region", "Регион специализации")}</span>
                <strong>{currentCurator.region}</strong>
              </div>
              <div className={styles.infoBox}>
                <span>{tr("Assigned Capacity", "Занятость мест")}</span>
                <strong>
                  {activeStudents.length} / {currentCurator.capacity} {tr("slots", "мест")}
                </strong>
              </div>
            </div>

            <div className={styles.bioBox}>
              <strong style={{ display: "block", marginBottom: 4, color: "#172b4d" }}>
                {tr("Curator Bio", "О кураторе")}
              </strong>
              {currentCurator.bio || tr("No bio added yet.", "Описание пока не добавлено.")}
            </div>
          </section>

          <section className={styles.card}>
            <div className={styles.cardHeader}>
              <div>
                <h2>{tr("Assigned Students Queue", "Мои назначенные студенты")}</h2>
                <p>{tr("Students in your mentorship roster", "Студенты в вашем кураторском списке")}</p>
              </div>
              <button
                type="button"
                className={adminStyles.viewAll}
                onClick={() => setActiveTab("students")}
              >
                {tr("All assigned students", "Все мои студенты")}
              </button>
            </div>

            {assignedStudents.length === 0 ? (
              <div className={adminStyles.emptyState}>
                <Users size={28} />
                <h3>{tr("No students assigned", "Студенты не назначены")}</h3>
                <p>{tr("Assigned students will appear here.", "Назначенные вам студенты появятся здесь.")}</p>
              </div>
            ) : (
              <div className={adminStyles.listStack}>
                {assignedStudents.slice(0, 5).map((stu) => {
                  const st = studentStatsMap[stu.id] || {
                    overdueCount: 0,
                    pendingReviewCount: 0,
                  };
                  return (
                    <div className={adminStyles.listRow} key={stu.id}>
                      <div className={adminStyles.personCell}>
                        <div className={adminStyles.avatarSm}>{stu.initials}</div>
                        <div className={adminStyles.personMeta}>
                          <Link
                            href={`/curator/students/${stu.id}`}
                            style={{ color: "#172b4d", textDecoration: "none", fontWeight: 650 }}
                          >
                            {stu.name}
                          </Link>
                          <span>
                            {stu.country} · {stu.major} · {stu.progress}% {tr("progress", "прогресс")}
                          </span>
                        </div>
                      </div>

                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        {st.overdueCount > 0 && (
                          <span className={`${adminStyles.badge} ${adminStyles.badgeDanger}`}>
                            {st.overdueCount} {tr("overdue", "просроч.")}
                          </span>
                        )}
                        {st.pendingReviewCount > 0 && (
                          <span className={`${adminStyles.badge} ${adminStyles.badgeBlue}`}>
                            {st.pendingReviewCount} {tr("to review", "на проверке")}
                          </span>
                        )}
                        <Link
                          href={`/curator/students/${stu.id}`}
                          className={adminStyles.smallButton}
                        >
                          {tr("Open", "Открыть")}
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: My Students */}
      {activeTab === "students" && (
        <section className={styles.cardFlush}>
          <div className={adminStyles.toolbar}>
            <div className={adminStyles.filterGroup}>
              {["All", "Active", "Archived"].map((st) => (
                <button
                  key={st}
                  type="button"
                  className={`${adminStyles.filterPill} ${
                    studentStatusFilter === st ? adminStyles.filterPillActive : ""
                  }`}
                  onClick={() => setStudentStatusFilter(st)}
                >
                  {translateStatus(st)}
                </button>
              ))}

              <select
                aria-label={tr("Filter by admission cycle", "Фильтр по циклу")}
                className={adminStyles.selectInput}
                value={studentCycleFilter}
                onChange={(e) => setStudentCycleFilter(e.target.value)}
              >
                <option value="All">{tr("All Cycles", "Все циклы")}</option>
                {uniqueCycles.map((cyc) => (
                  <option key={cyc} value={cyc}>
                    {cyc}
                  </option>
                ))}
              </select>

              <select
                aria-label={tr("Filter by attention needed", "Фильтр по статусу задач")}
                className={adminStyles.selectInput}
                value={studentIssueFilter}
                onChange={(e) => setStudentIssueFilter(e.target.value)}
              >
                <option value="All">{tr("All Tasks", "Все задачи")}</option>
                <option value="Overdue">{tr("Has Overdue", "Есть просрочка")}</option>
                <option value="PendingReview">{tr("Pending Review", "На проверке")}</option>
              </select>
            </div>

            <div className={adminStyles.searchInputWrap}>
              <Search size={15} />
              <input
                type="text"
                placeholder={tr("Search student, country, major...", "Поиск студента, страны, специальности...")}
                value={studentSearch}
                onChange={(e) => setStudentSearch(e.target.value)}
              />
            </div>
          </div>

          {filteredStudents.length === 0 ? (
            <div className={adminStyles.emptyState}>
              <Users size={30} />
              <h3>{tr("No matching students", "Подходящие студенты не найдены")}</h3>
            </div>
          ) : (
            <div className={adminStyles.tableWrap}>
              <table className={adminStyles.table}>
                <thead>
                  <tr>
                    <th>{tr("Student", "Студент")}</th>
                    <th>{tr("Country", "Страна")}</th>
                    <th>{tr("Major & Cycle", "Специальность и цикл")}</th>
                    <th>{tr("Overall Progress", "Общий прогресс")}</th>
                    <th>{tr("Overdue", "Просрочено")}</th>
                    <th>{tr("Pending Review", "На проверке")}</th>
                    <th>{tr("Status", "Статус")}</th>
                    <th style={{ textAlign: "right" }}>{tr("Profile", "Профиль")}</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredStudents.map((stu) => {
                    const st = studentStatsMap[stu.id] || {
                      overdueCount: 0,
                      pendingReviewCount: 0,
                    };
                    return (
                      <tr key={stu.id}>
                        <td>
                          <div className={adminStyles.personCell}>
                            <div className={adminStyles.avatarSm}>{stu.initials}</div>
                            <div className={adminStyles.personMeta}>
                              <Link
                                href={`/curator/students/${stu.id}`}
                                style={{
                                  color: "#172b4d",
                                  fontWeight: 650,
                                  textDecoration: "none",
                                }}
                              >
                                {stu.name}
                              </Link>
                              <span>{stu.email}</span>
                            </div>
                          </div>
                        </td>
                        <td>{stu.country}</td>
                        <td>
                          <div className={adminStyles.personMeta}>
                            <strong>{stu.major}</strong>
                            <span>{stu.cycle}</span>
                          </div>
                        </td>
                        <td>
                          <div className={adminStyles.progressMiniWrap}>
                            <div className={adminStyles.progressMiniTrack}>
                              <div
                                className={adminStyles.progressMiniFill}
                                style={{ width: `${stu.progress}%` }}
                              />
                            </div>
                            <span className={adminStyles.progressMiniLabel}>
                              {stu.progress}%
                            </span>
                          </div>
                        </td>
                        <td>
                          <span
                            className={`${adminStyles.badge} ${
                              st.overdueCount > 0
                                ? adminStyles.badgeDanger
                                : adminStyles.badgeSuccess
                            }`}
                          >
                            {st.overdueCount}
                          </span>
                        </td>
                        <td>
                          <span
                            className={`${adminStyles.badge} ${
                              st.pendingReviewCount > 0
                                ? adminStyles.badgeBlue
                                : adminStyles.badgeMuted
                            }`}
                          >
                            {st.pendingReviewCount}
                          </span>
                        </td>
                        <td>
                          <StatusBadge value={stu.status} />
                        </td>
                        <td style={{ textAlign: "right" }}>
                          <Link
                            href={`/curator/students/${stu.id}`}
                            className={adminStyles.smallButton}
                          >
                            {tr("Open Profile", "Открыть профиль")}
                            <ArrowUpRight size={13} />
                          </Link>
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

      {/* TAB 3: Submissions & Reviews */}
      {activeTab === "reviews" && (
        <section className={styles.cardFlush}>
          <div className={adminStyles.panelHeader} style={{ padding: "20px 22px 0" }}>
            <div>
              <h2>{tr("Submissions & Curator Review Queue", "Работы студентов на проверке")}</h2>
              <p>{tr("Inspect assigned student submissions and approve or request revisions", "Проверяйте загруженные работы и отправляйте на доработку или одобряйте")}</p>
            </div>
          </div>

          <div className={adminStyles.tableWrap}>
            <table className={adminStyles.table}>
              <thead>
                <tr>
                  <th>{tr("Assignment", "Задание")}</th>
                  <th>{tr("Student", "Студент")}</th>
                  <th>{tr("Attempts", "Попытки")}</th>
                  <th>{tr("Deadline", "Дедлайн")}</th>
                  <th>{tr("Status", "Статус")}</th>
                  <th style={{ textAlign: "right" }}>{tr("Action", "Действие")}</th>
                </tr>
              </thead>
              <tbody>
                {curatorAssignments.map((asg) => {
                  const stuId = asg.studentId || asg.assignedStudentIds?.[0];
                  const stu = assignedStudents.find((s) => s.id === stuId);
                  return (
                    <tr key={asg.id}>
                      <td>
                        <div className={adminStyles.personMeta}>
                          <strong>{asg.title}</strong>
                          <span>{asg.category}</span>
                        </div>
                      </td>
                      <td>
                        {stu ? (
                          <Link
                            href={`/curator/students/${stu.id}`}
                            className={adminStyles.viewAll}
                          >
                            {stu.name}
                          </Link>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td>{(asg.submissions || []).length} {tr("attempts", "поп.")}</td>
                      <td>{asg.deadline}</td>
                      <td>
                        <StatusBadge value={asg.status} />
                      </td>
                      <td style={{ textAlign: "right" }}>
                        <button
                          type="button"
                          className={adminStyles.smallButton}
                          onClick={() => {
                            setReviewTarget(asg);
                            setReviewFeedback(asg.feedback || "");
                          }}
                        >
                          {tr("Review", "Проверить")}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 4: My Activity */}
      {activeTab === "activity" && (
        <section className={styles.card}>
          <div className={styles.cardHeader}>
            <div>
              <h2>{tr("My Activity", "Моя активность")}</h2>
              <p>{tr("Recent reviews, assignments, goals, deadlines, and feedback", "Недавние проверки, назначения, цели, дедлайны и отзывы")}</p>
            </div>
          </div>

          <div className={adminStyles.filterGroup} style={{ marginBottom: 16 }}>
            {activityFilters.map((f) => (
              <button
                key={f.id}
                type="button"
                className={`${adminStyles.filterPill} ${
                  activityFilter === f.id ? adminStyles.filterPillActive : ""
                }`}
                onClick={() => setActivityFilter(f.id)}
              >
                {tr(f.en, f.ru)}
              </button>
            ))}
          </div>

          {curatorActivities.length === 0 ? (
            <div className={adminStyles.emptyState}>
              <History size={28} />
              <h3>{tr("No activity in this category", "Нет событий в этой категории")}</h3>
            </div>
          ) : (
            <div className={adminStyles.listStack}>
              {curatorActivities.map((act) => {
                const stu = assignedStudents.find((s) => s.id === act.studentId);
                return (
                  <div className={adminStyles.listRow} key={act.id}>
                    <div className={adminStyles.personMeta}>
                      <strong>
                        {act.actor}{" "}
                        <span style={{ fontWeight: 400, color: "#475569" }}>
                          {act.action}
                        </span>
                      </strong>
                      <span>
                        {act.time}
                        {stu && (
                          <>
                            {" · "}
                            <Link
                              href={`/curator/students/${stu.id}`}
                              style={{ color: "#1769ea", textDecoration: "none", fontWeight: 600 }}
                            >
                              {stu.name}
                            </Link>
                          </>
                        )}
                      </span>
                    </div>
                    <span className={`${adminStyles.badge} ${adminStyles.badgeBlue}`}>
                      {act.category || act.type}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* TAB 5: Notifications */}
      {activeTab === "notifications" && (
        <section className={styles.card}>
          <div className={styles.cardHeader}>
            <div>
              <h2>{tr("Curator Notifications", "Уведомления куратора")}</h2>
              <p>{tr("Submissions, overdue alerts, and deadline changes for your students", "Сдачи работ, просрочки и переносы дедлайнов по вашим студентам")}</p>
            </div>
            <button
              type="button"
              className={adminStyles.secondaryButton}
              disabled={unreadCuratorCount === 0}
              onClick={() =>
                markAllNotificationsRead((n) =>
                  curatorNotifications.some((cn) => cn.id === n.id),
                )
              }
            >
              <CheckCheck size={15} />
              {tr("Mark All as Read", "Прочитать все")}
            </button>
          </div>

          <div className={adminStyles.filterGroup} style={{ marginBottom: 16 }}>
            {["All", "Unread", "New Feedback", "Overdue", "Deadline Changed"].map(
              (tab) => (
                <button
                  key={tab}
                  type="button"
                  className={`${adminStyles.filterPill} ${
                    notifFilter === tab ? adminStyles.filterPillActive : ""
                  }`}
                  onClick={() => setNotifFilter(tab)}
                >
                  {translateStatus(tab)}
                </button>
              ),
            )}
          </div>

          <div className={adminStyles.listStack}>
            {curatorNotifications.map((n) => (
              <div
                className={adminStyles.listRow}
                key={n.id}
                style={{
                  background: n.read ? "#ffffff" : "#f4f8ff",
                  borderColor: n.read ? "#eef2f8" : "#cfe0ff",
                }}
              >
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 4 }}>
                    {!n.read && (
                      <span style={{ width: 8, height: 8, borderRadius: "50%", background: "#1769ea" }} />
                    )}
                    <strong style={{ fontSize: 13.5, color: "#172b4d" }}>
                      {n.title}
                    </strong>
                    <StatusBadge value={n.type} />
                  </div>
                  <p style={{ margin: "0 0 6px", fontSize: 12.5, color: "#475569" }}>
                    {n.message}
                  </p>
                  <span style={{ fontSize: 11.5, color: "#94a3b8" }}>{n.sentAt}</span>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  {n.studentId && myStudentIds.has(n.studentId) && (
                    <Link
                      href={`/curator/students/${n.studentId}`}
                      className={adminStyles.smallButton}
                      onClick={() => markNotificationRead(n.id, true)}
                    >
                      {tr("Open", "Открыть")}
                      <ArrowUpRight size={13} />
                    </Link>
                  )}
                  {!n.read && (
                    <button
                      type="button"
                      className={adminStyles.smallButton}
                      onClick={() => markNotificationRead(n.id, true)}
                    >
                      <Check size={13} />
                      {tr("Mark Read", "Прочитано")}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* TAB 6: Settings */}
      {activeTab === "settings" && (
        <div className={styles.twoCol}>
          <section className={styles.card}>
            <div className={styles.cardHeader}>
              <div>
                <h2>{tr("Edit My Profile & Language", "Профиль и язык интерфейса")}</h2>
                <p>{tr("Personal details, photo, and language preferences", "Личные данные, фото и выбор языка")}</p>
              </div>
            </div>

            <div className={adminStyles.formField}>
              <label>{tr("Profile Photo", "Фото профиля")}</label>
              <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                <div
                  className={styles.avatarWrap}
                  style={{ width: 56, height: 56, borderRadius: 14, fontSize: 18 }}
                >
                  {currentCurator.photoUrl ? (
                    <img
                      src={currentCurator.photoUrl}
                      alt={currentCurator.name}
                      className={styles.avatarImg}
                    />
                  ) : (
                    currentCurator.initials
                  )}
                </div>
                <label className={adminStyles.secondaryButton} style={{ cursor: "pointer" }}>
                  <Camera size={15} />
                  {tr("Upload Photo", "Загрузить фото")}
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
                  onClick={openEditProfile}
                >
                  <Pencil size={13} />
                  {tr("Edit Profile", "Редактировать профиль")}
                </button>
              </div>
            </div>

            <div className={adminStyles.formField}>
              <label>
                <Languages size={13} style={{ verticalAlign: "-2px", marginRight: 5 }} />
                {tr("Interface Language", "Язык интерфейса")}
              </label>
              <select
                value={lang}
                onChange={(e) => {
                  const nextLang = e.target.value;
                  setLang(nextLang);
                  updateCurator(currentCurator.id, {
                    language: nextLang === "ru" ? "Русский" : "English",
                  });
                }}
              >
                <option value="en">English (EN)</option>
                <option value="ru">Русский (RU)</option>
              </select>
            </div>
          </section>

          <section className={styles.card}>
            <div className={styles.cardHeader}>
              <div>
                <h2>{tr("Notification Preferences", "Настройки уведомлений")}</h2>
                <p>{tr("Manage personal alerts for your assigned students", "Личные оповещения по вашим студентам")}</p>
              </div>
            </div>

            <div className={adminStyles.listStack}>
              {[
                {
                  key: "newSubmissions",
                  title: tr("New Student Submissions", "Новые сдачи студентов"),
                  desc: tr(
                    "Alert when an assigned student uploads or resubmits work.",
                    "Оповещать при загрузке или повторной отправке работы студентом.",
                  ),
                },
                {
                  key: "overdueAlerts",
                  title: tr("Overdue Escalations", "Просроченные задания"),
                  desc: tr(
                    "Highlight missed deadlines in your curator inbox.",
                    "Подсвечивать просроченные дедлайны во входящих уведомлениях.",
                  ),
                },
                {
                  key: "deadlineReminders",
                  title: tr("Upcoming Deadline Digest", "Напоминания о скорых сроках"),
                  desc: tr(
                    "Notify 72 hours before assigned student milestones fall due.",
                    "Уведомлять за 72 часа до наступления срока сдачи.",
                  ),
                },
                {
                  key: "goalReviewRequests",
                  title: tr("Goal Completion Requests", "Запросы подтверждения целей"),
                  desc: tr(
                    "Notify when a student requests confirmation of a goal.",
                    "Оповещать, когда цель готова к проверке куратором.",
                  ),
                },
              ].map((item) => (
                <div className={adminStyles.listRow} key={item.key}>
                  <div className={adminStyles.personMeta}>
                    <strong>{item.title}</strong>
                    <span>{item.desc}</span>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={Boolean(langPrefs[item.key])}
                    className={`${adminStyles.toggleSwitch} ${
                      langPrefs[item.key] ? adminStyles.toggleOn : ""
                    }`}
                    onClick={() => togglePref(item.key)}
                  >
                    <span className={adminStyles.toggleKnob} />
                  </button>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* Edit Own Profile Modal (Status & Capacity locked to Admin) */}
      {showEditModal && (
        <Modal
          title={tr("Edit My Curator Profile", "Редактировать мой профиль куратора")}
          subtitle={tr(
            "Email, account status, and capacity are managed by Admin.",
            "Email, статус аккаунта и лимит студентов управляются Администратором.",
          )}
          onClose={() => setShowEditModal(false)}
          maxWidth={520}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              updateCurator(currentCurator.id, profileForm);
              setShowEditModal(false);
            }}
          >
            <div className={adminStyles.formGrid}>
              <div className={adminStyles.formField}>
                <label>{tr("Full Name *", "Полное имя *")}</label>
                <input
                  required
                  value={profileForm.name}
                  onChange={(e) =>
                    setProfileForm((p) => ({ ...p, name: e.target.value }))
                  }
                />
              </div>
              <div className={adminStyles.formField}>
                <label>{tr("Phone", "Телефон")}</label>
                <input
                  value={profileForm.phone}
                  onChange={(e) =>
                    setProfileForm((p) => ({ ...p, phone: e.target.value }))
                  }
                />
              </div>
            </div>

            <div className={adminStyles.formGrid}>
              <div className={adminStyles.formField}>
                <label>{tr("Specialization", "Специализация")}</label>
                <input
                  value={profileForm.specialization}
                  onChange={(e) =>
                    setProfileForm((p) => ({
                      ...p,
                      specialization: e.target.value,
                    }))
                  }
                />
              </div>
              <div className={adminStyles.formField}>
                <label>{tr("Region", "Регион")}</label>
                <input
                  value={profileForm.region}
                  onChange={(e) =>
                    setProfileForm((p) => ({ ...p, region: e.target.value }))
                  }
                />
              </div>
            </div>

            <div className={adminStyles.formField}>
              <label>{tr("Bio", "О себе")}</label>
              <textarea
                value={profileForm.bio}
                onChange={(e) =>
                  setProfileForm((p) => ({ ...p, bio: e.target.value }))
                }
              />
            </div>

            <div className={adminStyles.modalActions}>
              <button
                type="button"
                className={adminStyles.secondaryButton}
                onClick={() => setShowEditModal(false)}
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

      {/* Review Submission Modal */}
      {reviewTarget && (
        <Modal
          title={tr(`Review: ${reviewTarget.title}`, `Проверка: ${reviewTarget.title}`)}
          subtitle={`${tr("Deadline:", "Дедлайн:")} ${reviewTarget.deadline}`}
          onClose={() => setReviewTarget(null)}
          maxWidth={620}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {(reviewTarget.submissions || []).length === 0 ? (
              <p style={{ margin: 0, fontSize: 13, color: "#64748b" }}>
                {tr("No student submission uploaded yet.", "Студент ещё не загрузил решение.")}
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
                      <strong>{tr("Attempt", "Попытка")} #{sub.attemptNumber}</strong>
                      <span>{sub.submittedAt}</span>
                    </div>
                    <p style={{ margin: "0 0 6px", fontSize: 13, color: "#1e293b" }}>
                      {sub.text || tr("No text response.", "Без текстового ответа.")}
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
                          <span key={att.id} className={`${adminStyles.badge} ${adminStyles.badgeBlue}`}>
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

            <div className={adminStyles.formField} style={{ marginBottom: 0 }}>
              <label>{tr("Curator Feedback", "Обратная связь куратора")}</label>
              <textarea
                value={reviewFeedback}
                onChange={(e) => setReviewFeedback(e.target.value)}
                placeholder={tr("Write constructive feedback...", "Напишите развёрнутый отзыв...")}
              />
            </div>

            <div className={adminStyles.modalActions}>
              <button
                type="button"
                className={adminStyles.secondaryButton}
                onClick={() => setReviewTarget(null)}
              >
                {tr("Close", "Закрыть")}
              </button>
              <button
                type="button"
                className={adminStyles.primaryButton}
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
                {tr("Request Revision", "На доработку")}
              </button>
              <button
                type="button"
                className={adminStyles.primaryButton}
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
                {tr("Approve", "Одобрить")}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
