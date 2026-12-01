"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  UserRound,
  Target,
  ClipboardList,
  CalendarDays,
  FileText,
  BookOpen,
  History,
  MessageSquareWarning,
  Mail,
  MapPin,
  GraduationCap,
  Calendar,
  Pencil,
  ArrowUpRight,
  AlertCircle,
  Globe,
  ExternalLink,
  ShieldCheck,
} from "lucide-react";

import Sidebar from "../dashboard/components/Sidebar";
import Header from "../dashboard/components/Header";
import styles from "./Profile.module.css";
import { useAdmin } from "../../admin/context/AdminContext";
import { useLanguage } from "../../../i18n/LanguageContext";

const tabs = [
  { id: "overview", en: "Overview", ru: "Обзор", icon: UserRound },
  { id: "goals", en: "Goals & Plan", ru: "Цели и план", icon: Target },
  { id: "assignments", en: "Assignments", ru: "Задания", icon: ClipboardList },
  { id: "deadlines", en: "Deadlines", ru: "Дедлайны", icon: CalendarDays },
  { id: "resources", en: "Resources", ru: "Материалы", icon: BookOpen },
  { id: "history", en: "Activity History", ru: "История активности", icon: History },
  { id: "feedback", en: "Issues & Feedback", ru: "Обратная связь", icon: MessageSquareWarning },
];

function StatusBadge({ status }) {
  const { translateStatus } = useLanguage();
  const className =
    status === "Completed" || status === "Approved" || status === "Verified"
      ? styles.statusSuccess
      : status === "In progress" ||
          status === "In Progress" ||
          status === "In review" ||
          status === "Under Review" ||
          status === "Ready for Review" ||
          status === "Submitted"
        ? styles.statusProgress
        : status === "Not started" ||
            status === "Not Started" ||
            status === "Not submitted"
          ? styles.statusMuted
          : styles.statusDefault;

  return <span className={`${styles.statusBadge} ${className}`}>{translateStatus(status)}</span>;
}

export default function StudentProfilePage() {
  const router = useRouter();
  const { tr } = useLanguage();
  const {
    students,
    curators,
    goals,
    assignments,
    deadlines,
    resources,
    activities,
    requestGoalReview,
  } = useAdmin();

  const student = students.find((s) => s.id === "stu-1") || students[0];
  const curator = curators.find((c) => c.id === student?.curatorId);

  const [activeTab, setActiveTab] = useState("overview");
  const [sidebarOpen, setSidebarOpen] = useState(false);

  useEffect(() => {
    const syncTab = () => {
      const tab = new URLSearchParams(window.location.search).get("tab");
      setActiveTab(tabs.some((item) => item.id === tab) ? tab : "overview");
    };

    syncTab();
    window.addEventListener("popstate", syncTab);
    return () => window.removeEventListener("popstate", syncTab);
  }, []);

  const changeTab = (tab) => {
    setActiveTab(tab);
    const url =
      tab === "overview" ? "/student/profile" : `/student/profile?tab=${tab}`;
    router.replace(url, { scroll: false });
  };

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
    () =>
      deadlines
        .filter((d) => d.studentId === student?.id)
        .sort((a, b) => a.date.localeCompare(b.date)),
    [deadlines, student],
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

  const studentActivities = useMemo(
    () =>
      activities.filter(
        (act) =>
          act.studentId === student?.id ||
          (student && act.actor === student.name),
      ),
    [activities, student],
  );

  if (!student) return null;

  const activeTabObj = tabs.find((tab) => tab.id === activeTab) || tabs[0];
  const activeLabel = tr(activeTabObj.en, activeTabObj.ru);

  return (
    <div className={styles.dashboardLayout}>
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      <div className={styles.mainArea}>
        <Header onMenuClick={() => setSidebarOpen(true)} />

        <main className={styles.profilePage}>
          <div className={styles.pageHeading}>
            <div>
              <span className={styles.eyebrow}>{tr("STUDENT WORKSPACE", "КАБИНЕТ СТУДЕНТА")}</span>
              <h1>{tr("My Profile", "Мой профиль")}</h1>
              <p>
                {tr(
                  "Track your admission roadmap, deadlines, assignments, and resources.",
                  "Отслеживайте план поступления, дедлайны, задания и учебные материалы.",
                )}
              </p>
            </div>
          </div>

          <section className={styles.profileHero}>
            <div className={styles.profileIdentity}>
              <div className={styles.profileAvatar}>{student.initials}</div>

              <div className={styles.profileMainInfo}>
                <div className={styles.nameLine}>
                  <h1>{student.name}</h1>
                  <span className={styles.verifiedBadge}>
                    <ShieldCheck size={14} />
                    {tr(`WISE Student · ${student.progress}% Progress`, `Студент WISE · ${student.progress}%`)}
                  </span>
                </div>

                <p className={styles.profileEmail}>
                  <Mail size={15} />
                  {student.email}
                </p>

                <div className={styles.profileMeta}>
                  <span>
                    <MapPin size={14} /> {student.country}
                  </span>
                  <span>
                    <GraduationCap size={14} /> {student.grade}
                  </span>
                  <span>
                    <Calendar size={14} /> {student.cycle}
                  </span>
                </div>
              </div>
            </div>

            <div className={styles.profileHeroRight}>
              <StatusBadge status={student.status} />
              <Link
                href="/student"
                className={styles.editButton}
                style={{ textDecoration: "none" }}
              >
                <Pencil size={15} />
                {tr("Full My Profile", "Открыть полный профиль")}
              </Link>
            </div>
          </section>

          <div className={styles.profileLayout}>
            <div className={styles.profileMain}>
              <nav className={styles.tabs}>
                {tabs.map((tab) => {
                  const Icon = tab.icon;

                  return (
                    <button
                      type="button"
                      key={tab.id}
                      onClick={() => changeTab(tab.id)}
                      className={`${styles.tabButton} ${
                        activeTab === tab.id ? styles.tabButtonActive : ""
                      }`}
                    >
                      <Icon size={16} />
                      {tr(tab.en, tab.ru)}
                    </button>
                  );
                })}
              </nav>

              <div className={styles.contentCard}>
                {activeTab === "overview" && (
                  <div className={styles.tabContent}>
                    <div className={styles.sectionHeading}>
                      <div>
                        <h2>{tr("Personal information", "Личная информация")}</h2>
                        <p>{tr("Your basic account and academic information", "Основные данные аккаунта и профиля обучения")}</p>
                      </div>
                      <Link
                        href="/student"
                        className={styles.textButton}
                        style={{ textDecoration: "none" }}
                      >
                        <Pencil size={14} />
                        {tr("Edit in My Profile", "Изменить в профиле")}
                      </Link>
                    </div>

                    <div className={styles.infoGrid}>
                      <InfoItem label={tr("Full name", "Полное имя")} value={student.name} />
                      <InfoItem label={tr("Email address", "Электронная почта")} value={student.email} />
                      <InfoItem
                        label={tr("Country of residence", "Страна проживания")}
                        value={student.country}
                      />
                      <InfoItem
                        label={tr("Target admission country", "Целевая страна поступления")}
                        value={student.targetCountry}
                      />
                      <InfoItem label={tr("Current education", "Текущий класс")} value={student.grade} />
                      <InfoItem
                        label={tr("Graduation year", "Год выпуска")}
                        value={student.graduationYear || "2027"}
                      />
                      <InfoItem label={tr("Intended major", "Специальность")} value={student.major} />
                      <InfoItem label={tr("Admission cycle", "Цикл поступления")} value={student.cycle} />
                      <InfoItem
                        label={tr("WISE start date", "Дата старта в WISE")}
                        value={student.programStartDate || student.joinedDate}
                      />
                      <InfoItem label={tr("Account status", "Статус аккаунта")} value={student.status} />
                    </div>

                    <div className={styles.sectionDivider} />

                    <div className={styles.sectionHeading}>
                      <div>
                        <h2>{tr("Academic profile", "Академический профиль")}</h2>
                        <p>{tr("Your current academic and testing information", "Текущие академические показатели и тесты")}</p>
                      </div>
                    </div>

                    <div className={styles.academicGrid}>
                      <div className={styles.academicCard}>
                        <span className={styles.academicLabel}>
                          {tr("Intended major", "Целевая специальность")}
                        </span>
                        <div className={styles.academicValue}>
                          <GraduationCap size={19} />
                          <strong>{student.major}</strong>
                        </div>
                      </div>

                      <div className={styles.academicCard}>
                        <span className={styles.academicLabel}>GPA</span>
                        <div className={styles.academicValue}>
                          <BookOpen size={19} />
                          <strong>{student.gpa || "—"}</strong>
                        </div>
                      </div>

                      <div className={styles.academicCard}>
                        <span className={styles.academicLabel}>
                          {tr("Admission destination", "Целевая страна")}
                        </span>
                        <div className={styles.academicValue}>
                          <Globe size={19} />
                          <strong>{student.targetCountry}</strong>
                        </div>
                      </div>
                    </div>

                    <div className={styles.sectionDivider} />

                    <div className={styles.sectionHeading}>
                      <div>
                        <h2>{tr("Test scores", "Результаты тестов")}</h2>
                        <p>{tr("Exam results added to your student profile", "Результаты экзаменов в вашем профиле")}</p>
                      </div>
                      <Link
                        href="/student"
                        className={styles.textButton}
                        style={{ textDecoration: "none" }}
                      >
                        <Pencil size={14} />
                        {tr("Update", "Обновить")}
                      </Link>
                    </div>

                    <div className={styles.testGrid}>
                      <TestCard
                        name="IELTS"
                        score={student.ieltsScore || "—"}
                        detail={tr("Academic English", "Академический английский")}
                      />
                      <TestCard
                        name="SAT"
                        score={student.satScore || "—"}
                        detail="Scholastic Assessment"
                      />
                      <TestCard
                        name="TOEFL"
                        score={student.toeflScore || "—"}
                        detail="iBT Score"
                      />
                    </div>
                  </div>
                )}

                {activeTab === "goals" && (
                  <div className={styles.tabContent}>
                    <div className={styles.sectionHeading}>
                      <div>
                        <h2>{tr("Academic goals & admission plan", "Цели и план поступления")}</h2>
                        <p>
                          {tr(
                            `Overall progress (${student.progress}%) is weighted by curator-confirmed goals`,
                            `Общий прогресс (${student.progress}%) рассчитывается по подтверждённым куратором целям`,
                          )}
                        </p>
                      </div>
                    </div>

                    <div className={styles.notice}>
                      <Target size={19} />
                      <p>
                        {tr(
                          "You cannot self-confirm completion of major goals. Once milestones are ready, request review from your curator.",
                          "Студент не может самостоятельно закрыть ключевую цель. Когда этапы готовы, отправьте запрос куратору.",
                        )}
                      </p>
                    </div>

                    <div className={styles.goalsList}>
                      {studentGoals.map((goal, index) => (
                        <div className={styles.goalItem} key={goal.id}>
                          <div className={styles.goalNumber}>
                            {String(index + 1).padStart(2, "0")}
                          </div>

                          <div className={styles.goalBody}>
                            <div className={styles.goalTop}>
                              <div>
                                <h3>
                                  {goal.title}{" "}
                                  <small style={{ color: "#1769ea", fontWeight: 700 }}>
                                    ({goal.weight ?? 20}% {tr("weight", "вес")})
                                  </small>
                                </h3>
                                <p>{goal.description || goal.notes}</p>
                                {goal.completionCriteria && (
                                  <p style={{ fontSize: 12, color: "#64748b", marginTop: 4 }}>
                                    {tr("Criteria:", "Критерии:")} {goal.completionCriteria}
                                  </p>
                                )}
                              </div>
                              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                <StatusBadge status={goal.status} />
                                {goal.status === "In Progress" && (
                                  <button
                                    type="button"
                                    className={styles.textButton}
                                    onClick={() =>
                                      requestGoalReview(goal.id, student.name)
                                    }
                                  >
                                    {tr("Request Review", "Запросить проверку")}
                                  </button>
                                )}
                              </div>
                            </div>

                            <div className={styles.goalProgressTrack}>
                              <div
                                className={styles.goalProgressFill}
                                style={{ width: `${goal.progress}%` }}
                              />
                            </div>
                            <span className={styles.goalProgressLabel}>
                              {goal.progress}% · {tr("Target:", "Срок:")} {goal.targetDate}
                              {goal.confirmedBy
                                ? ` · ${tr("Confirmed by", "Подтвердил")} ${goal.confirmedBy}`
                                : ""}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className={styles.readOnlyNote}>
                      <ShieldCheck size={17} />
                      {tr(
                        "Major goals and their completion status are confirmed by your curator or administrator.",
                        "Статус завершения целей подтверждается вашим куратором или администратором.",
                      )}
                    </div>
                  </div>
                )}

                {activeTab === "assignments" && (
                  <div className={styles.tabContent}>
                    <div className={styles.sectionHeading}>
                      <div>
                        <h2>{tr("My assignments", "Мои задания")}</h2>
                        <p>{tr("Tasks assigned to you by your curator", "Задания, выданные вашим куратором")}</p>
                      </div>
                      <Link
                        href="/student/assignments"
                        className={styles.primaryButton}
                        style={{ textDecoration: "none" }}
                      >
                        {tr("Open Assignments Workspace", "Перейти к заданиям")}
                        <ArrowUpRight size={15} />
                      </Link>
                    </div>

                    <div className={styles.documentsList}>
                      {studentAssignments.map((asg) => (
                        <div className={styles.documentRow} key={asg.id}>
                          <div className={styles.documentIcon}>
                            <ClipboardList size={18} />
                          </div>
                          <div className={styles.documentInfo}>
                            <strong>{asg.title}</strong>
                            <span>
                              {asg.category} · {tr("Due", "Срок")} {asg.deadline} ·{" "}
                              {(asg.submissions || []).length} {tr("attempts", "поп.")}
                            </span>
                          </div>
                          <StatusBadge status={asg.status} />
                          <Link
                            href="/student/assignments"
                            className={styles.textButton}
                            style={{ textDecoration: "none" }}
                          >
                            {tr("Open", "Открыть")}
                          </Link>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {activeTab === "deadlines" && (
                  <div className={styles.tabContent}>
                    <div className={styles.sectionHeading}>
                      <div>
                        <h2>{tr("Upcoming & past deadlines", "Предстоящие и прошедшие дедлайны")}</h2>
                        <p>{tr("Important dates from your individual admission plan", "Важные даты вашего индивидуального плана")}</p>
                      </div>
                    </div>

                    <div className={styles.deadlineList}>
                      {studentDeadlines.map((item) => {
                        const d = new Date(`${item.date}T12:00:00`);
                        const label = `${String(d.getDate()).padStart(2, "0")} ${d
                          .toLocaleDateString(tr("en-US", "ru-RU"), { month: "short" })
                          .replace(".", "")
                          .toUpperCase()}`;
                        return (
                          <div className={styles.deadlineRow} key={item.id}>
                            <div className={styles.deadlineDate}>{label}</div>
                            <div className={styles.deadlineInfo}>
                              <strong>{item.title}</strong>
                              <span>
                                {item.category}
                                {item.initialDate && item.initialDate !== item.date
                                  ? ` · ${tr("Initial:", "Исходно:")} ${item.initialDate}`
                                  : ""}
                              </span>
                            </div>
                            <StatusBadge
                              status={
                                item.completed
                                  ? "Completed"
                                  : item.urgent
                                    ? "In review"
                                    : "In progress"
                              }
                            />
                          </div>
                        );
                      })}
                    </div>

                    <div className={styles.readOnlyNote}>
                      <ShieldCheck size={17} />
                      {tr(
                        "Deadlines are set by your curator. Contact them if you need a change.",
                        "Дедлайны устанавливает куратор. Свяжитесь с ним, если требуется перенос.",
                      )}
                    </div>
                  </div>
                )}

                {activeTab === "resources" && (
                  <div className={styles.tabContent}>
                    <div className={styles.sectionHeading}>
                      <div>
                        <h2>{tr("Learning resources", "Учебные материалы")}</h2>
                        <p>{tr("Materials shared with your cohort and profile", "Материалы, открытые для вашей группы и профиля")}</p>
                      </div>
                      <Link
                        href="/student/resources"
                        className={styles.textButton}
                        style={{ textDecoration: "none" }}
                      >
                        {tr("Browse All Resources", "Все материалы")}
                        <ArrowUpRight size={14} />
                      </Link>
                    </div>

                    <div className={styles.documentsList}>
                      {studentResources.map((res) => (
                        <div className={styles.documentRow} key={res.id}>
                          <div className={styles.documentIcon}>
                            <BookOpen size={18} />
                          </div>
                          <div className={styles.documentInfo}>
                            <strong>{res.title}</strong>
                            <span>
                              {res.type} · {res.category}
                            </span>
                          </div>
                          <a
                            href={res.url}
                            target="_blank"
                            rel="noreferrer"
                            className={styles.textButton}
                            style={{ textDecoration: "none" }}
                          >
                            {tr("Open", "Открыть")}
                            <ExternalLink size={13} />
                          </a>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {activeTab === "history" && (
                  <div className={styles.tabContent}>
                    <div className={styles.sectionHeading}>
                      <div>
                        <h2>{tr("Activity history", "История активности")}</h2>
                        <p>
                          {tr(
                            "A record of important actions and updates in your account",
                            "Журнал ключевых событий и обновлений в вашем аккаунте",
                          )}
                        </p>
                      </div>
                    </div>

                    <div className={styles.activityList}>
                      {studentActivities.map((activity) => (
                        <div className={styles.activityRow} key={activity.id}>
                          <div className={styles.activityIcon}>
                            {activity.type === "goal" ? (
                              <Target size={17} />
                            ) : activity.type === "assignment" ? (
                              <FileText size={17} />
                            ) : (
                              <UserRound size={17} />
                            )}
                          </div>
                          <div className={styles.activityInfo}>
                            <strong>
                              {activity.actor} {activity.action}
                            </strong>
                            <span>{activity.time}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className={styles.readOnlyNote}>
                      <ShieldCheck size={17} />
                      {tr(
                        "Activity history is read-only and cannot be edited or deleted.",
                        "История активности доступна только для чтения и не подлежит удалению.",
                      )}
                    </div>
                  </div>
                )}

                {activeTab === "feedback" && (
                  <div className={styles.tabContent}>
                    <div className={styles.sectionHeading}>
                      <div>
                        <h2>{tr("Feedback & updates", "Обратная связь и отзывы")}</h2>
                        <p>{tr("Recent curator review notes and revision feedback", "Комментарии куратора по проверенным работам")}</p>
                      </div>
                      <Link
                        href="/student/messages"
                        className={styles.primaryButton}
                        style={{ textDecoration: "none" }}
                      >
                        {tr("Open Notifications", "Открыть уведомления")}
                        <ArrowUpRight size={15} />
                      </Link>
                    </div>

                    <div className={styles.documentsList}>
                      {studentAssignments
                        .filter((a) => a.feedback)
                        .map((a) => (
                          <div className={styles.documentRow} key={a.id}>
                            <div className={styles.documentIcon}>
                              <MessageSquareWarning size={18} />
                            </div>
                            <div className={styles.documentInfo}>
                              <strong>{a.title}</strong>
                              <span>{a.feedback}</span>
                            </div>
                            <StatusBadge status={a.status} />
                          </div>
                        ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className={styles.profileAside}>
              <aside className={styles.curatorCard}>
                <div className={styles.curatorHeading}>
                  <div>
                    <h3>{tr("Your curator", "Ваш куратор")}</h3>
                    <p>{tr("Your admissions guide", "Ваш наставник по поступлению")}</p>
                  </div>
                  <span className={styles.onlineIndicator} />
                </div>

                <div className={styles.curatorProfile}>
                  <div className={styles.curatorAvatar}>
                    {curator?.initials || "SJ"}
                  </div>
                  <div>
                    <strong>{curator?.name || "Sarah Johnson"}</strong>
                    <span>{curator?.specialization || "Admissions Mentor"}</span>
                  </div>
                </div>

                <div className={styles.curatorContact}>
                  <Mail size={15} />
                  <span>{curator?.email || "sarah.johnson@wise.edu"}</span>
                </div>

                <Link
                  href="/student/messages"
                  className={styles.curatorButton}
                  style={{ textDecoration: "none", justifyContent: "center" }}
                >
                  {tr("View Notifications", "Смотреть уведомления")}
                  <ArrowUpRight size={15} />
                </Link>
              </aside>

              <div className={styles.helpCard}>
                <div className={styles.helpIcon}>
                  <AlertCircle size={18} />
                </div>
                <h3>{tr("Personal Details", "Личный профиль")}</h3>
                <p>
                  {tr(
                    "Manage your schools, test scores, activities, and university shortlist on your full profile page.",
                    "Редактируйте школы, баллы экзаменов, активности и список вузов на полной странице профиля.",
                  )}
                </p>
                <Link
                  href="/student"
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    color: "#1769ea",
                    fontSize: 13,
                    fontWeight: 700,
                    textDecoration: "none",
                  }}
                >
                  {tr("Open My Profile", "Открыть Мой профиль")} <ArrowUpRight size={14} />
                </Link>
              </div>
            </div>
          </div>

          <footer className={styles.pageFooter}>
            <span>{tr("© 2026 WISE. All rights reserved.", "© 2026 WISE. Все права защищены.")}</span>
            <span>{activeLabel}</span>
          </footer>
        </main>
      </div>
    </div>
  );
}

function InfoItem({ label, value }) {
  const { tr } = useLanguage();
  return (
    <div className={styles.infoItem}>
      <span>{label}</span>
      <strong>{value || tr("Not provided", "Не указано")}</strong>
    </div>
  );
}

function TestCard({ name, score, detail }) {
  return (
    <div className={styles.testCard}>
      <span className={styles.testName}>{name}</span>
      <strong className={styles.testScore}>{score}</strong>
      <span className={styles.testDetail}>{detail}</span>
    </div>
  );
}
