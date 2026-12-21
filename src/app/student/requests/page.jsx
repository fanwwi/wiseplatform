"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronRight, Send } from "lucide-react";

import Sidebar from "../dashboard/components/Sidebar";
import Header from "../dashboard/components/Header";
import styles from "../universities/Universities.module.css";
import adminStyles from "../../admin/Admin.module.css";
import { useAuth } from "../../providers/AuthProvider";
import { useLanguage } from "../../../i18n/LanguageContext";
import StudentRequestsPanel from "../../../components/requests/StudentRequestsPanel";

export default function StudentRequestsPage() {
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
            <span>{tr("Requests", "Запросы")}</span>
          </div>

          <section className={adminStyles.pageHeader} style={{ marginBottom: 18 }}>
            <div>
              <div className={adminStyles.eyebrow}>
                <span className={adminStyles.eyebrowDot} />
                {tr("REVIEW REQUESTS", "ЗАПРОСЫ НА ПРОВЕРКУ")}
              </div>
              <h1 style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <Send size={24} />
                {tr("Requests", "Запросы")}
              </h1>
              <p>
                {tr(
                  "Share essays, documents, or questions with your Curator or Mentor, set a target deadline, and track feedback and approval.",
                  "Отправляйте эссе, документы или вопросы куратору или ментору, задавайте дедлайн и отслеживайте обратную связь и утверждение.",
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
            <StudentRequestsPanel studentId={studentId} mode="student" />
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
