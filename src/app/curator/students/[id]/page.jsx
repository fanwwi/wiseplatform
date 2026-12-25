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
  Shield,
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
import { buildExamHeadlineItems } from "../../../../lib/apiMappers";
import GroupColorBadge from "../../../../components/common/GroupColorBadge";
import FieldVisibilityBadge from "../../../../components/common/FieldVisibilityBadge";
import StudentColorTagPicker, {
  StudentColorTagBadge,
} from "../../../../components/common/StudentColorTagPicker";
import PresenceBadge from "../../../../components/common/PresenceBadge";
import {
  RoadmapStatusBadge,
  ViewRoadmapButton,
} from "../../../../components/common/RoadmapBadge";
import StudentRoadmapSection from "../../../../components/common/StudentRoadmapSection";
import StudentSupportTeamCard from "../../../../components/common/StudentSupportTeamCard";
import { toSafeExternalUrl } from "../../../../lib/urlSafety";
import TargetCountryPicker from "../../../../components/common/TargetCountryPicker";
import StudentLearningAccessPanel from "../../../../components/learning/components/StudentLearningAccessPanel/StudentLearningAccessPanel";
import AcademicProfilePanel from "../../../../components/academic-profile/AcademicProfilePanel";
import StudentGoalsPanel from "../../../../components/goals/StudentGoalsPanel";
import StudentApplicationsPanel from "../../../../components/applications/StudentApplicationsPanel";
import StudentAssignmentsPanel from "../../../../components/assignments/StudentAssignmentsPanel";
import StudentDeadlinesPanel from "../../../../components/deadlines/StudentDeadlinesPanel";
import StudentDocumentsPanel from "../../../../components/documents/StudentDocumentsPanel";
import StudentNotesIssuesPanel from "../../../../components/students/StudentNotesIssuesPanel";
import StudentRequestsPanel from "../../../../components/requests/StudentRequestsPanel";
import StudentDisciplineBar from "../../../../components/students/StudentDisciplineBar";

const profileTabs = [
  { id: "overview", en: "Overview", ru: "Обзор", icon: UserRound },
  { id: "access", en: "Learning Access", ru: "Учебные доступы", icon: Shield },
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
  const { tr } = useLanguage();

  const [student, setStudent] = useState(null);
  const [curatorHistory, setCuratorHistory] = useState([]);
  const [targetCountries, setTargetCountries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [errorStatus, setErrorStatus] = useState(0);
  const [feedback, setFeedback] = useState(null);
  const [activeTab, setActiveTab] = useState(() => {
    if (typeof window !== "undefined") {
      const tab = new URLSearchParams(window.location.search).get("tab");
      if (tab && profileTabs.some((t) => t.id === tab)) return tab;
    }
    return "overview";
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
  const [reloadTick, setReloadTick] = useState(0);

  // Permitted Primary Curator edit modal
  const [showEditModal, setShowEditModal] = useState(false);
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState("");
  const [editForm, setEditForm] = useState({
    phone: "",
    parentPhone: "",
    city: "",
    country: "",
    citizenshipInput: "",
    targetCountries: [],
    major: "",
    grade: "",
    graduationYear: "",
    programStartDate: "",
    programEndDate: "",
    gpa: "",
    gradingScale: "",
    satScore: "",
    ieltsScore: "",
    toeflScore: "",
    colorTag: "",
    roadmapUrl: "",
    attentionReason: "",
  });
  const [colorBusy, setColorBusy] = useState(false);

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
        const [detail, history, settingsRes] = await Promise.all([
          studentsApi.getById(studentId),
          studentsApi.getCuratorHistory(studentId),
          studentsApi.getSettingsReference().catch(() => null),
        ]);
        if (!active) return;
        setStudent(detail);
        setCuratorHistory(history || []);
        setTargetCountries(settingsRes?.targetCountries || []);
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
      parentPhone: student.parentPhone || "",
      city: student.city || "",
      country: student.country || "",
      citizenshipInput: Array.isArray(student.citizenships)
        ? student.citizenships.join(", ")
        : student.citizenship || "",
      targetCountries:
        Array.isArray(student.targetCountries) && student.targetCountries.length > 0
          ? student.targetCountries
          : student.targetCountry
            ? [student.targetCountry]
            : [],
      major: student.major || "",
      grade: student.grade || "",
      graduationYear: student.graduationYear ? String(student.graduationYear) : "",
      programStartDate: student.programStartDate ? String(student.programStartDate).slice(0, 10) : "",
      programEndDate: student.programEndDate ? String(student.programEndDate).slice(0, 10) : "",
      gpa: student.gpa || "",
      gradingScale: student.gradingScale || "",
      satScore: student.satScore || "",
      ieltsScore: student.ieltsScore || "",
      toeflScore: student.toeflScore || "",
      colorTag: student.colorTag || "",
      roadmapUrl: student.roadmapUrl || "",
      attentionReason: student.attentionReason || "",
    });
    setShowEditModal(true);
  }

  function handleRoadmapSaved(updated, actionType) {
    setStudent((prev) =>
      prev
        ? {
            ...prev,
            roadmapUrl: updated?.roadmapUrl ?? null,
            hasRoadmap: Boolean(updated?.roadmapUrl),
          }
        : prev,
    );
    setFeedback({
      type: "success",
      text:
        actionType === "removed"
          ? tr("Student Roadmap link removed.", "Ссылка на Roadmap удалена.")
          : actionType === "updated"
            ? tr("Student Roadmap link updated.", "Ссылка на Roadmap обновлена.")
            : tr("Student Roadmap link added.", "Ссылка на Roadmap добавлена."),
    });
  }

  async function handleQuickColorChange(nextColor) {
    if (!student || !isPrimaryCurator || student.isArchived) return;
    setColorBusy(true);
    try {
      await studentsApi.update(student.id, { colorTag: nextColor ?? null });
      setStudent((prev) => (prev ? { ...prev, colorTag: nextColor ?? null } : prev));
      setFeedback({
        type: "success",
        text: nextColor
          ? tr("Student color tag updated.", "Цветовая метка ученика обновлена.")
          : tr("Student color tag cleared.", "Цветовая метка ученика сброшена."),
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : tr("Failed to update color tag.", "Не удалось обновить цветовую метку."),
      });
    } finally {
      setColorBusy(false);
    }
  }

  async function handleEditSubmit(e) {
    e.preventDefault();
    if (!student || !isPrimaryCurator) return;
    if (
      editForm.programStartDate &&
      editForm.programEndDate &&
      editForm.programEndDate < editForm.programStartDate
    ) {
      setEditError(
        tr(
          "Expected end date cannot be earlier than start date.",
          "Дата окончания не может быть раньше даты начала.",
        ),
      );
      return;
    }
    const trimmedRoadmap = editForm.roadmapUrl.trim();
    if (trimmedRoadmap && !toSafeExternalUrl(trimmedRoadmap)) {
      setEditError(
        tr(
          "Roadmap URL must be a valid http:// or https:// URL.",
          "Ссылка на Roadmap должна начинаться с http:// или https://.",
        ),
      );
      return;
    }
    const citizenships = editForm.citizenshipInput
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
    setEditSaving(true);
    setEditError("");
    try {
      await studentsApi.update(student.id, {
        ...editForm,
        citizenships,
        parentPhone: editForm.parentPhone.trim() || null,
        colorTag: editForm.colorTag || null,
        roadmapUrl: trimmedRoadmap || null,
        programStartDate: editForm.programStartDate || null,
        programEndDate: editForm.programEndDate || null,
      });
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
            background: "var(--wise-purple-bg)",
            border: "1px solid var(--wise-purple-border)",
            color: "var(--wise-purple-text)",
            fontSize: 13.5,
            display: "flex",
            alignItems: "center",
            gap: 10,
          }}
        >
          <Lock size={16} />
          <span>
            {tr(
              "Read-Only Advisory Access (Secondary Curator): You can view this student's profile and progress, but edit and review actions are restricted to the Primary Curator, Mentor, and Admin.",
              "Режим только для чтения (дополнительный куратор): вы можете просматривать профиль и прогресс студента, но редактирование и проверки доступны только основному куратору, ментору и Администратору.",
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
            background: feedback.type === "error" ? "var(--wise-danger-bg)" : "var(--wise-success-bg)",
            color: feedback.type === "error" ? "var(--wise-danger-text)" : "var(--wise-success-text)",
            border:
              feedback.type === "error"
                ? "1px solid var(--wise-danger-border)"
                : "1px solid var(--wise-success-border)",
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
                <RoadmapStatusBadge roadmapUrl={student.roadmapUrl} />
                <StudentColorTagBadge colorTag={student.colorTag} />
                <PresenceBadge presence={student.presence} lastSeenAt={student.lastSeenAt} />
                {student.cycle && (
                  <span className={`${styles.badge} ${styles.badgeBlue}`}>
                    {student.cycle}
                  </span>
                )}
                {student.subgroups?.map((sg) => (
                  <GroupColorBadge
                    key={sg.id}
                    name={sg.name}
                    color={sg.color}
                    parentName={sg.parentGroupName}
                  />
                ))}
              </div>
              <p style={{ margin: "5px 0 0", color: "var(--muted)", fontSize: 13 }}>
                {student.major || tr("Undecided major", "Специальность не указана")} ·{" "}
                {tr("Target", "Цель")}:{" "}
                {student.targetCountries?.length > 0
                  ? student.targetCountries.join(", ")
                  : student.targetCountry || "—"}
              </p>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            <ViewRoadmapButton
              roadmapUrl={student.roadmapUrl}
              className={styles.secondaryButton}
            />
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
        <StudentSupportTeamCard student={student} viewerRole="CURATOR" />
        <StudentDisciplineBar studentId={student.id} />
        <StudentRoadmapSection
          student={student}
          canEdit={isPrimaryCurator && !student.isArchived}
          onSaved={handleRoadmapSaved}
        />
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
                <span style={{ color: "var(--wise-muted)", fontSize: 13, display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                  <span>
                    <Mail size={14} style={{ verticalAlign: "-2px", marginRight: 6 }} />
                    {tr("Email", "Email")}
                  </span>
                  <FieldVisibilityBadge visibility="student_visible" compact />
                </span>
                <strong style={{ fontSize: 13 }}>{student.email}</strong>
              </div>
              <div className={styles.listRow}>
                <span style={{ color: "var(--wise-muted)", fontSize: 13, display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                  <span>
                    <Phone size={14} style={{ verticalAlign: "-2px", marginRight: 6 }} />
                    {tr("Phone", "Телефон")}
                  </span>
                  <FieldVisibilityBadge visibility="student_visible" compact />
                </span>
                <strong style={{ fontSize: 13 }}>{student.phone || "—"}</strong>
              </div>
              <div className={styles.listRow}>
                <span style={{ color: "var(--wise-muted)", fontSize: 13, display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                  <span>
                    <Phone size={14} style={{ verticalAlign: "-2px", marginRight: 6 }} />
                    {tr("Parent / Guardian Phone", "Телефон родителя / опекуна")}
                  </span>
                  <FieldVisibilityBadge
                    visibility="staff_only"
                    compact
                  />
                </span>
                <strong style={{ fontSize: 13 }}>{student.parentPhone || "—"}</strong>
              </div>
              <div
                className={styles.listRow}
                style={{ flexDirection: "column", alignItems: "flex-start", gap: 8 }}
              >
                <span style={{ color: "var(--wise-muted)", fontSize: 13, display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                  <span>{tr("Student Color Tag", "Цветовая метка ученика")}</span>
                  <FieldVisibilityBadge visibility="staff_only" compact />
                </span>
                <StudentColorTagPicker
                  value={student.colorTag || ""}
                  onChange={handleQuickColorChange}
                  disabled={!isPrimaryCurator || student.isArchived || colorBusy}
                  compact
                />
              </div>
              <div className={styles.listRow}>
                <span style={{ color: "var(--wise-muted)", fontSize: 13 }}>
                  <MapPin size={14} style={{ verticalAlign: "-2px", marginRight: 6 }} />
                  {tr("Residence", "Место проживания")}
                </span>
                <strong style={{ fontSize: 13 }}>
                  {[student.city, student.country].filter(Boolean).join(", ") || "—"}
                </strong>
              </div>
              <div className={styles.listRow}>
                <span style={{ color: "var(--wise-muted)", fontSize: 13 }}>{tr("Citizenship / Nationality", "Гражданство")}</span>
                <strong style={{ fontSize: 13 }}>
                  {student.citizenships?.length > 0
                    ? student.citizenships.join(", ")
                    : student.citizenship || "—"}
                </strong>
              </div>
              <div className={styles.listRow}>
                <span style={{ color: "var(--wise-muted)", fontSize: 13 }}>{tr("Program Dates", "Даты программы")}</span>
                <strong style={{ fontSize: 13 }}>
                  {student.programStartDate || student.programEndDate
                    ? `${student.programStartDate ? String(student.programStartDate).slice(0, 10) : "—"} → ${student.programEndDate ? String(student.programEndDate).slice(0, 10) : "—"}`
                    : "—"}
                </strong>
              </div>
              <div className={styles.listRow}>
                <span style={{ color: "var(--wise-muted)", fontSize: 13 }}>{tr("Target Countries", "Целевые страны")}</span>
                <strong style={{ fontSize: 13 }}>
                  {student.targetCountries?.length > 0
                    ? student.targetCountries.join(", ")
                    : student.targetCountry || "—"}
                </strong>
              </div>
              <div className={styles.listRow}>
                <span style={{ color: "var(--wise-muted)", fontSize: 13 }}>{tr("Cohort Group", "Группа")}</span>
                <strong style={{ fontSize: 13 }}>{student.group || "—"}</strong>
              </div>
              <div className={styles.listRow}>
                <span style={{ color: "var(--wise-muted)", fontSize: 13 }}>{tr("Assigned Mentor", "Назначенный ментор")}</span>
                <strong style={{ fontSize: 13, color: student.assignedMentor ? "var(--wise-mentor-text)" : "var(--wise-muted)" }}>
                  {student.assignedMentor?.mentorName || tr("Not assigned", "Не назначен")}
                </strong>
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
                <span style={{ color: "var(--wise-muted)", fontSize: 13 }}>{tr("Grade / Graduation Year", "Класс / Год выпуска")}</span>
                <strong style={{ fontSize: 13 }}>
                  {[student.grade, student.graduationYear].filter(Boolean).join(" · ") || "—"}
                </strong>
              </div>
              <div className={styles.listRow}>
                <span style={{ color: "var(--wise-muted)", fontSize: 13 }}>GPA</span>
                <strong style={{ fontSize: 13 }}>{student.gpa || "—"}</strong>
              </div>
              <div className={styles.listRow} style={{ alignItems: "flex-start", gap: 12 }}>
                <span style={{ color: "var(--wise-muted)", fontSize: 13 }}>{tr("Exams & Test Scores", "Экзамены и тесты")}</span>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6, justifyContent: "flex-end" }}>
                  {buildExamHeadlineItems(student).length === 0 ? (
                    <strong style={{ fontSize: 13 }}>—</strong>
                  ) : (
                    buildExamHeadlineItems(student).map((exam) => (
                      <span key={exam.id} className={`${styles.badge} ${styles.badgeBlue}`}>
                        {exam.name}:{" "}
                        {exam.score
                          ? `${exam.score}${exam.maxScore ? `/${exam.maxScore}` : ""}`
                          : exam.targetScore
                            ? `${tr("Target", "Цель")} ${exam.targetScore}`
                            : exam.resultStatus}
                      </span>
                    ))
                  )}
                </div>
              </div>
              <div className={styles.listRow}>
                <span style={{ color: "var(--wise-muted)", fontSize: 13 }}>{tr("Confirmed Goals", "Подтверждённые цели")}</span>
                <strong style={{ fontSize: 13 }}>
                  {student.completedGoalsCount} / {student.goalsCount}
                </strong>
              </div>
              {student.attentionReason && (
                <div className={styles.listRow}>
                  <span style={{ color: "var(--wise-warning-text)", fontSize: 13, display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    <span>{tr("Attention Reason", "Особое внимание")}</span>
                    <FieldVisibilityBadge visibility="staff_only" compact />
                  </span>
                  <strong style={{ fontSize: 13, color: "var(--wise-warning-text)" }}>{student.attentionReason}</strong>
                </div>
              )}
            </div>
          </section>
        </div>
        </>
      )}

      {/* LEARNING ACCESS */}
      {activeTab === "access" && (
        <StudentLearningAccessPanel
          studentId={student.id}
          readOnly={!isPrimaryCurator || student.isArchived}
          onMutated={loadProfile}
        />
      )}

      {/* ACADEMIC PROFILE */}
      {activeTab === "academic" && (
        <AcademicProfilePanel
          studentId={student.id}
          mode={isPrimaryCurator ? "primary-curator" : "secondary-curator"}
          readOnly={student.isArchived}
          onUpdated={loadProfile}
        />
      )}

      {/* GOALS */}
      {activeTab === "goals" && (
        <StudentGoalsPanel
          studentId={student.id}
          mode={isPrimaryCurator ? "primary-curator" : "secondary-curator"}
          readOnly={student.isArchived}
          initialGoalId={deepLinkIds.goalId}
          initialMilestoneId={deepLinkIds.milestoneId}
          onProgressChanged={loadProfile}
        />
      )}

      {/* ASSIGNMENTS */}
      {activeTab === "assignments" && (
        <StudentAssignmentsPanel
          studentId={student.id}
          mode={isPrimaryCurator ? "primary-curator" : "secondary-curator"}
          readOnly={student.isArchived}
          curatorName={student.primaryCurator?.curatorName || ""}
          mentorName={student.assignedMentor?.mentorName || ""}
          onUpdated={loadProfile}
        />
      )}

      {/* DEADLINES */}
      {activeTab === "deadlines" && (
        <section className={styles.panel}>
          <StudentDeadlinesPanel
            studentId={student.id}
            readOnly={!isPrimaryCurator || student.isArchived}
            onMutated={loadProfile}
          />
        </section>
      )}

      {/* DOCUMENTS */}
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

      {/* UNIVERSITIES & APPLICATIONS */}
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
                <label>{tr("Target Countries", "Целевые страны")}</label>
                <TargetCountryPicker
                  values={editForm.targetCountries}
                  extraCountries={targetCountries}
                  onChange={(vals) =>
                    setEditForm((p) => ({ ...p, targetCountries: vals }))
                  }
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
                <label style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                  <span>{tr("Parent / Guardian Phone", "Телефон родителя / опекуна")}</span>
                  <FieldVisibilityBadge
                    visibility="staff_only"
                    compact
                  />
                </label>
                <input
                  value={editForm.parentPhone}
                  onChange={(e) => setEditForm((p) => ({ ...p, parentPhone: e.target.value }))}
                  placeholder="+996 700 111 222"
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Citizenship / Nationality", "Гражданство")}</label>
                <input
                  value={editForm.citizenshipInput}
                  onChange={(e) => setEditForm((p) => ({ ...p, citizenshipInput: e.target.value }))}
                  placeholder={tr("e.g. Kyrgyzstan, Kazakhstan", "напр. Кыргызстан, Казахстан")}
                />
              </div>
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Program Start Date", "Дата начала обучения")}</label>
                <input
                  type="date"
                  value={editForm.programStartDate}
                  onChange={(e) => setEditForm((p) => ({ ...p, programStartDate: e.target.value }))}
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Expected End Date", "Ожидаемая дата окончания")}</label>
                <input
                  type="date"
                  value={editForm.programEndDate}
                  onChange={(e) => setEditForm((p) => ({ ...p, programEndDate: e.target.value }))}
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
              <label style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                <span>{tr("Student Color Tag", "Цветовая метка ученика")}</span>
                <FieldVisibilityBadge visibility="staff_only" compact />
              </label>
              <StudentColorTagPicker
                value={editForm.colorTag || ""}
                onChange={(colorKey) =>
                  setEditForm((p) => ({ ...p, colorTag: colorKey || "" }))
                }
              />
            </div>

            <div className={styles.formField}>
              <label style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                <span>{tr("Roadmap URL (optional)", "Ссылка на Roadmap (опционально)")}</span>
                <FieldVisibilityBadge visibility="student_visible" compact />
              </label>
              <input
                type="text"
                inputMode="url"
                value={editForm.roadmapUrl}
                onChange={(e) => setEditForm((p) => ({ ...p, roadmapUrl: e.target.value }))}
                placeholder="https://docs.google.com/... or https://notion.so/..."
              />
            </div>

            <div className={styles.formField}>
              <label style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                <span>{tr("Attention Reason", "Причина особого внимания")}</span>
                <FieldVisibilityBadge visibility="staff_only" compact />
              </label>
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
