"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  UserCog,
  Users,
  TrendingUp,
  Clock3,
  AlertCircle,
  Pencil,
  Power,
  UserPlus,
  UserMinus,
  ArrowRightLeft,
  RefreshCw,
  ShieldAlert,
  KeyRound,
  Mail,
  Phone,
  Globe2,
  History,
  X,
  ClipboardList,
  CalendarClock,
  BarChart3,
  BookOpen,
} from "lucide-react";

import styles from "../../Admin.module.css";
import { ConfirmDialog, Modal, StatusBadge } from "../../components/AdminUI";
import { useLanguage } from "../../../../i18n/LanguageContext";
import { mentorsApi } from "../../../../lib/services/mentorsApi";
import { studentsApi } from "../../../../lib/services/studentsApi";
import { assignmentsApi } from "../../../../lib/services/assignmentsApi";
import { meetingsApi } from "../../../../lib/services/meetingsApi";
import { deadlinesApi } from "../../../../lib/services/deadlinesApi";
import { formatDateTime } from "../../../../lib/formatters";
import PresenceBadge from "../../../../components/common/PresenceBadge";
import { RoadmapStatusBadge } from "../../../../components/common/RoadmapBadge";
import CredentialsRevealModal from "../../../../components/common/CredentialsRevealModal";
import WiseSelect from "../../../../components/common/WiseSelect";
import StaffMemberLearningAccessEditor from "../../../../components/learning/components/StaffMemberLearningAccessEditor/StaffMemberLearningAccessEditor";

export default function AdminMentorProfilePage() {
  const params = useParams();
  const mentorId = params?.id;
  const { tr } = useLanguage();

  const [mentor, setMentor] = useState(null);
  const [workload, setWorkload] = useState(null);
  const [allMentors, setAllMentors] = useState([]);
  const [activeStudents, setActiveStudents] = useState([]);
  const [mentorAssignments, setMentorAssignments] = useState([]);
  const [mentorMeetings, setMentorMeetings] = useState([]);
  const [mentorDeadlines, setMentorDeadlines] = useState([]);
  const [activeTab, setActiveTab] = useState("overview"); // overview | assignments | meetings | deadlines

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState(null);
  const [reloadTick, setReloadTick] = useState(0);

  // Edit profile modal
  const [showEditModal, setShowEditModal] = useState(false);
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState("");
  const [editForm, setEditForm] = useState({
    fullName: "",
    email: "",
    phone: "",
    specialization: "",
    region: "",
    capacity: 50,
    status: "ACTIVE",
    bio: "",
  });

  // Assign students modal
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [selectedStudentIds, setSelectedStudentIds] = useState([]);
  const [assignReason, setAssignReason] = useState("");
  const [assignBusy, setAssignBusy] = useState(false);
  const [assignError, setAssignError] = useState("");

  // Reassign student modal
  const [reassignTarget, setReassignTarget] = useState(null);
  const [reassignMentorId, setReassignMentorId] = useState("");
  const [reassignReason, setReassignReason] = useState("");
  const [reassignBusy, setReassignBusy] = useState(false);
  const [reassignError, setReassignError] = useState("");

  // Remove student confirm & credentials
  const [removeTarget, setRemoveTarget] = useState(null);
  const [revealedCredentials, setRevealedCredentials] = useState(null);

  useEffect(() => {
    if (!feedback) return;
    const t = setTimeout(() => setFeedback(null), 6500);
    return () => clearTimeout(t);
  }, [feedback]);

  const reload = useCallback(() => {
    setLoading(true);
    setReloadTick((n) => n + 1);
  }, []);

  useEffect(() => {
    if (!mentorId) return;
    let active = true;
    async function load() {
      try {
        const [
          detail,
          wl,
          mentorsRes,
          studentsRes,
          assignRes,
          mtgRes,
          dlRes,
        ] = await Promise.all([
          mentorsApi.getById(mentorId),
          mentorsApi.getWorkload(mentorId),
          mentorsApi.list({ page: 1, limit: 100, includeArchived: false }),
          studentsApi.list({ page: 1, limit: 100, status: "ACTIVE" }),
          assignmentsApi.list({ mentorId, limit: 50 }).catch(() => ({ data: [] })),
          meetingsApi.list({ mentorId, limit: 50 }).catch(() => ({ data: [] })),
          deadlinesApi.list({ mentorId, limit: 50 }).catch(() => ({ data: [] })),
        ]);
        if (!active) return;
        setMentor(detail);
        setWorkload(wl);
        setAllMentors(mentorsRes.data || []);
        setActiveStudents(studentsRes.data || []);
        setMentorAssignments(assignRes.data || []);
        setMentorMeetings(mtgRes.data || []);
        setMentorDeadlines(dlRes.data || []);
        setError("");
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : tr("Failed to load mentor profile.", "Не удалось загрузить профиль ментора."),
        );
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [mentorId, reloadTick, tr]);

  function openEdit() {
    if (!mentor) return;
    setEditError("");
    setEditForm({
      fullName: mentor.fullName || "",
      email: mentor.email || "",
      phone: mentor.phone || "",
      specialization: mentor.specialization || "",
      region: mentor.region || "",
      capacity: mentor.capacity ?? 50,
      status: mentor.rawStatus || "ACTIVE",
      bio: mentor.bio || "",
    });
    setShowEditModal(true);
  }

  async function handleEditSubmit(e) {
    e.preventDefault();
    if (!mentor) return;
    setEditSaving(true);
    setEditError("");
    try {
      await mentorsApi.update(mentor.id, {
        ...editForm,
        capacity: Number(editForm.capacity) || 50,
      });
      setShowEditModal(false);
      setFeedback({
        type: "success",
        text: tr("Mentor profile updated.", "Профиль ментора обновлён."),
      });
      reload();
    } catch (err) {
      setEditError(
        err instanceof Error
          ? err.message
          : tr("Could not update mentor.", "Не удалось обновить ментора."),
      );
    } finally {
      setEditSaving(false);
    }
  }

  async function handleToggleActive() {
    if (!mentor) return;
    const shouldActivate =
      mentor.rawStatus === "PENDING" || mentor.rawStatus === "INACTIVE";
    try {
      if (shouldActivate) {
        await mentorsApi.activate(mentor.id);
      } else {
        await mentorsApi.deactivate(mentor.id);
      }
      setFeedback({
        type: "success",
        text: shouldActivate
          ? tr("Mentor account activated.", "Аккаунт ментора активирован.")
          : tr("Mentor account deactivated.", "Аккаунт ментора деактивирован."),
      });
      reload();
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : tr("Status update failed.", "Не удалось обновить статус."),
      });
    }
  }

  async function handleAssignStudents(e) {
    e.preventDefault();
    if (!mentor || selectedStudentIds.length === 0) return;
    setAssignBusy(true);
    setAssignError("");
    try {
      const res = await mentorsApi.assignStudents(mentor.id, {
        studentIds: selectedStudentIds,
        reason: assignReason || undefined,
      });
      setShowAssignModal(false);
      setSelectedStudentIds([]);
      setAssignReason("");
      setFeedback({
        type: "success",
        text: tr(
          `Assigned ${res.assignedCount ?? selectedStudentIds.length} student(s).`,
          `Назначено студентов: ${res.assignedCount ?? selectedStudentIds.length}.`,
        ),
      });
      reload();
    } catch (err) {
      setAssignError(
        err instanceof Error
          ? err.message
          : tr("Could not assign students.", "Не удалось назначить студентов."),
      );
    } finally {
      setAssignBusy(false);
    }
  }

  async function handleRemoveStudent() {
    if (!mentor || !removeTarget) return;
    try {
      await mentorsApi.unassignStudent(
        mentor.id,
        removeTarget.id,
        "Removed from mentor profile by Admin",
      );
      setRemoveTarget(null);
      setFeedback({
        type: "success",
        text: tr(
          `Removed ${removeTarget.name} from ${mentor.name}.`,
          `Студент ${removeTarget.name} откреплён от ментора ${mentor.name}.`,
        ),
      });
      reload();
    } catch (err) {
      setRemoveTarget(null);
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : tr("Could not remove student.", "Не удалось открепить студента."),
      });
    }
  }

  async function handleReassignStudent(e) {
    e.preventDefault();
    if (!reassignTarget || !reassignMentorId) return;
    setReassignBusy(true);
    setReassignError("");
    try {
      await studentsApi.assignMentor(reassignTarget.id, {
        mentorId: reassignMentorId,
        reason: reassignReason || "Reassigned by Admin",
      });
      setReassignTarget(null);
      setReassignMentorId("");
      setReassignReason("");
      setFeedback({
        type: "success",
        text: tr(
          `Reassigned ${reassignTarget.name} to the new mentor.`,
          `Студент ${reassignTarget.name} переназначен новому ментору.`,
        ),
      });
      reload();
    } catch (err) {
      setReassignError(
        err instanceof Error
          ? err.message
          : tr("Could not reassign student.", "Не удалось переназначить студента."),
      );
    } finally {
      setReassignBusy(false);
    }
  }

  if (loading && !mentor) {
    return (
      <div className={styles.panel}>
        <div className={styles.emptyState}>
          <UserCog size={30} />
          <h3>{tr("Loading mentor profile...", "Загрузка профиля ментора...")}</h3>
        </div>
      </div>
    );
  }

  if (error || !mentor) {
    return (
      <div className={styles.panel}>
        <div className={styles.emptyState}>
          <ShieldAlert size={30} />
          <h3>{tr("Mentor profile unavailable", "Профиль ментора недоступен")}</h3>
          <p>{error}</p>
          <Link href="/admin/mentors" className={styles.primaryButton}>
            <ArrowLeft size={15} />
            {tr("Back to Mentors", "Назад к менторам")}
          </Link>
        </div>
      </div>
    );
  }

  const assignedStudentIdSet = new Set(
    (mentor.studentAssignments || []).map((a) => a.student?.id).filter(Boolean),
  );
  const otherActiveMentors = allMentors.filter(
    (m) => m.id !== mentor.id && m.rawStatus === "ACTIVE" && !m.isArchived,
  );
  const isPendingOrInactive =
    mentor.rawStatus === "PENDING" || mentor.rawStatus === "INACTIVE";

  return (
    <div>
      <div style={{ marginBottom: 14, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <Link href="/admin/mentors" className={styles.viewAll}>
          <ArrowLeft size={15} />
          {tr("Back to Mentors", "Назад к менторам")}
        </Link>
        <button type="button" className={styles.smallButton} onClick={reload}>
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

      {/* Profile Header */}
      <section className={styles.panel} style={{ marginBottom: 18 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16, flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <div className={styles.avatarSm} style={{ width: 56, height: 56, fontSize: 18, borderRadius: 14 }}>
              {mentor.initials}
            </div>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <h1 style={{ margin: 0, fontSize: 22, color: "var(--wise-navy)" }}>
                  {mentor.name}
                </h1>
                <span className={`${styles.badge} ${styles.badgeBlue}`}>
                  {tr("Mentor", "Ментор")}
                </span>
                <StatusBadge value={mentor.isArchived ? "Archived" : mentor.status} />
                <PresenceBadge presence={mentor.presence} lastSeenAt={mentor.lastSeenAt} />
              </div>
              <div style={{ display: "flex", gap: 14, flexWrap: "wrap", marginTop: 6, fontSize: 13, color: "var(--wise-muted)" }}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                  <Mail size={13} /> {mentor.email}
                </span>
                {mentor.phone && (
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                    <Phone size={13} /> {mentor.phone}
                  </span>
                )}
                {mentor.region && (
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                    <Globe2 size={13} /> {mentor.region}
                  </span>
                )}
              </div>
            </div>
          </div>

          {!mentor.isArchived && (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <Link href="/admin/statistics" className={styles.secondaryButton}>
                <BarChart3 size={14} />
                {tr("Statistics", "Статистика")}
              </Link>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={handleToggleActive}
              >
                <Power size={14} />
                {isPendingOrInactive
                  ? tr("Activate Account", "Активировать")
                  : tr("Deactivate", "Деактивировать")}
              </button>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={async () => {
                  try {
                    const creds = await mentorsApi.getCredentials(mentor.id);
                    if (!creds?.password) {
                      setFeedback({
                        type: "error",
                        text: tr("No stored password available.", "Сохранённый пароль отсутствует."),
                      });
                      return;
                    }
                    setRevealedCredentials({ ...creds, role: "MENTOR" });
                  } catch (err) {
                    setFeedback({
                      type: "error",
                      text: err instanceof Error ? err.message : tr("Failed to load password.", "Ошибка загрузки пароля."),
                    });
                  }
                }}
              >
                <KeyRound size={14} />
                {tr("Password", "Пароль")}
              </button>
              <button type="button" className={styles.primaryButton} onClick={openEdit}>
                <Pencil size={14} />
                {tr("Edit Profile", "Редактировать")}
              </button>
            </div>
          )}
        </div>

        {mentor.bio && (
          <p style={{ marginTop: 14, marginBottom: 0, fontSize: 13.5, color: "var(--wise-text-secondary)", lineHeight: 1.55 }}>
            {mentor.bio}
          </p>
        )}
      </section>

      {/* Workload & Activity Stats */}
      <section className={styles.statsGrid4}>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.primary}`}>
            <Users size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Assigned Students", "Назначено студентов")}</span>
            <strong>
              {workload?.activeStudentCount ?? 0} / {mentor.capacity}
            </strong>
            <small style={{ color: "var(--wise-muted)", fontSize: 11.5 }}>
              {tr("Utilization", "Загрузка")}: {workload?.workloadUtilizationPercent ?? 0}%
            </small>
          </div>
        </div>

        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.success}`}>
            <TrendingUp size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Avg Student Progress", "Средний прогресс")}</span>
            <strong>{workload?.averageStudentProgressPercent ?? 0}%</strong>
          </div>
        </div>

        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.warning}`}>
            <Clock3 size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Pending Reviews", "На проверке")}</span>
            <strong>{workload?.pendingReviewsCount ?? 0}</strong>
          </div>
        </div>

        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.danger}`}>
            <AlertCircle size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Overdue Tasks", "Просрочено задач")}</span>
            <strong>{workload?.overdueAssignmentsCount ?? 0}</strong>
          </div>
        </div>
      </section>

      {/* Mentor Management Tabs: Overview | Assignments | Meetings | Deadlines */}
      <div className={styles.tabsBar} style={{ marginBottom: 18 }}>
        {[
          {
            id: "overview",
            icon: Users,
            label: tr("Students & Activity", "Студенты и активность"),
            count: (mentor.studentAssignments || []).length,
          },
          {
            id: "assignments",
            icon: ClipboardList,
            label: tr("Mentor Assignments", "Задания ментора"),
            count: mentorAssignments.length,
          },
          {
            id: "meetings",
            icon: CalendarClock,
            label: tr("Mentor Meetings", "Встречи ментора"),
            count: mentorMeetings.length,
          },
          {
            id: "deadlines",
            icon: Clock3,
            label: tr("Mentor Deadlines", "Дедлайны ментора"),
            count: mentorDeadlines.length,
          },
          {
            id: "learning-access",
            icon: BookOpen,
            label: tr("Learning Library Access", "Доступ к библиотеке"),
            count: null,
          },
        ].map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              className={`${styles.tabBtn} ${activeTab === tab.id ? styles.tabBtnActive : ""}`}
              onClick={() => setActiveTab(tab.id)}
            >
              <Icon size={14} />
              {tab.label}
              {tab.count !== null && (
                <span className={styles.filterCount}>{tab.count}</span>
              )}
            </button>
          );
        })}
      </div>

      {activeTab === "overview" && (
      <div className={styles.twoColGrid}>
        {/* Assigned Students with Assign / Reassign / Remove */}
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <div>
              <h2>{tr("Assigned Students", "Назначенные студенты")}</h2>
              <p>
                {tr(
                  "Manage this mentor's roster without affecting student Curator assignments.",
                  "Управляйте списком студентов ментора без изменения кураторов.",
                )}
              </p>
            </div>
            {!mentor.isArchived && mentor.rawStatus === "ACTIVE" && (
              <button
                type="button"
                className={styles.primaryButton}
                onClick={() => {
                  setSelectedStudentIds([]);
                  setAssignReason("");
                  setShowAssignModal(true);
                }}
              >
                <UserPlus size={14} />
                {tr("Assign Students", "Назначить")}
              </button>
            )}
          </div>

          {(mentor.studentAssignments || []).length === 0 ? (
            <div className={styles.emptyState}>
              <Users size={26} />
              <p>{tr("No students currently assigned to this mentor.", "У этого ментора пока нет назначенных студентов.")}</p>
            </div>
          ) : (
            <div className={styles.listStack}>
              {mentor.studentAssignments.map((a) => {
                const stu = a.student;
                if (!stu) return null;
                return (
                  <div key={a.assignmentId} className={styles.listRow} style={{ alignItems: "center", gap: 10 }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <Link
                          href={`/admin/students/${stu.id}`}
                          style={{ fontWeight: 650, color: "var(--wise-accent-text)", textDecoration: "none" }}
                        >
                          {stu.name}
                        </Link>
                        <RoadmapStatusBadge roadmapUrl={stu.roadmapUrl} compact />
                      </div>
                      <div style={{ fontSize: 12, color: "var(--wise-muted)", marginTop: 2 }}>
                        {stu.email} · {tr("Progress", "Прогресс")}: {stu.progress}%
                      </div>
                    </div>

                    <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
                      {otherActiveMentors.length > 0 && (
                        <button
                          type="button"
                          className={styles.smallButton}
                          title={tr("Reassign to another mentor", "Переназначить другому ментору")}
                          onClick={() => {
                            setReassignTarget(stu);
                            setReassignMentorId(otherActiveMentors[0]?.id || "");
                            setReassignReason("");
                          }}
                        >
                          <ArrowRightLeft size={12} />
                          {tr("Reassign", "Переназначить")}
                        </button>
                      )}
                      <button
                        type="button"
                        className={`${styles.iconActionBtn} ${styles.iconActionDanger}`}
                        title={tr("Remove student from mentor", "Открепить от ментора")}
                        onClick={() => setRemoveTarget(stu)}
                      >
                        <UserMinus size={14} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Recent Mentor Activity */}
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <div>
              <h2>
                <History size={16} style={{ verticalAlign: "-3px", marginRight: 6 }} />
                {tr("Recent Activity", "Последняя активность")}
              </h2>
              <p>{tr("Audit trail of mentorship actions and assignments", "История действий и назначений ментора")}</p>
            </div>
          </div>

          {(mentor.activityLogs || []).length === 0 ? (
            <div className={styles.emptyState}>
              <History size={24} />
              <p>{tr("No activity recorded yet.", "Активность пока не зафиксирована.")}</p>
            </div>
          ) : (
            <div className={styles.listStack}>
              {mentor.activityLogs.slice(0, 15).map((log) => (
                <div key={log.id} className={styles.listRow} style={{ alignItems: "flex-start" }}>
                  <div>
                    <strong style={{ fontSize: 13 }}>{log.actionDescription}</strong>
                    <div style={{ fontSize: 11.5, color: "var(--wise-muted)", marginTop: 2 }}>
                      {log.category} · {log.createdAt ? new Date(log.createdAt).toLocaleString() : ""}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
      )}

      {activeTab === "assignments" && (
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <div>
              <h2>{tr("Mentor Assignments", "Задания ментора")}</h2>
              <p>{tr("Assignments created and owned by this mentor", "Задания, созданные и проверяемые этим ментором")}</p>
            </div>
          </div>
          {mentorAssignments.length === 0 ? (
            <div className={styles.emptyState}>
              <ClipboardList size={26} />
              <p>{tr("No assignments created by this mentor yet.", "У этого ментора пока нет созданных заданий.")}</p>
            </div>
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>{tr("Assignment", "Задание")}</th>
                    <th>{tr("Student", "Студент")}</th>
                    <th>{tr("Deadline", "Дедлайн")}</th>
                    <th>{tr("Status", "Статус")}</th>
                  </tr>
                </thead>
                <tbody>
                  {mentorAssignments.map((a) => (
                    <tr key={a.id}>
                      <td>
                        <strong>{a.title}</strong>
                        <div style={{ fontSize: 12, color: "var(--wise-muted)" }}>{a.category}</div>
                      </td>
                      <td>
                        <Link href={`/admin/students/${a.studentId}`} style={{ color: "var(--wise-accent-text)", fontWeight: 600 }}>
                          {a.studentName || "—"}
                        </Link>
                      </td>
                      <td>{a.deadline || "—"}</td>
                      <td><StatusBadge value={a.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {activeTab === "meetings" && (
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <div>
              <h2>{tr("Mentor Meetings", "Встречи ментора")}</h2>
              <p>{tr("Scheduled, completed, and cancelled mentorship sessions", "Запланированные, проведённые и отменённые встречи ментора")}</p>
            </div>
            <Link href="/admin/meetings" className={styles.smallButton}>
              {tr("Open Full Calendar", "Открыть календарь")}
            </Link>
          </div>
          {mentorMeetings.length === 0 ? (
            <div className={styles.emptyState}>
              <CalendarClock size={26} />
              <p>{tr("No meetings recorded for this mentor yet.", "У этого ментора пока нет встреч.")}</p>
            </div>
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>{tr("Meeting", "Встреча")}</th>
                    <th>{tr("Student", "Студент")}</th>
                    <th>{tr("Date & Time", "Дата и время")}</th>
                    <th>{tr("Duration", "Длительность")}</th>
                    <th>{tr("Status", "Статус")}</th>
                  </tr>
                </thead>
                <tbody>
                  {mentorMeetings.map((m) => (
                    <tr key={m.id}>
                      <td><strong>{m.title}</strong></td>
                      <td>{m.studentName || "—"}</td>
                      <td>{formatDateTime(m.scheduledStartAt)}</td>
                      <td>{m.durationMinutes} min</td>
                      <td><StatusBadge value={m.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {activeTab === "deadlines" && (
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <div>
              <h2>{tr("Mentor Deadlines", "Дедлайны ментора")}</h2>
              <p>{tr("Deadlines created or owned by this mentor", "Дедлайны, созданные этим ментором")}</p>
            </div>
          </div>
          {mentorDeadlines.length === 0 ? (
            <div className={styles.emptyState}>
              <Clock3 size={26} />
              <p>{tr("No mentor deadlines found.", "Дедлайны ментора не найдены.")}</p>
            </div>
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>{tr("Deadline", "Дедлайн")}</th>
                    <th>{tr("Student", "Студент")}</th>
                    <th>{tr("Due Date", "Срок")}</th>
                    <th>{tr("Status", "Статус")}</th>
                  </tr>
                </thead>
                <tbody>
                  {mentorDeadlines.map((dl) => (
                    <tr key={dl.id}>
                      <td><strong>{dl.title}</strong></td>
                      <td>{dl.studentName || "—"}</td>
                      <td>{dl.date}</td>
                      <td>
                        <StatusBadge
                          value={
                            dl.isCompleted
                              ? "Completed"
                              : dl.isOverdue
                                ? "Overdue"
                                : "Pending"
                          }
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {activeTab === "learning-access" && (
        <section className={styles.panel}>
          <StaffMemberLearningAccessEditor staffUserId={mentor.userId} />
        </section>
      )}

      {/* Edit Profile Modal */}
      {showEditModal && (
        <Modal
          title={tr(`Edit Mentor — ${mentor.name}`, `Редактировать ментора — ${mentor.name}`)}
          onClose={() => setShowEditModal(false)}
        >
          <form onSubmit={handleEditSubmit}>
            {editError && (
              <div style={{ marginBottom: 12, padding: 10, borderRadius: 10, background: "var(--wise-danger-bg)", color: "var(--wise-danger-text)", fontSize: 13 }}>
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
                <label>{tr("Email *", "Email *")}</label>
                <input
                  type="email"
                  required
                  value={editForm.email}
                  onChange={(e) => setEditForm((p) => ({ ...p, email: e.target.value }))}
                />
              </div>
            </div>
            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Phone", "Телефон")}</label>
                <input
                  value={editForm.phone}
                  onChange={(e) => setEditForm((p) => ({ ...p, phone: e.target.value }))}
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Specialization", "Специализация")}</label>
                <input
                  value={editForm.specialization}
                  onChange={(e) => setEditForm((p) => ({ ...p, specialization: e.target.value }))}
                />
              </div>
            </div>
            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Region", "Регион")}</label>
                <input
                  value={editForm.region}
                  onChange={(e) => setEditForm((p) => ({ ...p, region: e.target.value }))}
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Capacity", "Квота")}</label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={editForm.capacity}
                  onChange={(e) => setEditForm((p) => ({ ...p, capacity: e.target.value }))}
                />
              </div>
            </div>
            <div className={styles.formField}>
              <label>{tr("Status", "Статус")}</label>
              <WiseSelect
                value={editForm.status}
                onChange={(val) => setEditForm((p) => ({ ...p, status: val }))}
                options={[
                  { value: "PENDING", label: tr("Pending", "Ожидает") },
                  { value: "ACTIVE", label: tr("Active", "Активен") },
                  { value: "ON_LEAVE", label: tr("On Leave", "В отпуске") },
                  { value: "INACTIVE", label: tr("Inactive", "Неактивен") },
                ]}
              />
            </div>
            <div className={styles.formField}>
              <label>{tr("Bio", "О менторе")}</label>
              <textarea
                rows={3}
                value={editForm.bio}
                onChange={(e) => setEditForm((p) => ({ ...p, bio: e.target.value }))}
              />
            </div>
            <div className={styles.modalActions}>
              <button type="button" className={styles.secondaryButton} onClick={() => setShowEditModal(false)}>
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={styles.primaryButton} disabled={editSaving}>
                {editSaving ? tr("Saving...", "Сохранение...") : tr("Save Changes", "Сохранить")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Assign Students Modal */}
      {showAssignModal && (
        <Modal
          title={tr(`Assign Students to ${mentor.name}`, `Назначить студентов — ${mentor.name}`)}
          onClose={() => {
            setAssignError("");
            setShowAssignModal(false);
          }}
        >
          <form onSubmit={handleAssignStudents}>
            {assignError && (
              <div role="alert" style={{ marginBottom: 12, padding: "8px 12px", borderRadius: 8, background: "var(--wise-danger-bg)", border: "1px solid var(--wise-danger-border)", color: "var(--wise-danger-text)", fontSize: 13 }}>
                {assignError}
              </div>
            )}
            <div
              style={{
                maxHeight: 260,
                overflowY: "auto",
                border: "1px solid var(--wise-border)",
                borderRadius: 10,
                padding: 8,
                marginBottom: 14,
                display: "flex",
                flexDirection: "column",
                gap: 6,
              }}
            >
              {activeStudents
                .filter((s) => !assignedStudentIdSet.has(s.id))
                .map((stu) => {
                  const checked = selectedStudentIds.includes(stu.id);
                  return (
                    <label
                      key={stu.id}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        padding: "8px 10px",
                        borderRadius: 8,
                        background: checked ? "var(--wise-accent-soft)" : "var(--wise-surface-alt)",
                        cursor: "pointer",
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedStudentIds((prev) => [...prev, stu.id]);
                          } else {
                            setSelectedStudentIds((prev) =>
                              prev.filter((id) => id !== stu.id),
                            );
                          }
                        }}
                      />
                      <span>
                        <strong style={{ fontSize: 13, display: "block" }}>{stu.name}</strong>
                        <span style={{ fontSize: 11.5, color: "var(--wise-muted)" }}>
                          {stu.email}
                          {stu.assignedMentor
                            ? ` · ${tr("Current mentor", "Текущий ментор")}: ${stu.assignedMentor.mentorName}`
                            : ""}
                        </span>
                      </span>
                    </label>
                  );
                })}
            </div>
            <div className={styles.formField}>
              <label>{tr("Reason (optional)", "Причина (опционально)")}</label>
              <input
                value={assignReason}
                onChange={(e) => setAssignReason(e.target.value)}
                placeholder={tr("e.g. Admissions essay mentoring", "напр. Менторство по эссе")}
              />
            </div>
            <div className={styles.modalActions}>
              <button type="button" className={styles.secondaryButton} onClick={() => setShowAssignModal(false)}>
                {tr("Cancel", "Отмена")}
              </button>
              <button
                type="submit"
                className={styles.primaryButton}
                disabled={assignBusy || selectedStudentIds.length === 0}
              >
                {assignBusy ? tr("Assigning...", "Назначение...") : tr("Assign Selected", "Назначить выбранных")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Reassign Student Modal */}
      {reassignTarget && (
        <Modal
          title={tr(`Reassign ${reassignTarget.name}`, `Переназначить ${reassignTarget.name}`)}
          subtitle={tr(
            "Select the new Mentor for this student. The previous Mentor will immediately lose access.",
            "Выберите нового ментора. Предыдущий ментор сразу потеряет доступ к этому студенту.",
          )}
          onClose={() => {
            setReassignError("");
            setReassignTarget(null);
          }}
        >
          <form onSubmit={handleReassignStudent}>
            {reassignError && (
              <div role="alert" style={{ marginBottom: 12, padding: "8px 12px", borderRadius: 8, background: "var(--wise-danger-bg)", border: "1px solid var(--wise-danger-border)", color: "var(--wise-danger-text)", fontSize: 13 }}>
                {reassignError}
              </div>
            )}
            <div className={styles.formField}>
              <label>{tr("New Mentor *", "Новый ментор *")}</label>
              <WiseSelect
                value={reassignMentorId}
                onChange={setReassignMentorId}
                options={otherActiveMentors.map((m) => ({
                  value: m.id,
                  label: `${m.name} (${m.workload?.activeStudentCount ?? 0}/${m.capacity})`,
                }))}
              />
            </div>
            <div className={styles.formField}>
              <label>{tr("Reason (optional)", "Причина (опционально)")}</label>
              <input
                value={reassignReason}
                onChange={(e) => setReassignReason(e.target.value)}
                placeholder={tr("e.g. Better specialization fit", "напр. Лучшее соответствие профилю")}
              />
            </div>
            <div className={styles.modalActions}>
              <button type="button" className={styles.secondaryButton} onClick={() => setReassignTarget(null)}>
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={styles.primaryButton} disabled={reassignBusy || !reassignMentorId}>
                {reassignBusy ? tr("Reassigning...", "Переназначение...") : tr("Confirm Reassign", "Переназначить")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {removeTarget && (
        <ConfirmDialog
          title={tr("Remove Student from Mentor?", "Открепить студента от ментора?")}
          message={tr(
            `Remove ${removeTarget.name} from ${mentor.name}? The mentor will lose access to this student while Curator assignments remain intact.`,
            `Открепить ${removeTarget.name} от ментора ${mentor.name}? Ментор потеряет доступ, а куратор студента сохранится.`,
          )}
          confirmLabel={tr("Remove", "Открепить")}
          danger
          onCancel={() => setRemoveTarget(null)}
          onConfirm={handleRemoveStudent}
        />
      )}

      <CredentialsRevealModal
        credentials={revealedCredentials}
        onClose={() => setRevealedCredentials(null)}
      />
    </div>
  );
}
