"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  BookOpen,
  Calendar,
  ClipboardList,
  Compass,
  FileText,
  GraduationCap,
  Mail,
  MapPin,
  MessageSquareText,
  Pencil,
  Phone,
  RefreshCw,
  Target,
  UserCheck,
  UserRound,
} from "lucide-react";

import Sidebar from "./dashboard/components/Sidebar";
import Header from "./dashboard/components/Header";
import dashStyles from "./dashboard/Dashboard.module.css";
import adminStyles from "../admin/Admin.module.css";
import { Modal, StatusBadge } from "../admin/components/AdminUI";
import { useAuth } from "../providers/AuthProvider";
import { useLanguage } from "../../i18n/LanguageContext";
import { studentsApi } from "../../lib/services/studentsApi";
import TargetCountryPicker from "../../components/common/TargetCountryPicker";
import GroupColorBadge from "../../components/common/GroupColorBadge";
import {
  RoadmapStatusBadge,
  ViewRoadmapButton,
} from "../../components/common/RoadmapBadge";
import StudentRoadmapSection from "../../components/common/StudentRoadmapSection";
import StudentSupportTeamCard from "../../components/common/StudentSupportTeamCard";
import AccountTimezoneCard from "../../components/common/AccountTimezoneCard";
import AcademicProfilePanel from "../../components/academic-profile/AcademicProfilePanel";
import StudentGoalsPanel from "../../components/goals/StudentGoalsPanel";
import StudentApplicationsPanel from "../../components/applications/StudentApplicationsPanel";
import StudentAssignmentsPanel from "../../components/assignments/StudentAssignmentsPanel";
import StudentDocumentsPanel from "../../components/documents/StudentDocumentsPanel";
import StudentNotesIssuesPanel from "../../components/students/StudentNotesIssuesPanel";
import StudentDisciplineBar from "../../components/students/StudentDisciplineBar";

const studentSections = [
  { id: "academic", en: "Academic Profile", ru: "Академический профиль", icon: BookOpen },
  { id: "assignments", en: "Homework & Assignments", ru: "Задания", icon: ClipboardList },
  { id: "goals", en: "Goals & Plan", ru: "Цели и план", icon: Target },
  { id: "applications", en: "University Applications", ru: "Заявки в вузы", icon: GraduationCap },
  { id: "documents", en: "Documents", ru: "Документы", icon: FileText },
  { id: "notes", en: "Notes & Feedback", ru: "Заметки и обратная связь", icon: MessageSquareText },
];

export default function StudentSelfProfilePage() {
  const { user, isLoading: authLoading } = useAuth();
  const { tr } = useLanguage();
  const studentId = user?.studentProfileId || null;

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [activeTab, setActiveTab] = useState(() => {
    if (typeof window !== "undefined") {
      const tab = new URLSearchParams(window.location.search).get("tab");
      if (tab && studentSections.some((s) => s.id === tab)) return tab;
    }
    return "academic";
  });
  const [deepLinkIds] = useState(() => {
    if (typeof window !== "undefined") {
      const qs = new URLSearchParams(window.location.search);
      return {
        goalId: qs.get("goalId") || "",
        milestoneId: qs.get("milestoneId") || "",
      };
    }
    return { goalId: "", milestoneId: "" };
  });
  const [student, setStudent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadTick, setReloadTick] = useState(0);

  // Permitted self-profile edit modal (no admin-only fields!)
  const [showEditModal, setShowEditModal] = useState(false);
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState("");
  const [profileNotice, setProfileNotice] = useState("");
  const [editForm, setEditForm] = useState({
    fullName: "",
    phone: "",
    country: "",
    city: "",
    targetCountries: [],
    major: "",
    grade: "",
    graduationYear: "",
  });

  const reload = useCallback(() => {
    setLoading(true);
    setReloadTick((n) => n + 1);
  }, []);

  useEffect(() => {
    if (authLoading || !studentId) return;
    let active = true;

    async function load() {
      try {
        const detail = await studentsApi.getById(studentId);
        if (!active) return;
        setStudent(detail);
        setError("");
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : tr("Could not load your profile.", "Не удалось загрузить ваш профиль."),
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

  function openEdit() {
    if (!student) return;
    setEditError("");
    setEditForm({
      fullName: student.fullName || student.name || "",
      phone: student.phone || "",
      country: student.country || "",
      city: student.city || "",
      targetCountries:
        Array.isArray(student.targetCountries) && student.targetCountries.length > 0
          ? student.targetCountries
          : student.targetCountry
            ? [student.targetCountry]
            : [],
      major: student.major || "",
      grade: student.grade || "",
      graduationYear: student.graduationYear ? String(student.graduationYear) : "",
    });
    setShowEditModal(true);
  }

  async function handleEditSubmit(e) {
    e.preventDefault();
    if (!studentId) return;
    setEditSaving(true);
    setEditError("");
    try {
      await studentsApi.update(studentId, editForm);
      setShowEditModal(false);
      setProfileNotice(
        tr("Personal profile updated.", "Личный профиль обновлён."),
      );
      reload();
    } catch (err) {
      setEditError(
        err instanceof Error
          ? err.message
          : tr("Could not update profile.", "Ошибка обновления профиля."),
      );
    } finally {
      setEditSaving(false);
    }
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
                <h3>{tr("Loading your profile...", "Загрузка профиля...")}</h3>
              </div>
            </div>
          ) : error && !student ? (
            <div className={adminStyles.panel}>
              <div className={adminStyles.emptyState}>
                <h3>{tr("Unable to load profile", "Не удалось загрузить профиль")}</h3>
                <p>{error}</p>
                <button type="button" className={adminStyles.secondaryButton} onClick={reload}>
                  <RefreshCw size={14} />
                  {tr("Try again", "Повторить")}
                </button>
              </div>
            </div>
          ) : !student ? (
            <div className={adminStyles.panel}>
              <div className={adminStyles.emptyState}>
                <UserRound size={28} />
                <h3>{tr("Student profile not linked", "Профиль студента не найден")}</h3>
              </div>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
              {profileNotice && (
                <div
                  role="status"
                  style={{
                    padding: "11px 16px",
                    borderRadius: 12,
                    fontSize: 13.5,
                    fontWeight: 500,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    background: "var(--wise-success-bg)",
                    color: "var(--wise-success-text)",
                    border: "1px solid var(--wise-success-border)",
                  }}
                >
                  <span>{profileNotice}</span>
                  <button
                    type="button"
                    onClick={() => setProfileNotice("")}
                    style={{ background: "none", border: 0, cursor: "pointer", color: "inherit" }}
                  >
                    ✕
                  </button>
                </div>
              )}
              {/* Profile Hero Card */}
              <section className={adminStyles.panel}>
                <div
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    justifyContent: "space-between",
                    gap: 16,
                    flexWrap: "wrap",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
                    <div
                      className={adminStyles.avatarSm}
                      style={{ width: 58, height: 58, fontSize: 20 }}
                    >
                      {student.initials}
                    </div>
                    <div>
                      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                        <h1 style={{ margin: 0, fontSize: 22, color: "var(--wise-navy)" }}>
                          {student.name}
                        </h1>
                        <StatusBadge value={student.status} />
                        <RoadmapStatusBadge roadmapUrl={student.roadmapUrl} />
                        {student.subgroups?.map((sg) => (
                          <GroupColorBadge
                            key={sg.id}
                            name={sg.name}
                            color={sg.color}
                            parentName={sg.parentGroupName}
                          />
                        ))}
                      </div>
                      <div
                        style={{
                          display: "flex",
                          flexWrap: "wrap",
                          gap: 14,
                          marginTop: 6,
                          fontSize: 13,
                          color: "var(--wise-muted)",
                        }}
                      >
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                          <Mail size={14} /> {student.email}
                        </span>
                        {student.phone && (
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                            <Phone size={14} /> {student.phone}
                          </span>
                        )}
                        {(student.city || student.country) && (
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                            <MapPin size={14} />{" "}
                            {[student.city, student.country].filter(Boolean).join(", ")}
                          </span>
                        )}
                        {student.cycle && (
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                            <Calendar size={14} /> {student.cycle}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                    <ViewRoadmapButton
                      roadmapUrl={student.roadmapUrl}
                      className={adminStyles.secondaryButton}
                    />
                    <button
                      type="button"
                      className={adminStyles.secondaryButton}
                      onClick={openEdit}
                    >
                      <Pencil size={14} />
                      {tr("Edit personal info", "Редактировать данные")}
                    </button>
                    <Link href="/student/universities" className={adminStyles.primaryButton}>
                      <GraduationCap size={14} />
                      {tr("University Catalog & Apps", "Вузы и заявки")}
                    </Link>
                  </div>
                </div>

                {/* Quick Summary Strip */}
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                    gap: 12,
                    marginTop: 18,
                    paddingTop: 16,
                    borderTop: "1px solid var(--wise-border)",
                  }}
                >
                  <div>
                    <div style={{ fontSize: 11.5, color: "var(--wise-muted)" }}>
                      {tr("Primary Curator (read-only)", "Основной куратор")}
                    </div>
                    <div
                      style={{
                        fontSize: 14,
                        fontWeight: 600,
                        color: "var(--wise-navy)",
                        marginTop: 3,
                        display: "flex",
                        alignItems: "center",
                        gap: 6,
                      }}
                    >
                      <UserCheck size={14} color="var(--wise-accent-text)" />
                      {student.primaryCurator?.curatorName ||
                        tr("Not assigned yet", "Не назначен")}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: 11.5, color: "var(--wise-muted)" }}>
                      {tr("Assigned Mentor (read-only)", "Назначенный ментор")}
                    </div>
                    <div
                      style={{
                        fontSize: 14,
                        fontWeight: 600,
                        color: "var(--wise-navy)",
                        marginTop: 3,
                        display: "flex",
                        alignItems: "center",
                        gap: 6,
                      }}
                    >
                      <Compass size={14} color="var(--wise-mentor-text)" />
                      {student.assignedMentor?.mentorName ||
                        tr("Not assigned yet", "Не назначен")}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: 11.5, color: "var(--wise-muted)" }}>
                      {tr("Target Major & Country", "Специальность и страна")}
                    </div>
                    <div style={{ fontSize: 14, fontWeight: 600, color: "var(--wise-navy)", marginTop: 3 }}>
                      {[
                        student.major,
                        student.targetCountries?.length > 0
                          ? student.targetCountries.join(", ")
                          : student.targetCountry,
                      ]
                        .filter(Boolean)
                        .join(" · ") || "—"}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: 11.5, color: "var(--wise-muted)" }}>
                      {tr("Grade & Graduation", "Класс и выпуск")}
                    </div>
                    <div style={{ fontSize: 14, fontWeight: 600, color: "var(--wise-navy)", marginTop: 3 }}>
                      {[student.grade, student.graduationYear].filter(Boolean).join(" · ") || "—"}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: 11.5, color: "var(--wise-muted)" }}>
                      {tr("Citizenship (read-only)", "Гражданство (только чтение)")}
                    </div>
                    <div style={{ fontSize: 14, fontWeight: 600, color: "var(--wise-navy)", marginTop: 3 }}>
                      {student.citizenships?.length > 0
                        ? student.citizenships.join(", ")
                        : student.citizenship || "—"}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: 11.5, color: "var(--wise-muted)" }}>
                      {tr("Program Dates (read-only)", "Даты программы (только чтение)")}
                    </div>
                    <div style={{ fontSize: 14, fontWeight: 600, color: "var(--wise-navy)", marginTop: 3 }}>
                      {student.programStartDate || student.programEndDate
                        ? `${student.programStartDate ? String(student.programStartDate).slice(0, 10) : "—"} → ${student.programEndDate ? String(student.programEndDate).slice(0, 10) : "—"}`
                        : "—"}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: 11.5, color: "var(--wise-muted)" }}>
                      {tr("Confirmed Goal Progress", "Подтверждённый прогресс")}
                    </div>
                    <div style={{ fontSize: 14, fontWeight: 700, color: "var(--wise-accent-text)", marginTop: 3 }}>
                      {student.progress}%
                    </div>
                    <div
                      style={{
                        marginTop: 6,
                        width: "min(100%, 210px)",
                        height: 8,
                        borderRadius: 999,
                        background: "var(--wise-neutral-bg, #dce7fa)",
                        overflow: "hidden",
                      }}
                    >
                      <div
                        style={{
                          width: `${Math.max(0, Math.min(100, Number(student.progress || 0)))}%`,
                          height: "100%",
                          borderRadius: 999,
                          background: "var(--wise-accent, #1769ea)",
                          transition: "width 0.4s cubic-bezier(0.22, 1, 0.36, 1)",
                        }}
                      />
                    </div>
                  </div>
                </div>
              </section>

              <StudentSupportTeamCard student={student} viewerRole="STUDENT" />

              <AccountTimezoneCard onSaved={reload} />

              <StudentRoadmapSection
                student={student}
                canEdit={false}
                isStudentView
              />

              <StudentDisciplineBar studentId={student.id} />

              {/* Section Tabs */}
              <div className={adminStyles.filterGroup}>
                {studentSections.map((tab) => {
                  const Icon = tab.icon;
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      className={`${adminStyles.filterPill} ${
                        active ? adminStyles.filterPillActive : ""
                      }`}
                      onClick={() => setActiveTab(tab.id)}
                    >
                      <Icon size={14} />
                      {tr(tab.en, tab.ru)}
                    </button>
                  );
                })}
              </div>

              {activeTab === "academic" && (
                <AcademicProfilePanel
                  studentId={student.id}
                  mode="student"
                  onUpdated={reload}
                />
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
                  initialGoalId={deepLinkIds.goalId}
                  initialMilestoneId={deepLinkIds.milestoneId}
                  onProgressChanged={reload}
                />
              )}

              {activeTab === "applications" && (
                <StudentApplicationsPanel
                  studentId={student.id}
                  mode="student"
                  onUpdated={reload}
                />
              )}

              {activeTab === "documents" && (
                <section className={adminStyles.panel}>
                  <StudentDocumentsPanel
                    studentId={student.id}
                    readOnly={student.isArchived}
                    canVerify={false}
                    onMutated={reload}
                  />
                </section>
              )}

              {activeTab === "notes" && (
                <StudentNotesIssuesPanel
                  studentId={student.id}
                  mode="student"
                  readOnly
                />
              )}
            </div>
          )}
        </div>
      </main>

      {showEditModal && (
        <Modal
          title={tr("Edit Personal Information", "Редактировать личные данные")}
          onClose={() => setShowEditModal(false)}
        >
          <form className={adminStyles.formStack} onSubmit={handleEditSubmit}>
            {editError && <div style={{ color: "var(--wise-danger-text)", fontSize: 13 }}>{editError}</div>}
            <div className={adminStyles.formGrid}>
              <div className={adminStyles.formField}>
                <label>{tr("Full Name", "ФИО")}</label>
                <input
                  value={editForm.fullName}
                  onChange={(e) => setEditForm((p) => ({ ...p, fullName: e.target.value }))}
                />
              </div>
              <div className={adminStyles.formField}>
                <label>{tr("Phone", "Телефон")}</label>
                <input
                  value={editForm.phone}
                  onChange={(e) => setEditForm((p) => ({ ...p, phone: e.target.value }))}
                />
              </div>
              <div className={adminStyles.formField}>
                <label>{tr("Country", "Страна")}</label>
                <input
                  value={editForm.country}
                  onChange={(e) => setEditForm((p) => ({ ...p, country: e.target.value }))}
                />
              </div>
              <div className={adminStyles.formField}>
                <label>{tr("City", "Город")}</label>
                <input
                  value={editForm.city}
                  onChange={(e) => setEditForm((p) => ({ ...p, city: e.target.value }))}
                />
              </div>
              <div className={adminStyles.formField}>
                <label>{tr("Target Countries", "Целевые страны")}</label>
                <TargetCountryPicker
                  values={editForm.targetCountries}
                  onChange={(vals) =>
                    setEditForm((p) => ({ ...p, targetCountries: vals }))
                  }
                />
              </div>
              <div className={adminStyles.formField}>
                <label>{tr("Intended Major", "Специальность")}</label>
                <input
                  value={editForm.major}
                  onChange={(e) => setEditForm((p) => ({ ...p, major: e.target.value }))}
                />
              </div>
              <div className={adminStyles.formField}>
                <label>{tr("Grade", "Класс")}</label>
                <input
                  value={editForm.grade}
                  onChange={(e) => setEditForm((p) => ({ ...p, grade: e.target.value }))}
                />
              </div>
              <div className={adminStyles.formField}>
                <label>{tr("Graduation Year", "Год выпуска")}</label>
                <input
                  type="number"
                  value={editForm.graduationYear}
                  onChange={(e) =>
                    setEditForm((p) => ({ ...p, graduationYear: e.target.value }))
                  }
                />
              </div>
            </div>
            <div className={adminStyles.modalActions}>
              <button
                type="button"
                className={adminStyles.secondaryButton}
                onClick={() => setShowEditModal(false)}
              >
                {tr("Cancel", "Отмена")}
              </button>
              <button
                type="submit"
                className={adminStyles.primaryButton}
                disabled={editSaving}
              >
                {editSaving ? tr("Saving...", "Сохранение...") : tr("Save", "Сохранить")}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
