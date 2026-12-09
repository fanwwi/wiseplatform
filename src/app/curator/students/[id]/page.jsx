"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  UserRound,
  ClipboardList,
  Target,
  GraduationCap,
  CalendarClock,
  FileText,
  StickyNote,
  History,
  Pencil,
  Mail,
  Phone,
  MapPin,
  Plus,
  MessageSquareWarning,
  ShieldAlert,
  Lock,
  BookOpen,
  RefreshCw,
  Send,
  X,
} from "lucide-react";

import styles from "../../../admin/Admin.module.css";
import {
  CURATOR_ASSIGNMENT_ROLES,
  getCuratorAssignmentRole,
} from "../../../admin/context/permissions";
import { Modal, StatusBadge } from "../../../admin/components/AdminUI";
import { useAuth } from "../../../providers/AuthProvider";
import { useLanguage } from "../../../../i18n/LanguageContext";
import { studentsApi } from "../../../../lib/services/studentsApi";
import AcademicProfilePanel from "../../../../components/phase3/AcademicProfilePanel";
import StudentGoalsPanel from "../../../../components/phase3/StudentGoalsPanel";
import StudentApplicationsPanel from "../../../../components/phase3/StudentApplicationsPanel";
import StudentAssignmentsPanel from "../../../../components/phase4/StudentAssignmentsPanel";
import StudentDeadlinesPanel from "../../../../components/phase5/StudentDeadlinesPanel";
import StudentDocumentsPanel from "../../../../components/phase5/StudentDocumentsPanel";
import StudentNotesIssuesPanel from "../../../../components/phase5/StudentNotesIssuesPanel";
import StudentRequestsPanel from "../../../../components/phase5/StudentRequestsPanel";
import StudentDisciplineBar from "../../../../components/phase5/StudentDisciplineBar";

const profileTabs = [
  { id: "overview", en: "Overview", ru: "Обзор", icon: UserRound },
  { id: "academic", en: "Academic Profile", ru: "Академический профиль", icon: BookOpen },
  { id: "goals", en: "Goals & Plan", ru: "Цели и план", icon: Target },
  { id: "assignments", en: "Assignments", ru: "Задания", icon: ClipboardList },
  { id: "deadlines", en: "Deadlines", ru: "Дедлайны", icon: CalendarClock },
  { id: "documents", en: "Documents", ru: "Документы", icon: FileText },
  { id: "universities", en: "Universities", ru: "Университеты", icon: GraduationCap },
  { id: "requests", en: "Requests", ru: "Запросы", icon: Send },
  { id: "issues", en: "Notes", ru: "Заметки", icon: StickyNote },
  { id: "history", en: "Curator History", ru: "История кураторов", icon: History },
];

export default function CuratorStudentProfilePage() {
  const params = useParams();
  const studentId = params?.id;
  const { user } = useAuth();
  const { tr, translateStatus } = useLanguage();

  const [student, setStudent] = useState(null);
  const [curatorHistory, setCuratorHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [errorStatus, setErrorStatus] = useState(0);
  const [feedback, setFeedback] = useState(null);
  const [activeTab, setActiveTab] = useState("overview");
  const [reloadTick, setReloadTick] = useState(0);

  // Permitted Primary Curator edit modal
  const [showEditModal, setShowEditModal] = useState(false);
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState("");
  const [editForm, setEditForm] = useState({
    phone: "",
    city: "",
    country: "",
    targetCountry: "",
    major: "",
    grade: "",
    graduationYear: "",
    gpa: "",
    gradingScale: "",
    satScore: "",
    ieltsScore: "",
    toeflScore: "",
    attentionReason: "",
  });

  // Note creation (Primary Curator ONLY)
  const [noteInput, setNoteInput] = useState("");
  const [noteBusy, setNoteBusy] = useState(false);

  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(null), 6000);
    return () => clearTimeout(timer);
  }, [feedback]);

  const loadProfile = useCallback(() => {
    setLoading(true);
    setReloadTick((t) => t + 1);
  }, []);

  useEffect(() => {
    if (!studentId) return;
    let active = true;
    async function fetchProfile() {
      try {
        const [detail, history] = await Promise.all([
          studentsApi.getById(studentId),
          studentsApi.getCuratorHistory(studentId),
        ]);
        if (!active) return;
        setStudent(detail);
        setCuratorHistory(history || []);
        setError("");
        setErrorStatus(0);
      } catch (err) {
        if (!active) return;
        setErrorStatus(err?.status || 0);
        setError(
          err instanceof Error
            ? err.message
            : tr("Unable to load student profile.", "Не удалось загрузить профиль студента."),
        );
        setStudent(null);
      } finally {
        if (active) setLoading(false);
      }
    }
    void fetchProfile();
    return () => {
      active = false;
    };
  }, [studentId, reloadTick, tr]);

  const assignmentRole = getCuratorAssignmentRole(user, student);
  const isPrimaryCurator = assignmentRole === CURATOR_ASSIGNMENT_ROLES.PRIMARY;
  const isSecondaryCurator = assignmentRole === CURATOR_ASSIGNMENT_ROLES.SECONDARY;

  function openEditModal() {
    if (!student || !isPrimaryCurator) return;
    setEditError("");
    setEditForm({
      phone: student.phone || "",
      city: student.city || "",
      country: student.country || "",
      targetCountry: student.targetCountry || "",
      major: student.major || "",
      grade: student.grade || "",
      graduationYear: student.graduationYear ? String(student.graduationYear) : "",
      gpa: student.gpa || "",
      gradingScale: student.gradingScale || "",
      satScore: student.satScore || "",
      ieltsScore: student.ieltsScore || "",
      toeflScore: student.toeflScore || "",
      attentionReason: student.attentionReason || "",
    });
    setShowEditModal(true);
  }

  async function handleEditSubmit(e) {
    e.preventDefault();
    if (!student || !isPrimaryCurator) return;
    setEditSaving(true);
    setEditError("");
    try {
      await studentsApi.update(student.id, editForm);
      setShowEditModal(false);
      setFeedback({
        type: "success",
        text: tr("Student academic & contact fields updated.", "Данные студента обновлены."),
      });
      await loadProfile();
    } catch (err) {
      setEditError(
        err instanceof Error
          ? err.message
          : tr("Could not update student.", "Не удалось обновить данные студента."),
      );
    } finally {
      setEditSaving(false);
    }
  }

  async function handleNoteSubmit(e) {
    e.preventDefault();
    if (!student || !isPrimaryCurator || !noteInput.trim()) return;
    setNoteBusy(true);
    try {
      await studentsApi.createNote(student.id, {
        body: noteInput,
        adminOnly: false,
      });
      setNoteInput("");
      setFeedback({
        type: "success",
        text: tr("Note saved.", "Заметка сохранена."),
      });
      await loadProfile();
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : tr("Could not save note.", "Не удалось сохранить заметку."),
      });
    } finally {
      setNoteBusy(false);
    }
  }

  if (loading && !student) {
    return (
      <div className={styles.panel}>
        <div className={styles.emptyState}>
          <UserRound size={32} />
          <h3>{tr("Loading student profile...", "Загрузка профиля студента...")}</h3>
        </div>
      </div>
    );
  }

  if (error || !student) {
    return (
      <div className={styles.panel}>
        <div className={styles.emptyState}>
          <ShieldAlert size={32} />
          <h3>
            {errorStatus === 403
              ? tr("Access Restricted", "Доступ ограничен")
              : tr("Student Profile Unavailable", "Профиль студента недоступен")}
          </h3>
          <p>{error}</p>
          <Link href="/curator/students" className={styles.primaryButton}>
            <ArrowLeft size={16} />
            {tr("Back to My Students", "Назад к моим студентам")}
          </Link>
        </div>
      </div>
    );
  }

  const activeIssues = (student.issues || []).filter(
    (iss) => iss.status === "Open" || iss.status === "In Progress",
  );

  return (
    <div>
      <div style={{ marginBottom: 14, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <Link href="/curator/students" className={styles.viewAll}>
          <ArrowLeft size={15} />
          {tr("Back to My Students", "Назад к моим студентам")}
        </Link>
        <button type="button" className={styles.smallButton} onClick={loadProfile}>
          <RefreshCw size={13} />
          {tr("Refresh", "Обновить")}
        </button>
      </div>

      {isSecondaryCurator && (
        <div
          role="note"
          style={{
            marginBottom: 16,
            padding: "12px 16px",
            borderRadius: 12,
            background: "#f5f3ff",
            border: "1px solid #ddd6fe",
            color: "#5b21b6",
            fontSize: 13.5,
            display: "flex",
            alignItems: "center",
            gap: 10,
          }}
        >
          <Lock size={16} />
          <span>
            {tr(
              "Read-Only Advisory Access (Secondary Curator): You can view this student's profile and progress, but edit and review actions are restricted to the Primary Curator and Admin.",
              "Режим только для чтения (дополнительный куратор): вы можете просматривать профиль и прогресс студента, но редактирование и проверки доступны только основному куратору и Администратору.",
            )}
          </span>
        </div>
      )}

      {feedback && (
        <div
          role="status"
          style={{
            marginBottom: 16,
            padding: "12px 16px",
            borderRadius: 12,
            fontSize: 13.5,
            fontWeight: 500,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            background: feedback.type === "error" ? "#fef2f2" : "#ecfdf5",
            color: feedback.type === "error" ? "#991b1b" : "#065f46",
            border:
              feedback.type === "error"
                ? "1px solid #fecaca"
                : "1px solid #a7f3d0",
          }}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            style={{ background: "none", border: 0, cursor: "pointer", color: "inherit" }}
          >
            <X size={15} />
          </button>
        </div>
      )}

      {/* Header Card */}
      <section className={styles.panel} style={{ marginBottom: 18 }}>
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 18, flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 16, minWidth: 240, flex: "1 1 300px" }}>
            <div className={styles.avatarSm} style={{ width: 54, height: 54, fontSize: 18, borderRadius: 14, flexShrink: 0 }}>
              {student.initials}
            </div>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <h1 style={{ margin: 0, fontSize: 22, color: "var(--navy)", fontWeight: 750 }}>
                  {student.name}
                </h1>
                <StatusBadge value={student.status} />
                {student.cycle && (
                  <span className={`${styles.badge} ${styles.badgeBlue}`}>
                    {student.cycle}
                  </span>
                )}
              </div>
              <p style={{ margin: "5px 0 0", color: "var(--muted)", fontSize: 13 }}>
                {student.major || tr("Undecided major", "Специальность не указана")} ·{" "}
                {tr("Target", "Цель")}: {student.targetCountry || "—"}
              </p>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            {isPrimaryCurator && !student.isArchived && (
              <button
                type="button"
                className={styles.primaryButton}
                onClick={openEditModal}
              >
                <Pencil size={15} />
                {tr("Edit student details", "Редактировать данные")}
              </button>
            )}
          </div>
        </div>

        <div className="wiseProgressSlider" style={{ marginTop: 16 }}>
          <div className="wiseProgressSliderHeader">
            <span>{tr("Weighted Goals Progress", "Взвешенный прогресс целей")}</span>
            <span className="wiseProgressSliderValue">{student.progress}%</span>
          </div>
          <div className="wiseProgressTrack">
            <div
              className="wiseProgressFill"
              style={{ width: `${Math.max(0, Math.min(100, Number(student.progress || 0)))}%` }}
            >
              <span className="wiseProgressThumb" />
            </div>
          </div>
        </div>
      </section>

      {/* Tabs */}
      <div className={styles.tabsBar} role="tablist" aria-label={tr("Student sections", "Разделы профиля студента")}>
        {profileTabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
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
              {tab.id === "issues" && activeIssues.length > 0 && (
                <span className={styles.filterCount}>{activeIssues.length}</span>
              )}
            </button>
          );
        })}
      </div>

      {/* OVERVIEW */}
      {activeTab === "overview" && (
        <>
        <StudentDisciplineBar studentId={student.id} />
        <div className={styles.twoColGrid}>
          <section className={styles.panel}>
            <div className={styles.panelHeader}>
              <div>
                <h2>{tr("Student Information", "Информация о студенте")}</h2>
                <p>
                  {isPrimaryCurator
                    ? tr("Account status, cycle, and group membership are managed by Admin", "Статус, цикл и группа управляются Администратором")
                    : tr("Read-only view for Secondary Curator", "Режим только для чтения (дополнительный куратор)")}
                </p>
              </div>
            </div>
            <div className={styles.listStack}>
              <div className={styles.listRow}>
                <span style={{ color: "#7d8ba0", fontSize: 13 }}>
                  <Mail size={14} style={{ verticalAlign: "-2px", marginRight: 6 }} />
                  {tr("Email", "Email")}
                </span>
                <strong style={{ fontSize: 13 }}>{student.email}</strong>
              </div>
              <div className={styles.listRow}>
                <span style={{ color: "#7d8ba0", fontSize: 13 }}>
                  <Phone size={14} style={{ verticalAlign: "-2px", marginRight: 6 }} />
                  {tr("Phone", "Телефон")}
                </span>
                <strong style={{ fontSize: 13 }}>{student.phone || "—"}</strong>
              </div>
              <div className={styles.listRow}>
                <span style={{ color: "#7d8ba0", fontSize: 13 }}>
                  <MapPin size={14} style={{ verticalAlign: "-2px", marginRight: 6 }} />
                  {tr("Residence", "Место проживания")}
                </span>
                <strong style={{ fontSize: 13 }}>
                  {[student.city, student.country].filter(Boolean).join(", ") || "—"}
                </strong>
              </div>
              <div className={styles.listRow}>
                <span style={{ color: "#7d8ba0", fontSize: 13 }}>{tr("Target Countries", "Целевые страны")}</span>
                <strong style={{ fontSize: 13 }}>
                  {student.targetCountries?.length > 0
                    ? student.targetCountries.join(", ")
                    : student.targetCountry || "—"}
                </strong>
              </div>
              <div className={styles.listRow}>
                <span style={{ color: "#7d8ba0", fontSize: 13 }}>{tr("Cohort Group", "Группа")}</span>
                <strong style={{ fontSize: 13 }}>{student.group || "—"}</strong>
              </div>
            </div>
          </section>

          <section className={styles.panel}>
            <div className={styles.panelHeader}>
              <div>
                <h2>{tr("Academic Snapshot", "Академическая сводка")}</h2>
                <p>{tr("Grades, test scores, and admission readiness", "Оценки, баллы тестов и прогресс")}</p>
              </div>
            </div>
            <div className={styles.listStack}>
              <div className={styles.listRow}>
                <span style={{ color: "#7d8ba0", fontSize: 13 }}>{tr("Grade / Graduation Year", "Класс / Год выпуска")}</span>
                <strong style={{ fontSize: 13 }}>
                  {[student.grade, student.graduationYear].filter(Boolean).join(" · ") || "—"}
                </strong>
              </div>
              <div className={styles.listRow}>
                <span style={{ color: "#7d8ba0", fontSize: 13 }}>GPA</span>
                <strong style={{ fontSize: 13 }}>{student.gpa || "—"}</strong>
              </div>
              <div className={styles.listRow}>
                <span style={{ color: "#7d8ba0", fontSize: 13 }}>SAT / IELTS / TOEFL</span>
                <strong style={{ fontSize: 13 }}>
                  SAT {student.satScore || "—"} · IELTS {student.ieltsScore || "—"} · TOEFL {student.toeflScore || "—"}
                </strong>
              </div>
              <div className={styles.listRow}>
                <span style={{ color: "#7d8ba0", fontSize: 13 }}>{tr("Confirmed Goals", "Подтверждённые цели")}</span>
                <strong style={{ fontSize: 13 }}>
                  {student.completedGoalsCount} / {student.goalsCount}
                </strong>
              </div>
              {student.attentionReason && (
                <div className={styles.listRow}>
                  <span style={{ color: "#b45309", fontSize: 13 }}>{tr("Attention Reason", "Особое внимание")}</span>
                  <strong style={{ fontSize: 13, color: "#b45309" }}>{student.attentionReason}</strong>
                </div>
              )}
            </div>
          </section>
        </div>
        </>
      )}

      {/* ACADEMIC PROFILE (LIVE PHASE 3) */}
      {activeTab === "academic" && (
        <AcademicProfilePanel
          studentId={student.id}
          mode={isPrimaryCurator ? "primary-curator" : "secondary-curator"}
          readOnly={student.isArchived}
          onUpdated={loadProfile}
        />
      )}

      {/* GOALS (LIVE PHASE 3) */}
      {activeTab === "goals" && (
        <StudentGoalsPanel
          studentId={student.id}
          mode={isPrimaryCurator ? "primary-curator" : "secondary-curator"}
          readOnly={student.isArchived}
          onProgressChanged={loadProfile}
        />
      )}

      {/* ASSIGNMENTS (LIVE PHASE 4.1) */}
      {activeTab === "assignments" && (
        <StudentAssignmentsPanel
          studentId={student.id}
          mode={isPrimaryCurator ? "primary-curator" : "secondary-curator"}
          readOnly={student.isArchived}
          onUpdated={loadProfile}
        />
      )}

      {/* DEADLINES (LIVE PHASE 5) */}
      {activeTab === "deadlines" && (
        <section className={styles.panel}>
          <StudentDeadlinesPanel
            studentId={student.id}
            readOnly={!isPrimaryCurator || student.isArchived}
            onMutated={loadProfile}
          />
        </section>
      )}

      {/* DOCUMENTS (LIVE PHASE 5) */}
      {activeTab === "documents" && (
        <section className={styles.panel}>
          <StudentDocumentsPanel
            studentId={student.id}
            readOnly={!isPrimaryCurator || student.isArchived}
            canVerify={isPrimaryCurator}
            onMutated={loadProfile}
          />
        </section>
      )}

      {/* UNIVERSITIES & APPLICATIONS (LIVE PHASE 3) */}
      {activeTab === "universities" && (
        <StudentApplicationsPanel
          studentId={student.id}
          mode={isPrimaryCurator ? "primary-curator" : "secondary-curator"}
          readOnly={student.isArchived}
          onUpdated={loadProfile}
        />
      )}

      {/* STUDENT REQUESTS */}
      {activeTab === "requests" && (
        <StudentRequestsPanel
          studentId={student.id}
          mode={isPrimaryCurator ? "primary-curator" : "secondary-curator"}
          readOnly={student.isArchived}
          onUpdated={loadProfile}
        />
      )}

      {/* PERSONAL STUDENT NOTES (LIVE) */}
      {(activeTab === "issues" || activeTab === "notes") && (
        <StudentNotesIssuesPanel
          studentId={student.id}
          mode={isPrimaryCurator ? "primary-curator" : "secondary-curator"}
          readOnly={!isPrimaryCurator || student.isArchived}
          onMutated={loadProfile}
        />
      )}

      {/* INTERNAL NOTES — write form ONLY for PRIMARY Curator */}
      {activeTab === "notes" && (
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <div>
              <h2>{tr("Internal Staff Notes", "Внутренние заметки")}</h2>
              <p>
                {isPrimaryCurator
                  ? tr("Shared staff notes visible to Admin and assigned curators. Admin-only notes remain confidential.", "Служебные заметки, видимые Администратору и назначенным кураторам.")
                  : tr("Read-only view — only the Primary Curator and Admin can add notes.", "Только просмотр — добавлять заметки могут только основной куратор и Администратор.")}
              </p>
            </div>
          </div>

          {isPrimaryCurator && !student.isArchived && (
            <form onSubmit={handleNoteSubmit} style={{ marginBottom: 18 }}>
              <div className={styles.formField}>
                <textarea
                  rows={3}
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  placeholder={tr("Write a mentorship note...", "Напишите заметку по студенту...")}
                  required
                />
              </div>
              <div style={{ display: "flex", justifyContent: "flex-end" }}>
                <button
                  type="submit"
                  className={styles.primaryButton}
                  disabled={noteBusy || !noteInput.trim()}
                >
                  <Plus size={14} />
                  {noteBusy ? tr("Saving...", "Сохранение...") : tr("Add note", "Добавить заметку")}
                </button>
              </div>
            </form>
          )}

          {student.internalNotes.length === 0 ? (
            <div className={styles.emptyState}>
              <StickyNote size={28} />
              <h3>{tr("No internal notes yet", "Заметок пока нет")}</h3>
            </div>
          ) : (
            <div className={styles.listStack}>
              {student.internalNotes.map((n) => (
                <div
                  key={n.id}
                  style={{
                    padding: 14,
                    borderRadius: 12,
                    border: "1px solid #e8edf5",
                    background: "#fbfdff",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6, fontSize: 12, color: "#64748b" }}>
                    <strong style={{ color: "#172b4d" }}>{n.author}</strong>
                    <span>{n.date}</span>
                  </div>
                  <p style={{ margin: 0, fontSize: 13.5, color: "#334155", lineHeight: 1.55 }}>
                    {n.text}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* CURATOR HISTORY */}
      {activeTab === "history" && (
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <div>
              <h2>{tr("Curator Assignment History", "История назначений кураторов")}</h2>
            </div>
          </div>
          {curatorHistory.length === 0 ? (
            <div className={styles.emptyState}>
              <History size={28} />
              <h3>{tr("No assignment history", "История назначений пуста")}</h3>
            </div>
          ) : (
            <div className={styles.listStack}>
              {curatorHistory.map((item) => (
                <div className={styles.listRow} key={item.id}>
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <strong style={{ fontSize: 13.5 }}>{item.curatorName}</strong>
                      <span className={`${styles.badge} ${item.assignmentRole === "PRIMARY" ? styles.badgeBlue : styles.badgePurple}`}>
                        {item.assignmentRole}
                      </span>
                      <span className={`${styles.badge} ${item.isActive ? styles.badgeSuccess : styles.badgeMuted}`}>
                        {item.isActive ? tr("Active", "Активно") : tr("Ended", "Завершено")}
                      </span>
                    </div>
                    {item.unassignReason && (
                      <div style={{ fontSize: 12, color: "#64748b", marginTop: 4 }}>
                        {item.unassignReason}
                      </div>
                    )}
                  </div>
                  <span style={{ fontSize: 12, color: "#64748b" }}>
                    {item.assignedAt ? String(item.assignedAt).slice(0, 10) : "—"}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Primary Curator Edit Modal — NEVER rendered for Secondary Curators */}
      {showEditModal && isPrimaryCurator && (
        <Modal
          title={tr(`Update Student — ${student.name}`, `Обновить данные — ${student.name}`)}
          subtitle={tr(
            "Primary Curators may update contact, academic snapshot, and attention fields.",
            "Основной куратор может обновлять контакты, академические показатели и причину внимания.",
          )}
          onClose={() => setShowEditModal(false)}
        >
          <form onSubmit={handleEditSubmit}>
            {editError && (
              <div style={{ marginBottom: 14, padding: "10px 12px", borderRadius: 10, background: "#fef2f2", border: "1px solid #fecaca", color: "#991b1b", fontSize: 13 }}>
                {editError}
              </div>
            )}

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Phone", "Телефон")}</label>
                <input
                  value={editForm.phone}
                  onChange={(e) => setEditForm((p) => ({ ...p, phone: e.target.value }))}
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Target Country", "Целевая страна")}</label>
                <input
                  value={editForm.targetCountry}
                  onChange={(e) => setEditForm((p) => ({ ...p, targetCountry: e.target.value }))}
                />
              </div>
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Country", "Страна")}</label>
                <input
                  value={editForm.country}
                  onChange={(e) => setEditForm((p) => ({ ...p, country: e.target.value }))}
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("City", "Город")}</label>
                <input
                  value={editForm.city}
                  onChange={(e) => setEditForm((p) => ({ ...p, city: e.target.value }))}
                />
              </div>
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Intended Major", "Специальность")}</label>
                <input
                  value={editForm.major}
                  onChange={(e) => setEditForm((p) => ({ ...p, major: e.target.value }))}
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Grade", "Класс")}</label>
                <input
                  value={editForm.grade}
                  onChange={(e) => setEditForm((p) => ({ ...p, grade: e.target.value }))}
                />
              </div>
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>GPA</label>
                <input
                  value={editForm.gpa}
                  onChange={(e) => setEditForm((p) => ({ ...p, gpa: e.target.value }))}
                />
              </div>
              <div className={styles.formField}>
                <label>SAT</label>
                <input
                  value={editForm.satScore}
                  onChange={(e) => setEditForm((p) => ({ ...p, satScore: e.target.value }))}
                />
              </div>
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>IELTS</label>
                <input
                  value={editForm.ieltsScore}
                  onChange={(e) => setEditForm((p) => ({ ...p, ieltsScore: e.target.value }))}
                />
              </div>
              <div className={styles.formField}>
                <label>TOEFL</label>
                <input
                  value={editForm.toeflScore}
                  onChange={(e) => setEditForm((p) => ({ ...p, toeflScore: e.target.value }))}
                />
              </div>
            </div>

            <div className={styles.formField}>
              <label>{tr("Attention Reason", "Причина особого внимания")}</label>
              <input
                value={editForm.attentionReason}
                onChange={(e) => setEditForm((p) => ({ ...p, attentionReason: e.target.value }))}
              />
            </div>

            <div className={styles.modalActions}>
              <button type="button" className={styles.secondaryButton} onClick={() => setShowEditModal(false)}>
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={styles.primaryButton} disabled={editSaving}>
                {editSaving ? tr("Saving...", "Сохранение...") : tr("Save changes", "Сохранить")}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
