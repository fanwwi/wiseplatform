"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  CheckSquare,
  ClipboardList,
  ExternalLink,
  FileText,
  Info,
  Lock,
  Pencil,
  Plus,
  Save,
  Send,
  Square,
  StickyNote,
  Trash2,
  Video,
  XCircle,
} from "lucide-react";
import adminStyles from "../../../../app/admin/Admin.module.css";
import { Modal, StatusBadge } from "../../../../app/admin/components/AdminUI";
import { useLanguage } from "../../../../i18n/LanguageContext";
import {
  dateTimeLocalToIso,
  formatDeadlineDateTime,
  getEffectiveTimezone,
  isoToDateTimeLocal,
} from "../../../../lib/deadlineUtils";
import { getFriendlyErrorMessage } from "../../../../lib/errorMessages";
import { formatDateTime, formatShortDate } from "../../../../lib/formatters";
import { meetingsApi } from "../../../../lib/services/meetingsApi";
import { toSafeExternalUrl } from "../../../../lib/urlSafety";
import styles from "./MeetingDetailsModal.module.css";

const MEETING_SUMMARY_MAX_LENGTH = 20000;
const MEETING_NOTE_FIELD_MAX_LENGTH = 5000;

function formatCharCount(count, max, lang) {
  const locale = lang === "ru" ? "ru-RU" : "en-US";
  return `${count.toLocaleString(locale)} / ${max.toLocaleString(locale)}`;
}

function getCharCountClass(count, max) {
  if (count >= max) return `${styles.charCount} ${styles.charCountLimit}`;
  if (count >= Math.floor(max * 0.9)) {
    return `${styles.charCount} ${styles.charCountWarn}`;
  }
  return styles.charCount;
}

function toDateInputValue(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toISOString().slice(0, 10);
}

export default function MeetingDetailsModal({
  meeting: initialMeeting,
  initialTab = "info",
  userTz,
  isStudent,
  isMentor = false,
  isAdmin = false,
  busy,
  onClose,
  onEdit,
  onCancel,
  onMarkCompleted,
  onMeetingUpdated,
}) {
  const { tr, lang } = useLanguage();
  const [nowMs] = useState(() => Date.now());
  const [meeting, setMeeting] = useState(initialMeeting);
  const [activeTab, setActiveTab] = useState(initialTab || "info"); // info | notes | tasks | homework
  const [localBusy, setLocalBusy] = useState(false);
  const [localError, setLocalError] = useState("");
  const [localNotice, setLocalNotice] = useState("");

  // Structured meeting notes form (staff only)
  const [notesForm, setNotesForm] = useState(() => ({
    meetingSummary: initialMeeting?.meetingSummary || "",
    topicsDiscussed: initialMeeting?.topicsDiscussed || "",
    studentProgress: initialMeeting?.studentProgress || "",
    problemsOrQuestions: initialMeeting?.problemsOrQuestions || "",
    additionalComments: initialMeeting?.additionalComments || "",
    internalStaffNotes: initialMeeting?.internalStaffNotes || "",
  }));

  // Follow-up task form (student-facing)
  const [taskForm, setTaskForm] = useState(null); // null or { id?, title, description, additionalInstructions, deadlineDate, priority, isPublished }

  // Advisor personal task/note form (private to staff — never visible to student)
  const [staffTaskForm, setStaffTaskForm] = useState(null); // null or { id?, title, notes, dueDate, priority }

  // Homework form
  const [homeworkForm, setHomeworkForm] = useState(null); // null or { id?, title, description, instructions, deadlineDate, priority }

  useEffect(() => {
    if (!initialMeeting?.id) return undefined;
    let active = true;
    meetingsApi
      .getById(initialMeeting.id)
      .then((fresh) => {
        if (!active || !fresh) return;
        setMeeting(fresh);
        setNotesForm({
          meetingSummary: fresh.meetingSummary || "",
          topicsDiscussed: fresh.topicsDiscussed || "",
          studentProgress: fresh.studentProgress || "",
          problemsOrQuestions: fresh.problemsOrQuestions || "",
          additionalComments: fresh.additionalComments || "",
          internalStaffNotes: fresh.internalStaffNotes || "",
        });
      })
      .catch(() => {
        // Keep initial snapshot if refresh fails
      });
    return () => {
      active = false;
    };
  }, [initialMeeting?.id]);

  if (!meeting) return null;

  const isActive =
    meeting.rawStatus === "SCHEDULED" || meeting.rawStatus === "RESCHEDULED";
  const isCancelled = meeting.rawStatus === "CANCELLED";
  const canManageFollowUp = !isStudent && !isCancelled;
  const safeUrl = meeting.meetingUrl ? toSafeExternalUrl(meeting.meetingUrl) : null;
  const startMs = meeting.scheduledStartAt
    ? new Date(meeting.scheduledStartAt).getTime()
    : 0;
  const studentWithinSixHours =
    isStudent && startMs > 0 && startMs - nowMs < 6 * 60 * 60 * 1000;

  const followUpTasks = Array.isArray(meeting.followUpTasks)
    ? meeting.followUpTasks
    : [];
  const staffTasks = Array.isArray(meeting.staffTasks)
    ? meeting.staffTasks
    : [];
  const openStaffTasksCount = staffTasks.filter((t) => !t.isCompleted).length;
  const homeworkList = Array.isArray(meeting.homeworkAssignments)
    ? meeting.homeworkAssignments
    : [];

  const hasDraftNotes =
    !meeting.notesPublished &&
    Boolean(
      meeting.meetingSummary ||
        meeting.topicsDiscussed ||
        meeting.studentProgress ||
        meeting.problemsOrQuestions ||
        meeting.additionalComments,
    );
  const draftTasksCount = followUpTasks.filter((t) => !t.isPublished).length;
  const hasAnyUnpublishedDraft = hasDraftNotes || draftTasksCount > 0;

  const refreshMeeting = async () => {
    const fresh = await meetingsApi.getById(meeting.id);
    if (fresh) {
      setMeeting(fresh);
      onMeetingUpdated?.(fresh);
    }
    return fresh;
  };

  const handleSaveNotes = async (publish) => {
    if (!canManageFollowUp || localBusy) return;
    setLocalBusy(true);
    setLocalError("");
    setLocalNotice("");
    try {
      const res = await meetingsApi.saveNotes(meeting.id, {
        ...notesForm,
        publish,
      });
      if (res?.meeting) {
        setMeeting(res.meeting);
        setNotesForm({
          meetingSummary: res.meeting.meetingSummary || "",
          topicsDiscussed: res.meeting.topicsDiscussed || "",
          studentProgress: res.meeting.studentProgress || "",
          problemsOrQuestions: res.meeting.problemsOrQuestions || "",
          additionalComments: res.meeting.additionalComments || "",
          internalStaffNotes: res.meeting.internalStaffNotes || "",
        });
        onMeetingUpdated?.(res.meeting);
      } else {
        await refreshMeeting();
      }
      setLocalNotice(
        publish
          ? res?.notifiedStudent
            ? tr(
                "Meeting notes published and student notified.",
                "Заметки встречи опубликованы, студент уведомлён.",
              )
            : tr(
                "Meeting notes saved (already published, no duplicate notification sent).",
                "Заметки сохранены (уже опубликованы, повторное уведомление не отправлено).",
              )
          : meeting.notesPublished
            ? tr(
                "Changes saved without notifying the student.",
                "Изменения сохранены без уведомления студента.",
              )
            : tr(
                "Draft saved without notifying the student.",
                "Черновик сохранён без уведомления студента.",
              ),
      );
    } catch (err) {
      setLocalError(
        getFriendlyErrorMessage(
          err,
          tr("Failed to save meeting notes.", "Не удалось сохранить заметки встречи."),
          lang,
        ),
      );
    } finally {
      setLocalBusy(false);
    }
  };

  const handlePublishWorkspace = async () => {
    if (!canManageFollowUp || localBusy) return;
    setLocalBusy(true);
    setLocalError("");
    setLocalNotice("");
    try {
      const notesDirty =
        (notesForm.meetingSummary || "") !== (meeting.meetingSummary || "") ||
        (notesForm.topicsDiscussed || "") !== (meeting.topicsDiscussed || "") ||
        (notesForm.studentProgress || "") !== (meeting.studentProgress || "") ||
        (notesForm.problemsOrQuestions || "") !==
          (meeting.problemsOrQuestions || "") ||
        (notesForm.additionalComments || "") !==
          (meeting.additionalComments || "") ||
        (notesForm.internalStaffNotes || "") !==
          (meeting.internalStaffNotes || "");

      if (notesDirty) {
        await meetingsApi.saveNotes(meeting.id, {
          ...notesForm,
          publish: false,
        });
      }

      const res = await meetingsApi.publishWorkspace(meeting.id);
      if (res?.meeting) {
        setMeeting(res.meeting);
        setNotesForm({
          meetingSummary: res.meeting.meetingSummary || "",
          topicsDiscussed: res.meeting.topicsDiscussed || "",
          studentProgress: res.meeting.studentProgress || "",
          problemsOrQuestions: res.meeting.problemsOrQuestions || "",
          additionalComments: res.meeting.additionalComments || "",
          internalStaffNotes: res.meeting.internalStaffNotes || "",
        });
        onMeetingUpdated?.(res.meeting);
      } else {
        await refreshMeeting();
      }
      setLocalNotice(
        res?.notifiedStudent
          ? tr(
              "Meeting notes and draft follow-up tasks published. Student has been notified.",
              "Заметки и черновики задач опубликованы. Студент уведомлён.",
            )
          : tr(
              "Meeting workspace is up to date.",
              "Материалы встречи обновлены.",
            ),
      );
    } catch (err) {
      setLocalError(
        getFriendlyErrorMessage(
          err,
          tr("Failed to publish meeting follow-up.", "Не удалось опубликовать материалы встречи."),
          lang,
        ),
      );
    } finally {
      setLocalBusy(false);
    }
  };

  const handleSaveTask = async (e) => {
    e.preventDefault();
    if (!taskForm || !canManageFollowUp || localBusy) return;
    setLocalBusy(true);
    setLocalError("");
    setLocalNotice("");
    try {
      const payload = {
        title: taskForm.title,
        description: taskForm.description,
        additionalInstructions: taskForm.additionalInstructions,
        deadlineAt: taskForm.deadlineDate
          ? new Date(`${taskForm.deadlineDate}T23:59:00.000Z`).toISOString()
          : null,
        priority: taskForm.priority || "MEDIUM",
        isPublished: Boolean(taskForm.isPublished),
      };
      if (taskForm.id) {
        await meetingsApi.updateFollowUpTask(meeting.id, taskForm.id, payload);
      } else {
        await meetingsApi.createFollowUpTask(meeting.id, payload);
      }
      setTaskForm(null);
      await refreshMeeting();
      setLocalNotice(
        payload.isPublished
          ? tr(
              "Follow-up task saved and published to student.",
              "Задача сохранена и опубликована для студента.",
            )
          : tr("Follow-up task saved as draft.", "Задача сохранена как черновик."),
      );
    } catch (err) {
      setLocalError(
        getFriendlyErrorMessage(
          err,
          tr("Failed to save follow-up task.", "Не удалось сохранить задачу."),
          lang,
        ),
      );
    } finally {
      setLocalBusy(false);
    }
  };

  const handleToggleTaskComplete = async (task) => {
    if (localBusy) return;
    setLocalBusy(true);
    setLocalError("");
    try {
      await meetingsApi.updateFollowUpTask(meeting.id, task.id, {
        isCompleted: !task.isCompleted,
      });
      await refreshMeeting();
    } catch (err) {
      setLocalError(
        getFriendlyErrorMessage(
          err,
          tr("Failed to update task status.", "Не удалось обновить статус задачи."),
          lang,
        ),
      );
    } finally {
      setLocalBusy(false);
    }
  };

  const handlePublishSingleTask = async (task) => {
    if (!canManageFollowUp || localBusy) return;
    setLocalBusy(true);
    setLocalError("");
    setLocalNotice("");
    try {
      await meetingsApi.updateFollowUpTask(meeting.id, task.id, {
        isPublished: true,
      });
      await refreshMeeting();
      setLocalNotice(
        tr(
          `Published follow-up task "${task.title}" and notified student.`,
          `Задача «${task.title}» опубликована, студент уведомлён.`,
        ),
      );
    } catch (err) {
      setLocalError(
        getFriendlyErrorMessage(
          err,
          tr("Failed to publish task.", "Не удалось опубликовать задачу."),
          lang,
        ),
      );
    } finally {
      setLocalBusy(false);
    }
  };

  const handleDeleteTask = async (task) => {
    if (!canManageFollowUp || localBusy) return;
    setLocalBusy(true);
    setLocalError("");
    setLocalNotice("");
    try {
      await meetingsApi.deleteFollowUpTask(meeting.id, task.id);
      await refreshMeeting();
      setLocalNotice(tr("Follow-up task removed.", "Задача удалена."));
    } catch (err) {
      setLocalError(
        getFriendlyErrorMessage(
          err,
          tr("Failed to delete follow-up task.", "Не удалось удалить задачу."),
          lang,
        ),
      );
    } finally {
      setLocalBusy(false);
    }
  };

  const handleSaveStaffTask = async (e) => {
    e.preventDefault();
    if (!staffTaskForm || isStudent || localBusy) return;
    setLocalBusy(true);
    setLocalError("");
    setLocalNotice("");
    try {
      const effectiveTz = getEffectiveTimezone(userTz);
      const payload = {
        title: staffTaskForm.title,
        description: staffTaskForm.description,
        notes: staffTaskForm.notes,
        dueAt: staffTaskForm.dueAtLocal
          ? dateTimeLocalToIso(staffTaskForm.dueAtLocal, effectiveTz)
          : null,
        priority: staffTaskForm.priority || "MEDIUM",
        status: staffTaskForm.status || "PENDING",
      };
      if (staffTaskForm.id) {
        await meetingsApi.updateStaffTask(staffTaskForm.id, payload);
        setLocalNotice(
          tr(
            "Personal follow-up task updated in My Tasks.",
            "Личная задача обновлена в разделе «Мои задачи».",
          ),
        );
      } else {
        await meetingsApi.createStaffTask({
          ...payload,
          meetingId: meeting.id,
        });
        setLocalNotice(
          tr(
            "Personal follow-up task saved to your My Tasks workspace (hidden from student; no student notification sent).",
            "Личная задача сохранена в «Мои задачи» (скрыта от студента, уведомление студенту не отправляется).",
          ),
        );
      }
      setStaffTaskForm(null);
      await refreshMeeting();
    } catch (err) {
      setLocalError(
        getFriendlyErrorMessage(
          err,
          tr("Failed to save personal follow-up task.", "Не удалось сохранить личную задачу."),
          lang,
        ),
      );
    } finally {
      setLocalBusy(false);
    }
  };

  const handleToggleStaffTaskComplete = async (task) => {
    if (isStudent || localBusy) return;
    setLocalBusy(true);
    setLocalError("");
    try {
      await meetingsApi.updateStaffTask(task.id, {
        isCompleted: !task.isCompleted,
      });
      await refreshMeeting();
    } catch (err) {
      setLocalError(
        getFriendlyErrorMessage(
          err,
          tr("Failed to update advisor task.", "Не удалось обновить задачу."),
          lang,
        ),
      );
    } finally {
      setLocalBusy(false);
    }
  };

  const handleDeleteStaffTask = async (task) => {
    if (isStudent || localBusy) return;
    setLocalBusy(true);
    setLocalError("");
    setLocalNotice("");
    try {
      await meetingsApi.deleteStaffTask(task.id);
      await refreshMeeting();
      setLocalNotice(tr("Advisor task removed.", "Личная задача удалена."));
    } catch (err) {
      setLocalError(
        getFriendlyErrorMessage(
          err,
          tr("Failed to delete advisor task.", "Не удалось удалить задачу."),
          lang,
        ),
      );
    } finally {
      setLocalBusy(false);
    }
  };

  const handleSaveHomework = async (e) => {
    e.preventDefault();
    if (!homeworkForm || !canManageFollowUp || localBusy) return;
    if (!homeworkForm.deadlineDate) {
      setLocalError(tr("Please select a homework deadline.", "Укажите дедлайн для домашнего задания."));
      return;
    }
    setLocalBusy(true);
    setLocalError("");
    setLocalNotice("");
    try {
      const deadlineAt = new Date(
        `${homeworkForm.deadlineDate}T23:59:00.000Z`,
      ).toISOString();
      if (homeworkForm.id) {
        await meetingsApi.updateHomework(meeting.id, homeworkForm.id, {
          title: homeworkForm.title,
          description: homeworkForm.description,
          instructions: homeworkForm.instructions,
          deadlineAt,
          priority: homeworkForm.priority || "MEDIUM",
        });
        setLocalNotice(
          tr("Homework updated in WISE Assignments.", "Домашнее задание обновлено."),
        );
      } else {
        await meetingsApi.createHomework(meeting.id, {
          title: homeworkForm.title,
          description: homeworkForm.description,
          instructions: homeworkForm.instructions,
          deadlineAt,
          priority: homeworkForm.priority || "MEDIUM",
        });
        setLocalNotice(
          tr(
            "Homework added to WISE Assignments and student notified.",
            "Домашнее задание добавлено в раздел «Задания», студент уведомлён.",
          ),
        );
      }
      setHomeworkForm(null);
      await refreshMeeting();
    } catch (err) {
      setLocalError(
        getFriendlyErrorMessage(
          err,
          tr("Failed to save homework.", "Не удалось сохранить домашнее задание."),
          lang,
        ),
      );
    } finally {
      setLocalBusy(false);
    }
  };

  const assignmentsHref = isStudent
    ? "/student/assignments"
    : isAdmin
      ? "/admin/assignments"
      : isMentor
        ? "/mentor/assignments"
        : "/curator/assignments";

  const hasPublishedNotes =
    meeting.notesPublished &&
    Boolean(
      meeting.meetingSummary ||
        meeting.topicsDiscussed ||
        meeting.studentProgress ||
        meeting.problemsOrQuestions ||
        meeting.additionalComments,
    );

  return (
    <Modal
      title={meeting.title}
      subtitle={tr("Meeting Notes & Follow-up", "Заметки и итоги встречи")}
      onClose={onClose}
      maxWidth={760}
    >
      <div className={styles.body}>
        <div className={styles.statusRow}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <StatusBadge value={meeting.status} />
            {meeting.notesPublished ? (
              <span className={styles.publishedPill}>
                {tr("Notes Published", "Заметки опубликованы")}
              </span>
            ) : !isStudent && hasDraftNotes ? (
              <span className={styles.draftPill}>
                {tr("Notes Draft", "Черновик заметок")}
              </span>
            ) : null}
          </div>
          {meeting.createdAt && (
            <span className={styles.createdMeta}>
              {tr("Created:", "Создано:")}{" "}
              {formatDateTime(meeting.createdAt, lang, userTz)}
            </span>
          )}
          {!isStudent && (
            <button
              type="button"
              className={adminStyles.smallButton}
              onClick={() => {
                setActiveTab("staff-tasks");
                setStaffTaskForm({
                  title: "",
                  description: "",
                  notes: "",
                  dueAtLocal: "",
                  priority: "MEDIUM",
                  status: "PENDING",
                });
              }}
            >
              <Plus size={13} /> {tr("Add to My Tasks", "Добавить в «Мои задачи»")}
            </button>
          )}
        </div>

        {/* 4-Tab Meeting Navigation */}
        <div className={styles.tabsBar} role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "info"}
            className={`${styles.tabBtn} ${activeTab === "info" ? styles.tabBtnActive : ""}`}
            onClick={() => setActiveTab("info")}
          >
            <Info size={14} /> {tr("Meeting Information", "Информация")}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "notes"}
            className={`${styles.tabBtn} ${activeTab === "notes" ? styles.tabBtnActive : ""}`}
            onClick={() => setActiveTab("notes")}
          >
            <FileText size={14} /> {tr("Meeting Notes", "Заметки встречи")}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "tasks"}
            className={`${styles.tabBtn} ${activeTab === "tasks" ? styles.tabBtnActive : ""}`}
            onClick={() => setActiveTab("tasks")}
          >
            <ClipboardList size={14} /> {tr("Follow-up Tasks", "Задачи после встречи")}
            {followUpTasks.length > 0 && (
              <span className={styles.tabBadge}>{followUpTasks.length}</span>
            )}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "homework"}
            className={`${styles.tabBtn} ${activeTab === "homework" ? styles.tabBtnActive : ""}`}
            onClick={() => setActiveTab("homework")}
          >
            <BookOpen size={14} />{" "}
            {tr("Student Follow-up / Homework", "Домашнее задание студента")}
            {homeworkList.length > 0 && (
              <span className={styles.tabBadge}>{homeworkList.length}</span>
            )}
          </button>
          {!isStudent && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "staff-tasks"}
              className={`${styles.tabBtn} ${activeTab === "staff-tasks" ? styles.tabBtnActive : ""}`}
              onClick={() => setActiveTab("staff-tasks")}
              title={tr("Advisor Tasks & Notes", "Задачи и заметки наставника")}
            >
              <StickyNote size={14} />{" "}
              {tr("My Personal Follow-up Tasks", "Мои личные задачи")}
              {openStaffTasksCount > 0 && (
                <span className={styles.tabBadge}>{openStaffTasksCount}</span>
              )}
            </button>
          )}
        </div>

        {canManageFollowUp && hasAnyUnpublishedDraft && (
          <div className={styles.draftBanner}>
            <span>
              {tr(
                "You have unpublished draft notes or follow-up tasks. Students cannot see drafts until published.",
                "Есть неопубликованные черновики заметок или задач. Студент увидит их только после публикации.",
              )}
            </span>
            <button
              type="button"
              className={adminStyles.primaryButton}
              style={{ padding: "5px 10px", fontSize: 12 }}
              disabled={localBusy}
              onClick={() => void handlePublishWorkspace()}
            >
              <Send size={13} /> {tr("Publish All & Notify Student", "Опубликовать и уведомить")}
            </button>
          </div>
        )}

        {localNotice && <div className={styles.sectionBannerSuccess}>{localNotice}</div>}
        {localError && <div className={styles.sectionBannerError}>{localError}</div>}

        {/* TAB 1: MEETING INFORMATION */}
        {activeTab === "info" && (
          <>
            <div className={styles.infoGrid}>
              <div className={styles.infoItem}>
                <span className={styles.infoLabel}>{tr("Student", "Студент")}</span>
                <span className={styles.infoValue}>{meeting.studentName || "—"}</span>
              </div>
              <div className={styles.infoItem}>
                <span className={styles.infoLabel}>
                  {isMentor || meeting.hostRole === "MENTOR"
                    ? tr("Mentor", "Ментор")
                    : tr("Curator", "Куратор")}
                </span>
                <span className={styles.infoValue}>
                  {meeting.hostRole === "MENTOR" || isMentor
                    ? meeting.mentorName || meeting.hostName || meeting.curatorName || "—"
                    : meeting.curatorName || meeting.hostName || "—"}
                </span>
              </div>
              <div className={styles.infoItem}>
                <span className={styles.infoLabel}>{tr("Date & Time", "Дата и время")}</span>
                <span className={styles.infoValue}>
                  {formatDateTime(meeting.scheduledStartAt, lang, userTz)}
                  {userTz ? ` (${userTz})` : ""}
                </span>
              </div>
              <div className={styles.infoItem}>
                <span className={styles.infoLabel}>{tr("Duration", "Длительность")}</span>
                <span className={styles.infoValue}>
                  {meeting.durationMinutes} {tr("min", "мин")}
                </span>
              </div>
            </div>

            {meeting.topic && (
              <div className={styles.block}>
                <span className={styles.infoLabel}>
                  {tr("Discussion Topic", "Тема обсуждения")}
                </span>
                <p className={styles.blockText}>{meeting.topic}</p>
              </div>
            )}

            {meeting.notes && (
              <div className={styles.block}>
                <span className={styles.infoLabel}>
                  {tr("Booking Notes", "Комментарий к бронированию")}
                </span>
                <p className={styles.blockText}>{meeting.notes}</p>
              </div>
            )}

            {safeUrl && (
              <a
                href={safeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={styles.meetingLink}
              >
                <Video size={14} /> {tr("Join Meeting Link", "Открыть ссылку на встречу")}{" "}
                <ExternalLink size={12} />
              </a>
            )}

            {meeting.cancelledReason && (
              <div className={styles.block}>
                <span className={styles.infoLabel}>
                  {tr("Cancellation Reason", "Причина отмены")}
                </span>
                <p className={styles.blockText}>{meeting.cancelledReason}</p>
              </div>
            )}

            {isActive && studentWithinSixHours && (
              <div
                role="note"
                style={{
                  display: "flex",
                  alignItems: "flex-start",
                  gap: 9,
                  padding: "10px 12px",
                  borderRadius: 10,
                  background: "var(--wise-warning-bg)",
                  border: "1px solid var(--wise-warning-border)",
                  color: "var(--wise-warning-text)",
                  fontSize: 12.5,
                }}
              >
                <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>
                  {tr(
                    "Cancellation is no longer permitted through the student interface because less than 6 hours remain before the meeting starts.",
                    "Отмена встречи через кабинет студента недоступна, так как до начала осталось менее 6 часов.",
                  )}
                </span>
              </div>
            )}

            {isActive && (
              <div className={styles.actions}>
                {!isStudent && (
                  <button
                    type="button"
                    className={adminStyles.secondaryButton}
                    disabled={busy}
                    onClick={() => onMarkCompleted(meeting)}
                  >
                    <CheckCircle2 size={14} /> {tr("Mark Completed", "Проведена")}
                  </button>
                )}
                <button
                  type="button"
                  className={adminStyles.secondaryButton}
                  disabled={busy}
                  onClick={() => onEdit(meeting)}
                >
                  <Pencil size={14} /> {tr("Edit", "Изменить")}
                </button>
                <button
                  type="button"
                  className={adminStyles.dangerButton}
                  disabled={busy || studentWithinSixHours}
                  title={
                    studentWithinSixHours
                      ? tr(
                          "Cannot cancel within 6 hours of start time",
                          "Нельзя отменить менее чем за 6 часов до начала",
                        )
                      : undefined
                  }
                  onClick={() => onCancel(meeting)}
                >
                  <XCircle size={14} /> {tr("Cancel Meeting", "Отменить")}
                </button>
              </div>
            )}
          </>
        )}

        {/* TAB 2: MEETING NOTES */}
        {activeTab === "notes" && (
          <>
            {canManageFollowUp ? (
              <div className={styles.formStack}>
                <div className={styles.field}>
                  <div className={styles.fieldLabelRow}>
                    <label className={styles.fieldLabel}>
                      {tr("Meeting Summary", "Краткое резюме встречи")}
                    </label>
                    <span
                      className={getCharCountClass(
                        (notesForm.meetingSummary || "").length,
                        MEETING_SUMMARY_MAX_LENGTH,
                      )}
                    >
                      {formatCharCount(
                        (notesForm.meetingSummary || "").length,
                        MEETING_SUMMARY_MAX_LENGTH,
                        lang,
                      )}
                    </span>
                  </div>
                  <textarea
                    className={`${styles.textarea} ${styles.summaryTextarea}`}
                    maxLength={MEETING_SUMMARY_MAX_LENGTH}
                    value={notesForm.meetingSummary}
                    onChange={(e) =>
                      setNotesForm({
                        ...notesForm,
                        meetingSummary: e.target.value
                          .replace(/\r\n?/g, "\n")
                          .slice(0, MEETING_SUMMARY_MAX_LENGTH),
                      })
                    }
                    placeholder={tr(
                      "Key outcomes and overall summary of the session...",
                      "Ключевые итоги и общее резюме встречи...",
                    )}
                  />
                </div>

                <div className={styles.field}>
                  <div className={styles.fieldLabelRow}>
                    <label className={styles.fieldLabel}>
                      {tr("Topics Discussed", "Обсуждённые темы")}
                    </label>
                    <span
                      className={getCharCountClass(
                        (notesForm.topicsDiscussed || "").length,
                        MEETING_NOTE_FIELD_MAX_LENGTH,
                      )}
                    >
                      {formatCharCount(
                        (notesForm.topicsDiscussed || "").length,
                        MEETING_NOTE_FIELD_MAX_LENGTH,
                        lang,
                      )}
                    </span>
                  </div>
                  <textarea
                    className={styles.textarea}
                    maxLength={MEETING_NOTE_FIELD_MAX_LENGTH}
                    value={notesForm.topicsDiscussed}
                    onChange={(e) =>
                      setNotesForm({ ...notesForm, topicsDiscussed: e.target.value })
                    }
                    placeholder={tr(
                      "Main topics, essays, exams, or universities covered...",
                      "Основные темы, эссе, экзамены, университеты...",
                    )}
                  />
                </div>

                <div className={styles.field}>
                  <div className={styles.fieldLabelRow}>
                    <label className={styles.fieldLabel}>
                      {tr("Student Progress", "Прогресс студента")}
                    </label>
                    <span
                      className={getCharCountClass(
                        (notesForm.studentProgress || "").length,
                        MEETING_NOTE_FIELD_MAX_LENGTH,
                      )}
                    >
                      {formatCharCount(
                        (notesForm.studentProgress || "").length,
                        MEETING_NOTE_FIELD_MAX_LENGTH,
                        lang,
                      )}
                    </span>
                  </div>
                  <textarea
                    className={styles.textarea}
                    maxLength={MEETING_NOTE_FIELD_MAX_LENGTH}
                    value={notesForm.studentProgress}
                    onChange={(e) =>
                      setNotesForm({ ...notesForm, studentProgress: e.target.value })
                    }
                    placeholder={tr(
                      "Observed achievements, strengths, and readiness...",
                      "Достижения, сильные стороны и текущий прогресс...",
                    )}
                  />
                </div>

                <div className={styles.field}>
                  <div className={styles.fieldLabelRow}>
                    <label className={styles.fieldLabel}>
                      {tr("Problems or Questions Discussed", "Проблемы и вопросы")}
                    </label>
                    <span
                      className={getCharCountClass(
                        (notesForm.problemsOrQuestions || "").length,
                        MEETING_NOTE_FIELD_MAX_LENGTH,
                      )}
                    >
                      {formatCharCount(
                        (notesForm.problemsOrQuestions || "").length,
                        MEETING_NOTE_FIELD_MAX_LENGTH,
                        lang,
                      )}
                    </span>
                  </div>
                  <textarea
                    className={styles.textarea}
                    maxLength={MEETING_NOTE_FIELD_MAX_LENGTH}
                    value={notesForm.problemsOrQuestions}
                    onChange={(e) =>
                      setNotesForm({
                        ...notesForm,
                        problemsOrQuestions: e.target.value,
                      })
                    }
                    placeholder={tr(
                      "Blockers, open questions, or areas needing attention...",
                      "Сложности, вопросы студента или зоны риска...",
                    )}
                  />
                </div>

                <div className={styles.field}>
                  <div className={styles.fieldLabelRow}>
                    <label className={styles.fieldLabel}>
                      {tr("Additional Comments", "Дополнительные комментарии")}
                    </label>
                    <span
                      className={getCharCountClass(
                        (notesForm.additionalComments || "").length,
                        MEETING_NOTE_FIELD_MAX_LENGTH,
                      )}
                    >
                      {formatCharCount(
                        (notesForm.additionalComments || "").length,
                        MEETING_NOTE_FIELD_MAX_LENGTH,
                        lang,
                      )}
                    </span>
                  </div>
                  <textarea
                    className={styles.textarea}
                    maxLength={MEETING_NOTE_FIELD_MAX_LENGTH}
                    value={notesForm.additionalComments}
                    onChange={(e) =>
                      setNotesForm({
                        ...notesForm,
                        additionalComments: e.target.value,
                      })
                    }
                    placeholder={tr(
                      "Any extra notes or reminders for the student...",
                      "Дополнительные рекомендации для студента...",
                    )}
                  />
                </div>

                <div className={styles.internalBox}>
                  <div className={styles.fieldLabelRow}>
                    <label className={styles.fieldLabel}>
                      <Lock size={13} />
                      {tr(
                        "Private Internal Staff Notes (Never visible to student)",
                        "Внутренние заметки персонала (никогда не видны студенту)",
                      )}
                    </label>
                    <span
                      className={getCharCountClass(
                        (notesForm.internalStaffNotes || "").length,
                        MEETING_NOTE_FIELD_MAX_LENGTH,
                      )}
                    >
                      {formatCharCount(
                        (notesForm.internalStaffNotes || "").length,
                        MEETING_NOTE_FIELD_MAX_LENGTH,
                        lang,
                      )}
                    </span>
                  </div>
                  <textarea
                    className={styles.textarea}
                    maxLength={MEETING_NOTE_FIELD_MAX_LENGTH}
                    value={notesForm.internalStaffNotes}
                    onChange={(e) =>
                      setNotesForm({
                        ...notesForm,
                        internalStaffNotes: e.target.value,
                      })
                    }
                    placeholder={tr(
                      "Optional private observations visible only to authorized staff...",
                      "Приватные заметки только для куратора/ментора/админа...",
                    )}
                  />
                </div>

                <div className={styles.actions}>
                  <button
                    type="button"
                    className={adminStyles.secondaryButton}
                    disabled={localBusy}
                    onClick={() => void handleSaveNotes(false)}
                  >
                    <Save size={14} />{" "}
                    {meeting.notesPublished
                      ? tr("Save Changes", "Сохранить изменения")
                      : tr("Save Draft", "Сохранить черновик")}
                  </button>
                  <button
                    type="button"
                    className={adminStyles.primaryButton}
                    disabled={localBusy}
                    onClick={() => void handleSaveNotes(true)}
                  >
                    <Send size={14} />{" "}
                    {meeting.notesPublished
                      ? tr("Update & Notify Student", "Обновить и уведомить")
                      : tr("Publish & Notify Student", "Опубликовать для студента")}
                  </button>
                </div>
              </div>
            ) : hasPublishedNotes ? (
              <div className={styles.formStack}>
                {meeting.meetingSummary && (
                  <div className={styles.noteReadBlock}>
                    <span className={styles.infoLabel}>
                      {tr("Meeting Summary", "Краткое резюме встречи")}
                    </span>
                    <p className={styles.blockText}>{meeting.meetingSummary}</p>
                  </div>
                )}
                {meeting.topicsDiscussed && (
                  <div className={styles.noteReadBlock}>
                    <span className={styles.infoLabel}>
                      {tr("Topics Discussed", "Обсуждённые темы")}
                    </span>
                    <p className={styles.blockText}>{meeting.topicsDiscussed}</p>
                  </div>
                )}
                {meeting.studentProgress && (
                  <div className={styles.noteReadBlock}>
                    <span className={styles.infoLabel}>
                      {tr("Student Progress", "Прогресс студента")}
                    </span>
                    <p className={styles.blockText}>{meeting.studentProgress}</p>
                  </div>
                )}
                {meeting.problemsOrQuestions && (
                  <div className={styles.noteReadBlock}>
                    <span className={styles.infoLabel}>
                      {tr("Problems or Questions Discussed", "Проблемы и вопросы")}
                    </span>
                    <p className={styles.blockText}>{meeting.problemsOrQuestions}</p>
                  </div>
                )}
                {meeting.additionalComments && (
                  <div className={styles.noteReadBlock}>
                    <span className={styles.infoLabel}>
                      {tr("Additional Comments", "Дополнительные комментарии")}
                    </span>
                    <p className={styles.blockText}>{meeting.additionalComments}</p>
                  </div>
                )}
              </div>
            ) : (
              <div className={styles.emptyCard}>
                {tr(
                  "No published meeting notes yet.",
                  "Опубликованных заметок по этой встрече пока нет.",
                )}
              </div>
            )}
          </>
        )}

        {/* TAB 3: FOLLOW-UP TASKS */}
        {activeTab === "tasks" && (
          <>
            {canManageFollowUp && !taskForm && (
              <div style={{ display: "flex", justifyContent: "flex-end" }}>
                <button
                  type="button"
                  className={adminStyles.primaryButton}
                  onClick={() =>
                    setTaskForm({
                      title: "",
                      description: "",
                      additionalInstructions: "",
                      deadlineDate: "",
                      priority: "MEDIUM",
                      isPublished: true,
                    })
                  }
                >
                  <Plus size={14} /> {tr("Add Follow-up Task", "Добавить задачу")}
                </button>
              </div>
            )}

            {canManageFollowUp && taskForm && (
              <form onSubmit={handleSaveTask} className={styles.itemCard}>
                <div className={styles.field}>
                  <label className={styles.fieldLabel}>
                    {tr("Task Title *", "Название задачи *")}
                  </label>
                  <input
                    required
                    className={styles.input}
                    value={taskForm.title}
                    onChange={(e) =>
                      setTaskForm({ ...taskForm, title: e.target.value })
                    }
                    placeholder={tr("e.g. Research 5 target universities", "Например: Составить список из 5 вузов")}
                  />
                </div>

                <div className={styles.field}>
                  <label className={styles.fieldLabel}>
                    {tr("Description", "Описание")}
                  </label>
                  <textarea
                    className={styles.textarea}
                    value={taskForm.description}
                    onChange={(e) =>
                      setTaskForm({ ...taskForm, description: e.target.value })
                    }
                  />
                </div>

                <div className={styles.row2}>
                  <div className={styles.field}>
                    <label className={styles.fieldLabel}>
                      {tr("Deadline", "Дедлайн")}
                    </label>
                    <input
                      type="date"
                      className={styles.input}
                      value={taskForm.deadlineDate}
                      onChange={(e) =>
                        setTaskForm({ ...taskForm, deadlineDate: e.target.value })
                      }
                    />
                  </div>
                  <div className={styles.field}>
                    <label className={styles.fieldLabel}>
                      {tr("Priority", "Приоритет")}
                    </label>
                    <select
                      className={styles.select}
                      value={taskForm.priority}
                      onChange={(e) =>
                        setTaskForm({ ...taskForm, priority: e.target.value })
                      }
                    >
                      <option value="LOW">{tr("Low", "Низкий")}</option>
                      <option value="MEDIUM">{tr("Medium", "Средний")}</option>
                      <option value="HIGH">{tr("High", "Высокий")}</option>
                    </select>
                  </div>
                </div>

                <div className={styles.field}>
                  <label className={styles.fieldLabel}>
                    {tr("Additional Instructions (optional)", "Дополнительные инструкции (необязательно)")}
                  </label>
                  <textarea
                    className={styles.textarea}
                    value={taskForm.additionalInstructions}
                    onChange={(e) =>
                      setTaskForm({
                        ...taskForm,
                        additionalInstructions: e.target.value,
                      })
                    }
                  />
                </div>

                <label style={{ display: "inline-flex", alignItems: "center", gap: 7, fontSize: 12.5 }}>
                  <input
                    type="checkbox"
                    checked={Boolean(taskForm.isPublished)}
                    onChange={(e) =>
                      setTaskForm({ ...taskForm, isPublished: e.target.checked })
                    }
                  />
                  {tr(
                    "Publish immediately and notify student (uncheck to save as draft)",
                    "Опубликовать сразу и уведомить студента (снимите галочку для черновика)",
                  )}
                </label>

                <div className={styles.actions}>
                  <button
                    type="button"
                    className={adminStyles.secondaryButton}
                    onClick={() => setTaskForm(null)}
                  >
                    {tr("Cancel", "Отмена")}
                  </button>
                  <button
                    type="submit"
                    className={adminStyles.primaryButton}
                    disabled={localBusy}
                  >
                    <Save size={14} /> {tr("Save Task", "Сохранить задачу")}
                  </button>
                </div>
              </form>
            )}

            {followUpTasks.length === 0 ? (
              <div className={styles.emptyCard}>
                {tr("No follow-up tasks for this meeting yet.", "Задач по итогам встречи пока нет.")}
              </div>
            ) : (
              <div className={styles.cardList}>
                {followUpTasks.map((task) => (
                  <div key={task.id} className={styles.itemCard}>
                    <div className={styles.itemCardHeader}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <button
                          type="button"
                          onClick={() => void handleToggleTaskComplete(task)}
                          disabled={localBusy || isCancelled}
                          style={{
                            border: 0,
                            background: "transparent",
                            cursor: isCancelled ? "not-allowed" : "pointer",
                            opacity: isCancelled ? 0.5 : 1,
                            padding: 0,
                            color: task.isCompleted
                              ? "var(--wise-success-text)"
                              : "var(--wise-muted)",
                          }}
                          title={
                            task.isCompleted
                              ? tr("Mark incomplete", "Отметить невыполненной")
                              : tr("Mark complete", "Отметить выполненной")
                          }
                        >
                          <CheckSquare size={17} />
                        </button>
                        <span
                          className={styles.itemTitle}
                          style={
                            task.isCompleted
                              ? { textDecoration: "line-through", opacity: 0.7 }
                              : undefined
                          }
                        >
                          {task.title}
                        </span>
                      </div>

                      <div className={styles.itemMeta}>
                        <StatusBadge value={task.priority} />
                        {!isStudent &&
                          (task.isPublished ? (
                            <span className={styles.publishedPill}>
                              {tr("Published", "Опубликовано")}
                            </span>
                          ) : (
                            <span className={styles.draftPill}>
                              {tr("Draft", "Черновик")}
                            </span>
                          ))}
                      </div>
                    </div>

                    {task.description && (
                      <p className={styles.blockText}>{task.description}</p>
                    )}
                    {task.additionalInstructions && (
                      <p className={styles.blockText}>
                        <strong>{tr("Instructions:", "Инструкции:")}</strong>{" "}
                        {task.additionalInstructions}
                      </p>
                    )}

                    <div className={styles.itemMeta} style={{ justifyContent: "space-between" }}>
                      <span>
                        {task.deadlineAt
                          ? `${tr("Deadline:", "Дедлайн:")} ${formatShortDate(task.deadlineAt, lang)}`
                          : tr("No deadline", "Без дедлайна")}
                      </span>
                      {canManageFollowUp && (
                        <div style={{ display: "flex", gap: 6 }}>
                          {!task.isPublished && (
                            <button
                              type="button"
                              className={adminStyles.smallButton}
                              disabled={localBusy}
                              onClick={() => void handlePublishSingleTask(task)}
                            >
                              <Send size={12} /> {tr("Publish", "Опубликовать")}
                            </button>
                          )}
                          <button
                            type="button"
                            className={adminStyles.smallButton}
                            disabled={localBusy}
                            onClick={() =>
                              setTaskForm({
                                id: task.id,
                                title: task.title,
                                description: task.description || "",
                                additionalInstructions:
                                  task.additionalInstructions || "",
                                deadlineDate: toDateInputValue(task.deadlineAt),
                                priority: task.rawPriority || "MEDIUM",
                                isPublished: Boolean(task.isPublished),
                              })
                            }
                          >
                            <Pencil size={12} /> {tr("Edit", "Изменить")}
                          </button>
                          <button
                            type="button"
                            className={adminStyles.smallButton}
                            disabled={localBusy}
                            onClick={() => void handleDeleteTask(task)}
                            style={{ color: "var(--wise-danger-text)" }}
                          >
                            <Trash2 size={12} /> {tr("Delete", "Удалить")}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {/* TAB 4: HOMEWORK (INTEGRATED WITH EXISTING WISE ASSIGNMENTS) */}
        {activeTab === "homework" && (
          <>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
                flexWrap: "wrap",
              }}
            >
              <Link href={assignmentsHref} className={styles.meetingLink}>
                <BookOpen size={14} />{" "}
                {tr("Open Full Assignments Section", "Открыть раздел «Задания»")}{" "}
                <ExternalLink size={12} />
              </Link>
              {canManageFollowUp && !homeworkForm && (
                <button
                  type="button"
                  className={adminStyles.primaryButton}
                  onClick={() =>
                    setHomeworkForm({
                      title: "",
                      description: "",
                      instructions: "",
                      deadlineDate: "",
                      priority: "MEDIUM",
                    })
                  }
                >
                  <Plus size={14} /> {tr("Add Homework", "Добавить домашнее задание")}
                </button>
              )}
            </div>

            {canManageFollowUp && homeworkForm && (
              <form onSubmit={handleSaveHomework} className={styles.itemCard}>
                <div className={styles.field}>
                  <label className={styles.fieldLabel}>
                    {tr("Homework Title *", "Название домашнего задания *")}
                  </label>
                  <input
                    required
                    className={styles.input}
                    value={homeworkForm.title}
                    onChange={(e) =>
                      setHomeworkForm({ ...homeworkForm, title: e.target.value })
                    }
                    placeholder={tr(
                      "e.g. Draft Common App Personal Statement (650 words)",
                      "Например: Черновик Personal Statement (650 слов)",
                    )}
                  />
                </div>

                <div className={styles.field}>
                  <label className={styles.fieldLabel}>
                    {tr("Detailed Instructions", "Подробные инструкции")}
                  </label>
                  <textarea
                    className={styles.textarea}
                    value={homeworkForm.instructions}
                    onChange={(e) =>
                      setHomeworkForm({
                        ...homeworkForm,
                        instructions: e.target.value,
                      })
                    }
                    placeholder={tr(
                      "Step-by-step instructions, formatting expectations, submission notes...",
                      "Пошаговые инструкции, требования к сдаче...",
                    )}
                  />
                </div>

                <div className={styles.field}>
                  <label className={styles.fieldLabel}>
                    {tr("Short Description (optional)", "Краткое описание (необязательно)")}
                  </label>
                  <textarea
                    className={styles.textarea}
                    style={{ minHeight: 54 }}
                    value={homeworkForm.description}
                    onChange={(e) =>
                      setHomeworkForm({
                        ...homeworkForm,
                        description: e.target.value,
                      })
                    }
                  />
                </div>

                <div className={styles.row2}>
                  <div className={styles.field}>
                    <label className={styles.fieldLabel}>
                      {tr("Deadline *", "Дедлайн *")}
                    </label>
                    <input
                      type="date"
                      required
                      className={styles.input}
                      value={homeworkForm.deadlineDate}
                      onChange={(e) =>
                        setHomeworkForm({
                          ...homeworkForm,
                          deadlineDate: e.target.value,
                        })
                      }
                    />
                  </div>
                  <div className={styles.field}>
                    <label className={styles.fieldLabel}>
                      {tr("Priority", "Приоритет")}
                    </label>
                    <select
                      className={styles.select}
                      value={homeworkForm.priority}
                      onChange={(e) =>
                        setHomeworkForm({
                          ...homeworkForm,
                          priority: e.target.value,
                        })
                      }
                    >
                      <option value="LOW">{tr("Low", "Низкий")}</option>
                      <option value="MEDIUM">{tr("Medium", "Средний")}</option>
                      <option value="HIGH">{tr("High", "Высокий")}</option>
                    </select>
                  </div>
                </div>

                <div className={styles.actions}>
                  <button
                    type="button"
                    className={adminStyles.secondaryButton}
                    onClick={() => setHomeworkForm(null)}
                  >
                    {tr("Cancel", "Отмена")}
                  </button>
                  <button
                    type="submit"
                    className={adminStyles.primaryButton}
                    disabled={localBusy}
                  >
                    <Save size={14} />{" "}
                    {homeworkForm.id
                      ? tr("Save Homework Changes", "Сохранить изменения")
                      : tr("Assign Homework", "Назначить домашнее задание")}
                  </button>
                </div>
              </form>
            )}

            {homeworkList.length === 0 ? (
              <div className={styles.emptyCard}>
                {tr(
                  "No homework has been assigned from this meeting yet. Homework created here appears directly in the student's Assignments section.",
                  "Домашние задания по этой встрече пока не назначены. Созданные здесь задания автоматически появляются в разделе «Задания» у студента.",
                )}
              </div>
            ) : (
              <div className={styles.cardList}>
                {homeworkList.map((hw) => (
                  <div key={hw.id} className={styles.itemCard}>
                    <div className={styles.itemCardHeader}>
                      <span className={styles.itemTitle}>{hw.title}</span>
                      <div className={styles.itemMeta}>
                        <StatusBadge value={hw.status} />
                        <StatusBadge value={hw.priority} />
                      </div>
                    </div>

                    {hw.instructions && (
                      <p className={styles.blockText}>{hw.instructions}</p>
                    )}
                    {hw.description && hw.description !== hw.instructions && (
                      <p className={styles.blockText}>{hw.description}</p>
                    )}

                    <div className={styles.itemMeta} style={{ justifyContent: "space-between" }}>
                      <span>
                        {tr("Deadline:", "Дедлайн:")}{" "}
                        {hw.currentDeadlineAt
                          ? formatShortDate(hw.currentDeadlineAt, lang)
                          : "—"}
                      </span>
                      <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                        <Link href={assignmentsHref} className={adminStyles.smallButton}>
                          <ExternalLink size={12} /> {tr("Open in Assignments", "Открыть в Заданиях")}
                        </Link>
                        {canManageFollowUp &&
                          hw.rawStatus !== "APPROVED" &&
                          hw.status !== "Approved" && (
                          <button
                            type="button"
                            className={adminStyles.smallButton}
                            disabled={localBusy}
                            onClick={() =>
                              setHomeworkForm({
                                id: hw.id,
                                title: hw.title,
                                description: hw.description || "",
                                instructions: hw.instructions || "",
                                deadlineDate: toDateInputValue(hw.currentDeadlineAt),
                                priority: hw.rawPriority || "MEDIUM",
                              })
                            }
                          >
                            <Pencil size={12} /> {tr("Edit", "Изменить")}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {/* TAB 5: MY PERSONAL FOLLOW-UP TASKS (PRIVATE TO STAFF MEMBER, SYNCED TO MY TASKS) */}
        {!isStudent && activeTab === "staff-tasks" && (
          <>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 10,
                flexWrap: "wrap",
              }}
            >
              <div>
                <strong style={{ fontSize: 14, color: "var(--wise-navy)", display: "block" }}>
                  {tr("My Personal Follow-up Tasks", "Мои личные задачи после встречи")}
                </strong>
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    fontSize: 12,
                    color: "var(--wise-muted)",
                    marginTop: 2,
                  }}
                >
                  <Lock size={12} />
                  {tr(
                    "Private tasks for yourself — appear automatically in your My Tasks workspace. Never shown as student homework and never notify the student.",
                    "Личные задачи для вас — автоматически появляются в «Моих задачах». Не отображаются как домашнее задание и не уведомляют студента.",
                  )}
                </span>
              </div>
              {!staffTaskForm && (
                <button
                  type="button"
                  className={adminStyles.primaryButton}
                  onClick={() =>
                    setStaffTaskForm({
                      title: "",
                      description: "",
                      notes: "",
                      dueAtLocal: "",
                      priority: "MEDIUM",
                      status: "PENDING",
                    })
                  }
                >
                  <Plus size={14} /> {tr("Add to My Tasks", "Добавить в «Мои задачи»")}
                </button>
              )}
            </div>

            {staffTaskForm && (
              <form onSubmit={handleSaveStaffTask} className={styles.itemCard}>
                <div className={styles.field}>
                  <label className={styles.fieldLabel}>
                    {tr("Task Title *", "Название задачи *")}
                  </label>
                  <input
                    required
                    className={styles.input}
                    value={staffTaskForm.title}
                    onChange={(e) =>
                      setStaffTaskForm({ ...staffTaskForm, title: e.target.value })
                    }
                    placeholder={tr(
                      "e.g. Review student's motivation letter / Prepare list of suitable universities",
                      "Например: Проверить мотивационное письмо / Подготовить список вузов",
                    )}
                  />
                </div>

                <div className={styles.field}>
                  <label className={styles.fieldLabel}>
                    {tr("Description (optional)", "Описание (необязательно)")}
                  </label>
                  <textarea
                    className={styles.textarea}
                    value={staffTaskForm.description}
                    onChange={(e) =>
                      setStaffTaskForm({ ...staffTaskForm, description: e.target.value })
                    }
                    placeholder={tr(
                      "Details of what you need to prepare, review, or research...",
                      "Подробности: что нужно проверить, подготовить или изучить...",
                    )}
                  />
                </div>

                <div className={styles.field}>
                  <label className={styles.fieldLabel}>
                    {tr("Personal Notes (optional)", "Личные заметки (необязательно)")}
                  </label>
                  <textarea
                    className={styles.textarea}
                    style={{ minHeight: 52 }}
                    value={staffTaskForm.notes}
                    onChange={(e) =>
                      setStaffTaskForm({ ...staffTaskForm, notes: e.target.value })
                    }
                    placeholder={tr(
                      "Private links or reminders for yourself...",
                      "Личные ссылки или напоминания...",
                    )}
                  />
                </div>

                <div className={styles.row2}>
                  <div className={styles.field}>
                    <label className={styles.fieldLabel}>
                      {tr("Deadline (Date & Time, optional)", "Дедлайн (дата и время)")}
                    </label>
                    <input
                      type="datetime-local"
                      className={styles.input}
                      value={staffTaskForm.dueAtLocal}
                      onChange={(e) =>
                        setStaffTaskForm({
                          ...staffTaskForm,
                          dueAtLocal: e.target.value,
                        })
                      }
                    />
                    <span style={{ fontSize: 11, color: "var(--wise-muted)" }}>
                      {tr("Timezone:", "Часовой пояс:")} {getEffectiveTimezone(userTz)}
                    </span>
                  </div>
                  <div className={styles.field}>
                    <label className={styles.fieldLabel}>
                      {tr("Priority", "Приоритет")}
                    </label>
                    <select
                      className={styles.select}
                      value={staffTaskForm.priority}
                      onChange={(e) =>
                        setStaffTaskForm({
                          ...staffTaskForm,
                          priority: e.target.value,
                        })
                      }
                    >
                      <option value="LOW">{tr("Low", "Низкий")}</option>
                      <option value="MEDIUM">{tr("Medium", "Средний")}</option>
                      <option value="HIGH">{tr("High", "Высокий")}</option>
                    </select>
                  </div>
                </div>

                <div className={styles.field}>
                  <label className={styles.fieldLabel}>
                    {tr("Status", "Статус")}
                  </label>
                  <select
                    className={styles.select}
                    value={staffTaskForm.status}
                    onChange={(e) =>
                      setStaffTaskForm({
                        ...staffTaskForm,
                        status: e.target.value,
                      })
                    }
                  >
                    <option value="PENDING">{tr("Pending", "Ожидает")}</option>
                    <option value="IN_PROGRESS">{tr("In Progress", "В работе")}</option>
                    <option value="COMPLETED">{tr("Completed", "Выполнено")}</option>
                  </select>
                </div>

                <div className={styles.actions}>
                  <button
                    type="button"
                    className={adminStyles.secondaryButton}
                    onClick={() => setStaffTaskForm(null)}
                  >
                    {tr("Cancel", "Отмена")}
                  </button>
                  <button
                    type="submit"
                    className={adminStyles.primaryButton}
                    disabled={localBusy}
                  >
                    <Save size={14} />{" "}
                    {staffTaskForm.id
                      ? tr("Save Changes", "Сохранить изменения")
                      : tr("Save Personal Task", "Сохранить личную задачу")}
                  </button>
                </div>
              </form>
            )}

            {staffTasks.length === 0 ? (
              <div className={styles.emptyCard}>
                {tr(
                  "No personal follow-up tasks for this meeting yet. Tasks you add here appear automatically in your My Tasks dashboard.",
                  "Личных задач после этой встречи пока нет. Добавленные здесь задачи автоматически появляются в «Моих задачах».",
                )}
              </div>
            ) : (
              <div className={styles.cardList}>
                {staffTasks.map((task) => {
                  const effectiveTz = getEffectiveTimezone(userTz);
                  return (
                  <div key={task.id} className={styles.itemCard}>
                    <div className={styles.itemCardHeader}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <button
                          type="button"
                          onClick={() => void handleToggleStaffTaskComplete(task)}
                          disabled={localBusy}
                          style={{
                            border: 0,
                            background: "transparent",
                            cursor: "pointer",
                            padding: 0,
                            color: task.isCompleted
                              ? "var(--wise-success-text)"
                              : "var(--wise-muted)",
                          }}
                          title={
                            task.isCompleted
                              ? tr("Mark incomplete", "Вернуть в активные")
                              : tr("Mark complete", "Отметить выполненной")
                          }
                        >
                          {task.isCompleted ? <CheckSquare size={17} /> : <Square size={17} />}
                        </button>
                        <span
                          className={styles.itemTitle}
                          style={
                            task.isCompleted
                              ? { textDecoration: "line-through", opacity: 0.7 }
                              : undefined
                          }
                        >
                          {task.title}
                        </span>
                      </div>

                      <div className={styles.itemMeta}>
                        <StatusBadge value={task.status || (task.isCompleted ? "Completed" : "Pending")} />
                        <StatusBadge value={task.priority} />
                        <span className={styles.draftPill}>
                          <Lock size={10} style={{ marginRight: 3, verticalAlign: "-1px" }} />
                          {tr("Private", "Личное")}
                        </span>
                      </div>
                    </div>

                    {task.description && <p className={styles.blockText}>{task.description}</p>}
                    {task.notes && task.notes !== task.description && (
                      <p className={styles.blockText} style={{ opacity: 0.85 }}>
                        <strong>{tr("Notes:", "Заметки:")}</strong> {task.notes}
                      </p>
                    )}

                    <div className={styles.itemMeta} style={{ justifyContent: "space-between" }}>
                      <span>
                        {task.dueAt
                          ? `${tr("Deadline:", "Дедлайн:")} ${formatDeadlineDateTime(task.dueAt, { locale: lang, timeZone: effectiveTz })}`
                          : tr("No deadline", "Без срока")}
                      </span>
                      <div style={{ display: "flex", gap: 6 }}>
                        <button
                          type="button"
                          className={adminStyles.smallButton}
                          disabled={localBusy}
                          onClick={() =>
                            setStaffTaskForm({
                              id: task.id,
                              title: task.title,
                              description: task.description || "",
                              notes: task.notes || "",
                              dueAtLocal: isoToDateTimeLocal(task.dueAt, effectiveTz),
                              priority: task.rawPriority || "MEDIUM",
                              status: task.rawStatus || (task.isCompleted ? "COMPLETED" : "PENDING"),
                            })
                          }
                        >
                          <Pencil size={12} /> {tr("Edit", "Изменить")}
                        </button>
                        <button
                          type="button"
                          className={adminStyles.smallButton}
                          disabled={localBusy}
                          onClick={() => void handleDeleteStaffTask(task)}
                          style={{ color: "var(--wise-danger-text)" }}
                        >
                          <Trash2 size={12} /> {tr("Delete", "Удалить")}
                        </button>
                      </div>
                    </div>
                  </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
