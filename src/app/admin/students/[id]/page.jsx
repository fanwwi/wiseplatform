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
  Plus,
  MessageSquareWarning,
  ShieldAlert,
  Lock,
  Archive,
  Send,
  X,
  RefreshCw,
} from "lucide-react";

import styles from "../../Admin.module.css";
import { ConfirmDialog, Modal, StatusBadge } from "../../components/AdminUI";
import { useLanguage } from "../../../../i18n/LanguageContext";
import { studentsApi } from "../../../../lib/services/studentsApi";
import { curatorsApi } from "../../../../lib/services/curatorsApi";
import { invitationsApi } from "../../../../lib/services/invitationsApi";

const profileTabs = [
  { id: "overview", en: "Overview", ru: "Обзор", icon: UserRound },
  { id: "curators", en: "Curators & History", ru: "Кураторы и история", icon: UserCheck },
  { id: "invitations", en: "Invitations", ru: "Приглашения", icon: Send },
  { id: "goals", en: "Goals & Plan", ru: "Цели и план", icon: Target },
  { id: "assignments", en: "Assignments", ru: "Задания", icon: ClipboardList },
  { id: "deadlines", en: "Deadlines", ru: "Дедлайны", icon: CalendarClock },
  { id: "documents", en: "Documents", ru: "Документы", icon: FileText },
  { id: "universities", en: "Universities", ru: "Университеты", icon: GraduationCap },
  { id: "issues", en: "Issues", ru: "Проблемы", icon: MessageSquareWarning },
  { id: "notes", en: "Internal Notes", ru: "Внутренние заметки", icon: StickyNote },
];

export default function AdminStudentProfilePage() {
  const params = useParams();
  const studentId = params?.id;
  const { tr, translateStatus } = useLanguage();

  const [student, setStudent] = useState(null);
  const [curators, setCurators] = useState([]);
  const [cycles, setCycles] = useState([]);
  const [groups, setGroups] = useState([]);
  const [curatorHistory, setCuratorHistory] = useState([]);
  const [invitations, setInvitations] = useState([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState(null);
  const [activeTab, setActiveTab] = useState("overview");
  const [reloadTick, setReloadTick] = useState(0);

  // Edit profile modal
  const [showEditModal, setShowEditModal] = useState(false);
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState("");
  const [editForm, setEditForm] = useState({
    fullName: "",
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
    admissionCycleId: "",
    groupId: "",
    attentionReason: "",
  });

  // Curator assignment state
  const [primarySelect, setPrimarySelect] = useState("");
  const [primaryReason, setPrimaryReason] = useState("");
  const [secondarySelect, setSecondarySelect] = useState("");
  const [curatorBusy, setCuratorBusy] = useState(false);

  // Invitation state
  const [inviteBusy, setInviteBusy] = useState(false);
  const [inviteHours, setInviteHours] = useState("72");

  // Notes state
  const [noteInput, setNoteInput] = useState("");
  const [noteAdminOnly, setNoteAdminOnly] = useState(false);
  const [noteBusy, setNoteBusy] = useState(false);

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
        const [detail, curatorsRes, settingsRes, historyRes, invitationsRes] =
          await Promise.all([
            studentsApi.getById(studentId),
            curatorsApi.list({ limit: 100, includeArchived: false }),
            studentsApi.getSettingsReference(),
            studentsApi.getCuratorHistory(studentId),
            invitationsApi.listForStudent(studentId),
          ]);
        if (!active) return;
        setStudent(detail);
        setPrimarySelect(detail.curatorId || "");
        setCurators(curatorsRes.data || []);
        setCycles(settingsRes?.cycles || []);
        setGroups(settingsRes?.groups || []);
        setCuratorHistory(historyRes || []);
        setInvitations(invitationsRes || []);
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
      admissionCycleId: student.admissionCycleId || "",
      groupId: student.groupId || "",
      attentionReason: student.attentionReason || "",
    });
    setShowEditModal(true);
  }

  async function handleEditSubmit(e) {
    e.preventDefault();
    if (!student) return;
    setEditSaving(true);
    setEditError("");
    try {
      await studentsApi.update(student.id, editForm);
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
        text: tr("Primary curator updated.", "Основной куратор обновлён."),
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

  async function handleAssignSecondary() {
    if (!student || !secondarySelect) return;
    setCuratorBusy(true);
    try {
      await studentsApi.assignSecondaryCurator(student.id, secondarySelect);
      setSecondarySelect("");
      setFeedback({
        type: "success",
        text: tr("Secondary (read-only) curator assigned.", "Дополнительный куратор назначен."),
      });
      await loadAll();
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : tr("Failed to assign secondary curator.", "Не удалось назначить дополнительного куратора."),
      });
    } finally {
      setCuratorBusy(false);
    }
  }

  async function handleRemoveSecondary(curatorId) {
    if (!student) return;
    setCuratorBusy(true);
    try {
      await studentsApi.removeSecondaryCurator(student.id, curatorId);
      setFeedback({
        type: "success",
        text: tr("Secondary curator removed (history preserved).", "Дополнительный куратор снят."),
      });
      await loadAll();
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : tr("Failed to remove secondary curator.", "Не удалось снять дополнительного куратора."),
      });
    } finally {
      setCuratorBusy(false);
    }
  }

  async function handleSendInvitation() {
    if (!student) return;
    setInviteBusy(true);
    try {
      const hoursNum = Number(inviteHours);
      const created = await invitationsApi.createForStudent(student.id, {
        expiresInHours:
          Number.isFinite(hoursNum) && hoursNum >= 1 && hoursNum <= 720
            ? hoursNum
            : 72,
      });
      if (created.mailDelivery?.isRealEmailDelivered) {
        setFeedback({
          type: "success",
          text: tr(
            `Activation invitation created and emailed to ${student.email}.`,
            `Приглашение создано и отправлено на ${student.email}.`,
          ),
        });
      } else {
        setFeedback({
          type: "warning",
          text: tr(
            `Activation invitation created for ${student.email}, but external SMTP email delivery is not configured (provider: ${created.mailDelivery?.provider || "console"}).`,
            `Приглашение для ${student.email} создано в системе, но внешняя SMTP-доставка email не настроена (провайдер: ${created.mailDelivery?.provider || "console"}).`,
          ),
        });
      }
      await loadAll();
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : tr("Could not create invitation.", "Не удалось создать приглашение."),
      });
    } finally {
      setInviteBusy(false);
    }
  }

  async function handleNoteSubmit(e) {
    e.preventDefault();
    if (!student || !noteInput.trim()) return;
    setNoteBusy(true);
    try {
      await studentsApi.createNote(student.id, {
        body: noteInput,
        adminOnly: noteAdminOnly,
      });
      setNoteInput("");
      setNoteAdminOnly(false);
      setFeedback({
        type: "success",
        text: tr("Internal note saved.", "Внутренняя заметка сохранена."),
      });
      await loadAll();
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

  if (loading) {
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
                ? "#fef2f2"
                : feedback.type === "warning"
                  ? "#fffbeb"
                  : "#ecfdf5",
            color:
              feedback.type === "error"
                ? "#991b1b"
                : feedback.type === "warning"
                  ? "#92400e"
                  : "#065f46",
            border:
              feedback.type === "error"
                ? "1px solid #fecaca"
                : feedback.type === "warning"
                  ? "1px solid #fde68a"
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
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 18,
            flexWrap: "wrap",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <div
              className={styles.avatarSm}
              style={{ width: 56, height: 56, fontSize: 18, borderRadius: 14 }}
            >
              {student.initials}
            </div>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <h1 style={{ margin: 0, fontSize: 22, color: "#172b4d", fontWeight: 750 }}>
                  {student.name}
                </h1>
                <StatusBadge value={student.status} />
                {student.cycle && (
                  <span className={`${styles.badge} ${styles.badgeBlue}`}>
                    {student.cycle}
                  </span>
                )}
                {!student.accountActivated && !student.isArchived && (
                  <span className={`${styles.badge} ${styles.badgeWarning}`}>
                    {tr("Pending Activation", "Ожидает активации")}
                  </span>
                )}
                {activeIssues.length > 0 && (
                  <span className={`${styles.badge} ${styles.badgeDanger}`}>
                    {tr(
                      `${activeIssues.length} active issue${activeIssues.length > 1 ? "s" : ""}`,
                      `Активных проблем: ${activeIssues.length}`,
                    )}
                  </span>
                )}
              </div>
              <p style={{ margin: "5px 0 0", color: "#64748b", fontSize: 13 }}>
                {student.major || tr("Undecided major", "Специальность не указана")} ·{" "}
                {tr("Target", "Цель")}: {student.targetCountry || "—"} ·{" "}
                {tr("Group", "Группа")}: {student.group || tr("None", "Без группы")}
              </p>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            <div style={{ textAlign: "right" }}>
              <span style={{ fontSize: 11, color: "#7d8ba0" }}>
                {tr("Weighted Progress", "Взвешенный прогресс")} ({confirmedGoalWeight}/{totalGoalWeight || 100}%)
              </span>
              <div style={{ fontSize: 22, fontWeight: 750, color: "#1769ea" }}>
                {student.progress}%
              </div>
            </div>

            {!student.isArchived && (
              <>
                <select
                  aria-label={tr("Quick assign primary curator", "Быстрое назначение основного куратора")}
                  className={styles.selectInput}
                  disabled={curatorBusy}
                  value={student.curatorId || ""}
                  onChange={(e) => {
                    if (e.target.value) {
                      void handleAssignPrimary(e.target.value);
                    }
                  }}
                >
                  <option value="">{tr("Select Primary Curator...", "Выберите основного куратора...")}</option>
                  {activeCurators.map((c) => (
                    <option key={c.id} value={c.id}>
                      {tr("Primary:", "Основной:")} {c.name}
                    </option>
                  ))}
                </select>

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
                  style={{ color: "#b91c1c" }}
                >
                  <Archive size={15} />
                  {tr("Archive", "Архив")}
                </button>
              </>
            )}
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
                <span style={{ color: "#7d8ba0", fontSize: 13 }}>{tr("Primary Curator", "Основной куратор")}</span>
                {student.primaryCurator ? (
                  <strong style={{ fontSize: 13, color: "#1769ea" }}>
                    {student.primaryCurator.curatorName}
                  </strong>
                ) : (
                  <strong style={{ fontSize: 13, color: "#d94a4a" }}>
                    {tr("Unassigned", "Не назначен")}
                  </strong>
                )}
              </div>
              <div className={styles.listRow}>
                <span style={{ color: "#7d8ba0", fontSize: 13 }}>{tr("Secondary Curators", "Доп. кураторы")}</span>
                <strong style={{ fontSize: 13 }}>
                  {student.secondaryCurators?.length > 0
                    ? student.secondaryCurators.map((s) => s.curatorName).join(", ")
                    : "—"}
                </strong>
              </div>
              <div className={styles.listRow}>
                <span style={{ color: "#7d8ba0", fontSize: 13 }}>{tr("Account Status", "Статус аккаунта")}</span>
                <strong style={{ fontSize: 13 }}>
                  {student.accountActivated
                    ? tr("Activated", "Активирован")
                    : tr("Pending Invitation Activation", "Ожидает активации по приглашению")}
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
                <span style={{ color: "#7d8ba0", fontSize: 13 }}>{tr("Grade / Graduation Year", "Класс / Год выпуска")}</span>
                <strong style={{ fontSize: 13 }}>
                  {[student.grade, student.graduationYear].filter(Boolean).join(" · ") || "—"}
                </strong>
              </div>
              <div className={styles.listRow}>
                <span style={{ color: "#7d8ba0", fontSize: 13 }}>GPA</span>
                <strong style={{ fontSize: 13 }}>
                  {student.gpa || "—"}
                  {student.gradingScale ? ` (${student.gradingScale})` : ""}
                </strong>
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
              <div className={styles.listRow}>
                <span style={{ color: "#7d8ba0", fontSize: 13 }}>{tr("Universities Tracked", "Университеты")}</span>
                <strong style={{ fontSize: 13 }}>{student.universities?.length || 0}</strong>
              </div>
              {student.attentionReason && (
                <div className={styles.listRow}>
                  <span style={{ color: "#b45309", fontSize: 13 }}>{tr("Attention Reason", "Требует внимания")}</span>
                  <strong style={{ fontSize: 13, color: "#b45309" }}>{student.attentionReason}</strong>
                </div>
              )}
            </div>
          </section>
        </div>
      )}

      {/* TAB: CURATORS & HISTORY */}
      {activeTab === "curators" && (
        <div className={styles.twoColGrid}>
          <section className={styles.panel}>
            <div className={styles.panelHeader}>
              <div>
                <h2>{tr("Curator Assignments", "Назначение кураторов")}</h2>
                <p>{tr("Assign one Primary Curator (full access) and optional Secondary Curators (read-only)", "Основной куратор (полный доступ) и дополнительные (только чтение)")}</p>
              </div>
            </div>

            {!student.isArchived && (
              <>
                <div className={styles.formField}>
                  <label>{tr("Primary Curator", "Основной куратор")}</label>
                  <select
                    value={primarySelect}
                    onChange={(e) => setPrimarySelect(e.target.value)}
                    disabled={curatorBusy}
                  >
                    <option value="">{tr("Select curator...", "Выберите куратора...")}</option>
                    {activeCurators.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.workload.activePrimaryCount}/{c.capacity})
                      </option>
                    ))}
                  </select>
                </div>
                <div className={styles.formField}>
                  <label>{tr("Reason (optional)", "Причина (необязательно)")}</label>
                  <input
                    value={primaryReason}
                    onChange={(e) => setPrimaryReason(e.target.value)}
                    placeholder={tr("e.g. Specialization match", "напр. Соответствие специализации")}
                  />
                </div>
                <button
                  type="button"
                  className={styles.primaryButton}
                  disabled={curatorBusy || !primarySelect || primarySelect === student.curatorId}
                  onClick={() => handleAssignPrimary(primarySelect)}
                >
                  {tr("Assign Primary Curator", "Назначить основного куратора")}
                </button>

                <hr style={{ margin: "20px 0", border: 0, borderTop: "1px solid #e8edf5" }} />

                <strong style={{ display: "block", fontSize: 13.5, marginBottom: 8 }}>
                  {tr("Secondary Curators (Read-Only)", "Дополнительные кураторы (только чтение)")}
                </strong>

                <div className={styles.listStack} style={{ marginBottom: 12 }}>
                  {(student.secondaryCurators || []).length === 0 ? (
                    <p style={{ fontSize: 13, color: "#7d8ba0", margin: 0 }}>
                      {tr("No active secondary curators.", "Активных дополнительных кураторов нет.")}
                    </p>
                  ) : (
                    student.secondaryCurators.map((sc) => (
                      <div className={styles.listRow} key={sc.curatorId}>
                        <span>
                          <strong>{sc.curatorName}</strong>{" "}
                          <span style={{ color: "#64748b", fontSize: 12 }}>({sc.curatorEmail})</span>
                        </span>
                        <button
                          type="button"
                          className={styles.smallButton}
                          disabled={curatorBusy}
                          onClick={() => handleRemoveSecondary(sc.curatorId)}
                        >
                          {tr("Remove", "Снять")}
                        </button>
                      </div>
                    ))
                  )}
                </div>

                <div style={{ display: "flex", gap: 8 }}>
                  <select
                    className={styles.selectInput}
                    style={{ flex: 1 }}
                    value={secondarySelect}
                    onChange={(e) => setSecondarySelect(e.target.value)}
                    disabled={curatorBusy}
                  >
                    <option value="">{tr("Choose secondary curator...", "Выберите дополнительного куратора...")}</option>
                    {activeCurators
                      .filter(
                        (c) =>
                          c.id !== student.curatorId &&
                          !(student.secondaryCurators || []).some((sc) => sc.curatorId === c.id),
                      )
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                  </select>
                  <button
                    type="button"
                    className={styles.secondaryButton}
                    disabled={curatorBusy || !secondarySelect}
                    onClick={handleAssignSecondary}
                  >
                    <Plus size={14} />
                    {tr("Assign", "Добавить")}
                  </button>
                </div>
              </>
            )}
          </section>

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
              <p style={{ fontSize: 13, color: "#7d8ba0" }}>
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
                        <div style={{ fontSize: 12, color: "#64748b", marginTop: 4 }}>
                          {item.unassignReason}
                        </div>
                      )}
                    </div>
                    <span style={{ fontSize: 12, color: "#64748b", whiteSpace: "nowrap" }}>
                      {item.assignedAt ? String(item.assignedAt).slice(0, 10) : "—"}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB: INVITATIONS */}
      {activeTab === "invitations" && (
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <div>
              <h2>{tr("Student Account Invitations", "Приглашения для активации аккаунта")}</h2>
              <p>
                {tr(
                  "Issue secure single-use activation invitations (requires an active Primary Curator). Raw tokens are never exposed in UI or logs.",
                  "Выпуск одноразовых приглашений для активации аккаунта (требуется активный основной куратор). Токены никогда не отображаются в интерфейсе.",
                )}
              </p>
            </div>
            {!student.isArchived && !student.accountActivated && (
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <select
                  aria-label={tr("Expiration window", "Срок действия")}
                  className={styles.selectInput}
                  value={inviteHours}
                  onChange={(e) => setInviteHours(e.target.value)}
                >
                  <option value="24">{tr("24 hours", "24 часа")}</option>
                  <option value="72">{tr("72 hours", "72 часа")}</option>
                  <option value="168">{tr("7 days", "7 дней")}</option>
                </select>
                <button
                  type="button"
                  className={styles.primaryButton}
                  disabled={inviteBusy || !student.primaryCurator}
                  onClick={handleSendInvitation}
                >
                  <Send size={14} />
                  {inviteBusy
                    ? tr("Creating...", "Создание...")
                    : tr("Create Invitation", "Создать приглашение")}
                </button>
              </div>
            )}
          </div>

          {!student.primaryCurator && !student.accountActivated && !student.isArchived && (
            <div
              style={{
                marginBottom: 14,
                padding: "10px 14px",
                borderRadius: 10,
                background: "#fffbeb",
                border: "1px solid #fde68a",
                color: "#92400e",
                fontSize: 13,
              }}
            >
              {tr(
                "Assign a Primary Curator before creating a student activation invitation.",
                "Назначьте основного куратора перед созданием приглашения для студента.",
              )}
            </div>
          )}

          {invitations.length === 0 ? (
            <div className={styles.emptyState}>
              <Send size={28} />
              <h3>{tr("No invitations issued yet", "Приглашения ещё не создавались")}</h3>
            </div>
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>{tr("Recipient", "Получатель")}</th>
                    <th>{tr("Status", "Статус")}</th>
                    <th>{tr("Sent At", "Создано")}</th>
                    <th>{tr("Expires At", "Истекает")}</th>
                    <th>{tr("Invited By", "Выдал")}</th>
                    <th>{tr("Notes", "Примечание")}</th>
                  </tr>
                </thead>
                <tbody>
                  {invitations.map((inv) => (
                    <tr key={inv.id}>
                      <td>{inv.email}</td>
                      <td>
                        <StatusBadge value={inv.status} />
                      </td>
                      <td>{inv.sentAt ? String(inv.sentAt).slice(0, 16).replace("T", " ") : "—"}</td>
                      <td>{inv.expiresAt ? String(inv.expiresAt).slice(0, 16).replace("T", " ") : "—"}</td>
                      <td>{inv.invitedBy?.fullName || "Admin"}</td>
                      <td style={{ fontSize: 12, color: "#64748b" }}>
                        {inv.acceptedAt
                          ? tr(`Activated ${String(inv.acceptedAt).slice(0, 10)}`, `Активирован ${String(inv.acceptedAt).slice(0, 10)}`)
                          : inv.revokedReason || "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* TAB: GOALS */}
      {activeTab === "goals" && (
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <div>
              <h2>{tr("Goals & Individual Plan", "Цели и индивидуальный план")}</h2>
              <p>{tr("Live goals loaded from PostgreSQL (full goal editing connects in Phase 3)", "Актуальные цели из БД (управление целями подключается на Phase 3)")}</p>
            </div>
          </div>
          {student.goals.length === 0 ? (
            <div className={styles.emptyState}>
              <Target size={28} />
              <h3>{tr("No goals recorded yet", "Цели пока не созданы")}</h3>
            </div>
          ) : (
            <div className={styles.listStack}>
              {student.goals.map((g) => (
                <div className={styles.listRow} key={g.id}>
                  <div>
                    <strong style={{ fontSize: 14 }}>{g.title}</strong>
                    <div style={{ fontSize: 12.5, color: "#64748b" }}>
                      {translateStatus(g.stage)} · {tr("Weight:", "Вес:")} {g.weight}% · {tr("Target:", "Срок:")} {g.targetDate || "—"}
                    </div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <span style={{ fontWeight: 600, fontSize: 13 }}>{g.progress}%</span>
                    <StatusBadge value={g.status} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* TAB: ASSIGNMENTS */}
      {activeTab === "assignments" && (
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <div>
              <h2>{tr("Assignments", "Задания")}</h2>
              <p>{tr("Live student assignments from PostgreSQL", "Актуальные задания студента из БД")}</p>
            </div>
          </div>
          {student.assignments.length === 0 ? (
            <div className={styles.emptyState}>
              <ClipboardList size={28} />
              <h3>{tr("No assignments yet", "Заданий пока нет")}</h3>
            </div>
          ) : (
            <div className={styles.listStack}>
              {student.assignments.map((a) => (
                <div className={styles.listRow} key={a.id}>
                  <div>
                    <strong style={{ fontSize: 14 }}>{a.title}</strong>
                    <div style={{ fontSize: 12.5, color: "#64748b" }}>
                      {a.category} · {tr("Due:", "Срок:")} {a.deadline || "—"}
                    </div>
                  </div>
                  <StatusBadge value={a.status} />
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* TAB: DEADLINES */}
      {activeTab === "deadlines" && (
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <div>
              <h2>{tr("Deadlines", "Дедлайны")}</h2>
              <p>{tr("Live deadlines tracked for this student", "Дедлайны студента из БД")}</p>
            </div>
          </div>
          {student.deadlines.length === 0 ? (
            <div className={styles.emptyState}>
              <CalendarClock size={28} />
              <h3>{tr("No deadlines recorded", "Дедлайнов пока нет")}</h3>
            </div>
          ) : (
            <div className={styles.listStack}>
              {student.deadlines.map((d) => (
                <div className={styles.listRow} key={d.id}>
                  <div>
                    <strong style={{ fontSize: 14 }}>{d.title}</strong>
                    <div style={{ fontSize: 12.5, color: "#64748b" }}>
                      {d.category} · {d.date || "—"}
                    </div>
                  </div>
                  <StatusBadge value={d.completed ? "Completed" : "In Progress"} />
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* TAB: DOCUMENTS */}
      {activeTab === "documents" && (
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <div>
              <h2>{tr("Documents", "Документы")}</h2>
              <p>{tr("Uploaded student documents from PostgreSQL", "Загруженные документы студента")}</p>
            </div>
          </div>
          {student.documents.length === 0 ? (
            <div className={styles.emptyState}>
              <FileText size={28} />
              <h3>{tr("No documents uploaded yet", "Документы ещё не загружены")}</h3>
            </div>
          ) : (
            <div className={styles.listStack}>
              {student.documents.map((doc) => (
                <div className={styles.listRow} key={doc.id}>
                  <div>
                    <strong style={{ fontSize: 14 }}>{doc.name}</strong>
                    <div style={{ fontSize: 12.5, color: "#64748b" }}>
                      {doc.type} · {doc.uploadedAt || "—"}
                    </div>
                  </div>
                  <StatusBadge value={doc.status} />
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* TAB: UNIVERSITIES */}
      {activeTab === "universities" && (
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <div>
              <h2>{tr("University Applications", "Заявки в университеты")}</h2>
              <p>{tr("Live applications from PostgreSQL (full application management connects in Phase 3)", "Актуальные заявки из БД")}</p>
            </div>
          </div>
          {student.universities.length === 0 ? (
            <div className={styles.emptyState}>
              <GraduationCap size={28} />
              <h3>{tr("No university applications yet", "Заявок в университеты пока нет")}</h3>
            </div>
          ) : (
            <div className={styles.listStack}>
              {student.universities.map((u) => (
                <div className={styles.listRow} key={u.id}>
                  <div>
                    <strong style={{ fontSize: 14 }}>{u.name}</strong>
                    <div style={{ fontSize: 12.5, color: "#64748b" }}>
                      {[u.country, u.intendedProgram, u.applicationType].filter(Boolean).join(" · ")}
                    </div>
                  </div>
                  <StatusBadge value={u.status} />
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* TAB: ISSUES */}
      {activeTab === "issues" && (
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <div>
              <h2>{tr("Issues & Escalations", "Проблемы и эскалации")}</h2>
              <p>{tr("Staff-only issue records from PostgreSQL", "Служебные записи о проблемах студента")}</p>
            </div>
          </div>
          {student.issues.length === 0 ? (
            <div className={styles.emptyState}>
              <MessageSquareWarning size={28} />
              <h3>{tr("No issues logged", "Проблем не зафиксировано")}</h3>
            </div>
          ) : (
            <div className={styles.listStack}>
              {student.issues.map((iss) => (
                <div className={styles.listRow} key={iss.id}>
                  <div>
                    <strong style={{ fontSize: 14 }}>{iss.title}</strong>
                    <div style={{ fontSize: 12.5, color: "#64748b" }}>
                      {iss.category} · {iss.severity} · {iss.createdAt}
                    </div>
                  </div>
                  <StatusBadge value={iss.status} />
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* TAB: INTERNAL NOTES (LIVE API) */}
      {activeTab === "notes" && (
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <div>
              <h2>{tr("Internal Staff Notes", "Внутренние заметки персонала")}</h2>
              <p>{tr("Hidden from students. Admin-only notes are also hidden from curators.", "Скрыты от студентов. Заметки «Только для админа» также скрыты от кураторов.")}</p>
            </div>
          </div>

          {!student.isArchived && (
            <form onSubmit={handleNoteSubmit} style={{ marginBottom: 18 }}>
              <div className={styles.formField}>
                <textarea
                  rows={3}
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  placeholder={tr("Write an internal staff note...", "Напишите внутреннюю заметку...")}
                  required
                />
              </div>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
                <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13, color: "#334155", cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={noteAdminOnly}
                    onChange={(e) => setNoteAdminOnly(e.target.checked)}
                  />
                  <Lock size={13} />
                  {tr("Admin-only confidential note (hidden from curators)", "Только для админа (скрыто от кураторов)")}
                </label>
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
              <h3>{tr("No internal notes yet", "Внутренних заметок пока нет")}</h3>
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
                    background: n.adminOnly ? "#fff8f1" : "#fbfdff",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6, fontSize: 12, color: "#64748b" }}>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                      <strong style={{ color: "#172b4d" }}>{n.author}</strong> ({n.role})
                      {n.adminOnly && (
                        <span className={`${styles.badge} ${styles.badgeWarning}`}>
                          <Lock size={10} style={{ marginRight: 3 }} />
                          {tr("Admin only", "Только админ")}
                        </span>
                      )}
                    </span>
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

      {/* Edit Profile Modal */}
      {showEditModal && (
        <Modal
          title={tr(`Edit Student — ${student.name}`, `Редактировать студента — ${student.name}`)}
          subtitle={tr("Updates student profile fields directly via PATCH /api/v1/students/:id", "Обновление профиля через PATCH /api/v1/students/:id")}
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
                <label>{tr("Target Country", "Целевая страна")}</label>
                <input
                  value={editForm.targetCountry}
                  onChange={(e) => setEditForm((p) => ({ ...p, targetCountry: e.target.value }))}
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
                <select
                  value={editForm.admissionCycleId}
                  onChange={(e) => setEditForm((p) => ({ ...p, admissionCycleId: e.target.value }))}
                >
                  <option value="">{tr("None", "Не выбран")}</option>
                  {cycles.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
              <div className={styles.formField}>
                <label>{tr("Group", "Группа")}</label>
                <select
                  value={editForm.groupId}
                  onChange={(e) => setEditForm((p) => ({ ...p, groupId: e.target.value }))}
                >
                  <option value="">{tr("None", "Не выбрана")}</option>
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>{g.name}</option>
                  ))}
                </select>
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
              <label>{tr("Attention Reason (optional)", "Причина особого внимания")}</label>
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
            `Archiving ${student.name} revokes active tokens and pending invitations while preserving all historical data.`,
            `Архивация ${student.name} отзовёт активные сессии и приглашения, сохранив всю историю.`,
          )}
          confirmLabel={tr("Archive", "Архивировать")}
          danger
          onCancel={() => setShowArchiveConfirm(false)}
          onConfirm={handleConfirmArchive}
        />
      )}
    </div>
  );
}
