"use client";

import { useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  ChevronRight,
  GraduationCap,
  Plus,
} from "lucide-react";

import Sidebar from "../dashboard/components/Sidebar";
import Header from "../dashboard/components/Header";
import styles from "./Universities.module.css";
import adminStyles from "../../admin/Admin.module.css";
import { Modal } from "../../admin/components/AdminUI";
import WiseSelect from "../../../components/common/WiseSelect";
import { useAuth } from "../../providers/AuthProvider";
import { useLanguage } from "../../../i18n/LanguageContext";
import { universitiesApi } from "../../../lib/services/universitiesApi";
import { applicationsApi } from "../../../lib/services/applicationsApi";
import StudentApplicationsPanel from "../../../components/phase3/StudentApplicationsPanel";

export default function StudentUniversitiesPage() {
  const { user, isLoading: authLoading } = useAuth();
  const { tr } = useLanguage();
  const studentId = user?.studentProfileId || null;

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const [appsRefreshKey, setAppsRefreshKey] = useState(0);

  // Add My University modal
  const [showCustomModal, setShowCustomModal] = useState(false);
  const [customForm, setCustomForm] = useState({
    name: "",
    country: "",
    city: "",
    websiteUrl: "",
    intendedMajor: "",
    applicationType: "REGULAR_DECISION",
    deadlineAt: "",
  });
  const [customBusy, setCustomBusy] = useState(false);
  const [customError, setCustomError] = useState("");

  async function handleCreateCustomUniversity(e) {
    e.preventDefault();
    if (!customForm.name.trim() || !customForm.country.trim()) {
      setCustomError(
        tr("University name and country are required.", "Укажите название университета и страну."),
      );
      return;
    }
    setCustomBusy(true);
    setCustomError("");
    try {
      const uni = await universitiesApi.createCustom({
        name: customForm.name,
        country: customForm.country,
        city: customForm.city,
        websiteUrl: customForm.websiteUrl,
      });
      if (studentId && uni?.id) {
        await applicationsApi.createForStudent(studentId, {
          universityId: uni.id,
          applicationType: customForm.applicationType,
          status: "SHORTLISTED",
          intendedMajor: customForm.intendedMajor,
          deadlineAt: customForm.deadlineAt || undefined,
        });
      }
      setShowCustomModal(false);
      setCustomForm({
        name: "",
        country: "",
        city: "",
        websiteUrl: "",
        intendedMajor: "",
        applicationType: "REGULAR_DECISION",
        deadlineAt: "",
      });
      setAppsRefreshKey((k) => k + 1);
      setNotice(
        tr(
          `"${uni.name}" has been added to your university list!`,
          `«${uni.name}» добавлен в ваш список университетов!`,
        ),
      );
    } catch (err) {
      setCustomError(
        err instanceof Error
          ? err.message
          : tr("Could not add university.", "Не удалось добавить университет."),
      );
    } finally {
      setCustomBusy(false);
    }
  }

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
                  "Add the universities you are applying to, track application deadlines, and submit required documents.",
                  "Добавляйте свои целевые университеты, отслеживайте дедлайны и статусы подачи документов.",
                )}
              </p>
            </div>

            <div className={adminStyles.headerActions}>
              <button
                type="button"
                className={adminStyles.primaryButton}
                onClick={() => {
                  setCustomError("");
                  setShowCustomModal(true);
                }}
              >
                <Plus size={15} />
                {tr("Add My University", "Добавить университет")}
              </button>
            </div>
          </section>

          {notice && (
            <div
              style={{
                marginBottom: 16,
                padding: "12px 16px",
                borderRadius: 12,
                background: "#f0fdf4",
                border: "1px solid #bbf7d0",
                color: "#15803d",
                display: "flex",
                alignItems: "center",
                gap: 8,
                fontSize: 13.5,
                fontWeight: 600,
              }}
            >
              <CheckCircle2 size={16} />
              <span>{notice}</span>
            </div>
          )}

          {authLoading ? (
            <div className={adminStyles.panel}>
              <div className={adminStyles.emptyState}>
                <h3>{tr("Loading...", "Загрузка...")}</h3>
              </div>
            </div>
          ) : studentId ? (
            <StudentApplicationsPanel
              key={appsRefreshKey}
              studentId={studentId}
              mode="student"
            />
          ) : (
            <div className={adminStyles.panel}>
              <div className={adminStyles.emptyState}>
                <h3>{tr("Student profile not linked.", "Профиль студента не найден.")}</h3>
              </div>
            </div>
          )}
        </div>
      </main>

      {showCustomModal && (
        <Modal
          title={tr("Add My University", "Добавить свой университет")}
          subtitle={tr(
            "Enter the details of the university you plan to apply to.",
            "Укажите данные университета, в который вы планируете поступать.",
          )}
          onClose={() => setShowCustomModal(false)}
          maxWidth={540}
        >
          <form onSubmit={handleCreateCustomUniversity} className={adminStyles.formStack}>
            {customError && (
              <div
                style={{
                  padding: "10px 12px",
                  borderRadius: 10,
                  background: "#fef2f2",
                  border: "1px solid #fecaca",
                  color: "#b91c1c",
                  fontSize: 13,
                }}
              >
                {customError}
              </div>
            )}

            <div className={adminStyles.formGroup}>
              <label>{tr("University Name *", "Название университета *")}</label>
              <input
                type="text"
                required
                value={customForm.name}
                onChange={(e) => setCustomForm((f) => ({ ...f, name: e.target.value }))}
                placeholder={tr("e.g. Columbia University", "Напр., Columbia University")}
              />
            </div>

            <div className={adminStyles.formGrid}>
              <div className={adminStyles.formGroup}>
                <label>{tr("Country *", "Страна *")}</label>
                <input
                  type="text"
                  required
                  value={customForm.country}
                  onChange={(e) => setCustomForm((f) => ({ ...f, country: e.target.value }))}
                  placeholder={tr("e.g. USA", "Напр., США")}
                />
              </div>
              <div className={adminStyles.formGroup}>
                <label>{tr("City", "Город")}</label>
                <input
                  type="text"
                  value={customForm.city}
                  onChange={(e) => setCustomForm((f) => ({ ...f, city: e.target.value }))}
                  placeholder={tr("e.g. New York", "Напр., Нью-Йорк")}
                />
              </div>
            </div>

            <div className={adminStyles.formGrid}>
              <div className={adminStyles.formGroup}>
                <label>{tr("Intended Major", "Специальность")}</label>
                <input
                  type="text"
                  value={customForm.intendedMajor}
                  onChange={(e) =>
                    setCustomForm((f) => ({ ...f, intendedMajor: e.target.value }))
                  }
                  placeholder={tr("e.g. Computer Science", "Напр., Computer Science")}
                />
              </div>
              <div className={adminStyles.formGroup}>
                <label>{tr("Application Type", "Тип подачи")}</label>
                <WiseSelect
                  value={customForm.applicationType}
                  onChange={(val) =>
                    setCustomForm((f) => ({ ...f, applicationType: val }))
                  }
                  options={[
                    { value: "REGULAR_DECISION", label: "Regular Decision" },
                    { value: "EARLY_ACTION", label: "Early Action" },
                    { value: "EARLY_DECISION", label: "Early Decision" },
                    { value: "UCAS", label: "UCAS" },
                    { value: "ROLLING", label: "Rolling" },
                  ]}
                />
              </div>
            </div>

            <div className={adminStyles.formGrid}>
              <div className={adminStyles.formGroup}>
                <label>{tr("Application Deadline", "Дедлайн подачи")}</label>
                <input
                  type="date"
                  value={customForm.deadlineAt}
                  onChange={(e) =>
                    setCustomForm((f) => ({ ...f, deadlineAt: e.target.value }))
                  }
                />
              </div>
              <div className={adminStyles.formGroup}>
                <label>{tr("Official Website (optional)", "Сайт вуза (необязательно)")}</label>
                <input
                  type="url"
                  value={customForm.websiteUrl}
                  onChange={(e) =>
                    setCustomForm((f) => ({ ...f, websiteUrl: e.target.value }))
                  }
                  placeholder="https://..."
                />
              </div>
            </div>

            <div className={adminStyles.modalActions}>
              <button
                type="button"
                className={adminStyles.secondaryButton}
                onClick={() => setShowCustomModal(false)}
                disabled={customBusy}
              >
                {tr("Cancel", "Отмена")}
              </button>
              <button
                type="submit"
                className={adminStyles.primaryButton}
                disabled={customBusy}
              >
                <Plus size={14} />
                {customBusy
                  ? tr("Adding...", "Добавляем...")
                  : tr("Add University", "Добавить университет")}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
