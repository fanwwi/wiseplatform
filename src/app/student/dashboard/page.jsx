"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  CheckCircle2,
  Clock3,
  AlertCircle,
  RefreshCw,
  Target,
  FileText,
  GraduationCap,
  MessageCircle,
  UploadCloud,
  ChevronRight,
} from "lucide-react";

import Sidebar from "./components/Sidebar";
import styles from "./Dashboard.module.css";
import Header from "./components/Header";
import { useLanguage } from "../../../i18n/LanguageContext";

export default function StudentDashboard() {
  const { tr } = useLanguage();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const stats = [
    { label: tr("Completed tasks", "Выполненные задания"), value: 18, icon: CheckCircle2, type: "success" },
    { label: tr("Pending review", "На проверке"), value: 4, icon: Clock3, type: "primary" },
    { label: tr("Needs revision", "Нужна доработка"), value: 2, icon: RefreshCw, type: "warning" },
    { label: tr("Overdue tasks", "Просрочено"), value: 3, icon: AlertCircle, type: "danger" },
  ];

  const goals = [
    { title: tr("Define academic direction", "Определить академическое направление"), status: tr("Completed", "Завершено"), progress: 100 },
    { title: tr("Build achievements profile", "Сформировать профиль достижений"), status: tr("Completed", "Завершено"), progress: 100 },
    { title: tr("Develop personal project", "Развить личный проект"), status: tr("In progress", "В работе"), progress: 65 },
    { title: tr("Reach target test scores", "Достичь целевых баллов тестов"), status: tr("In progress", "В работе"), progress: 40 },
    {
      title: tr("Prepare university applications", "Подготовить заявки в университеты"),
      status: tr("Not started", "Не начато"),
      progress: 0,
    },
  ];

  const deadlines = [
    {
      day: "18",
      month: tr("NOV", "НОЯ"),
      title: tr("Personal Statement Draft", "Черновик Personal Statement"),
      category: tr("Essay writing", "Написание эссе"),
      remaining: tr("2 days left", "Осталось 2 дня"),
      urgent: true,
    },
    {
      day: "24",
      month: tr("NOV", "НОЯ"),
      title: tr("University Research", "Исследование университетов"),
      category: tr("Research", "Исследование"),
      remaining: tr("8 days left", "Осталось 8 дней"),
    },
    {
      day: "28",
      month: tr("NOV", "НОЯ"),
      title: tr("Activity List", "Список активностей"),
      category: tr("Documents", "Документы"),
      remaining: tr("12 days left", "Осталось 12 дней"),
    },
  ];

  const actions = [
    {
      title: tr("Universities", "Университеты"),
      description: tr("Explore your shortlist", "Изучите ваш шорт-лист"),
      icon: GraduationCap,
      href: "/student/universities",
    },
    {
      title: tr("Contact curator", "Связаться с куратором"),
      description: tr("Get help with your plan", "Получите помощь по плану"),
      icon: MessageCircle,
      href: "/student/messages",
    },
  ];

  return (
    <div className={styles.dashboardLayout}>
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      <main className={styles.dashboardMain}>
        <Header onMenuClick={() => setSidebarOpen(true)} />

        <div className={styles.dashboardContent}>
          {/* Welcome */}
          <section className={styles.welcomeSection}>
            <div>
              <div className={styles.welcomeEyebrow}>
                <span className={styles.welcomeDot} />
                {tr("STUDENT WORKSPACE", "КАБИНЕТ СТУДЕНТА")}
              </div>

              <h1>{tr("Good afternoon, Student!", "Добрый день, Студент!")}</h1>
              <p>
                {tr(
                  "Keep moving forward. Here is what is happening with your university applications.",
                  "Продолжайте двигаться вперёд. Вот что сейчас происходит с вашими поступлениями."
                )}
              </p>
            </div>

            <div className={styles.welcomeMeta}>
              <span className={styles.statusBadge}>{tr("Active student", "Активный студент")}</span>
              <span className={styles.cycleLabel}>
                <GraduationCap size={16} />
                {tr("Fall 2027 admissions", "Поступление Fall 2027")}
              </span>
            </div>
          </section>

          {/* Main progress */}
          <section className={styles.progressCard}>
            <div className={styles.progressCardTop}>
              <div>
                <span className={styles.progressEyebrow}>
                  {tr("YOUR ADMISSIONS JOURNEY", "ВАШ ПУТЬ ПОСТУПЛЕНИЯ")}
                </span>
                <h2>{tr("Overall progress", "Общий прогресс")}</h2>
                <p>{tr("Your progress is based on curator-approved goals.", "Прогресс рассчитывается по утверждённым куратором целям.")}</p>
              </div>

              <div className={styles.progressPercentage}>62%</div>
            </div>

            <div className={styles.progressTrack}>
              <div className={styles.progressFill} style={{ width: "62%" }} />
            </div>

            <div className={styles.progressCardBottom}>
              <span>
                <CheckCircle2 size={16} />
                {tr("3 of 5 major goals completed", "Выполнено 3 из 5 ключевых целей")}
              </span>
              <Link href="/student/profile?tab=goals">
                {tr("View your plan", "Открыть план")} <ArrowUpRight size={16} />
              </Link>
            </div>
          </section>

          {/* Statistics */}
          <section className={styles.statsGrid}>
            {stats.map((item) => {
              const Icon = item.icon;

              return (
                <div className={styles.statCard} key={item.label}>
                  <div className={`${styles.statIcon} ${styles[item.type]}`}>
                    <Icon size={20} />
                  </div>

                  <div className={styles.statInfo}>
                    <span>{item.label}</span>
                    <strong>{item.value}</strong>
                  </div>

                  <ArrowUpRight size={17} className={styles.statArrow} />
                </div>
              );
            })}
          </section>

          {/* Main content grid */}
          <div className={styles.dashboardGrid}>
            <div className={styles.dashboardColumn}>
              {/* Goals */}
              <section className={styles.panel}>
                <div className={styles.panelHeader}>
                  <div>
                    <h2>{tr("Goals & Plan", "Цели и план")}</h2>
                    <p>{tr("Your major admissions milestones", "Ваши ключевые этапы поступления")}</p>
                  </div>

                  <Link
                    href="/student/profile?tab=goals"
                    className={styles.viewAll}
                  >
                    {tr("View all", "Смотреть все")} <ChevronRight size={16} />
                  </Link>
                </div>

                <div className={styles.goalsList}>
                  {goals.map((goal, index) => (
                    <div className={styles.goalItem} key={goal.title}>
                      <div className={styles.goalNumber}>
                        {goal.progress === 100 ? (
                          <CheckCircle2 size={19} />
                        ) : (
                          String(index + 1).padStart(2, "0")
                        )}
                      </div>

                      <div className={styles.goalContent}>
                        <div className={styles.goalTop}>
                          <strong>{goal.title}</strong>
                          <span
                            className={`${styles.goalStatus} ${
                              goal.progress === 100
                                ? styles.goalCompleted
                                : goal.progress > 0
                                  ? styles.goalInProgress
                                  : styles.goalNotStarted
                            }`}
                          >
                            {goal.status}
                          </span>
                        </div>

                        <div className={styles.goalTrack}>
                          <div
                            className={styles.goalFill}
                            style={{ width: `${goal.progress}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              {/* Assignments */}
              <section className={styles.panel}>
                <div className={styles.panelHeader}>
                  <div>
                    <h2>{tr("Recent assignments", "Недавние задания")}</h2>
                    <p>{tr("Keep track of your latest tasks", "Следите за последними задачами")}</p>
                  </div>

                  <Link href="/student/assignments" className={styles.viewAll}>
                    {tr("View all", "Смотреть все")} <ChevronRight size={16} />
                  </Link>
                </div>

                <div className={styles.assignmentEmpty}>
                  <div className={styles.assignmentEmptyIcon}>
                    <Target size={23} />
                  </div>
                  <strong>{tr("Your assignment workspace", "Раздел ваших заданий")}</strong>
                  <p>{tr("Your latest assigned tasks will appear here.", "Здесь появятся ваши последние назначенные задания.")}</p>
                  <Link href="/student/assignments">
                    {tr("Open assignments", "Открыть задания")} <ArrowUpRight size={15} />
                  </Link>
                </div>
              </section>
            </div>

            <div className={styles.dashboardColumn}>
              {/* Deadlines */}
              <section className={styles.panel}>
                <div className={styles.panelHeader}>
                  <div>
                    <h2>{tr("Upcoming deadlines", "Ближайшие дедлайны")}</h2>
                    <p>{tr("What needs your attention", "Что требует вашего внимания")}</p>
                  </div>

                  <Link
                    href="/student/profile?tab=deadlines"
                    className={styles.viewAll}
                  >
                    {tr("View all", "Смотреть все")} <ChevronRight size={16} />
                  </Link>
                </div>

                <div className={styles.deadlineList}>
                  {deadlines.map((deadline) => (
                    <div className={styles.deadlineItem} key={deadline.title}>
                      <div className={styles.deadlineDate}>
                        <strong>{deadline.day}</strong>
                        <span>{deadline.month}</span>
                      </div>

                      <div className={styles.deadlineInfo}>
                        <strong>{deadline.title}</strong>
                        <span>{deadline.category}</span>
                        <small
                          className={deadline.urgent ? styles.urgentText : ""}
                        >
                          {deadline.remaining}
                        </small>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              {/* Quick actions */}
              <section className={styles.panel}>
                <div className={styles.panelHeader}>
                  <div>
                    <h2>{tr("Quick actions", "Быстрые действия")}</h2>
                    <p>{tr("Jump straight into your workspace", "Перейдите сразу в нужный раздел")}</p>
                  </div>
                </div>

                <div className={styles.quickActionsGrid}>
                  {actions.map((action) => {
                    const Icon = action.icon;

                    return (
                      <Link
                        href={action.href}
                        className={styles.quickAction}
                        key={action.title}
                      >
                        <div className={styles.quickActionIcon}>
                          <Icon size={20} />
                        </div>

                        <div>
                          <strong>{action.title}</strong>
                          <span>{action.description}</span>
                        </div>

                        <ArrowUpRight size={16} className={styles.quickArrow} />
                      </Link>
                    );
                  })}
                </div>
              </section>
            </div>
          </div>

          <footer className={styles.dashboardFooter}>
            <span>{tr("© 2026 WISE. All rights reserved.", "© 2026 WISE. Все права защищены.")}</span>
            <span>{tr("Your journey. Your future.", "Ваш путь. Ваше будущее.")}</span>
          </footer>
        </div>
      </main>
    </div>
  );
}
