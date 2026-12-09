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
                <GraduationCap size={26} color="var(--wise-accent-text)" />
                {tr("My Universities", "Мои университеты")}
              </h1>
              <p>
                {tr(
                  "Add universities to your college list, submit the list for curator approval, and track deadlines.",
                  "Добавляйте университеты в свой список, отправляйте его куратору на согласование и отслеживайте дедлайны.",
                )}
              </p>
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
