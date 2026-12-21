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
  BookOpen,
  RefreshCw,
  Send,
  X,
} from "lucide-react";

import styles from "../../../admin/Admin.module.css";
import { Modal, StatusBadge } from "../../../admin/components/AdminUI";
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
  { id: "history", en: "Mentor History", ru: "История менторов", icon: History },
];

export default function MentorStudentProfilePage() {
  const params = useParams();
  const studentId = params?.id;
  const { tr } = useLanguage();

  const [student, setStudent] = useState(null);
  const [mentorHistory, setMentorHistory] = useState([]);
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

  const [showEditModal, setShowEditModal] = useState(false);
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState("");
  const [colorBusy, setColorBusy] = useState(false);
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
          studentsApi.getMentorHistory(studentId).catch(() => []),
          studentsApi.getSettingsReference().catch(() => null),
        ]);
        if (!active) return;
        setStudent(detail);
        setMentorHistory(history || []);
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

  function openEditModal() {
    if (!student) return;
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
    if (!student || student.isArchived) return;
    setColorBusy(true);
    try {
      await studentsApi.update(student.id, { colorTag: nextColor ?? null });
      setStudent((prev) => (prev ? { ...prev, colorTag: nextColor ?? null } : prev));
      setFeedback({
        type: "success",
        text: nextColor
          ? tr("Student color tag updated.", "Цветовая метка ученика обновлена.")
          : tr("Student color tag cleared.", "Цветовая метка сброшена."),
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : tr("Failed to update color tag.", "Ошибка обновления метки."),
      });
    } finally {
      setColorBusy(false);
    }
  }

  async function handleEditSubmit(e) {
    e.preventDefault();
    if (!student) return;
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
        text: tr("Student fields updated.", "Данные студента обновлены."),
      });
      loadProfile();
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
          <Link href="/mentor/students" className={styles.primaryButton}>
            <ArrowLeft size={16} />
            {tr("Back to My Students", "Назад к моим студентам")}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div style={{ marginBottom: 14, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <Link href="/mentor/students" className={styles.viewAll}>
          <ArrowLeft size={15} />
          {tr("Back to My Students", "Назад к моим студентам")}
        </Link>
        <button type="button" className={styles.smallButton} onClick={loadProfile}>
          <RefreshCw size={13} />
          {tr("Refresh", "Обновить")}
        </button>
      </div>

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
            background:
              feedback.type === "error"
                ? "var(--wise-danger-bg)"
                : "var(--wise-success-bg)",
            color:
              feedback.type === "error"
                ? "var(--wise-danger-text)"
                : "var(--wise-success-text)",
            border: `1px solid ${
              feedback.type === "error"
                ? "var(--wise-danger-border)"
                : "var(--wise-success-border)"
            }`,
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

          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <ViewRoadmapButton
              roadmapUrl={student.roadmapUrl}
              className={styles.secondaryButton}
            />
            {!student.isArchived && (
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
            </button>
          );
        })}
      </div>

      {/* OVERVIEW */}
      {activeTab === "overview" && (
        <>
          <StudentSupportTeamCard student={student} viewerRole="MENTOR" />
          <StudentDisciplineBar studentId={student.id} />
          <StudentRoadmapSection
            student={student}
            canEdit={!student.isArchived}
            onSaved={handleRoadmapSaved}
          />
          <div className={styles.twoColGrid}>
            <section className={styles.panel}>
              <div className={styles.panelHeader}>
                <div>
                  <h2>{tr("Student Information", "Информация о студенте")}</h2>
                  <p>{tr("Assigned student contact and enrollment details", "Контакты и данные зачисления")}</p>
                </div>
              </div>
              <div className={styles.listStack}>
                <div className={styles.listRow}>
                  <span style={{ color: "var(--wise-muted)", fontSize: 13 }}>
                    <Mail size={14} style={{ verticalAlign: "-2px", marginRight: 6 }} />
                    Email
                  </span>
                  <strong style={{ fontSize: 13 }}>{student.email}</strong>
                </div>
                <div className={styles.listRow}>
                  <span style={{ color: "var(--wise-muted)", fontSize: 13 }}>
                    <Phone size={14} style={{ verticalAlign: "-2px", marginRight: 6 }} />
                    {tr("Phone", "Телефон")}
                  </span>
                  <strong style={{ fontSize: 13 }}>{student.phone || "—"}</strong>
                </div>
                <div className={styles.listRow}>
                  <span style={{ color: "var(--wise-muted)", fontSize: 13, display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    <span>{tr("Parent / Guardian Phone", "Телефон родителя")}</span>
                    <FieldVisibilityBadge visibility="staff_only" compact />
                  </span>
                  <strong style={{ fontSize: 13 }}>{student.parentPhone || "—"}</strong>
                </div>
                <div className={styles.listRow} style={{ flexDirection: "column", alignItems: "flex-start", gap: 8 }}>
                  <span style={{ color: "var(--wise-muted)", fontSize: 13, display: "inline-flex", alignItems: "center", gap: 6 }}>
                    <span>{tr("Student Color Tag", "Цветовая метка")}</span>
                    <FieldVisibilityBadge visibility="staff_only" compact />
                  </span>
                  <StudentColorTagPicker
                    value={student.colorTag || ""}
                    onChange={handleQuickColorChange}
                    disabled={student.isArchived || colorBusy}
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
                  <span style={{ color: "var(--wise-muted)", fontSize: 13 }}>{tr("Primary Curator", "Основной куратор")}</span>
                  <strong style={{ fontSize: 13, color: student.primaryCurator ? "var(--wise-info-text)" : "var(--wise-muted)" }}>
                    {student.primaryCurator?.curatorName || tr("Not assigned", "Не назначен")}
                  </strong>
                </div>
                <div className={styles.listRow}>
                  <span style={{ color: "var(--wise-muted)", fontSize: 13 }}>{tr("Assigned Mentor", "Назначенный ментор")}</span>
                  <strong style={{ fontSize: 13, color: student.assignedMentor ? "var(--wise-purple-text)" : "var(--wise-muted)" }}>
                    {student.assignedMentor?.mentorName || tr("Not assigned", "Не назначен")}
                  </strong>
                </div>
              </div>
            </section>

            <section className={styles.panel}>
              <div className={styles.panelHeader}>
                <div>
                  <h2>{tr("Academic Snapshot", "Академическая сводка")}</h2>
                  <p>{tr("Grades, test scores, and progress", "Оценки, тесты и прогресс")}</p>
                </div>
              </div>
              <div className={styles.listStack}>
                <div className={styles.listRow}>
                  <span style={{ color: "var(--wise-muted)", fontSize: 13 }}>{tr("Grade / Graduation", "Класс / Выпуск")}</span>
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
              </div>
            </section>
          </div>
        </>
      )}

      {activeTab === "access" && (
        <StudentLearningAccessPanel
          studentId={student.id}
          readOnly={student.isArchived}
          onMutated={loadProfile}
        />
      )}

      {activeTab === "academic" && (
        <AcademicProfilePanel
          studentId={student.id}
          mode="mentor"
          readOnly={student.isArchived}
          onUpdated={loadProfile}
        />
      )}

      {activeTab === "goals" && (
        <StudentGoalsPanel
          studentId={student.id}
          mode="mentor"
          readOnly={student.isArchived}
          initialGoalId={deepLinkIds.goalId}
          initialMilestoneId={deepLinkIds.milestoneId}
          onProgressChanged={loadProfile}
        />
      )}

      {activeTab === "assignments" && (
        <StudentAssignmentsPanel
          studentId={student.id}
          mode="mentor"
          readOnly={student.isArchived}
          curatorName={student.primaryCurator?.curatorName || ""}
          mentorName={student.assignedMentor?.mentorName || ""}
          onUpdated={loadProfile}
        />
      )}

      {activeTab === "deadlines" && (
        <section className={styles.panel}>
          <StudentDeadlinesPanel
            studentId={student.id}
            readOnly={student.isArchived}
            onMutated={loadProfile}
          />
        </section>
      )}

      {activeTab === "documents" && (
        <section className={styles.panel}>
          <StudentDocumentsPanel
            studentId={student.id}
            readOnly={student.isArchived}
            canVerify
            onMutated={loadProfile}
          />
        </section>
      )}

      {activeTab === "universities" && (
        <StudentApplicationsPanel
          studentId={student.id}
          mode="mentor"
          readOnly={student.isArchived}
          onUpdated={loadProfile}
        />
      )}

      {activeTab === "requests" && (
        <StudentRequestsPanel
          studentId={student.id}
          mode="mentor"
          readOnly={student.isArchived}
          onUpdated={loadProfile}
        />
      )}

      {(activeTab === "issues" || activeTab === "notes") && (
        <StudentNotesIssuesPanel
          studentId={student.id}
          mode="mentor"
          readOnly={student.isArchived}
          onMutated={loadProfile}
        />
      )}

      {activeTab === "history" && (
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <div>
              <h2>{tr("Mentor Assignment History", "История назначений менторов")}</h2>
            </div>
          </div>
          {mentorHistory.length === 0 ? (
            <div className={styles.emptyState}>
              <History size={28} />
              <h3>{tr("No assignment history", "История назначений пуста")}</h3>
            </div>
          ) : (
            <div className={styles.listStack}>
              {mentorHistory.map((item) => (
                <div className={styles.listRow} key={item.id}>
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <strong style={{ fontSize: 13.5 }}>{item.mentorName}</strong>
                      <span className={`${styles.badge} ${styles.badgePurple}`}>MENTOR</span>
                      <span className={`${styles.badge} ${item.isActive ? styles.badgeSuccess : styles.badgeMuted}`}>
                        {item.isActive ? tr("Active", "Активно") : tr("Ended", "Завершено")}
                      </span>
                    </div>
                    {item.unassignReason && (
                      <div style={{ fontSize: 12, color: "var(--wise-muted)", marginTop: 4 }}>
                        {item.unassignReason}
                      </div>
                    )}
                  </div>
                  <span style={{ fontSize: 12, color: "var(--wise-muted)" }}>
                    {item.assignedAt ? String(item.assignedAt).slice(0, 10) : "—"}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {showEditModal && (
        <Modal
          title={tr(`Update Student — ${student.name}`, `Обновить данные — ${student.name}`)}
          onClose={() => setShowEditModal(false)}
        >
          <form onSubmit={handleEditSubmit}>
            {editError && (
              <div style={{ marginBottom: 14, padding: "10px 12px", borderRadius: 10, background: "var(--wise-danger-bg)", border: "1px solid var(--wise-danger-border)", color: "var(--wise-danger-text)", fontSize: 13 }}>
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
                  onChange={(vals) => setEditForm((p) => ({ ...p, targetCountries: vals }))}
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
            <div className={styles.formField}>
              <label>{tr("Roadmap URL (optional)", "Ссылка на Roadmap (опционально)")}</label>
              <input
                type="text"
                inputMode="url"
                value={editForm.roadmapUrl}
                onChange={(e) => setEditForm((p) => ({ ...p, roadmapUrl: e.target.value }))}
                placeholder="https://docs.google.com/... or https://notion.so/..."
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
