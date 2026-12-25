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
  UserCheck,
  Shield,
  ShieldAlert,
  Archive,
  BookOpen,
  X,
  RefreshCw,
  KeyRound,
  Send,
} from "lucide-react";

import styles from "../../Admin.module.css";
import { ConfirmDialog, Modal, StatusBadge } from "../../components/AdminUI";
import WiseSelect from "../../../../components/common/WiseSelect";
import TargetCountryPicker from "../../../../components/common/TargetCountryPicker";
import { useLanguage } from "../../../../i18n/LanguageContext";
import { studentsApi } from "../../../../lib/services/studentsApi";
import { buildExamHeadlineItems } from "../../../../lib/apiMappers";
import { curatorsApi } from "../../../../lib/services/curatorsApi";
import { mentorsApi } from "../../../../lib/services/mentorsApi";
import CredentialsRevealModal from "../../../../components/common/CredentialsRevealModal";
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
  { id: "curators", en: "Curators & Mentors", ru: "Кураторы и менторы", icon: UserCheck },
  { id: "goals", en: "Goals & Plan", ru: "Цели и план", icon: Target },
  { id: "assignments", en: "Assignments", ru: "Задания", icon: ClipboardList },
  { id: "deadlines", en: "Deadlines", ru: "Дедлайны", icon: CalendarClock },
  { id: "documents", en: "Documents", ru: "Документы", icon: FileText },
  { id: "universities", en: "Universities", ru: "Университеты", icon: GraduationCap },
  { id: "requests", en: "Requests", ru: "Запросы", icon: Send },
  { id: "issues", en: "Notes", ru: "Заметки", icon: StickyNote },
];

export default function AdminStudentProfilePage() {
  const params = useParams();
  const studentId = params?.id;
  const { tr } = useLanguage();

  const [student, setStudent] = useState(null);
  const [curators, setCurators] = useState([]);
  const [mentors, setMentors] = useState([]);
  const [cycles, setCycles] = useState([]);
  const [groups, setGroups] = useState([]);
  const [targetCountries, setTargetCountries] = useState([]);
  const [curatorHistory, setCuratorHistory] = useState([]);
  const [mentorHistory, setMentorHistory] = useState([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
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

  // Edit profile modal
  const [showEditModal, setShowEditModal] = useState(false);
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState("");
  const [editForm, setEditForm] = useState({
    fullName: "",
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
    admissionCycleId: "",
    groupId: "",
    colorTag: "",
    roadmapUrl: "",
    attentionReason: "",
  });
  const [colorBusy, setColorBusy] = useState(false);

  // Curator & Mentor assignment state
  const [primarySelect, setPrimarySelect] = useState("");
  const [primaryReason, setPrimaryReason] = useState("");
  const [curatorBusy, setCuratorBusy] = useState(false);
  const [mentorSelect, setMentorSelect] = useState("");
  const [mentorReason, setMentorReason] = useState("");
  const [mentorBusy, setMentorBusy] = useState(false);
  const [revealedCredentials, setRevealedCredentials] = useState(null);

  // Archive confirm
  const [showArchiveConfirm, setShowArchiveConfirm] = useState(false);

  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(null), 6500);
    return () => clearTimeout(timer);
  }, [feedback]);

  const loadAll = useCallback(() => {
    setLoading(true);
    setReloadTick((t) => t + 1);
  }, []);

  useEffect(() => {
    if (!studentId) return;
    let active = true;
    async function fetchAll() {
      try {
        const [detail, curatorsRes, mentorsRes, settingsRes, historyRes, mentorHistRes] =
          await Promise.all([
            studentsApi.getById(studentId),
            curatorsApi.list({ limit: 100, includeArchived: false }),
            mentorsApi.list({ limit: 100, includeArchived: false }),
            studentsApi.getSettingsReference(),
            studentsApi.getCuratorHistory(studentId),
            studentsApi.getMentorHistory(studentId),
          ]);
        if (!active) return;
        setStudent(detail);
        setPrimarySelect(detail.curatorId || "");
        setMentorSelect(detail.mentorId || "");
        setCurators(curatorsRes.data || []);
        setMentors(mentorsRes.data || []);
        setCycles(settingsRes?.cycles || []);
        setGroups(settingsRes?.groups || []);
        setTargetCountries(settingsRes?.targetCountries || []);
        setCuratorHistory(historyRes || []);
        setMentorHistory(mentorHistRes || []);
        setError("");
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : tr("Failed to load student profile.", "Не удалось загрузить профиль студента."),
        );
        setStudent(null);
      } finally {
        if (active) setLoading(false);
      }
    }
    void fetchAll();
    return () => {
      active = false;
    };
  }, [studentId, reloadTick, tr]);

  function openEditModal() {
    if (!student) return;
    setEditError("");
    setEditForm({
      fullName: student.fullName || "",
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
      admissionCycleId: student.admissionCycleId || "",
      groupId: student.groupId || "",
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
        text: tr("Student profile updated.", "Профиль студента обновлён."),
      });
      await loadAll();
    } catch (err) {
      setEditError(
        err instanceof Error
          ? err.message
          : tr("Could not update student.", "Не удалось обновить профиль студента."),
      );
    } finally {
      setEditSaving(false);
    }
  }

  async function handleAssignPrimary(curatorIdOverride) {
    if (!student) return;
    const targetId = curatorIdOverride ?? primarySelect;
    if (!targetId) return;
    setCuratorBusy(true);
    try {
      await studentsApi.assignPrimaryCurator(student.id, {
        curatorId: targetId,
        reason: primaryReason || undefined,
      });
      setPrimaryReason("");
      setFeedback({
        type: "success",
        text: tr(
          "Primary curator updated. Student Mentor assignment preserved.",
          "Основной куратор обновлён. Назначение ментора сохранено.",
        ),
      });
      await loadAll();
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : tr("Failed to assign primary curator.", "Не удалось назначить основного куратора."),
      });
    } finally {
      setCuratorBusy(false);
    }
  }

  async function handleRemovePrimaryCurator() {
    if (!student || !student.curatorId) return;
    setCuratorBusy(true);
    try {
      await studentsApi.removePrimaryCurator(
        student.id,
        primaryReason || "Removed by Admin",
      );
      setPrimaryReason("");
      setFeedback({
        type: "success",
        text: tr(
          "Curator removed from student. Mentor assignment preserved.",
          "Куратор откреплён от студента. Назначение ментора сохранено.",
        ),
      });
      await loadAll();
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : tr("Failed to remove curator.", "Не удалось открепить куратора."),
      });
    } finally {
      setCuratorBusy(false);
    }
  }

  async function handleAssignMentor(mentorIdOverride) {
    if (!student) return;
    const targetId = mentorIdOverride ?? mentorSelect;
    if (!targetId) return;
    setMentorBusy(true);
    try {
      await studentsApi.assignMentor(student.id, {
        mentorId: targetId,
        reason: mentorReason || undefined,
      });
      setMentorReason("");
      setFeedback({
        type: "success",
        text: tr(
          "Mentor updated. Student Curator assignment preserved.",
          "Ментор обновлён. Назначение куратора сохранено.",
        ),
      });
      await loadAll();
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : tr("Failed to assign mentor.", "Не удалось назначить ментора."),
      });
    } finally {
      setMentorBusy(false);
    }
  }

  async function handleRemoveMentor() {
    if (!student || !student.mentorId) return;
    setMentorBusy(true);
    try {
      await studentsApi.removeMentor(
        student.id,
        mentorReason || "Removed by Admin",
      );
      setMentorReason("");
      setFeedback({
        type: "success",
        text: tr("Mentor removed from student.", "Ментор откреплён от студента."),
      });
      await loadAll();
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : tr("Failed to remove mentor.", "Не удалось открепить ментора."),
      });
    } finally {
      setMentorBusy(false);
    }
  }

  async function handleConfirmArchive() {
    if (!student) return;
    try {
      await studentsApi.archive(student.id);
      setShowArchiveConfirm(false);
      setFeedback({
        type: "success",
        text: tr(`Student ${student.name} archived.`, `Студент ${student.name} перенесён в архив.`),
      });
      await loadAll();
    } catch (err) {
      setShowArchiveConfirm(false);
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : tr("Could not archive student.", "Не удалось архивировать студента."),
      });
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
          <h3>{tr("Student profile unavailable", "Профиль студента недоступен")}</h3>
          <p>{error || tr("The requested student profile does not exist.", "Запрошенный профиль студента не найден.")}</p>
          <div style={{ display: "flex", gap: 10 }}>
            <Link href="/admin/students" className={styles.primaryButton}>
              <ArrowLeft size={16} />
              {tr("Back to students", "Назад к студентам")}
            </Link>
            <button type="button" className={styles.secondaryButton} onClick={loadAll}>
              <RefreshCw size={15} />
              {tr("Retry", "Повторить")}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const activeCurators = curators.filter((c) => c.rawStatus === "ACTIVE" && !c.isArchived);
  const activeMentors = mentors.filter((m) => m.rawStatus === "ACTIVE" && !m.isArchived);
  const activeIssues = (student.issues || []).filter(
    (iss) => iss.status === "Open" || iss.status === "In Progress",
  );
  const totalGoalWeight = (student.goals || []).reduce(
    (sum, g) => sum + Number(g.weight || 0),
    0,
  );
  const confirmedGoalWeight = (student.goals || [])
    .filter((g) => g.status === "Completed")
    .reduce((sum, g) => sum + Number(g.weight || 0), 0);

  return (
    <div>
      <div style={{ marginBottom: 14, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <Link href="/admin/students" className={styles.viewAll}>
          <ArrowLeft size={15} />
          {tr("Back to Students", "Назад к студентам")}
        </Link>
        <button type="button" className={styles.smallButton} onClick={loadAll}>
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
            gap: 12,
            background:
              feedback.type === "error"
                ? "var(--wise-danger-bg)"
                : feedback.type === "warning"
                  ? "var(--wise-warning-bg)"
                  : "var(--wise-success-bg)",
            color:
              feedback.type === "error"
                ? "var(--wise-danger-text)"
                : feedback.type === "warning"
                  ? "var(--wise-warning-text)"
                  : "var(--wise-success-text)",
            border:
              feedback.type === "error"
                ? "1px solid var(--wise-danger-border)"
                : feedback.type === "warning"
                  ? "1px solid var(--wise-warning-border)"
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
        <div
          style={{
            display: "flex",
            alignItems: "flex-start",
            justifyContent: "space-between",
            gap: 18,
            flexWrap: "wrap",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 16, minWidth: 260, flex: "1 1 320px" }}>
            <div
              className={styles.avatarSm}
              style={{ width: 56, height: 56, fontSize: 18, borderRadius: 14, flexShrink: 0 }}
            >
              {student.initials}
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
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
              <p style={{ margin: "6px 0 0", color: "var(--muted)", fontSize: 13 }}>
                {student.major || tr("Undecided major", "Специальность не указана")} ·{" "}
                {tr("Target", "Цель")}:{" "}
                {student.targetCountries?.length > 0
                  ? student.targetCountries.join(", ")
                  : student.targetCountry || "—"}{" "}
                ·{" "}
                {tr("Group", "Группа")}: {student.group || tr("None", "Без группы")}
              </p>
            </div>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              flexWrap: "wrap",
              justifyContent: "flex-end",
            }}
          >
            <ViewRoadmapButton
              roadmapUrl={student.roadmapUrl}
              className={styles.secondaryButton}
            />
            {!student.isArchived && (
              <>
              <div style={{ width: 205 }}>
                <WiseSelect
                  compact
                  ariaLabel={tr("Quick assign curator", "Быстрое назначение куратора")}
                  disabled={curatorBusy}
                  value={student.curatorId || ""}
                  onChange={(val) => {
                    if (val) void handleAssignPrimary(val);
                  }}
                  options={[
                    { value: "", label: tr("Select Curator...", "Выберите куратора...") },
                    ...activeCurators.map((c) => ({
                      value: c.id,
                      label: `${tr("Curator:", "Куратор:")} ${c.name}`,
                    })),
                  ]}
                />
              </div>
              <div style={{ width: 205 }}>
                <WiseSelect
                  compact
                  ariaLabel={tr("Quick assign mentor", "Быстрое назначение ментора")}
                  disabled={mentorBusy}
                  value={student.mentorId || ""}
                  onChange={(val) => {
                    if (val) void handleAssignMentor(val);
                  }}
                  options={[
                    { value: "", label: tr("Select Mentor...", "Выберите ментора...") },
                    ...activeMentors.map((m) => ({
                      value: m.id,
                      label: `${tr("Mentor:", "Ментор:")} ${m.name}`,
                    })),
                  ]}
                />
              </div>

              <button
                type="button"
                className={styles.secondaryButton}
                onClick={async () => {
                  try {
                    const creds = await studentsApi.getCredentials(student.id);
                    if (!creds?.password) {
                      setFeedback({
                        type: "error",
                        text: tr("No stored auto-generated password for this student.", "Для этого студента нет сохранённого автопароля."),
                      });
                      return;
                    }
                    setRevealedCredentials({
                      email: creds.email,
                      password: creds.password,
                      fullName: creds.fullName,
                      role: "STUDENT",
                    });
                  } catch (err) {
                    setFeedback({
                      type: "error",
                      text: err instanceof Error ? err.message : tr("Failed to load password.", "Не удалось загрузить пароль."),
                    });
                  }
                }}
              >
                <KeyRound size={15} />
                {tr("Password", "Пароль")}
              </button>

              <button
                type="button"
                className={styles.primaryButton}
                onClick={openEditModal}
              >
                <Pencil size={15} />
                {tr("Edit profile", "Редактировать профиль")}
              </button>

              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setShowArchiveConfirm(true)}
                style={{ color: "var(--wise-danger-text)" }}
              >
                <Archive size={15} />
                {tr("Archive", "Архив")}
              </button>
              </>
            )}
          </div>
        </div>

        <div className="wiseProgressSlider" style={{ marginTop: 16 }}>
          <div className="wiseProgressSliderHeader">
            <span>
              {tr("Weighted Progress", "Взвешенный прогресс")} ({confirmedGoalWeight}/{totalGoalWeight || 100}%)
            </span>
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

      {/* TAB: OVERVIEW */}
      {activeTab === "overview" && (
        <>
        <StudentSupportTeamCard student={student} viewerRole="ADMIN" />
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
                <h2>{tr("Personal & Contact Information", "Личная и контактная информация")}</h2>
                <p>{tr("Live student identity, curator assignment, and enrollment details", "Актуальные данные из PostgreSQL")}</p>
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
                <span style={{ color: "var(--wise-muted)", fontSize: 13 }}>{tr("Curator", "Куратор")}</span>
                {student.primaryCurator ? (
                  <strong style={{ fontSize: 13, color: "var(--wise-accent-text)" }}>
                    {student.primaryCurator.curatorName}
                  </strong>
                ) : (
                  <strong style={{ fontSize: 13, color: "var(--wise-danger-text)" }}>
                    {tr("Unassigned", "Не назначен")}
                  </strong>
                )}
              </div>
              <div className={styles.listRow}>
                <span style={{ color: "var(--wise-muted)", fontSize: 13 }}>{tr("Mentor", "Ментор")}</span>
                {student.assignedMentor ? (
                  <Link
                    href={`/admin/mentors/${student.assignedMentor.mentorId}`}
                    style={{ fontSize: 13, fontWeight: 700, color: "var(--wise-mentor-text)", textDecoration: "none" }}
                  >
                    {student.assignedMentor.mentorName}
                  </Link>
                ) : (
                  <strong style={{ fontSize: 13, color: "var(--wise-muted)" }}>
                    {tr("Not assigned", "Не назначен")}
                  </strong>
                )}
              </div>
              <div className={styles.listRow}>
                <span style={{ color: "var(--wise-muted)", fontSize: 13 }}>{tr("Account Status", "Статус аккаунта")}</span>
                <strong style={{ fontSize: 13 }}>
                  {student.isArchived
                    ? tr("Archived", "В архиве")
                    : tr("Active", "Активен")}
                </strong>
              </div>
            </div>
          </section>

          <section className={styles.panel}>
            <div className={styles.panelHeader}>
              <div>
                <h2>{tr("Academic Snapshot", "Академическая сводка")}</h2>
                <p>{tr("Grades, standardized tests, and admission readiness", "Оценки, тесты и готовность к поступлению")}</p>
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
                <strong style={{ fontSize: 13 }}>
                  {student.gpa || "—"}
                  {student.gradingScale ? ` (${student.gradingScale})` : ""}
                </strong>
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
              <div className={styles.listRow}>
                <span style={{ color: "var(--wise-muted)", fontSize: 13 }}>{tr("Universities Tracked", "Университеты")}</span>
                <strong style={{ fontSize: 13 }}>{student.universities?.length || 0}</strong>
              </div>
              {student.attentionReason && (
                <div className={styles.listRow}>
                  <span style={{ color: "var(--wise-warning-text)", fontSize: 13, display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    <span>{tr("Attention Reason", "Требует внимания")}</span>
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

      {/* TAB: LEARNING ACCESS */}
      {activeTab === "access" && (
        <StudentLearningAccessPanel
          studentId={student.id}
          readOnly={student.isArchived}
          onMutated={loadAll}
        />
      )}

      {/* TAB: CURATORS, MENTORS & HISTORY */}
      {activeTab === "curators" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        <div className={styles.twoColGrid}>
          <section className={styles.panel}>
            <div className={styles.panelHeader}>
              <div>
                <h2>{tr("Curator Assignment", "Назначение куратора")}</h2>
                <p>{tr("Assign or update the curator responsible for this student", "Назначьте или смените куратора для этого студента")}</p>
              </div>
            </div>

            {!student.isArchived && (
              <>
                <div className={styles.formField}>
                  <label>{tr("Curator", "Куратор")}</label>
                  <WiseSelect
                    value={primarySelect}
                    onChange={setPrimarySelect}
                    disabled={curatorBusy}
                    options={[
                      { value: "", label: tr("Select curator...", "Выберите куратора...") },
                      ...activeCurators.map((c) => ({
                        value: c.id,
                        label: `${c.name} (${c.workload.activePrimaryCount}/${c.capacity})`,
                      })),
                    ]}
                  />
                </div>
                <div className={styles.formField}>
                  <label>{tr("Reason (optional)", "Причина (необязательно)")}</label>
                  <input
                    value={primaryReason}
                    onChange={(e) => setPrimaryReason(e.target.value)}
                    placeholder={tr("e.g. Specialization match", "напр. Соответствие специализации")}
                  />
                </div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className={styles.primaryButton}
                    disabled={curatorBusy || !primarySelect || primarySelect === student.curatorId}
                    onClick={() => handleAssignPrimary(primarySelect)}
                  >
                    {tr("Assign Curator", "Назначить куратора")}
                  </button>
                  {student.curatorId && (
                    <button
                      type="button"
                      className={styles.secondaryButton}
                      style={{ color: "var(--wise-danger-text)" }}
                      disabled={curatorBusy}
                      onClick={handleRemovePrimaryCurator}
                    >
                      {tr("Remove Curator", "Открепить куратора")}
                    </button>
                  )}
                </div>
              </>
            )}
          </section>

          <section className={styles.panel}>
            <div className={styles.panelHeader}>
              <div>
                <h2>{tr("Mentor Assignment", "Назначение ментора")}</h2>
                <p>
                  {tr(
                    "Assign, change, or remove a Mentor independently of the student's Curator.",
                    "Назначьте, смените или открепите ментора независимо от куратора.",
                  )}
                </p>
              </div>
            </div>

            {!student.isArchived && (
              <>
                <div className={styles.formField}>
                  <label>{tr("Mentor", "Ментор")}</label>
                  <WiseSelect
                    value={mentorSelect}
                    onChange={setMentorSelect}
                    disabled={mentorBusy}
                    options={[
                      { value: "", label: tr("Select active mentor...", "Выберите активного ментора...") },
                      ...activeMentors.map((m) => ({
                        value: m.id,
                        label: `${m.name} (${m.workload?.activeStudentCount ?? 0}/${m.capacity})`,
                      })),
                    ]}
                  />
                </div>
                <div className={styles.formField}>
                  <label>{tr("Reason (optional)", "Причина (необязательно)")}</label>
                  <input
                    value={mentorReason}
                    onChange={(e) => setMentorReason(e.target.value)}
                    placeholder={tr("e.g. STEM essay mentoring", "напр. Менторство по эссе")}
                  />
                </div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className={styles.primaryButton}
                    disabled={mentorBusy || !mentorSelect || mentorSelect === student.mentorId}
                    onClick={() => handleAssignMentor(mentorSelect)}
                  >
                    {tr("Assign Mentor", "Назначить ментора")}
                  </button>
                  {student.mentorId && (
                    <button
                      type="button"
                      className={styles.secondaryButton}
                      disabled={mentorBusy}
                      style={{ color: "var(--wise-danger-text)" }}
                      onClick={handleRemoveMentor}
                    >
                      {tr("Remove Mentor", "Открепить ментора")}
                    </button>
                  )}
                </div>
              </>
            )}
          </section>
        </div>

        <div className={styles.twoColGrid}>
          <section className={styles.panel}>
            <div className={styles.panelHeader}>
              <div>
                <h2>
                  <History size={16} style={{ verticalAlign: "-3px", marginRight: 6 }} />
                  {tr("Curator Assignment History", "История назначений кураторов")}
                </h2>
                <p>{tr("Full audit trail of active and past assignments", "Полная история активных и завершённых назначений")}</p>
              </div>
            </div>

            {curatorHistory.length === 0 ? (
              <p style={{ fontSize: 13, color: "var(--wise-muted)" }}>
                {tr("No curator assignments recorded yet.", "Назначений кураторов ещё не было.")}
              </p>
            ) : (
              <div className={styles.listStack}>
                {curatorHistory.map((item) => (
                  <div className={styles.listRow} key={item.id} style={{ alignItems: "flex-start" }}>
                    <div>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <strong style={{ fontSize: 13 }}>{item.curatorName}</strong>
                        <span className={`${styles.badge} ${item.assignmentRole === "PRIMARY" ? styles.badgeBlue : styles.badgePurple}`}>
                          {item.assignmentRole}
                        </span>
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
                    <span style={{ fontSize: 12, color: "var(--wise-muted)", whiteSpace: "nowrap" }}>
                      {item.assignedAt ? String(item.assignedAt).slice(0, 10) : "—"}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className={styles.panel}>
            <div className={styles.panelHeader}>
              <div>
                <h2>
                  <History size={16} style={{ verticalAlign: "-3px", marginRight: 6 }} />
                  {tr("Mentor Assignment History", "История назначений менторов")}
                </h2>
                <p>{tr("Full audit trail of active and past mentor assignments", "Полная история активных и завершённых менторских назначений")}</p>
              </div>
            </div>

            {mentorHistory.length === 0 ? (
              <p style={{ fontSize: 13, color: "var(--wise-muted)" }}>
                {tr("No mentor assignments recorded yet.", "Назначений менторов ещё не было.")}
              </p>
            ) : (
              <div className={styles.listStack}>
                {mentorHistory.map((item) => (
                  <div className={styles.listRow} key={item.id} style={{ alignItems: "flex-start" }}>
                    <div>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <strong style={{ fontSize: 13 }}>{item.mentorName}</strong>
                        <span className={`${styles.badge} ${styles.badgeBlue}`}>MENTOR</span>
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
                    <span style={{ fontSize: 12, color: "var(--wise-muted)", whiteSpace: "nowrap" }}>
                      {item.assignedAt ? String(item.assignedAt).slice(0, 10) : "—"}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
        </div>
      )}

      {/* TAB: ACADEMIC PROFILE */}
      {activeTab === "academic" && (
        <AcademicProfilePanel
          studentId={student.id}
          mode="admin"
          readOnly={student.isArchived}
          onUpdated={loadAll}
        />
      )}

      {/* TAB: GOALS */}
      {activeTab === "goals" && (
        <StudentGoalsPanel
          studentId={student.id}
          mode="admin"
          readOnly={student.isArchived}
          initialGoalId={deepLinkIds.goalId}
          initialMilestoneId={deepLinkIds.milestoneId}
          onProgressChanged={loadAll}
        />
      )}

      {/* TAB: ASSIGNMENTS */}
      {activeTab === "assignments" && (
        <StudentAssignmentsPanel
          studentId={student.id}
          mode="admin"
          readOnly={student.isArchived}
          curatorName={student.primaryCurator?.curatorName || ""}
          mentorName={student.assignedMentor?.mentorName || ""}
          onUpdated={loadAll}
        />
      )}

      {/* TAB: DEADLINES */}
      {activeTab === "deadlines" && (
        <section className={styles.panel}>
          <StudentDeadlinesPanel
            studentId={student.id}
            readOnly={student.isArchived}
            onMutated={loadAll}
          />
        </section>
      )}

      {/* TAB: DOCUMENTS */}
      {activeTab === "documents" && (
        <section className={styles.panel}>
          <StudentDocumentsPanel
            studentId={student.id}
            readOnly={student.isArchived}
            canVerify
            onMutated={loadAll}
          />
        </section>
      )}

      {/* TAB: UNIVERSITIES & APPLICATIONS */}
      {activeTab === "universities" && (
        <StudentApplicationsPanel
          studentId={student.id}
          mode="admin"
          readOnly={student.isArchived}
          onUpdated={loadAll}
        />
      )}

      {/* TAB: STUDENT REQUESTS */}
      {activeTab === "requests" && (
        <StudentRequestsPanel
          studentId={student.id}
          mode="admin"
          readOnly={student.isArchived}
          onUpdated={loadAll}
        />
      )}

      {/* TAB: PERSONAL STUDENT NOTES (LIVE) */}
      {(activeTab === "issues" || activeTab === "notes") && (
        <StudentNotesIssuesPanel
          studentId={student.id}
          mode="admin"
          readOnly={student.isArchived}
          onMutated={loadAll}
        />
      )}

      {/* Edit Profile Modal */}
      {showEditModal && (
        <Modal
          title={tr(`Edit Student — ${student.name}`, `Редактировать студента — ${student.name}`)}
          subtitle={tr("Updates student profile fields directly via PATCH /api/v1/students/:id", "Обновление профиля через PATCH /api/v1/students/:id")}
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
                <label>{tr("Full Name *", "Полное имя *")}</label>
                <input
                  required
                  value={editForm.fullName}
                  onChange={(e) => setEditForm((p) => ({ ...p, fullName: e.target.value }))}
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Phone", "Телефон")}</label>
                <input
                  value={editForm.phone}
                  onChange={(e) => setEditForm((p) => ({ ...p, phone: e.target.value }))}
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
                <label>{tr("Target Countries", "Целевые страны")}</label>
                <TargetCountryPicker
                  values={editForm.targetCountries}
                  extraCountries={targetCountries}
                  onChange={(vals) =>
                    setEditForm((p) => ({ ...p, targetCountries: vals }))
                  }
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Intended Major", "Специальность")}</label>
                <input
                  value={editForm.major}
                  onChange={(e) => setEditForm((p) => ({ ...p, major: e.target.value }))}
                />
              </div>
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Grade", "Класс")}</label>
                <input
                  value={editForm.grade}
                  onChange={(e) => setEditForm((p) => ({ ...p, grade: e.target.value }))}
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Graduation Year", "Год выпуска")}</label>
                <input
                  type="number"
                  min="2020"
                  max="2040"
                  value={editForm.graduationYear}
                  onChange={(e) => setEditForm((p) => ({ ...p, graduationYear: e.target.value }))}
                />
              </div>
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Admission Cycle", "Цикл поступления")}</label>
                <WiseSelect
                  value={editForm.admissionCycleId}
                  onChange={(val) => setEditForm((p) => ({ ...p, admissionCycleId: val }))}
                  options={[
                    { value: "", label: tr("None", "Не выбран") },
                    ...cycles.map((c) => ({ value: c.id, label: c.name })),
                  ]}
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Group", "Группа")}</label>
                <WiseSelect
                  value={editForm.groupId}
                  onChange={(val) => setEditForm((p) => ({ ...p, groupId: val }))}
                  options={[
                    { value: "", label: tr("None", "Не выбрана") },
                    ...groups.map((g) => ({ value: g.id, label: g.name })),
                  ]}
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
                <span>{tr("Attention Reason (optional)", "Причина особого внимания")}</span>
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
                {editSaving ? tr("Saving...", "Сохранение...") : tr("Save changes", "Сохранить изменения")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {showArchiveConfirm && (
        <ConfirmDialog
          title={tr("Archive Student?", "Архивировать студента?")}
          message={tr(
            `Archiving ${student.name} revokes active sessions while preserving all historical data.`,
            `Архивация ${student.name} отзовёт активные сессии, сохранив всю историю.`,
          )}
          confirmLabel={tr("Archive", "Архивировать")}
          danger
          onCancel={() => setShowArchiveConfirm(false)}
          onConfirm={handleConfirmArchive}
        />
      )}

      <CredentialsRevealModal
        credentials={revealedCredentials}
        onClose={() => setRevealedCredentials(null)}
      />
    </div>
  );
}
