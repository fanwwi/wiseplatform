"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlarmClock,
  AlertTriangle,
  Archive,
  Bell,
  BellRing,
  CalendarClock,
  CalendarPlus,
  CalendarX,
  CheckCheck,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Clock3,
  FileCheck2,
  Mail,
  Megaphone,
  MessageSquareText,
  RefreshCw,
  RotateCcw,
  Send,
  Settings,
  Target,
  UserCheck,
  UserRoundX,
} from "lucide-react";

import styles from "../../app/admin/Admin.module.css";
import localStyles from "./NotificationCenterWorkspace.module.css";
import { Modal, StatusBadge } from "../../app/admin/components/AdminUI";
import WiseSelect from "../common/WiseSelect";
import CreatorRoleBadge from "../common/CreatorRoleBadge";
import { useAuth } from "../../app/providers/AuthProvider";
import { useLanguage } from "../../i18n/LanguageContext";
import { formatDateTime } from "../../lib/formatters";
import { toSafeAppHref } from "../../lib/urlSafety";
import { notificationsApi } from "../../lib/services/notificationsApi";
import { settingsApi } from "../../lib/services/settingsApi";
import { studentsApi } from "../../lib/services/studentsApi";
import { curatorsApi } from "../../lib/services/curatorsApi";
import { mentorsApi } from "../../lib/services/mentorsApi";

const TONE_CLASS = {
  GREEN: {
    item: localStyles.itemToneGreen,
    icon: localStyles.iconGreen,
    chip: localStyles.chipGreen,
    dot: "#059669",
  },
  RED: {
    item: localStyles.itemToneRed,
    icon: localStyles.iconRed,
    chip: localStyles.chipRed,
    dot: "#dc2626",
  },
  AMBER: {
    item: localStyles.itemToneAmber,
    icon: localStyles.iconAmber,
    chip: localStyles.chipAmber,
    dot: "#d97706",
  },
  ORANGE: {
    item: localStyles.itemToneOrange,
    icon: localStyles.iconOrange,
    chip: localStyles.chipOrange,
    dot: "#ea580c",
  },
  BLUE: {
    item: localStyles.itemToneBlue,
    icon: localStyles.iconBlue,
    chip: localStyles.chipBlue,
    dot: "#2563eb",
  },
  SKY: {
    item: localStyles.itemToneSky,
    icon: localStyles.iconSky,
    chip: localStyles.chipSky,
    dot: "#0284c7",
  },
  CYAN: {
    item: localStyles.itemToneCyan,
    icon: localStyles.iconCyan,
    chip: localStyles.chipCyan,
    dot: "#0891b2",
  },
  INDIGO: {
    item: localStyles.itemToneIndigo,
    icon: localStyles.iconIndigo,
    chip: localStyles.chipIndigo,
    dot: "#4f46e5",
  },
  PURPLE: {
    item: localStyles.itemTonePurple,
    icon: localStyles.iconPurple,
    chip: localStyles.chipPurple,
    dot: "#7c3aed",
  },
  ROSE: {
    item: localStyles.itemToneRose,
    icon: localStyles.iconRose,
    chip: localStyles.chipRose,
    dot: "#e11d48",
  },
  REMINDER_GOLD: {
    item: localStyles.itemToneReminderGold,
    icon: localStyles.iconReminderGold,
    chip: localStyles.chipReminderGold,
    dot: "#ca8a04",
  },
  REMINDER_MAGENTA: {
    item: localStyles.itemToneReminderMagenta,
    icon: localStyles.iconReminderMagenta,
    chip: localStyles.chipReminderMagenta,
    dot: "#db2777",
  },
  REMINDER_ORANGE: {
    item: localStyles.itemToneReminderOrange,
    icon: localStyles.iconReminderOrange,
    chip: localStyles.chipReminderOrange,
    dot: "#ea580c",
  },
  GRAY: {
    item: localStyles.itemToneGray,
    icon: localStyles.iconGray,
    chip: localStyles.chipGray,
    dot: "#64748b",
  },
};

function resolveNotificationMeta(n) {
  const titleLower = String(n.title || "").toLowerCase();
  const type = n.eventType;

  if (type === "OVERDUE") {
    return {
      icon: AlertTriangle,
      tone: "RED",
      group: "deadlines",
      isReminder: false,
      labelEn: "Overdue",
      labelRu: "Просрочка",
    };
  }
  if (type === "SUBMISSION_APPROVED") {
    return {
      icon: CheckCircle2,
      tone: "GREEN",
      group: "tasks",
      isReminder: false,
      labelEn: "Approved",
      labelRu: "Одобрено",
    };
  }
  if (type === "REVISION_REQUIRED") {
    return {
      icon: RotateCcw,
      tone: "ORANGE",
      group: "tasks",
      isReminder: false,
      labelEn: "Requires Revision",
      labelRu: "На доработку",
    };
  }
  if (type === "STUDENT_INACTIVITY_REMINDER") {
    return {
      icon: UserRoundX,
      tone: "REMINDER_ORANGE",
      group: "attention",
      isReminder: true,
      labelEn: "Inactivity Reminder",
      labelRu: "Напоминание: нет активности",
    };
  }
  if (type === "MEETING_BOOKED") {
    return {
      icon: CalendarPlus,
      tone: "CYAN",
      group: "meetings",
      isReminder: false,
      labelEn: "Meeting Booked",
      labelRu: "Новая встреча",
    };
  }
  if (type === "MEETING_UPDATED") {
    return {
      icon: CalendarClock,
      tone: "CYAN",
      group: "meetings",
      isReminder: false,
      labelEn: "Meeting Updated",
      labelRu: "Встреча изменена",
    };
  }
  if (type === "MEETING_REMINDER") {
    return {
      icon: BellRing,
      tone: "REMINDER_MAGENTA",
      group: "meetings",
      isReminder: true,
      labelEn: "Meeting Reminder",
      labelRu: "Напоминание о встрече",
    };
  }
  if (type === "MEETING_CANCELLED") {
    return {
      icon: CalendarX,
      tone: "RED",
      group: "meetings",
      isReminder: false,
      labelEn: "Meeting Cancelled",
      labelRu: "Встреча отменена",
    };
  }
  if (type === "MEETING_NOTES_PUBLISHED") {
    return {
      icon: FileCheck2,
      tone: "INDIGO",
      group: "meetings",
      isReminder: false,
      labelEn: "Meeting Notes",
      labelRu: "Заметки встречи",
    };
  }
  if (type === "MEETING_FOLLOWUP_CREATED") {
    return {
      icon: ClipboardList,
      tone: "INDIGO",
      group: "meetings",
      isReminder: false,
      labelEn: "Meeting Follow-up",
      labelRu: "Задача по встрече",
    };
  }
  if (type === "DEADLINE_REMINDER") {
    return {
      icon: AlarmClock,
      tone: "REMINDER_GOLD",
      group: "deadlines",
      isReminder: true,
      labelEn: "Deadline Reminder",
      labelRu: "Напоминание о дедлайне",
    };
  }
  if (type === "DEADLINE_CHANGED") {
    return {
      icon: CalendarClock,
      tone: "SKY",
      group: "deadlines",
      isReminder: false,
      labelEn: "Deadline Updated",
      labelRu: "Перенос срока",
    };
  }
  if (type === "NEW_ASSIGNMENT") {
    return {
      icon: ClipboardList,
      tone: "BLUE",
      group: "tasks",
      isReminder: false,
      labelEn: "New Task",
      labelRu: "Новое задание",
    };
  }
  if (type === "NEW_GOAL" || type === "NEW_PLAN_VERSION") {
    return {
      icon: Target,
      tone: "PURPLE",
      group: "goals",
      isReminder: false,
      labelEn: type === "NEW_GOAL" ? "Goal Update" : "Plan Update",
      labelRu: type === "NEW_GOAL" ? "Цель" : "План",
    };
  }

  // Contextual sub-categories within NEW_FEEDBACK / system notices
  if (titleLower.includes("reminder") || titleLower.includes("напоминан")) {
    return {
      icon: BellRing,
      tone: "REMINDER_GOLD",
      group: "deadlines",
      isReminder: true,
      labelEn: "Reminder",
      labelRu: "Напоминание",
    };
  }
  if (titleLower.includes("requires check") || titleLower.includes("first submission")) {
    return {
      icon: ClipboardCheck,
      tone: "AMBER",
      group: "tasks",
      isReminder: false,
      labelEn: "Requires Check",
      labelRu: "Требует проверки",
    };
  }
  if (titleLower.includes("resubmission") || titleLower.includes("submitted")) {
    return {
      icon: ClipboardCheck,
      tone: "BLUE",
      group: "tasks",
      isReminder: false,
      labelEn: "Submission",
      labelRu: "Сдача работы",
    };
  }
  if (titleLower.includes("activated") || titleLower.includes("profile")) {
    return {
      icon: UserCheck,
      tone: "GREEN",
      group: "system",
      isReminder: false,
      labelEn: "Account",
      labelRu: "Аккаунт",
    };
  }
  if (titleLower.includes("document") || n.relatedEntityType === "document") {
    return {
      icon: FileCheck2,
      tone: "PURPLE",
      group: "tasks",
      isReminder: false,
      labelEn: "Document",
      labelRu: "Документ",
    };
  }
  if (n.broadcastId) {
    return {
      icon: Megaphone,
      tone: "ROSE",
      group: "system",
      isReminder: false,
      labelEn: "Announcement",
      labelRu: "Объявление",
    };
  }

  return {
    icon: MessageSquareText,
    tone: "BLUE",
    group: "tasks",
    isReminder: false,
    labelEn: "Feedback",
    labelRu: "Обратная связь",
  };
}

function getDateBucket(isoStr, tr) {
  if (!isoStr) return tr("Earlier", "Ранее");
  const date = new Date(isoStr);
  if (Number.isNaN(date.getTime())) return tr("Earlier", "Ранее");

  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startYesterday = startToday - 86_400_000;
  const startWeek = startToday - 6 * 86_400_000;
  const ts = date.getTime();

  if (ts >= startToday) return tr("Today", "Сегодня");
  if (ts >= startYesterday) return tr("Yesterday", "Вчера");
  if (ts >= startWeek) return tr("This Week", "На этой неделе");
  return tr("Earlier", "Ранее");
}

const CATEGORY_FILTERS = [
  { id: "ALL", en: "All", ru: "Все", dot: null },
  { id: "reminders", en: "Reminders", ru: "Напоминания", dot: "#db2777" },
  { id: "tasks", en: "Tasks & Reviews", ru: "Задания и проверки", dot: "#2563eb" },
  { id: "meetings", en: "Meetings", ru: "Встречи", dot: "#0891b2" },
  { id: "deadlines", en: "Deadlines", ru: "Дедлайны", dot: "#dc2626" },
  { id: "goals", en: "Goals & Plans", ru: "Цели и планы", dot: "#7c3aed" },
  { id: "attention", en: "Attention", ru: "Внимание", dot: "#ea580c" },
];

/**
 * Notification Center shared across Admin, Curator, and Student portals.
 */
export default function NotificationCenterWorkspace({ role = "ADMIN" }) {
  const { user } = useAuth();
  const { tr, lang } = useLanguage();
  const isAdmin = role === "ADMIN";
  const canBroadcast = role === "ADMIN" || role === "CURATOR" || role === "MENTOR";
  const userTz = user?.timezone || "UTC";

  const [activeTab, setActiveTab] = useState("inbox"); // inbox | broadcasts | preferences
  const [items, setItems] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [mailProvider, setMailProvider] = useState("memory");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [senderRoleFilter, setSenderRoleFilter] = useState("ALL");

  const [broadcasts, setBroadcasts] = useState([]);
  const [prefs, setPrefs] = useState(null);
  const [groups, setGroups] = useState([]);
  const [students, setStudents] = useState([]);
  const [curators, setCurators] = useState([]);
  const [mentors, setMentors] = useState([]);
  const [staffSearch, setStaffSearch] = useState("");

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [modalError, setModalError] = useState("");
  const [reminderError, setReminderError] = useState("");
  const [notice, setNotice] = useState("");
  const [reloadTick, setReloadTick] = useState(0);

  const [showCompose, setShowCompose] = useState(false);
  const [broadcastForm, setBroadcastForm] = useState({
    title: "",
    message: "",
    recipientScope: "ALL_STUDENTS",
    targetGroupId: "",
    targetStudentId: "",
  });

  const [showReminderModal, setShowReminderModal] = useState(false);
  const [reminderForm, setReminderForm] = useState({
    title: "",
    message: "",
    curatorIds: [],
    mentorIds: [],
    studentId: "",
    studentName: "",
  });

  const openStaffReminderModal = useCallback(
    ({
      curatorId = "",
      mentorId = "",
      studentId = "",
      studentName = "",
      inactiveDays = "",
    } = {}) => {
      const daysLabel = inactiveDays ? String(inactiveDays) : "2+";
      const safeName = studentName ? studentName.trim() : "";
      const defaultTitle = safeName
        ? tr(
            `Reminder: No activity for ${safeName} (${daysLabel}d)`,
            `Напоминание: нет работы со студентом ${safeName} (${daysLabel} дн.)`,
          )
        : "";
      const defaultMessage = safeName
        ? tr(
            `No work has been recorded for ${safeName} for ${daysLabel} day(s). Please check in with the student, review their assignments, or update their plan.`,
            `По студенту ${safeName} не велась работа уже ${daysLabel} дн. Пожалуйста, свяжитесь со студентом, проверьте задания или обновите план работы.`,
          )
        : "";

      setReminderError("");
      setStaffSearch("");
      setReminderForm({
        title: defaultTitle,
        message: defaultMessage,
        curatorIds: curatorId ? [curatorId] : [],
        mentorIds: mentorId ? [mentorId] : [],
        studentId: studentId || "",
        studentName: safeName,
      });
      setShowReminderModal(true);
    },
    [tr],
  );

  const loadInbox = useCallback(() => {
    setLoading(true);
    setReloadTick((t) => t + 1);
  }, []);

  const loadBroadcasts = useCallback(async () => {
    if (!canBroadcast) return;
    try {
      const res = await notificationsApi.listBroadcasts({ limit: 30 });
      setBroadcasts(res.data || []);
    } catch {
      // ignore
    }
  }, [canBroadcast]);

  const emitUnreadCount = useCallback((nextCount) => {
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("wise:notifications-updated", {
          detail: { unreadCount: Math.max(0, Number(nextCount) || 0) },
        }),
      );
    }
  }, []);

  useEffect(() => {
    let active = true;
    notificationsApi
      .list({ limit: 60, unreadOnly })
      .then((res) => {
        if (!active) return;
        setItems(res.data || []);
        setUnreadCount(res.unreadCount);
        emitUnreadCount(res.unreadCount);
        setMailProvider(res.mailProvider || "memory");
        setError("");
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : tr("Failed to load notifications.", "Не удалось загрузить уведомления."),
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [unreadOnly, reloadTick, tr, emitUnreadCount]);

  useEffect(() => {
    let active = true;
    if (canBroadcast) {
      notificationsApi
        .listBroadcasts({ limit: 30 })
        .then((res) => {
          if (active) setBroadcasts(res.data || []);
        })
        .catch(() => {});
    }
    notificationsApi
      .getPreferences()
      .then((p) => {
        if (active) setPrefs(p);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [canBroadcast]);

  useEffect(() => {
    if (!canBroadcast) return;
    let active = true;
    async function loadTargets() {
      try {
        const ref = await settingsApi.getReference();
        if (active) setGroups(ref?.groups || []);
        if (role === "ADMIN") {
          const [st, cur, men] = await Promise.all([
            studentsApi.list({ limit: 100, status: "ACTIVE" }),
            curatorsApi.list({ limit: 100, includeArchived: false }),
            mentorsApi.list({ limit: 100, includeArchived: false }),
          ]);
          if (active) {
            setStudents(st.data || []);
            setCurators(
              (cur.data || []).filter(
                (c) => !c.isArchived && c.rawStatus !== "INACTIVE",
              ),
            );
            setMentors(
              (men.data || []).filter(
                (m) => !m.isArchived && m.rawStatus !== "INACTIVE",
              ),
            );
          }
        } else if (role === "MENTOR") {
          const st = await mentorsApi.getMyStudents({ limit: 100 });
          if (active) {
            setStudents(
              (st.data || []).filter((r) => r.student).map((r) => r.student),
            );
          }
        } else {
          const st = await curatorsApi.getMyStudents({ limit: 100 });
          if (active) {
            setStudents(
              (st.data || [])
                .filter((r) => r.assignmentRole === "PRIMARY" && r.student)
                .map((r) => r.student),
            );
          }
        }
      } catch {
        // ignore
      }
    }
    void loadTargets();
    return () => {
      active = false;
    };
  }, [canBroadcast, role]);

  const groupedItems = useMemo(() => {
    const filtered = items.filter((n) => {
      if (senderRoleFilter !== "ALL") {
        const inferredRole =
          n.senderRole ||
          (/\bmentor\b|ментор/i.test(`${n.title} ${n.message}`)
            ? "MENTOR"
            : /\bcurator\b|куратор/i.test(`${n.title} ${n.message}`)
              ? "CURATOR"
              : null);
        if (inferredRole !== senderRoleFilter) return false;
      }
      if (categoryFilter === "ALL") return true;
      const meta = resolveNotificationMeta(n);
      if (categoryFilter === "reminders") {
        return Boolean(meta.isReminder);
      }
      if (categoryFilter === "attention") {
        return (
          meta.tone === "RED" ||
          meta.tone === "ORANGE" ||
          meta.tone === "AMBER" ||
          meta.tone === "REMINDER_GOLD" ||
          meta.tone === "REMINDER_ORANGE" ||
          meta.tone === "REMINDER_MAGENTA"
        );
      }
      return meta.group === categoryFilter;
    });

    const buckets = new Map();
    for (const item of filtered) {
      const label = getDateBucket(item.sentAt, tr);
      if (!buckets.has(label)) buckets.set(label, []);
      buckets.get(label).push(item);
    }
    return Array.from(buckets.entries());
  }, [items, categoryFilter, senderRoleFilter, tr]);

  const handleMarkRead = async (n) => {
    if (n.isRead) return;
    try {
      await notificationsApi.markRead(n.id);
      const next = Math.max(0, unreadCount - 1);
      setUnreadCount(next);
      emitUnreadCount(next);
      setItems((prev) => prev.map((it) => (it.id === n.id ? { ...it, isRead: true } : it)));
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : tr("Failed to update notification.", "Не удалось обновить уведомление."),
      );
    }
  };

  const handleMarkAllRead = async () => {
    setBusy(true);
    try {
      await notificationsApi.markAllRead();
      setUnreadCount(0);
      emitUnreadCount(0);
      loadInbox();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : tr("Failed to mark all as read.", "Не удалось отметить уведомления прочитанными."),
      );
    } finally {
      setBusy(false);
    }
  };

  const handleArchive = async (id) => {
    try {
      const target = items.find((item) => item.id === id);
      await notificationsApi.archive(id);
      if (target && !target.isRead) {
        const next = Math.max(0, unreadCount - 1);
        setUnreadCount(next);
        emitUnreadCount(next);
      }
      setItems((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : tr("Failed to archive notification.", "Не удалось архивировать уведомление."),
      );
    }
  };

  useEffect(() => {
    if (!isAdmin || typeof window === "undefined") return undefined;
    const params = new URLSearchParams(window.location.search);
    const shouldRemind =
      params.get("remind") === "1" ||
      params.get("compose") === "1" ||
      Boolean(params.get("remindCuratorId"));
    if (!shouldRemind) return undefined;

    const curatorId =
      params.get("curatorId") || params.get("remindCuratorId") || "";
    const mentorId = params.get("mentorId") || "";
    const studentId = params.get("studentId") || "";
    const studentName = params.get("studentName") || "";
    const inactiveDays = params.get("inactiveDays") || "";

    const cleanUrl = window.location.pathname;
    window.history.replaceState({}, "", cleanUrl);

    const timer = setTimeout(() => {
      openStaffReminderModal({
        curatorId,
        mentorId,
        studentId,
        studentName,
        inactiveDays,
      });
    }, 0);

    return () => clearTimeout(timer);
  }, [isAdmin, openStaffReminderModal]);

  const handleRemindFromNotification = useCallback(
    (n) => {
      void handleMarkRead(n);
      let curatorId = "";
      let mentorId = "";
      let studentId =
        n.relatedEntityType === "StudentProfile" ? n.relatedEntityId || "" : "";
      let studentName = "";
      let inactiveDays = "";

      const hrefSource = n.adminHref || "";
      if (hrefSource.includes("?")) {
        try {
          const parsed = new URL(hrefSource, "http://localhost");
          curatorId =
            parsed.searchParams.get("curatorId") ||
            parsed.searchParams.get("remindCuratorId") ||
            "";
          mentorId = parsed.searchParams.get("mentorId") || "";
          studentId = parsed.searchParams.get("studentId") || studentId;
          studentName = parsed.searchParams.get("studentName") || "";
          inactiveDays = parsed.searchParams.get("inactiveDays") || "";
        } catch {
          // ignore malformed href
        }
      }

      if (studentId && (!curatorId || !mentorId || !studentName)) {
        const matchedStudent = students.find((s) => s.id === studentId);
        if (matchedStudent) {
          if (!curatorId && matchedStudent.curatorId) {
            curatorId = matchedStudent.curatorId;
          }
          if (!mentorId && matchedStudent.mentorId) {
            mentorId = matchedStudent.mentorId;
          }
          if (!studentName && matchedStudent.name) {
            studentName = matchedStudent.name;
          }
        }
      }

      if (!studentName && n.title) {
        const idx = n.title.indexOf(":");
        if (idx > -1) {
          studentName = n.title.slice(idx + 1).trim();
        }
      }

      if (!inactiveDays && n.message) {
        const match = n.message.match(/(\d+)\s*(?:day|дн)/i);
        if (match) inactiveDays = match[1];
      }

      openStaffReminderModal({
        curatorId,
        mentorId,
        studentId,
        studentName,
        inactiveDays,
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [students, openStaffReminderModal],
  );

  const handleSendBroadcast = async (e) => {
    e.preventDefault();
    if (!broadcastForm.title.trim() || !broadcastForm.message.trim()) return;
    setBusy(true);
    setModalError("");
    try {
      const res = await notificationsApi.createBroadcast(broadcastForm);
      setShowCompose(false);
      setBroadcastForm({
        title: "",
        message: "",
        recipientScope: "ALL_STUDENTS",
        targetGroupId: "",
        targetStudentId: "",
      });
      setNotice(
        tr(
          `Announcement sent to ${res.deliveredCount} recipient(s).`,
          `Объявление отправлено получателям: ${res.deliveredCount}.`,
        ),
      );
      setActiveTab("broadcasts");
      await loadBroadcasts();
      loadInbox();
    } catch (err) {
      setModalError(
        err instanceof Error
          ? err.message
          : tr("Failed to send announcement.", "Не удалось отправить объявление."),
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSendStaffReminder = async (e) => {
    e.preventDefault();
    if (!reminderForm.title.trim() || !reminderForm.message.trim()) return;
    const totalSelected =
      (reminderForm.curatorIds?.length || 0) +
      (reminderForm.mentorIds?.length || 0);
    if (totalSelected === 0) {
      setReminderError(
        tr(
          "Please select at least one curator or mentor.",
          "Выберите хотя бы одного куратора или ментора.",
        ),
      );
      return;
    }

    setBusy(true);
    setReminderError("");
    try {
      const res = await notificationsApi.sendStaffReminder(reminderForm);
      setShowReminderModal(false);
      setStaffSearch("");
      setReminderForm({
        title: "",
        message: "",
        curatorIds: [],
        mentorIds: [],
        studentId: "",
        studentName: "",
      });
      setNotice(
        tr(
          `Reminder sent to ${res.deliveredCount} staff member(s) (curators: ${res.curatorCount}, mentors: ${res.mentorCount}).`,
          `Напоминание отправлено сотрудникам: ${res.deliveredCount} (кураторам: ${res.curatorCount}, менторам: ${res.mentorCount}).`,
        ),
      );
      loadInbox();
    } catch (err) {
      setReminderError(
        err instanceof Error
          ? err.message
          : tr("Failed to send reminder.", "Не удалось отправить напоминание."),
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSavePrefs = async (e) => {
    e.preventDefault();
    if (!prefs) return;
    setBusy(true);
    try {
      const updated = await notificationsApi.updatePreferences({
        newSubmissions: Boolean(prefs.newSubmissions),
        overdueAlerts: Boolean(prefs.overdueAlerts),
        deadlineReminders: Boolean(prefs.deadlineReminders),
        goalReviewRequests: Boolean(prefs.goalReviewRequests),
        assignmentUpdates: Boolean(prefs.assignmentUpdates),
        feedbackAlerts: Boolean(prefs.feedbackAlerts),
        emailEnabled: Boolean(prefs.emailEnabled),
        inAppEnabled: Boolean(prefs.inAppEnabled),
        digestFrequency: prefs.digestFrequency || "DAILY",
      });
      setPrefs(updated);
      setNotice(tr("Notification preferences saved.", "Настройки уведомлений сохранены."));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={localStyles.root}>
      <header className={localStyles.headerBar}>
        <div className={localStyles.headerTitleGroup}>
          <div className={localStyles.titleRow}>
            <h1 className={localStyles.title}>{tr("Notifications", "Уведомления")}</h1>
            {unreadCount > 0 && (
              <span className={localStyles.unreadPill}>
                {unreadCount} {tr("unread", "непрочит.")}
              </span>
            )}
          </div>
          <p className={localStyles.subtitle}>
            {tr(
              "Tasks, reviews, meetings, deadlines, and activity reminders organized by priority.",
              "Задания, проверки, встречи, дедлайны и напоминания с разделением по приоритету.",
            )}
          </p>
        </div>

        <div className={localStyles.headerActions}>
          {isAdmin && (
            <button
              type="button"
              className={localStyles.remindHeaderBtn}
              onClick={() => openStaffReminderModal()}
              disabled={busy}
            >
              <BellRing size={14} />{" "}
              {tr("Remind Curators / Mentors", "Напомнить кураторам / менторам")}
            </button>
          )}
          {canBroadcast && (
            <button
              type="button"
              className={styles.primaryButton}
              onClick={() => {
                setModalError("");
                setBroadcastForm({
                  title: "",
                  message: "",
                  recipientScope: "ALL_STUDENTS",
                  targetGroupId: "",
                  targetStudentId: "",
                });
                setShowCompose(true);
              }}
            >
              <Megaphone size={14} /> {tr("Announcement", "Объявление")}
            </button>
          )}
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={loadInbox}
            disabled={loading}
          >
            <RefreshCw size={14} /> {tr("Refresh", "Обновить")}
          </button>
        </div>
      </header>

      {notice && <div className={localStyles.noticeBanner}>{notice}</div>}
      {error && <div className={localStyles.errorBanner}>{error}</div>}

      <nav className={localStyles.tabsRow} aria-label="Notification sections">
        <button
          type="button"
          className={`${localStyles.tabButton} ${activeTab === "inbox" ? localStyles.tabButtonActive : ""}`}
          onClick={() => setActiveTab("inbox")}
        >
          <Bell size={14} />
          {tr("Inbox", "Входящие")}
          {unreadCount > 0 && <span className={localStyles.tabCount}>{unreadCount}</span>}
        </button>
        {canBroadcast && (
          <button
            type="button"
            className={`${localStyles.tabButton} ${activeTab === "broadcasts" ? localStyles.tabButtonActive : ""}`}
            onClick={() => setActiveTab("broadcasts")}
          >
            <Megaphone size={14} />
            {tr("Announcements", "Рассылки")} ({broadcasts.length})
          </button>
        )}
        <button
          type="button"
          className={`${localStyles.tabButton} ${activeTab === "preferences" ? localStyles.tabButtonActive : ""}`}
          onClick={() => setActiveTab("preferences")}
        >
          <Settings size={14} />
          {tr("Preferences", "Настройки")}
        </button>
      </nav>

      {activeTab === "inbox" && (
        <section className={localStyles.surface}>
          <div className={localStyles.toolbar}>
            <div className={localStyles.filterRow}>
              <button
                type="button"
                className={`${localStyles.filterChip} ${!unreadOnly ? localStyles.filterChipActive : ""}`}
                onClick={() => setUnreadOnly(false)}
              >
                {tr("All", "Все")}
              </button>
              <button
                type="button"
                className={`${localStyles.filterChip} ${unreadOnly ? localStyles.filterChipActive : ""}`}
                onClick={() => setUnreadOnly(true)}
              >
                {tr("Unread", "Непрочитанные")} ({unreadCount})
              </button>
              {CATEGORY_FILTERS.filter((c) => c.id !== "ALL").map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  className={`${localStyles.filterChip} ${
                    categoryFilter === cat.id ? localStyles.filterChipActive : ""
                  }`}
                  onClick={() =>
                    setCategoryFilter((prev) => (prev === cat.id ? "ALL" : cat.id))
                  }
                >
                  {cat.dot && (
                    <span
                      className={localStyles.filterDot}
                      style={{
                        background:
                          categoryFilter === cat.id ? "#ffffff" : cat.dot,
                      }}
                    />
                  )}
                  {lang === "ru" ? cat.ru : cat.en}
                </button>
              ))}
              {(role === "STUDENT" || role === "ADMIN") &&
                [
                  { id: "CURATOR", en: "From Curator", ru: "От куратора" },
                  { id: "MENTOR", en: "From Mentor", ru: "От ментора" },
                ].map((src) => (
                  <button
                    key={src.id}
                    type="button"
                    className={`${localStyles.filterChip} ${
                      senderRoleFilter === src.id ? localStyles.filterChipActive : ""
                    }`}
                    onClick={() =>
                      setSenderRoleFilter((prev) => (prev === src.id ? "ALL" : src.id))
                    }
                  >
                    {lang === "ru" ? src.ru : src.en}
                  </button>
                ))}
            </div>

            <div className={localStyles.toolbarRight}>
              <span className={localStyles.mailBadge}>
                <Mail size={13} /> {tr("Delivery", "Канал")}: {mailProvider.toUpperCase()}
              </span>
              {unreadCount > 0 && (
                <button
                  type="button"
                  className={styles.smallButton}
                  onClick={handleMarkAllRead}
                  disabled={busy}
                >
                  <CheckCheck size={14} /> {tr("Mark all read", "Прочитать все")}
                </button>
              )}
            </div>
          </div>

          {loading ? (
            <div className={styles.emptyState}>
              <Bell size={26} />
              <h3>{tr("Loading notifications...", "Загрузка уведомлений...")}</h3>
            </div>
          ) : groupedItems.length === 0 ? (
            <div className={styles.emptyState}>
              <Bell size={28} />
              <h3>{tr("You are all caught up", "Новых уведомлений нет")}</h3>
              <p>
                {unreadOnly || categoryFilter !== "ALL"
                  ? tr("No notifications match your current filter.", "По выбранному фильтру уведомлений нет.")
                  : tr(
                      "Notifications for tasks, meetings, deadlines, and reviews will appear here.",
                      "Уведомления о заданиях, встречах, дедлайнах и проверках появятся здесь.",
                    )}
              </p>
            </div>
          ) : (
            <div>
              {groupedItems.map(([dateLabel, groupList]) => (
                <div key={dateLabel} className={localStyles.dateGroup}>
                  <div className={localStyles.dateGroupHeader}>
                    {dateLabel} · {groupList.length}
                  </div>
                  <div className={localStyles.feedList}>
                    {groupList.map((n) => {
                      const isAdminInactivityAlert =
                        isAdmin && n.eventType === "STUDENT_INACTIVITY_REMINDER";
                      const rawHref = isAdminInactivityAlert
                        ? n.targetHref
                        : isAdmin
                          ? n.adminHref || n.targetHref
                          : n.targetHref;
                      const href = toSafeAppHref(rawHref, null);
                      const meta = resolveNotificationMeta(n);
                      const tone = TONE_CLASS[meta.tone] || TONE_CLASS.BLUE;
                      const Icon = meta.icon;

                      return (
                        <article
                          key={n.id}
                          className={`${localStyles.item} ${tone.item} ${
                            meta.isReminder ? localStyles.itemReminder : ""
                          } ${!n.isRead ? localStyles.itemUnread : localStyles.itemRead}`}
                        >
                          <div className={localStyles.itemMain}>
                            <div className={`${localStyles.iconBox} ${tone.icon}`}>
                              <Icon size={18} strokeWidth={2.2} />
                            </div>

                            <div className={localStyles.itemBody}>
                              <div className={localStyles.itemHead}>
                                {!n.isRead && (
                                  <span
                                    aria-label="Unread"
                                    className={localStyles.unreadDot}
                                    style={{
                                      background: tone.dot,
                                      boxShadow: `0 0 0 3px ${tone.dot}33`,
                                    }}
                                  />
                                )}
                                <span className={localStyles.itemTitle}>{n.title}</span>
                                <span className={`${localStyles.categoryChip} ${tone.chip}`}>
                                  {meta.isReminder && <BellRing size={11} strokeWidth={2.5} />}
                                  {lang === "ru" ? meta.labelRu : meta.labelEn}
                                </span>
                                {(n.senderRole === "MENTOR" ||
                                  n.senderRole === "CURATOR" ||
                                  n.senderRole === "ADMIN") && (
                                  <CreatorRoleBadge
                                    role={n.senderRole}
                                    name={n.senderName}
                                    compact
                                  />
                                )}
                              </div>

                              <p className={localStyles.itemMessage}>{n.message}</p>

                              <div className={localStyles.itemMeta}>
                                {n.senderName && <span>{n.senderName}</span>}
                                {n.senderName && <span>·</span>}
                                <span>
                                  {n.sentAt
                                    ? formatDateTime(n.sentAt, userTz)
                                    : n.sentDate}
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className={localStyles.itemActions}>
                            {isAdminInactivityAlert && (
                              <button
                                type="button"
                                className={localStyles.remindActionBtn}
                                onClick={() => handleRemindFromNotification(n)}
                              >
                                <BellRing size={13} />
                                {tr("Remind", "Напомнить")}
                              </button>
                            )}
                            {href && (
                              <Link
                                href={href}
                                className={styles.smallButton}
                                onClick={() => void handleMarkRead(n)}
                              >
                                {tr("Open", "Открыть")}
                              </Link>
                            )}
                            {!n.isRead && (
                              <button
                                type="button"
                                className={styles.smallButton}
                                onClick={() => handleMarkRead(n)}
                              >
                                {tr("Read", "Прочитано")}
                              </button>
                            )}
                            <button
                              type="button"
                              className={styles.iconBtn}
                              onClick={() => handleArchive(n.id)}
                              title={tr("Archive", "В архив")}
                              aria-label={tr("Archive notification", "Архивировать уведомление")}
                            >
                              <Archive size={13} />
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {activeTab === "broadcasts" && canBroadcast && (
        <section className={localStyles.surface}>
          {broadcasts.length === 0 ? (
            <div className={styles.emptyState}>
              <Megaphone size={26} />
              <h3>{tr("No announcements sent yet", "Рассылок пока нет")}</h3>
            </div>
          ) : (
            <div className={localStyles.broadcastList}>
              {broadcasts.map((b) => (
                <div key={b.id} className={localStyles.broadcastRow}>
                  <div>
                    <strong className={localStyles.itemTitle}>{b.title}</strong>
                    <p className={localStyles.itemMessage}>{b.message}</p>
                    <div className={localStyles.itemMeta}>
                      <span>{b.senderName}</span>
                      <span>·</span>
                      <span>{b.recipientScope}</span>
                      <span>·</span>
                      <span>
                        {b.totalRecipients} {tr("recipients", "получ.")}
                      </span>
                      <span>·</span>
                      <span>{b.sentDate}</span>
                    </div>
                  </div>
                  <StatusBadge value="Published" />
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {activeTab === "preferences" && prefs && (
        <section className={`${localStyles.surface} ${localStyles.prefsPanel}`}>
          <form onSubmit={handleSavePrefs} className={localStyles.prefsForm}>
            {[
              { key: "inAppEnabled", label: tr("In-App Notifications", "Уведомления внутри платформы") },
              { key: "emailEnabled", label: tr("Email Notifications", "Уведомления на email") },
              { key: "assignmentUpdates", label: tr("New Assignments & Updates", "Новые задания и обновления") },
              { key: "deadlineReminders", label: tr("Deadline & Meeting Reminders (3d / 1d / 3h)", "Напоминания о дедлайнах и встречах (3д / 1д / 3ч)") },
              { key: "overdueAlerts", label: tr("Overdue & Inactivity Alerts", "Просрочки и неактивность студентов") },
              { key: "feedbackAlerts", label: tr("Meetings, Reviews & Feedback", "Встречи, проверки и обратная связь") },
              { key: "newSubmissions", label: tr("Student Submissions (Staff)", "Новые сдачи студентов") },
              { key: "goalReviewRequests", label: tr("Goal & Plan Updates", "Обновления целей и плана") },
            ].map((row) => {
              const checked = Boolean(prefs[row.key]);
              return (
                <div key={row.key} className={localStyles.prefRow}>
                  <span>{row.label}</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={checked}
                    className={`${styles.switchBtn} ${checked ? styles.switchBtnActive : ""}`}
                    onClick={() => setPrefs((p) => ({ ...p, [row.key]: !checked }))}
                  >
                    <span className={styles.switchThumb} />
                  </button>
                </div>
              );
            })}

            <div className={styles.formGroup}>
              <label>{tr("Digest Frequency", "Частота дайджеста")}</label>
              <WiseSelect
                value={prefs.digestFrequency || "DAILY"}
                onChange={(val) => setPrefs((p) => ({ ...p, digestFrequency: val }))}
                options={[
                  { value: "IMMEDIATE", label: tr("Immediate", "Мгновенно") },
                  { value: "DAILY", label: tr("Daily Digest", "Ежедневно") },
                  { value: "WEEKLY", label: tr("Weekly Digest", "Еженедельно") },
                ]}
              />
            </div>

            <div>
              <button type="submit" className={styles.primaryButton} disabled={busy}>
                {busy ? tr("Saving...", "Сохранение...") : tr("Save Preferences", "Сохранить настройки")}
              </button>
            </div>
          </form>
        </section>
      )}

      {showCompose && (
        <Modal
          title={tr("Send Announcement", "Новое объявление")}
          subtitle={
            isAdmin
              ? tr(
                  "Deliver a one-way notification to students, a group, an individual student, curators, or mentors.",
                  "Отправьте объявление студентам, группе, конкретному студенту, кураторам или менторам.",
                )
              : tr(
                  "Deliver a one-way notification to your assigned students, a group, or an individual student.",
                  "Отправьте объявление вашим студентам, группе или конкретному студенту.",
                )
          }
          onClose={() => {
            setModalError("");
            setShowCompose(false);
          }}
          maxWidth={540}
        >
          <form onSubmit={handleSendBroadcast} className={localStyles.composeForm}>
            {modalError && (
              <div role="alert" style={{ padding: "8px 12px", borderRadius: 8, background: "var(--wise-danger-bg)", border: "1px solid var(--wise-danger-border)", color: "var(--wise-danger-text)", fontSize: 13 }}>
                {modalError}
              </div>
            )}
            <div className={styles.formGroup}>
              <label>{tr("Recipients", "Получатели")}</label>
              <WiseSelect
                value={broadcastForm.recipientScope}
                onChange={(val) =>
                  setBroadcastForm((f) => ({ ...f, recipientScope: val }))
                }
                options={[
                  {
                    value: "ALL_STUDENTS",
                    label: isAdmin
                      ? tr("All Active Students", "Все активные студенты")
                      : role === "MENTOR"
                        ? tr("All My Assigned Students", "Все мои назначенные студенты")
                        : tr("All My PRIMARY Students", "Все мои PRIMARY студенты"),
                  },
                  { value: "GROUP", label: tr("Student Group", "Группа студентов") },
                  { value: "INDIVIDUAL_STUDENT", label: tr("Individual Student", "Конкретный студент") },
                  ...(isAdmin
                    ? [
                        { value: "ALL_CURATORS", label: tr("All Active Curators", "Все активные кураторы") },
                        { value: "ALL_MENTORS", label: tr("All Active Mentors", "Все активные менторы") },
                      ]
                    : []),
                ]}
              />
            </div>

            {broadcastForm.recipientScope === "GROUP" && (
              <div className={styles.formGroup}>
                <label>{tr("Select Group *", "Выберите группу *")}</label>
                <WiseSelect
                  value={broadcastForm.targetGroupId}
                  onChange={(val) => setBroadcastForm((f) => ({ ...f, targetGroupId: val }))}
                  placeholder={tr("Select group", "Выберите группу")}
                  options={groups.map((g) => ({
                    value: g.id,
                    label: g.name,
                    sublabel: g.category || "General",
                  }))}
                />
              </div>
            )}

            {broadcastForm.recipientScope === "INDIVIDUAL_STUDENT" && (
              <div className={styles.formGroup}>
                <label>{tr("Select Student *", "Выберите студента *")}</label>
                <WiseSelect
                  value={broadcastForm.targetStudentId}
                  onChange={(val) => setBroadcastForm((f) => ({ ...f, targetStudentId: val }))}
                  placeholder={tr("Select student", "Выберите студента")}
                  options={students.map((s) => ({
                    value: s.id,
                    label: s.name,
                    sublabel: s.email,
                  }))}
                />
              </div>
            )}

            <div className={styles.formGroup}>
              <label>{tr("Title *", "Заголовок *")}</label>
              <input
                type="text"
                required
                value={broadcastForm.title}
                onChange={(e) => setBroadcastForm((f) => ({ ...f, title: e.target.value }))}
              />
            </div>

            <div className={styles.formGroup}>
              <label>{tr("Message *", "Сообщение *")}</label>
              <textarea
                rows={4}
                required
                value={broadcastForm.message}
                onChange={(e) => setBroadcastForm((f) => ({ ...f, message: e.target.value }))}
              />
            </div>

            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setShowCompose(false)}
              >
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={styles.primaryButton} disabled={busy}>
                <Send size={14} />{" "}
                {busy
                  ? tr("Sending...", "Отправка...")
                  : tr("Send Announcement", "Отправить")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {showReminderModal && isAdmin && (
        <Modal
          title={tr("Send Reminder to Curators & Mentors", "Напомнить кураторам и менторам")}
          subtitle={tr(
            "Select curators and/or mentors with checkboxes. They will receive a highlighted reminder notification.",
            "Отметьте нужных кураторов и/или менторов галочками — им придёт яркое уведомление-напоминание.",
          )}
          onClose={() => {
            setReminderError("");
            setShowReminderModal(false);
          }}
          maxWidth={620}
        >
          <form onSubmit={handleSendStaffReminder} className={localStyles.composeForm}>
            {reminderError && (
              <div
                role="alert"
                style={{
                  padding: "8px 12px",
                  borderRadius: 8,
                  background: "var(--wise-danger-bg)",
                  border: "1px solid var(--wise-danger-border)",
                  color: "var(--wise-danger-text)",
                  fontSize: 13,
                }}
              >
                {reminderError}
              </div>
            )}

            {reminderForm.studentName && (
              <div className={localStyles.reminderContextPill}>
                <span>
                  {tr("Student:", "Студент:")} <strong>{reminderForm.studentName}</strong>
                </span>
                <button
                  type="button"
                  className={localStyles.pickerLinkBtn}
                  onClick={() =>
                    setReminderForm((f) => ({
                      ...f,
                      studentId: "",
                      studentName: "",
                    }))
                  }
                >
                  {tr("Detach", "Убрать привязку")}
                </button>
              </div>
            )}

            {(curators.length + mentors.length > 5) && (
              <input
                type="text"
                value={staffSearch}
                onChange={(e) => setStaffSearch(e.target.value)}
                placeholder={tr(
                  "Search curator or mentor by name or email...",
                  "Поиск куратора или ментора по имени или email...",
                )}
                className={localStyles.pickerSearchInput}
              />
            )}

            <div className={localStyles.staffGroupsGrid}>
              {/* Curators Checkbox Column */}
              <div className={styles.formGroup}>
                <div className={localStyles.pickerHeader}>
                  <label style={{ margin: 0 }}>
                    {tr("Curators", "Кураторы")} ({reminderForm.curatorIds.length})
                  </label>
                  <div className={localStyles.pickerHeaderActions}>
                    <button
                      type="button"
                      className={localStyles.pickerLinkBtn}
                      onClick={() =>
                        setReminderForm((f) => ({
                          ...f,
                          curatorIds: curators.map((c) => c.id),
                        }))
                      }
                    >
                      {tr("All", "Все")}
                    </button>
                    <button
                      type="button"
                      className={localStyles.pickerLinkBtn}
                      onClick={() =>
                        setReminderForm((f) => ({ ...f, curatorIds: [] }))
                      }
                    >
                      {tr("Clear", "Снять")}
                    </button>
                  </div>
                </div>
                {curators.length === 0 ? (
                  <p className={localStyles.pickerEmpty}>
                    {tr("No active curators.", "Нет активных кураторов.")}
                  </p>
                ) : (
                  <div className={localStyles.curatorCheckboxList}>
                    {curators
                      .filter((c) => {
                        const q = staffSearch.trim().toLowerCase();
                        if (!q) return true;
                        return (
                          String(c.name || "").toLowerCase().includes(q) ||
                          String(c.email || "").toLowerCase().includes(q)
                        );
                      })
                      .map((c) => {
                        const checked = reminderForm.curatorIds.includes(c.id);
                        return (
                          <label
                            key={c.id}
                            className={`${localStyles.curatorCheckRow} ${
                              checked ? localStyles.curatorCheckRowSelected : ""
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setReminderForm((f) => ({
                                  ...f,
                                  curatorIds: f.curatorIds.includes(c.id)
                                    ? f.curatorIds.filter((id) => id !== c.id)
                                    : [...f.curatorIds, c.id],
                                }))
                              }
                            />
                            <div className={localStyles.curatorCheckInfo}>
                              <span className={localStyles.curatorCheckName}>{c.name}</span>
                              <span className={localStyles.curatorCheckMeta}>
                                {c.email}
                                {c.workload
                                  ? ` · ${c.workload.activePrimaryCount}/${c.capacity} ${tr("st.", "ст.")}`
                                  : ""}
                              </span>
                            </div>
                          </label>
                        );
                      })}
                  </div>
                )}
              </div>

              {/* Mentors Checkbox Column */}
              <div className={styles.formGroup}>
                <div className={localStyles.pickerHeader}>
                  <label style={{ margin: 0 }}>
                    {tr("Mentors", "Менторы")} ({reminderForm.mentorIds.length})
                  </label>
                  <div className={localStyles.pickerHeaderActions}>
                    <button
                      type="button"
                      className={localStyles.pickerLinkBtn}
                      onClick={() =>
                        setReminderForm((f) => ({
                          ...f,
                          mentorIds: mentors.map((m) => m.id),
                        }))
                      }
                    >
                      {tr("All", "Все")}
                    </button>
                    <button
                      type="button"
                      className={localStyles.pickerLinkBtn}
                      onClick={() =>
                        setReminderForm((f) => ({ ...f, mentorIds: [] }))
                      }
                    >
                      {tr("Clear", "Снять")}
                    </button>
                  </div>
                </div>
                {mentors.length === 0 ? (
                  <p className={localStyles.pickerEmpty}>
                    {tr("No active mentors.", "Нет активных менторов.")}
                  </p>
                ) : (
                  <div className={localStyles.curatorCheckboxList}>
                    {mentors
                      .filter((m) => {
                        const q = staffSearch.trim().toLowerCase();
                        if (!q) return true;
                        return (
                          String(m.name || "").toLowerCase().includes(q) ||
                          String(m.email || "").toLowerCase().includes(q)
                        );
                      })
                      .map((m) => {
                        const checked = reminderForm.mentorIds.includes(m.id);
                        return (
                          <label
                            key={m.id}
                            className={`${localStyles.curatorCheckRow} ${
                              checked ? localStyles.curatorCheckRowSelected : ""
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setReminderForm((f) => ({
                                  ...f,
                                  mentorIds: f.mentorIds.includes(m.id)
                                    ? f.mentorIds.filter((id) => id !== m.id)
                                    : [...f.mentorIds, m.id],
                                }))
                              }
                            />
                            <div className={localStyles.curatorCheckInfo}>
                              <span className={localStyles.curatorCheckName}>{m.name}</span>
                              <span className={localStyles.curatorCheckMeta}>
                                {m.email}
                                {m.workload
                                  ? ` · ${m.workload.activeStudentCount}/${m.capacity} ${tr("st.", "ст.")}`
                                  : ""}
                              </span>
                            </div>
                          </label>
                        );
                      })}
                  </div>
                )}
              </div>
            </div>

            <div className={styles.formGroup}>
              <label>{tr("Reminder Title *", "Заголовок напоминания *")}</label>
              <input
                type="text"
                required
                maxLength={200}
                value={reminderForm.title}
                onChange={(e) =>
                  setReminderForm((f) => ({ ...f, title: e.target.value }))
                }
                placeholder={tr(
                  "e.g. Please check in with student / review essays",
                  "Например: Проверьте прогресс студента или задания",
                )}
              />
            </div>

            <div className={styles.formGroup}>
              <label>{tr("Reminder Message *", "Текст напоминания *")}</label>
              <textarea
                rows={4}
                required
                maxLength={3000}
                value={reminderForm.message}
                onChange={(e) =>
                  setReminderForm((f) => ({ ...f, message: e.target.value }))
                }
                placeholder={tr(
                  "Write details for the selected curators and mentors...",
                  "Напишите детали напоминания для выбранных кураторов и менторов...",
                )}
              />
            </div>

            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => {
                  setReminderError("");
                  setShowReminderModal(false);
                }}
              >
                {tr("Cancel", "Отмена")}
              </button>
              <button
                type="submit"
                className={localStyles.remindHeaderBtn}
                disabled={busy}
              >
                <BellRing size={14} />{" "}
                {busy
                  ? tr("Sending...", "Отправка...")
                  : tr(
                      `Send Reminder (${reminderForm.curatorIds.length + reminderForm.mentorIds.length})`,
                      `Отправить напоминание (${reminderForm.curatorIds.length + reminderForm.mentorIds.length})`,
                    )}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
