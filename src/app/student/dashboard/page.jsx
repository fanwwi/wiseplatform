"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  Clock3,
  Compass,
  GraduationCap,
  MessageSquareText,
  RefreshCw,
  Target,
  UserCheck,
} from "lucide-react";

import Sidebar from "./components/Sidebar";
import Header from "./components/Header";
import styles from "./Dashboard.module.css";
import { useAuth } from "../../providers/AuthProvider";
import { useLanguage } from "../../../i18n/LanguageContext";
import { studentsApi } from "../../../lib/services/studentsApi";
import { goalsApi } from "../../../lib/services/goalsApi";
import { applicationsApi } from "../../../lib/services/applicationsApi";
import { meetingsApi } from "../../../lib/services/meetingsApi";
import { formatDateTime } from "../../../lib/formatters";
import { RoadmapStatusBadge } from "../../../components/common/RoadmapBadge";
import CreatorRoleBadge from "../../../components/common/CreatorRoleBadge";

export default function StudentDashboard() {
  const { user, isLoading: authLoading } = useAuth();
  const { tr } = useLanguage();
  const studentId = user?.studentProfileId || null;

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [student, setStudent] = useState(null);
  const [goalsData, setGoalsData] = useState({ weightedProgressPercent: 0, goals: [] });
  const [applications, setApplications] = useState([]);
  const [meetings, setMeetings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    if (authLoading || !studentId) return;
    let active = true;

    async function load() {
      try {
        const [detail, goalsRes, appsRes, mtgsRes] = await Promise.all([
          studentsApi.getById(studentId),
          goalsApi.listByStudent(studentId),
          applicationsApi.listByStudent(studentId),
          meetingsApi.list({ limit: 25 }).catch(() => ({ data: [] })),
        ]);
        if (!active) return;
        setStudent(detail);
        setGoalsData(goalsRes);
        setApplications(appsRes);
        setMeetings(mtgsRes?.data || []);
        setError("");
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : tr("Failed to load dashboard.", "Не удалось загрузить дашборд."),
        );
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, [authLoading, studentId, reloadTick, tr]);

  const isEffectiveLoading = authLoading || (Boolean(studentId) && loading);
  const completedGoalsCount = goalsData.goals.filter(
    (g) => g.rawStatus === "COMPLETED",
  ).length;
  const readyForReviewCount = goalsData.goals.filter(
    (g) => g.rawStatus === "READY_FOR_REVIEW",
  ).length;

  const stats = [
    {
      label: tr("Approved Goals", "Утверждённые цели"),
      value: `${completedGoalsCount} / ${goalsData.goals.length}`,
      icon: CheckCircle2,
      type: "success",
      href: "/student/profile?tab=goals",
    },
    {
      label: tr("In Review", "На проверке"),
      value: readyForReviewCount,
      icon: Clock3,
      type: "primary",
      href: "/student/profile?tab=goals",
    },
    {
      label: tr("University Applications", "Заявки в вузы"),
      value: applications.length,
      icon: GraduationCap,
      type: "warning",
      href: "/student/universities",
    },
    {
      label: tr("Academic GPA", "Текущий GPA"),
      value: student?.gpa || "—",
      icon: BookOpen,
      type: "primary",
      href: "/student",
    },
  ];

  return (
    <div className={styles.dashboardLayout}>
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      <main className={styles.dashboardMain}>
        <Header onMenuClick={() => setSidebarOpen(true)} />

        <div className={styles.dashboardContent}>
          <section className={styles.welcomeSection}>
            <div>
              <div className={styles.welcomeEyebrow}>
                <span className={styles.welcomeDot} />
                {tr("STUDENT WORKSPACE", "КАБИНЕТ СТУДЕНТА")}
              </div>

              <h1>
                {tr(
                  `Welcome, ${student?.name || user?.fullName || "Student"}`,
                  `Добро пожаловать, ${student?.name || user?.fullName || "Студент"}`,
                )}
              </h1>
              <p>
                {tr(
                  "Live progress across your Curator and Mentor assignments, meetings, admission goals, and university applications.",
                  "Актуальный прогресс по заданиям, встречам с куратором и ментором, целям и заявкам в университеты.",
                )}
              </p>
            </div>

            <div className={styles.welcomeMeta}>
              <span className={styles.statusBadge}>
                {student?.status || tr("Active", "Активный")}
              </span>
              {student && (
                <RoadmapStatusBadge
                  roadmapUrl={student.roadmapUrl}
                  showAction
                  compact
                />
              )}
              {student?.cycle && (
                <span className={styles.cycleLabel}>
                  <GraduationCap size={16} />
                  {student.cycle}
                </span>
              )}
            </div>
          </section>

          {error && (
            <div style={{ padding: 14, borderRadius: 12, background: "var(--wise-danger-bg)", border: "1px solid var(--wise-danger-border)", color: "var(--wise-danger-text)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span>{error}</span>
              <button
                type="button"
                onClick={() => {
                  setLoading(true);
                  setReloadTick((n) => n + 1);
                }}
                style={{ background: "none", border: "1px solid var(--wise-danger-border)", borderRadius: 8, padding: "5px 10px", cursor: "pointer", color: "inherit" }}
              >
                <RefreshCw size={13} /> {tr("Retry", "Повторить")}
              </button>
            </div>
          )}

          {/* Weighted Goal Progress */}
          <section className={styles.progressCard}>
            <div className={styles.progressCardTop}>
              <div>
                <span className={styles.progressEyebrow}>
                  {tr("YOUR ADMISSIONS JOURNEY", "ВАШ ПУТЬ ПОСТУПЛЕНИЯ")}
                </span>
                <h2>{tr("Overall weighted progress", "Общий взвешенный прогресс")}</h2>
                <p>
                  {tr(
                    "Calculated strictly from approved goal weights across your admissions plan.",
                    "Рассчитывается строго по весам утверждённых целей вашего плана поступления.",
                  )}
                </p>
              </div>

              <div className={styles.progressPercentage}>
                {isEffectiveLoading ? "…" : `${goalsData.weightedProgressPercent}%`}
              </div>
            </div>

            <div className={styles.progressTrack}>
              <div
                className={styles.progressFill}
                style={{ width: `${goalsData.weightedProgressPercent}%` }}
              />
            </div>

            <div className={styles.progressCardBottom}>
              <span>
                <CheckCircle2 size={16} />
                {tr(
                  `${completedGoalsCount} of ${goalsData.goals.length} goals approved`,
                  `Утверждено ${completedGoalsCount} из ${goalsData.goals.length} целей`,
                )}
              </span>
              <Link href="/student/profile?tab=goals">
                {tr("Manage your goals", "Открыть цели")} <ArrowUpRight size={16} />
              </Link>
            </div>
          </section>

          {/* Live Statistics */}
          <section className={styles.statsGrid}>
            {stats.map((item) => {
              const Icon = item.icon;
              return (
                <Link href={item.href} className={styles.statCard} key={item.label}>
                  <div className={`${styles.statIcon} ${styles[item.type]}`}>
                    <Icon size={20} />
                  </div>
                  <div className={styles.statInfo}>
                    <span>{item.label}</span>
                    <strong>{isEffectiveLoading ? "…" : item.value}</strong>
                  </div>
                  <ArrowUpRight size={17} className={styles.statArrow} />
                </Link>
              );
            })}
          </section>

          <div className={styles.dashboardGrid}>
            <div className={styles.dashboardColumn}>
              {/* Live Goals */}
              <section className={styles.panel}>
                <div className={styles.panelHeader}>
                  <div>
                    <h2>{tr("Goals & Plan", "Цели и план")}</h2>
                    <p>{tr("Your active admission goals", "Ваши активные цели поступления")}</p>
                  </div>
                  <Link href="/student/profile?tab=goals" style={{ fontSize: 13, color: "var(--wise-accent-text)", fontWeight: 600 }}>
                    {tr("Open all", "Все цели")}
                  </Link>
                </div>

                {goalsData.goals.length === 0 ? (
                  <p style={{ color: "var(--muted)", fontSize: 13.5, margin: 0 }}>
                    {tr("No goals assigned yet.", "Цели пока не назначены.")}
                  </p>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column" }}>
                    {goalsData.goals.slice(0, 5).map((g, idx) => (
                      <div
                        key={g.id}
                        style={{
                          padding: idx === 0 ? "0 0 12px" : "12px 0",
                          borderBottom:
                            idx === Math.min(goalsData.goals.length, 5) - 1
                              ? "0"
                              : "1px solid var(--wise-border-subtle)",
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "baseline" }}>
                          <strong style={{ fontSize: 13.5, fontWeight: 600, color: "var(--navy)" }}>
                            {g.title}
                          </strong>
                          <span style={{ fontSize: 12, fontWeight: 600, color: "var(--muted)", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>
                            {g.status} · {g.progress}%
                          </span>
                        </div>
                        <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 3 }}>
                          {g.stage} · {tr("Weight", "Вес")}: {g.weight}
                          {g.targetDate ? ` · ${g.targetDate}` : ""}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Live Applications */}
              <section className={styles.panel}>
                <div className={styles.panelHeader}>
                  <div>
                    <h2>{tr("University Applications", "Заявки в университеты")}</h2>
                    <p>{tr("Tracked universities and checklist readiness", "Ваши заявки и готовность чек-листов")}</p>
                  </div>
                  <Link href="/student/universities" style={{ fontSize: 13, color: "var(--wise-accent-text)", fontWeight: 600 }}>
                    {tr("Open all", "Открыть все")}
                  </Link>
                </div>

                {applications.length === 0 ? (
                  <p style={{ color: "var(--muted)", fontSize: 13.5, margin: 0 }}>
                    {tr("No university applications tracked yet.", "Заявок в вузы пока нет.")}
                  </p>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column" }}>
                    {applications.slice(0, 5).map((app, idx) => (
                      <div
                        key={app.id}
                        style={{
                          padding: idx === 0 ? "0 0 12px" : "12px 0",
                          borderBottom:
                            idx === Math.min(applications.length, 5) - 1
                              ? "0"
                              : "1px solid var(--wise-border-subtle)",
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: 10,
                        }}
                      >
                        <div>
                          <strong style={{ fontSize: 13.5, fontWeight: 600, color: "var(--navy)" }}>{app.name}</strong>
                          <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2 }}>
                            {[app.country, app.intendedProgram || app.major, app.deadline]
                              .filter(Boolean)
                              .join(" · ")}
                          </div>
                        </div>
                        <span style={{ fontSize: 12, fontWeight: 600, color: "var(--muted)", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>
                          {app.status} ({app.requirementProgress.completionPercent}%)
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Live Assignments */}
              <section className={styles.panel}>
                <div className={styles.panelHeader}>
                  <div>
                    <h2>{tr("My Assignments", "Мои задания")}</h2>
                    <p>{tr("Active tasks, deadlines, and review status", "Актуальные задания, дедлайны и статусы проверки")}</p>
                  </div>
                  <Link href="/student/assignments" style={{ fontSize: 13, color: "var(--wise-accent-text)", fontWeight: 600 }}>
                    {tr("Open all", "Открыть все")}
                  </Link>
                </div>

                {!student?.assignments || student.assignments.length === 0 ? (
                  <p style={{ color: "var(--muted)", fontSize: 13.5, margin: 0 }}>
                    {tr("No assignments assigned yet.", "Заданий пока нет.")}
                  </p>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column" }}>
                    {student.assignments.slice(0, 5).map((a, idx) => (
                      <div
                        key={a.id}
                        style={{
                          padding: idx === 0 ? "0 0 12px" : "12px 0",
                          borderBottom:
                            idx === Math.min(student.assignments.length, 5) - 1
                              ? "0"
                              : "1px solid var(--wise-border-subtle)",
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: 10,
                        }}
                      >
                        <div>
                          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                            <strong style={{ fontSize: 13.5, fontWeight: 600, color: "var(--navy)" }}>{a.title}</strong>
                            <CreatorRoleBadge
                              role={a.creatorRole || a.assignedByRole}
                              name={a.assignedByName || a.creatorName}
                              compact
                            />
                          </div>
                          <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 3 }}>
                            {a.category} · {tr("Due", "Срок")}: {a.deadline || "—"}
                          </div>
                        </div>
                        <span
                          style={{
                            fontSize: 12,
                            fontWeight: 600,
                            whiteSpace: "nowrap",
                            color:
                              a.rawStatus === "REVISION_REQUIRED" ||
                              a.rawStatus === "NOT_ACCEPTED" ||
                              a.isOverdue
                                ? "var(--wise-danger-text)"
                                : "var(--muted)",
                          }}
                        >
                          {a.status}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>

            <div className={styles.dashboardColumn}>
              {/* Primary Curator Card */}
              <section className={styles.panel}>
                <div className={styles.panelHeader}>
                  <div>
                    <h2>{tr("My Curator", "Мой куратор")}</h2>
                  </div>
                  <Link href="/student/meetings?host=curator" style={{ fontSize: 12.5, color: "var(--wise-info-text)", fontWeight: 600 }}>
                    {tr("Meetings", "Встречи")}
                  </Link>
                </div>
                {student?.primaryCurator ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                      <div
                        style={{
                          width: 40,
                          height: 40,
                          borderRadius: 9,
                          background: "var(--surface-alt)",
                          color: "var(--navy)",
                          display: "grid",
                          placeItems: "center",
                          flexShrink: 0,
                        }}
                      >
                        <UserCheck size={18} />
                      </div>
                      <div>
                        <strong style={{ fontSize: 15, color: "var(--navy)" }}>
                          {student.primaryCurator.curatorName}
                        </strong>
                        <div style={{ fontSize: 12.5, color: "var(--muted)" }}>
                          {student.primaryCurator.curatorEmail}
                        </div>
                        {student.primaryCurator.specialization && (
                          <div style={{ fontSize: 11.5, color: "var(--wise-text-secondary)", marginTop: 2 }}>
                            {student.primaryCurator.specialization}
                          </div>
                        )}
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <Link
                        href="/student/meetings?host=curator"
                        style={{ fontSize: 12, fontWeight: 600, color: "var(--wise-info-text)", padding: "5px 10px", borderRadius: 8, background: "var(--wise-info-bg)", textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 5 }}
                      >
                        <CalendarClock size={12} /> {tr("Book Meeting", "Встреча")}
                      </Link>
                      <Link
                        href="/student/requests"
                        style={{ fontSize: 12, fontWeight: 600, color: "var(--navy)", padding: "5px 10px", borderRadius: 8, border: "1px solid var(--border)", textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 5 }}
                      >
                        <MessageSquareText size={12} /> {tr("Send Request", "Запрос")}
                      </Link>
                    </div>
                  </div>
                ) : (
                  <p style={{ color: "var(--muted)", fontSize: 13.5, margin: 0 }}>
                    {tr("Curator not assigned yet.", "Куратор ещё не назначен.")}
                  </p>
                )}
              </section>

              {/* Assigned Mentor Card (Independent from Curator) */}
              <section className={styles.panel}>
                <div className={styles.panelHeader}>
                  <div>
                    <h2>{tr("My Mentor", "Мой ментор")}</h2>
                  </div>
                  <Link href="/student/meetings?host=mentor" style={{ fontSize: 12.5, color: "var(--wise-mentor-text)", fontWeight: 600 }}>
                    {tr("Meetings", "Встречи")}
                  </Link>
                </div>
                {student?.assignedMentor ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                      <div
                        style={{
                          width: 40,
                          height: 40,
                          borderRadius: 9,
                          background: "var(--surface-alt)",
                          color: "var(--navy)",
                          display: "grid",
                          placeItems: "center",
                          flexShrink: 0,
                        }}
                      >
                        <Compass size={18} />
                      </div>
                      <div>
                        <strong style={{ fontSize: 15, color: "var(--navy)" }}>
                          {student.assignedMentor.mentorName}
                        </strong>
                        <div style={{ fontSize: 12.5, color: "var(--muted)" }}>
                          {student.assignedMentor.mentorEmail}
                        </div>
                        {student.assignedMentor.specialization && (
                          <div style={{ fontSize: 11.5, color: "var(--wise-text-secondary)", marginTop: 2 }}>
                            {student.assignedMentor.specialization}
                          </div>
                        )}
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <Link
                        href="/student/meetings?host=mentor"
                        style={{ fontSize: 12, fontWeight: 600, color: "var(--wise-mentor-text)", padding: "5px 10px", borderRadius: 8, background: "var(--wise-mentor-bg)", textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 5 }}
                      >
                        <CalendarClock size={12} /> {tr("Book with Mentor", "Встреча с ментором")}
                      </Link>
                      <Link
                        href="/student/requests"
                        style={{ fontSize: 12, fontWeight: 600, color: "var(--navy)", padding: "5px 10px", borderRadius: 8, border: "1px solid var(--border)", textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 5 }}
                      >
                        <MessageSquareText size={12} /> {tr("Request to Mentor", "Запрос ментору")}
                      </Link>
                    </div>
                  </div>
                ) : (
                  <p style={{ color: "var(--muted)", fontSize: 13.5, margin: 0 }}>
                    {tr(
                      "No Mentor is assigned yet. Once your administrator assigns a Mentor, you can schedule meetings, send requests, and track Mentor assignments here.",
                      "Ментор пока не назначен. После назначения ментора здесь появятся его контакты, встречи, запросы и задания.",
                    )}
                  </p>
                )}
              </section>

              {/* Upcoming Meetings — Curator & Mentor Separated */}
              <section className={styles.panel}>
                <div className={styles.panelHeader}>
                  <div>
                    <h2>{tr("Upcoming Meetings", "Предстоящие встречи")}</h2>
                    <p>{tr("Separate Curator and Mentor sessions", "Встречи с куратором и ментором")}</p>
                  </div>
                  <Link href="/student/meetings" style={{ fontSize: 13, color: "var(--wise-accent-text)", fontWeight: 600 }}>
                    {tr("Calendar", "Календарь")}
                  </Link>
                </div>

                {(() => {
                  const upcoming = meetings
                    .filter(
                      (m) =>
                        (m.rawStatus === "SCHEDULED" || m.rawStatus === "RESCHEDULED") &&
                        m.scheduledStartAt,
                    )
                    .slice(0, 5);
                  if (upcoming.length === 0) {
                    return (
                      <p style={{ color: "var(--muted)", fontSize: 13.5, margin: 0 }}>
                        {tr("No upcoming meetings scheduled.", "Предстоящих встреч пока нет.")}
                      </p>
                    );
                  }
                  return (
                    <div style={{ display: "flex", flexDirection: "column" }}>
                      {upcoming.map((m, idx) => (
                        <div
                          key={m.id}
                          style={{
                            padding: idx === 0 ? "0 0 11px" : "11px 0",
                            borderBottom:
                              idx === upcoming.length - 1
                                ? "0"
                                : "1px solid var(--wise-border-subtle)",
                            display: "flex",
                            flexDirection: "column",
                            gap: 4,
                          }}
                        >
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                            <strong style={{ fontSize: 13.5, fontWeight: 600, color: "var(--navy)" }}>{m.title}</strong>
                            <CreatorRoleBadge role={m.hostRole} name={m.hostName} compact />
                          </div>
                          <div style={{ fontSize: 12, color: "var(--muted)" }}>
                            {formatDateTime(m.scheduledStartAt, user?.timezone)} · {m.durationMinutes} {tr("min", "мин")}
                          </div>
                        </div>
                      ))}
                    </div>
                  );
                })()}
              </section>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
