"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  BookOpen,
  Calendar,
  ClipboardList,
  GraduationCap,
  History,
  RefreshCw,
  Target,
  UserRound,
} from "lucide-react";

import Sidebar from "../dashboard/components/Sidebar";
import Header from "../dashboard/components/Header";
import dashStyles from "../dashboard/Dashboard.module.css";
import adminStyles from "../../admin/Admin.module.css";
import { useAuth } from "../../providers/AuthProvider";
import { useLanguage } from "../../../i18n/LanguageContext";
import { studentsApi } from "../../../lib/services/studentsApi";
import { reportsApi } from "../../../lib/services/reportsApi";
import AcademicProfilePanel from "../../../components/academic-profile/AcademicProfilePanel";
import StudentGoalsPanel from "../../../components/goals/StudentGoalsPanel";
import StudentApplicationsPanel from "../../../components/applications/StudentApplicationsPanel";
import StudentAssignmentsPanel from "../../../components/assignments/StudentAssignmentsPanel";
import StudentSupportTeamCard from "../../../components/common/StudentSupportTeamCard";
import { RoadmapStatusBadge } from "../../../components/common/RoadmapBadge";
import AccountTimezoneCard from "../../../components/common/AccountTimezoneCard";
import GoogleCalendarSettings from "../../../components/integrations/GoogleCalendarSettings/GoogleCalendarSettings";

const tabs = [
  { id: "overview", en: "Academic & Profile", ru: "Академический профиль", icon: BookOpen },
  { id: "assignments", en: "Assignments", ru: "Задания", icon: ClipboardList },
  { id: "goals", en: "Goals & Plan", ru: "Цели и план", icon: Target },
  { id: "universities", en: "Applications", ru: "Заявки в вузы", icon: GraduationCap },
  { id: "integrations", en: "Integrations", ru: "Интеграции", icon: Calendar },
  { id: "history", en: "Activity History", ru: "История активности", icon: History },
];

export default function StudentProfilePage() {
  return (
    <Suspense fallback={null}>
      <StudentProfileContent />
    </Suspense>
  );
}

function StudentProfileContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab");
  const calendarCallbackParam =
    searchParams.get("calendar") || searchParams.get("calendar_error");
  const goalIdParam = searchParams.get("goalId") || "";
  const milestoneIdParam = searchParams.get("milestoneId") || "";
  const { user, isLoading: authLoading } = useAuth();
  const { tr } = useLanguage();
  const studentId = user?.studentProfileId || null;

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [activeTab, setActiveTab] = useState(
    tabs.some((t) => t.id === tabParam)
      ? tabParam
      : calendarCallbackParam
        ? "integrations"
        : "overview",
  );
  const [student, setStudent] = useState(null);
  const [activities, setActivities] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadTick, setReloadTick] = useState(0);

  const reload = useCallback(() => {
    setLoading(true);
    setReloadTick((n) => n + 1);
  }, []);

  useEffect(() => {
    if (authLoading || !studentId) return;
    let active = true;

    async function load() {
      try {
        const [detail, logs] = await Promise.all([
          studentsApi.getById(studentId),
          reportsApi.listActivityLogs({ limit: 25 }),
        ]);
        if (!active) return;
        setStudent(detail);
        setActivities(logs);
        setError("");
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : tr("Could not load profile.", "Не удалось загрузить профиль."),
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

  function changeTab(tab) {
    setActiveTab(tab);
    const url = tab === "overview" ? "/student/profile" : `/student/profile?tab=${tab}`;
    router.replace(url, { scroll: false });
  }

  return (
    <div className={dashStyles.dashboardLayout}>
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <main className={dashStyles.dashboardMain}>
        <Header onMenuClick={() => setSidebarOpen(true)} />

        <div className={dashStyles.dashboardContent}>
          {(authLoading || (Boolean(studentId) && loading)) && !student ? (
            <div className={adminStyles.panel}>
              <div className={adminStyles.emptyState}>
                <UserRound size={28} />
                <h3>{tr("Loading your workspace...", "Загрузка...")}</h3>
              </div>
            </div>
          ) : error && !student ? (
            <div className={adminStyles.panel}>
              <div className={adminStyles.emptyState}>
                <h3>{tr("Unable to load profile", "Ошибка загрузки профиля")}</h3>
                <p>{error}</p>
                <button type="button" className={adminStyles.secondaryButton} onClick={reload}>
                  <RefreshCw size={14} />
                  {tr("Retry", "Повторить")}
                </button>
              </div>
            </div>
          ) : !student ? null : (
            <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
              <section className={adminStyles.pageHeader}>
                <div>
                  <div className={adminStyles.eyebrow}>
                    <span className={adminStyles.eyebrowDot} />
                    {tr("STUDENT ADMISSIONS PLAN", "ПЛАН ПОСТУПЛЕНИЯ СТУДЕНТА")}
                  </div>
                  <h1>{student.name}</h1>
                  <div style={{ marginTop: 6, marginBottom: 4 }}>
                    <RoadmapStatusBadge roadmapUrl={student.roadmapUrl} showAction />
                  </div>
                  <p>
                    {tr(
                      `${student.email} · Confirmed goal progress: ${student.progress}%`,
                      `${student.email} · Подтверждённый прогресс по целям: ${student.progress}%`,
                    )}
                  </p>
                </div>
                <Link href="/student" className={adminStyles.secondaryButton}>
                  <UserRound size={14} />
                  {tr("Full Personal Profile", "Полный профиль")}
                </Link>
              </section>

              <div className={adminStyles.filterGroup}>
                {tabs.map((tab) => {
                  const Icon = tab.icon;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      className={`${adminStyles.filterPill} ${
                        activeTab === tab.id ? adminStyles.filterPillActive : ""
                      }`}
                      onClick={() => changeTab(tab.id)}
                    >
                      <Icon size={14} />
                      {tr(tab.en, tab.ru)}
                    </button>
                  );
                })}
              </div>

              {activeTab === "overview" && (
                <>
                  <StudentSupportTeamCard student={student} viewerRole="STUDENT" />
                  <AccountTimezoneCard onSaved={reload} />
                  <AcademicProfilePanel
                    studentId={student.id}
                    mode="student"
                    onUpdated={reload}
                  />
                </>
              )}

              {activeTab === "assignments" && (
                <StudentAssignmentsPanel
                  studentId={student.id}
                  mode="student"
                  curatorName={student.primaryCurator?.curatorName || ""}
                  mentorName={student.assignedMentor?.mentorName || ""}
                  onUpdated={reload}
                />
              )}

              {activeTab === "goals" && (
                <StudentGoalsPanel
                  studentId={student.id}
                  mode="student"
                  initialGoalId={goalIdParam}
                  initialMilestoneId={milestoneIdParam}
                  onProgressChanged={reload}
                />
              )}

              {activeTab === "universities" && (
                <StudentApplicationsPanel
                  studentId={student.id}
                  mode="student"
                  onUpdated={reload}
                />
              )}

              {activeTab === "integrations" && (
                <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
                  <AccountTimezoneCard onSaved={reload} />
                  <GoogleCalendarSettings returnPath="/student/profile" />
                </div>
              )}

              {activeTab === "history" && (
                <section className={adminStyles.panel}>
                  <div className={adminStyles.panelHeader}>
                    <div>
                      <h2>{tr("Activity History", "История активности")}</h2>
                      <p>{tr("Recent account and admissions updates.", "Последние события вашего профиля.")}</p>
                    </div>
                  </div>
                  {activities.length === 0 ? (
                    <div className={adminStyles.emptyState}>
                      <History size={24} />
                      <p>{tr("No activity recorded yet.", "Событий пока нет.")}</p>
                    </div>
                  ) : (
                    <div className={adminStyles.listStack}>
                      {activities.map((a) => (
                        <div key={a.id} className={adminStyles.listItem}>
                          <div>
                            <strong>{a.description}</strong>
                            <div style={{ fontSize: 12, color: "var(--wise-muted)", marginTop: 3 }}>
                              {a.category} · {a.createdAt ? new Date(a.createdAt).toLocaleString() : ""}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
