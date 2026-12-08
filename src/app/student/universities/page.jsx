"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronRight, GraduationCap } from "lucide-react";

import Sidebar from "../dashboard/components/Sidebar";
import Header from "../dashboard/components/Header";
import styles from "./Universities.module.css";
import adminStyles from "../../admin/Admin.module.css";
import { useAuth } from "../../providers/AuthProvider";
import { useLanguage } from "../../../i18n/LanguageContext";
import StudentApplicationsPanel from "../../../components/phase3/StudentApplicationsPanel";

export default function StudentUniversitiesPage() {
  const { user, isLoading: authLoading } = useAuth();
  const { tr } = useLanguage();
  const studentId = user?.studentProfileId || null;

  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <div className={styles.dashboardLayout}>
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      <main className={styles.mainArea}>
        <Header onMenuClick={() => setSidebarOpen(true)} />

        <div className={styles.page}>
          <div className={styles.breadcrumb}>
            <Link href="/student/dashboard">{tr("Dashboard", "Главная")}</Link>
            <ChevronRight size={14} />
            <span>{tr("My Universities", "Мои университеты")}</span>
          </div>

          <section className={adminStyles.pageHeader} style={{ marginBottom: 18 }}>
            <div>
              <div className={adminStyles.eyebrow}>
                <span className={adminStyles.eyebrowDot} />
                {tr("MY UNIVERSITY APPLICATIONS", "МОИ УНИВЕРСИТЕТЫ И ЗАЯВКИ")}
              </div>
              <h1 style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <GraduationCap size={26} color="#1769ea" />
                {tr("My Universities", "Мои университеты")}
              </h1>
              <p>
                {tr(
                  "Track your university applications, deadlines, and required admission documents.",
                  "Отслеживайте ваши заявки в университеты, дедлайны и статусы подачи документов.",
                )}
              </p>
            </div>

            <div className={adminStyles.headerActions}>
              <Link href="/student/help" className={adminStyles.secondaryButton}>
                {tr("Request University via Curator", "Запросить вуз через куратора")}
              </Link>
            </div>
          </section>

          {authLoading ? (
            <div className={adminStyles.panel}>
              <div className={adminStyles.emptyState}>
                <h3>{tr("Loading...", "Загрузка...")}</h3>
              </div>
            </div>
          ) : studentId ? (
            <StudentApplicationsPanel studentId={studentId} mode="student" />
          ) : (
            <div className={adminStyles.panel}>
              <div className={adminStyles.emptyState}>
                <h3>{tr("Student profile not linked.", "Профиль студента не найден.")}</h3>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
