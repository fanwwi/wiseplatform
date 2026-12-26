"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Bell,
  Calendar,
  CheckCircle2,
  GraduationCap,
  Link2Off,
  Loader2,
  PauseCircle,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  X,
} from "lucide-react";

import adminStyles from "../../../app/admin/Admin.module.css";
import { Modal } from "../../../app/admin/components/AdminUI";
import { useAuth } from "../../../app/providers/AuthProvider";
import { useLanguage } from "../../../i18n/LanguageContext";
import { formatDateTime } from "../../../lib/formatters";
import { googleCalendarApi } from "../../../lib/services/googleCalendarApi";
import { useGoogleCalendarConnection } from "../../google-calendar/useGoogleCalendarConnection";
import styles from "./GoogleCalendarSettings.module.css";

const PERSONAL_CATEGORY_KEYS = [
  "assignments",
  "personalTasks",
  "studentRequests",
  "meetingFollowUps",
  "meetings",
  "exams",
  "applications",
  "documents",
  "goalsMilestones",
];

const STUDENT_ACADEMIC_CATEGORY_KEYS = [
  "studentAssignments",
  "studentDeadlines",
  "studentExams",
  "studentApplications",
  "studentGoalsMilestones",
];

const CATEGORY_META = {
  assignments: {
    en: "Assignment deadlines",
    ru: "Дедлайны заданий",
    descEn: "Homework and coursework assigned to you.",
    descRu: "Домашние и учебные задания, назначенные вам.",
  },
  personalTasks: {
    en: "Sync my personal tasks",
    ru: "Личные задачи",
    descEn: "Your own operational tasks from My Tasks.",
    descRu: "Ваши личные рабочие задачи из «Моих задач».",
  },
  studentRequests: {
    en: "Sync assigned Student Requests",
    ru: "Назначенные запросы студентов",
    descEn: "Requests assigned to you that have a real deadline.",
    descRu: "Назначенные вам запросы студентов с реальным сроком.",
  },
  meetingFollowUps: {
    en: "Sync my meeting follow-ups",
    ru: "Задачи после встреч",
    descEn: "Follow-up tasks created from your meetings.",
    descRu: "Последующие задачи, созданные по итогам встреч.",
  },
  meetings: {
    en: "Sync my meetings",
    ru: "Мои встречи",
    descEn: "Confirmed WISE meetings and scheduled sessions.",
    descRu: "Подтверждённые встречи и сессии в WISE.",
  },
  exams: {
    en: "Exams",
    ru: "Экзамены",
    descEn: "Scheduled test dates and registration deadlines.",
    descRu: "Даты экзаменов и сроки регистрации.",
  },
  applications: {
    en: "Application deadlines",
    ru: "Дедлайны подачи в вузы",
    descEn: "University application deadlines in your list.",
    descRu: "Сроки подачи заявок в выбранные университеты.",
  },
  documents: {
    en: "Document deadlines",
    ru: "Сроки документов",
    descEn: "Required documents and standalone deadlines.",
    descRu: "Сроки загрузки документов и отдельные дедлайны.",
  },
  goalsMilestones: {
    en: "Goals and milestones",
    ru: "Цели и этапы",
    descEn: "Target dates for your admission goals and milestones.",
    descRu: "Целевые даты ваших целей и этапов поступления.",
  },
  studentAssignments: {
    en: "Student homework & assignments",
    ru: "Домашние задания студентов",
    descEn: "Homework and assignments of your authorized students.",
    descRu: "Домашние и учебные задания ваших студентов.",
  },
  studentDeadlines: {
    en: "Student deadlines & documents",
    ru: "Дедлайны и документы студентов",
    descEn: "Academic and document submission deadlines for students.",
    descRu: "Учебные дедлайны и сроки подачи документов студентов.",
  },
  studentExams: {
    en: "Student exams",
    ru: "Экзамены студентов",
    descEn: "Scheduled test dates and registration deadlines of students.",
    descRu: "Даты экзаменов и регистрации ваших студентов.",
  },
  studentApplications: {
    en: "Student application deadlines",
    ru: "Дедлайны заявок в вузы студентов",
    descEn: "University application deadlines for authorized students.",
    descRu: "Сроки подачи заявок в университеты ваших студентов.",
  },
  studentGoalsMilestones: {
    en: "Student goals & milestones",
    ru: "Цели и этапы студентов",
    descEn: "Goal target dates and milestone due dates for students.",
    descRu: "Целевые даты целей и этапов поступления студентов.",
  },
};

const REMINDER_MINUTE_PRESETS = [
  { value: 10, en: "10 min before", ru: "За 10 мин" },
  { value: 30, en: "30 min before", ru: "За 30 мин" },
  { value: 60, en: "1 hour before", ru: "За 1 час" },
  { value: 120, en: "2 hours before", ru: "За 2 часа" },
  { value: 1440, en: "1 day before", ru: "За 1 день" },
  { value: 4320, en: "3 days before", ru: "За 3 дня" },
  { value: 10080, en: "1 week before", ru: "За 1 неделю" },
];

const MAX_REMINDERS_PER_CATEGORY = 5;

function cloneReminders(source) {
  if (!source || typeof source !== "object") return {};
  const next = {};
  for (const [k, list] of Object.entries(source)) {
    next[k] = Array.isArray(list)
      ? list.map((item) => ({
          method: item.method === "email" ? "email" : "popup",
          minutes: Number(item.minutes) || 60,
        }))
      : [];
  }
  return next;
}

export default function GoogleCalendarSettings({
  returnPath,
  embedded = false,
}) {
  const { tr } = useLanguage();
  const { user } = useAuth();
  const timezone = user?.timezone || "UTC";
  const isStaff = Boolean(user?.role && user.role !== "STUDENT");

  const {
    status,
    loading,
    connecting,
    syncing,
    saving,
    disconnecting,
    error,
    feedback,
    connect,
    syncNow,
    updateSettings,
    disconnect,
    clearError,
    clearFeedback,
  } = useGoogleCalendarConnection();

  const [showDisconnectModal, setShowDisconnectModal] = useState(false);
  const [removeSyncedOnDisconnect, setRemoveSyncedOnDisconnect] =
    useState(false);

  // Local edits layered cleanly over `status` (avoids synchronous setState in useEffect)
  const [localEdits, setLocalEdits] = useState(null);

  // Eligible students for staff SELECTED scope picker
  const [eligibleStudents, setEligibleStudents] = useState([]);
  const [studentsLoading, setStudentsLoading] = useState(false);
  const [studentSearch, setStudentSearch] = useState("");

  const effectiveDraft = useMemo(() => {
    if (localEdits) return localEdits;
    return {
      syncEnabled: Boolean(status?.syncEnabled ?? true),
      enabledCategories: { ...(status?.enabledCategories || {}) },
      reminderPreferences: cloneReminders(status?.reminderPreferences),
      studentSyncConfig: {
        scope:
          status?.studentSyncConfig?.scope ||
          (user?.role && user.role !== "STUDENT" ? "ALL_AUTHORIZED" : "NONE"),
        selectedStudentIds: Array.isArray(
          status?.studentSyncConfig?.selectedStudentIds,
        )
          ? [...status.studentSyncConfig.selectedStudentIds]
          : [],
      },
    };
  }, [localEdits, status, user?.role]);

  const dirty = localEdits !== null;

  const ensureEdits = (updater) => {
    setLocalEdits((prev) => {
      const base = prev ?? {
        syncEnabled: Boolean(status?.syncEnabled ?? true),
        enabledCategories: { ...(status?.enabledCategories || {}) },
        reminderPreferences: cloneReminders(status?.reminderPreferences),
        studentSyncConfig: {
          scope:
            status?.studentSyncConfig?.scope ||
            (user?.role === "CURATOR" || user?.role === "MENTOR"
              ? "ALL_AUTHORIZED"
              : "NONE"),
          selectedStudentIds: Array.isArray(
            status?.studentSyncConfig?.selectedStudentIds,
          )
            ? [...status.studentSyncConfig.selectedStudentIds]
            : [],
        },
      };
      return updater(base);
    });
  };

  // Load authorized students whenever staff views SELECTED scope
  useEffect(() => {
    if (!isStaff || !status?.connected) return;
    if (effectiveDraft.studentSyncConfig.scope !== "SELECTED") return;
    if (eligibleStudents.length > 0) return;
    let active = true;
    async function loadStudents() {
      await Promise.resolve();
      if (!active) return;
      setStudentsLoading(true);
      try {
        const res = await googleCalendarApi.getEligibleStudents();
        if (active) {
          setEligibleStudents(Array.isArray(res?.students) ? res.students : []);
        }
      } catch {
        // non-blocking
      } finally {
        if (active) setStudentsLoading(false);
      }
    }
    void loadStudents();
    return () => {
      active = false;
    };
  }, [
    isStaff,
    status?.connected,
    effectiveDraft.studentSyncConfig.scope,
    eligibleStudents.length,
  ]);

  const uiState = useMemo(() => {
    if (connecting) return "CONNECTING";
    if (syncing) return "SYNCING";
    if (!status) return "DISCONNECTED";
    if (
      status.reauthorizationRequired ||
      status.connectionStatus === "REAUTH_REQUIRED"
    ) {
      return "REAUTH_REQUIRED";
    }
    if (!status.connected) return "DISCONNECTED";
    if (status.connectionStatus === "PAUSED" || !status.syncEnabled) {
      return "PAUSED";
    }
    if (
      status.connectionStatus === "PARTIAL_ERROR" ||
      status.failedEventsCount > 0
    ) {
      return "PARTIAL_ERROR";
    }
    return "CONNECTED";
  }, [connecting, syncing, status]);

  const allowedCategories = useMemo(() => {
    const raw = status?.allowedCategories;
    return Array.isArray(raw)
      ? raw.filter((cat) => Boolean(CATEGORY_META[cat]))
      : [];
  }, [status]);

  const personalAllowed = useMemo(
    () =>
      allowedCategories.filter((cat) => PERSONAL_CATEGORY_KEYS.includes(cat)),
    [allowedCategories],
  );

  const studentAllowed = useMemo(
    () =>
      allowedCategories.filter((cat) =>
        STUDENT_ACADEMIC_CATEGORY_KEYS.includes(cat),
      ),
    [allowedCategories],
  );

  const filteredEligibleStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    if (!q) return eligibleStudents;
    return eligibleStudents.filter(
      (s) =>
        s.fullName?.toLowerCase().includes(q) ||
        s.email?.toLowerCase().includes(q),
    );
  }, [eligibleStudents, studentSearch]);

  const handleSaveSettings = async () => {
    const enabledCategoriesPayload = {};
    for (const cat of allowedCategories) {
      enabledCategoriesPayload[cat] = Boolean(
        effectiveDraft.enabledCategories[cat],
      );
    }
    const reminderPreferencesPayload = {};
    for (const cat of allowedCategories) {
      const list = Array.isArray(effectiveDraft.reminderPreferences[cat])
        ? effectiveDraft.reminderPreferences[cat]
        : [];
      reminderPreferencesPayload[cat] = list.slice(
        0,
        MAX_REMINDERS_PER_CATEGORY,
      );
    }

    const payload = {
      syncEnabled: effectiveDraft.syncEnabled,
      enabledCategories: enabledCategoriesPayload,
      reminderPreferences: reminderPreferencesPayload,
      ...(isStaff
        ? { studentSyncConfig: effectiveDraft.studentSyncConfig }
        : {}),
    };

    const updated = await updateSettings(
      payload,
      effectiveDraft.syncEnabled
        ? tr(
            "Google Calendar preferences saved. Synchronization has started.",
            "Настройки Google Календаря сохранены. Синхронизация запущена.",
          )
        : tr(
            "Automatic synchronization paused. Existing events in your Google Calendar are preserved.",
            "Автоматическая синхронизация приостановлена. Существующие события в Google Календаре сохранены.",
          ),
    );
    if (updated) {
      setLocalEdits(null);
    }
  };

  const handleConfirmDisconnect = async () => {
    const res = await disconnect({
      removeSyncedEvents: removeSyncedOnDisconnect,
    });
    if (res) {
      setShowDisconnectModal(false);
      setRemoveSyncedOnDisconnect(false);
      setLocalEdits(null);
    }
  };

  const toggleCategory = (cat) => {
    ensureEdits((prev) => ({
      ...prev,
      enabledCategories: {
        ...prev.enabledCategories,
        [cat]: !prev.enabledCategories[cat],
      },
    }));
  };

  const setStudentScope = (nextScope) => {
    ensureEdits((prev) => ({
      ...prev,
      studentSyncConfig: {
        ...prev.studentSyncConfig,
        scope: nextScope,
      },
    }));
  };

  const toggleStudentSelection = (studentId) => {
    ensureEdits((prev) => {
      const current = new Set(prev.studentSyncConfig.selectedStudentIds);
      if (current.has(studentId)) {
        current.delete(studentId);
      } else {
        current.add(studentId);
      }
      return {
        ...prev,
        studentSyncConfig: {
          ...prev.studentSyncConfig,
          selectedStudentIds: Array.from(current),
        },
      };
    });
  };

  const selectAllStudents = () => {
    ensureEdits((prev) => ({
      ...prev,
      studentSyncConfig: {
        ...prev.studentSyncConfig,
        selectedStudentIds: eligibleStudents.map((s) => s.id),
      },
    }));
  };

  const clearSelectedStudents = () => {
    ensureEdits((prev) => ({
      ...prev,
      studentSyncConfig: {
        ...prev.studentSyncConfig,
        selectedStudentIds: [],
      },
    }));
  };

  const updateReminderItem = (cat, index, field, value) => {
    ensureEdits((prev) => {
      const current = Array.isArray(prev.reminderPreferences[cat])
        ? [...prev.reminderPreferences[cat]]
        : [];
      if (!current[index]) return prev;
      current[index] = {
        ...current[index],
        [field]: field === "minutes" ? Number(value) : value,
      };
      return {
        ...prev,
        reminderPreferences: {
          ...prev.reminderPreferences,
          [cat]: current,
        },
      };
    });
  };

  const addReminderItem = (cat) => {
    ensureEdits((prev) => {
      const current = Array.isArray(prev.reminderPreferences[cat])
        ? [...prev.reminderPreferences[cat]]
        : [];
      if (current.length >= MAX_REMINDERS_PER_CATEGORY) return prev;
      const usedMinutes = new Set(current.map((r) => Number(r.minutes)));
      const nextPreset =
        REMINDER_MINUTE_PRESETS.find((p) => !usedMinutes.has(p.value)) ||
        REMINDER_MINUTE_PRESETS[2];
      return {
        ...prev,
        reminderPreferences: {
          ...prev.reminderPreferences,
          [cat]: [...current, { method: "popup", minutes: nextPreset.value }],
        },
      };
    });
  };

  const removeReminderItem = (cat, index) => {
    ensureEdits((prev) => {
      const current = Array.isArray(prev.reminderPreferences[cat])
        ? [...prev.reminderPreferences[cat]]
        : [];
      current.splice(index, 1);
      return {
        ...prev,
        reminderPreferences: {
          ...prev.reminderPreferences,
          [cat]: current,
        },
      };
    });
  };

  const renderStatusPill = () => {
    if (uiState === "CONNECTING") {
      return (
        <span className={styles.pillMuted}>
          <Loader2 size={12} className={styles.spin} />
          {tr("Connecting...", "Подключение...")}
        </span>
      );
    }
    if (uiState === "SYNCING") {
      return (
        <span className={styles.pillMuted}>
          <RefreshCw size={12} className={styles.spin} />
          {tr("Synchronizing...", "Синхронизация...")}
        </span>
      );
    }
    if (uiState === "REAUTH_REQUIRED") {
      return (
        <span className={styles.pillDanger}>
          <AlertTriangle size={12} />
          {tr("Reauthorization required", "Требуется переподключение")}
        </span>
      );
    }
    if (uiState === "PAUSED") {
      return (
        <span className={styles.pillPaused}>
          <PauseCircle size={12} />
          {tr("Paused", "Приостановлено")}
        </span>
      );
    }
    if (uiState === "PARTIAL_ERROR") {
      return (
        <span className={styles.pillWarning}>
          <AlertTriangle size={12} />
          {tr("Needs attention", "Требует внимания")}
        </span>
      );
    }
    if (uiState === "CONNECTED") {
      return (
        <span className={styles.pillConnected}>
          <CheckCircle2 size={12} />
          {tr("Connected", "Подключён")}
        </span>
      );
    }
    return (
      <span className={styles.pillMuted}>
        {tr("Not connected", "Не подключён")}
      </span>
    );
  };

  const isConnectedOrNeedsReauth =
    Boolean(status?.connected) || uiState === "REAUTH_REQUIRED";

  const activeReminderCategories = useMemo(
    () =>
      allowedCategories.filter((cat) => {
        if (!effectiveDraft.enabledCategories[cat]) return false;
        if (
          STUDENT_ACADEMIC_CATEGORY_KEYS.includes(cat) &&
          effectiveDraft.studentSyncConfig.scope === "NONE"
        ) {
          return false;
        }
        return true;
      }),
    [
      allowedCategories,
      effectiveDraft.enabledCategories,
      effectiveDraft.studentSyncConfig.scope,
    ],
  );

  return (
    <section
      className={embedded ? styles.cardEmbedded : styles.card}
      aria-label={tr(
        "Google Calendar Integration",
        "Интеграция Google Календаря",
      )}
    >
      <div className={styles.header}>
        <div className={styles.identity}>
          <div className={styles.iconBox}>
            <Calendar size={20} />
          </div>
          <div className={styles.titleGroup}>
            <div className={styles.titleRow}>
              <h2 className={styles.title}>
                {tr("Google Calendar", "Google Календарь")}
              </h2>
              {!loading && renderStatusPill()}
            </div>
            <p className={styles.subtitle}>
              {status?.connected
                ? tr(
                    "Automatically sync your WISE deadlines, tasks, assignments, meetings, and authorized student deadlines with native Google Calendar reminders.",
                    "Автоматическая синхронизация дедлайнов, задач, заданий, встреч и дедлайнов студентов с нативными напоминаниями Google Календаря.",
                  )
                : tr(
                    "Connect your Google account to automatically receive all your WISE deadlines, tasks and meetings directly in Google Calendar.",
                    "Подключите свой аккаунт Google, чтобы автоматически получать все дедлайны, задачи и встречи WISE прямо в Google Календаре.",
                  )}
            </p>
          </div>
        </div>

        <div className={styles.headerActions}>
          {loading && !status ? (
            <span className={styles.pillMuted}>
              <Loader2 size={12} className={styles.spin} />
              {tr("Loading...", "Загрузка...")}
            </span>
          ) : uiState === "DISCONNECTED" || uiState === "CONNECTING" ? (
            <button
              type="button"
              className={adminStyles.primaryButton}
              disabled={connecting || status?.configured === false}
              onClick={() => void connect(returnPath)}
            >
              {connecting ? (
                <Loader2 size={14} className={styles.spin} />
              ) : (
                <Calendar size={14} />
              )}
              {connecting
                ? tr(
                    "Connecting Google Calendar...",
                    "Подключение Google Календаря...",
                  )
                : tr("Connect Google Calendar", "Подключить Google Календарь")}
            </button>
          ) : uiState === "REAUTH_REQUIRED" ? (
            <>
              <button
                type="button"
                className={adminStyles.primaryButton}
                disabled={connecting}
                onClick={() => void connect(returnPath)}
              >
                <RefreshCw size={14} />
                {tr("Reconnect", "Переподключить")}
              </button>
              <button
                type="button"
                className={adminStyles.secondaryButton}
                disabled={disconnecting}
                onClick={() => setShowDisconnectModal(true)}
              >
                <Link2Off size={14} />
                {tr("Disconnect", "Отключить")}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className={adminStyles.secondaryButton}
                disabled={syncing || saving || disconnecting}
                onClick={() => void syncNow()}
              >
                <RefreshCw size={14} className={syncing ? styles.spin : ""} />
                {syncing
                  ? tr("Synchronizing...", "Синхронизация...")
                  : uiState === "PARTIAL_ERROR"
                    ? tr("Retry synchronization", "Повторить синхронизацию")
                    : tr("Sync Now", "Синхронизировать")}
              </button>
              <button
                type="button"
                className={adminStyles.secondaryButton}
                disabled={syncing || saving || disconnecting}
                onClick={() => setShowDisconnectModal(true)}
              >
                <Link2Off size={14} />
                {tr("Disconnect", "Отключить")}
              </button>
            </>
          )}
        </div>
      </div>

      {user?.role === "ADMIN" && (
        <div className={styles.bannerInfo}>
          <div className={styles.bannerContent}>
            <ShieldCheck size={16} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>
              {tr(
                "Admin global calendar visibility: all students' assignments and deadlines, all platform meetings, all Curator/Mentor personal tasks, Student Requests, and staff follow-ups synchronize automatically by default.",
                "Глобальная видимость календаря администратора: задания и дедлайны всех студентов, все встречи платформы, личные задачи кураторов и менторов, запросы студентов и задачи после встреч синхронизируются автоматически по умолчанию.",
              )}
            </span>
          </div>
        </div>
      )}

      {!loading && status?.configured === false && (
        <div className={styles.bannerWarning}>
          <div className={styles.bannerContent}>
            <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>
              {tr(
                "Google Calendar OAuth is not configured on this server yet (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET).",
                "Google Calendar OAuth пока не настроен на сервере (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET).",
              )}
            </span>
          </div>
        </div>
      )}

      {uiState === "REAUTH_REQUIRED" && (
        <div className={styles.bannerDanger}>
          <div className={styles.bannerContent}>
            <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
            <div>
              <strong>
                {tr(
                  "Reconnect Google Calendar",
                  "Переподключите Google Календарь",
                )}
              </strong>
              <div>
                {tr(
                  "Your Google authorization has expired or was revoked. Reconnect to resume automatic synchronization without duplicating existing events.",
                  "Ваша авторизация Google истекла или была отозвана. Переподключите аккаунт, чтобы возобновить автосинхронизацию без дублирования событий.",
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {uiState === "PARTIAL_ERROR" && (
        <div className={styles.bannerWarning}>
          <div className={styles.bannerContent}>
            <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
            <div>
              <strong>
                {tr(
                  "Some events could not be synchronized.",
                  "Некоторые события не удалось синхронизировать.",
                )}
              </strong>
              <div>
                {tr(
                  `${status?.failedEventsCount || 1} event(s) pending retry. Click Retry synchronization to reconcile now.`,
                  `Событий с ошибкой: ${status?.failedEventsCount || 1}. Нажмите «Повторить синхронизацию» для повторной попытки.`,
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {feedback && (
        <div className={styles.bannerSuccess} role="status">
          <div className={styles.bannerContent}>
            <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>{feedback}</span>
          </div>
          <button
            type="button"
            className={styles.iconBtn}
            aria-label={tr("Close", "Закрыть")}
            onClick={clearFeedback}
          >
            <X size={14} />
          </button>
        </div>
      )}

      {error && (
        <div className={styles.bannerDanger} role="alert">
          <div className={styles.bannerContent}>
            <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>{error}</span>
          </div>
          <button
            type="button"
            className={styles.iconBtn}
            aria-label={tr("Close", "Закрыть")}
            onClick={clearError}
          >
            <X size={14} />
          </button>
        </div>
      )}

      {isConnectedOrNeedsReauth && (
        <div className={styles.metaBar}>
          <div className={styles.metaItem}>
            <span className={styles.metaLabel}>
              {tr("Account:", "Аккаунт:")}
            </span>
            <span className={styles.metaValue}>
              {status?.googleEmail || "—"}
            </span>
          </div>
          <div className={styles.metaItem}>
            <span className={styles.metaLabel}>
              {tr("Automatic sync:", "Автосинхронизация:")}
            </span>
            <span className={styles.metaValue}>
              {status?.syncEnabled
                ? tr("Enabled", "Включена")
                : tr("Paused", "Приостановлена")}
            </span>
          </div>
          <div className={styles.metaItem}>
            <span className={styles.metaLabel}>
              {tr("Synced events:", "Событий:")}
            </span>
            <span className={styles.metaValue}>
              {status?.syncedEventsCount ?? 0}
            </span>
          </div>
          <div className={styles.metaItem}>
            <span className={styles.metaLabel}>
              {tr("Last synchronized:", "Последняя синхронизация:")}
            </span>
            <span className={styles.metaValue}>
              {status?.lastSuccessfulSyncAt || status?.lastSyncAt
                ? formatDateTime(
                    status.lastSuccessfulSyncAt || status.lastSyncAt,
                    timezone,
                  )
                : tr("Not synced yet", "Ещё не выполнялась")}
            </span>
          </div>
        </div>
      )}

      {status?.connected && (
        <>
          {/* Global Auto-sync Toggle */}
          <div className={styles.section}>
            <div className={styles.toggleRow}>
              <div className={styles.toggleText}>
                <span className={styles.toggleLabel}>
                  {tr(
                    "Automatic synchronization",
                    "Автоматическая синхронизация",
                  )}
                </span>
                <span className={styles.toggleSub}>
                  {effectiveDraft.syncEnabled
                    ? tr(
                        "New, updated, rescheduled, and completed WISE records sync automatically in the background.",
                        "Новые, обновлённые, перенесённые и завершённые события WISE синхронизируются автоматически в фоне.",
                      )
                    : tr(
                        "Automatic synchronization is paused. Existing Google Calendar events remain untouched until you resume.",
                        "Автосинхронизация приостановлена. Уже созданные события в Google Календаре сохраняются без изменений.",
                      )}
                </span>
              </div>
              <label className={styles.switchControl}>
                <input
                  type="checkbox"
                  checked={effectiveDraft.syncEnabled}
                  disabled={saving || syncing}
                  onChange={(e) =>
                    ensureEdits((prev) => ({
                      ...prev,
                      syncEnabled: e.target.checked,
                    }))
                  }
                />
                <span>
                  {effectiveDraft.syncEnabled
                    ? tr("ON", "ВКЛ")
                    : tr("OFF", "ВЫКЛ")}
                </span>
              </label>
            </div>
          </div>

          {/* Personal Schedule Categories */}
          {personalAllowed.length > 0 && (
            <div className={styles.section}>
              <div className={styles.sectionHeader}>
                <h3 className={styles.sectionTitle}>
                  {tr("Personal Schedule", "Личное расписание")}
                </h3>
                <p className={styles.sectionHint}>
                  {tr(
                    "Events owned by or directly assigned to your account.",
                    "События, принадлежащие или назначенные непосредственно вашему аккаунту.",
                  )}
                </p>
              </div>

              <div className={styles.categoryGrid}>
                {personalAllowed.map((cat) => {
                  const meta = CATEGORY_META[cat];
                  const checked = Boolean(
                    effectiveDraft.enabledCategories[cat],
                  );
                  return (
                    <label key={cat} className={styles.categoryItem}>
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={saving || syncing}
                        onChange={() => toggleCategory(cat)}
                      />
                      <span className={styles.categoryText}>
                        <span className={styles.categoryName}>
                          {tr(meta.en, meta.ru)}
                        </span>
                        <span className={styles.categoryDesc}>
                          {tr(meta.descEn, meta.descRu)}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {/* Staff Student Academic Events Section */}
          {isStaff && studentAllowed.length > 0 && (
            <div className={styles.section}>
              <div className={styles.sectionHeader}>
                <h3 className={styles.sectionTitle}>
                  <GraduationCap
                    size={15}
                    style={{ verticalAlign: "middle", marginRight: 6 }}
                  />
                  {tr("Student Academic Events", "Учебные события студентов")}
                </h3>
                <p className={styles.sectionHint}>
                  {tr(
                    "Synchronize authorized student homework, deadlines, exams, applications, and milestones directly into your Google Calendar.",
                    "Синхронизируйте домашние задания, дедлайны, экзамены, заявки и этапы ваших студентов прямо в свой Google Календарь.",
                  )}
                </p>
              </div>

              <div className={styles.scopeGroup} role="radiogroup" aria-label={tr("Students to synchronize", "Студенты для синхронизации")}>
                {[
                  {
                    value: "NONE",
                    en: "None",
                    ru: "Не синхронизировать",
                  },
                  {
                    value: "ALL_AUTHORIZED",
                    en: "All authorized students",
                    ru: "Все назначенные студенты",
                  },
                  {
                    value: "SELECTED",
                    en: "Selected students",
                    ru: "Выбранные студенты",
                  },
                ].map((opt) => {
                  const active =
                    effectiveDraft.studentSyncConfig.scope === opt.value;
                  return (
                    <label
                      key={opt.value}
                      className={`${styles.scopeOption} ${
                        active ? styles.scopeOptionActive : ""
                      }`}
                    >
                      <input
                        type="radio"
                        name="wise_student_sync_scope"
                        value={opt.value}
                        checked={active}
                        disabled={saving || syncing}
                        onChange={() => setStudentScope(opt.value)}
                      />
                      <span>{tr(opt.en, opt.ru)}</span>
                    </label>
                  );
                })}
              </div>

              {effectiveDraft.studentSyncConfig.scope === "SELECTED" && (
                <div className={styles.studentPicker}>
                  <div className={styles.studentPickerTop}>
                    <input
                      type="search"
                      className={styles.studentSearchInput}
                      value={studentSearch}
                      onChange={(e) => setStudentSearch(e.target.value)}
                      placeholder={tr(
                        "Search authorized students...",
                        "Поиск среди доступных студентов...",
                      )}
                    />
                    <div className={styles.studentPickerActions}>
                      <span className={styles.pillMuted}>
                        {tr("Selected:", "Выбрано:")}{" "}
                        {effectiveDraft.studentSyncConfig.selectedStudentIds.length}
                      </span>
                      <button
                        type="button"
                        className={styles.studentTinyBtn}
                        disabled={saving || syncing || eligibleStudents.length === 0}
                        onClick={selectAllStudents}
                      >
                        {tr("Select all", "Выбрать всех")}
                      </button>
                      <button
                        type="button"
                        className={styles.studentTinyBtn}
                        disabled={
                          saving ||
                          syncing ||
                          effectiveDraft.studentSyncConfig.selectedStudentIds.length === 0
                        }
                        onClick={clearSelectedStudents}
                      >
                        {tr("Clear", "Очистить")}
                      </button>
                    </div>
                  </div>

                  {studentsLoading ? (
                    <span className={styles.sectionHint}>
                      {tr("Loading authorized students...", "Загрузка списка студентов...")}
                    </span>
                  ) : filteredEligibleStudents.length === 0 ? (
                    <span className={styles.sectionHint}>
                      {tr("No authorized students found.", "Доступные студенты не найдены.")}
                    </span>
                  ) : (
                    <div className={styles.studentList}>
                      {filteredEligibleStudents.map((st) => {
                        const checked =
                          effectiveDraft.studentSyncConfig.selectedStudentIds.includes(
                            st.id,
                          );
                        return (
                          <label key={st.id} className={styles.studentRow}>
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={saving || syncing}
                              onChange={() => toggleStudentSelection(st.id)}
                            />
                            <span style={{ minWidth: 0 }}>
                              <span className={styles.studentName}>
                                {st.fullName}
                              </span>
                              {st.email && (
                                <span className={styles.studentEmail}>
                                  {" "}
                                  · {st.email}
                                </span>
                              )}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {effectiveDraft.studentSyncConfig.scope !== "NONE" && (
                <div className={styles.categoryGrid}>
                  {studentAllowed.map((cat) => {
                    const meta = CATEGORY_META[cat];
                    const checked = Boolean(
                      effectiveDraft.enabledCategories[cat],
                    );
                    return (
                      <label key={cat} className={styles.categoryItem}>
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={saving || syncing}
                          onChange={() => toggleCategory(cat)}
                        />
                        <span className={styles.categoryText}>
                          <span className={styles.categoryName}>
                            {tr(meta.en, meta.ru)}
                          </span>
                          <span className={styles.categoryDesc}>
                            {tr(meta.descEn, meta.descRu)}
                          </span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}

              <div className={styles.colorLegend}>
                <span className={styles.legendItem}>
                  <span
                    className={styles.legendDot}
                    style={{ background: "#f97316" }}
                  />
                  {tr("Assignments (Orange · All-day)", "Задания (Оранжевый · весь день)")}
                </span>
                <span className={styles.legendItem}>
                  <span
                    className={styles.legendDot}
                    style={{ background: "#eab308" }}
                  />
                  {tr("Deadlines (Yellow · All-day)", "Дедлайны (Жёлтый · весь день)")}
                </span>
                <span className={styles.legendItem}>
                  <span
                    className={styles.legendDot}
                    style={{ background: "#8b5cf6" }}
                  />
                  {tr("Meetings & Calls (Purple · Timed)", "Встречи и созвоны (Фиолетовый · по времени)")}
                </span>
                <span className={styles.legendItem}>
                  <span
                    className={styles.legendDot}
                    style={{ background: "#3b82f6" }}
                  />
                  {tr("Personal Tasks (Blue · All-day)", "Личные задачи (Синий · весь день)")}
                </span>
                <span className={styles.legendItem}>
                  <span
                    className={styles.legendDot}
                    style={{ background: "#ec4899" }}
                  />
                  {tr("Student Requests (Pink · All-day)", "Запросы студентов (Розовый · весь день)")}
                </span>
                <span className={styles.legendItem}>
                  <span
                    className={styles.legendDot}
                    style={{ background: "#06b6d4" }}
                  />
                  {tr("Follow-ups (Cyan · All-day)", "После встреч (Бирюзовый · весь день)")}
                </span>
                <span className={styles.legendItem}>
                  <span
                    className={styles.legendDot}
                    style={{ background: "#ef4444" }}
                  />
                  {tr("Exams (Red)", "Экзамены (Красный)")}
                </span>
                <span className={styles.legendItem}>
                  <span
                    className={styles.legendDot}
                    style={{ background: "#16a34a" }}
                  />
                  {tr("Applications (Green · All-day)", "Заявки в вузы (Зелёный · весь день)")}
                </span>
                <span className={styles.legendItem}>
                  <span
                    className={styles.legendDot}
                    style={{ background: "#22c55e" }}
                  />
                  {tr("Goals & Milestones (Sage · All-day)", "Цели и этапы (Салатовый · весь день)")}
                </span>
              </div>
            </div>
          )}

          {/* Native Google Calendar Reminders */}
          {activeReminderCategories.length > 0 && (
            <div className={styles.section}>
              <div className={styles.sectionHeader}>
                <h3 className={styles.sectionTitle}>
                  <Bell
                    size={14}
                    style={{ verticalAlign: "middle", marginRight: 6 }}
                  />
                  {tr(
                    "Google Calendar native reminders",
                    "Напоминания Google Календаря",
                  )}
                </h3>
                <p className={styles.sectionHint}>
                  {tr(
                    "Delivered by Google Calendar according to your Google account & device notification settings (separate from WISE in-app notifications).",
                    "Отправляются Google Календарём согласно настройкам вашего Google аккаунта и устройства (отдельно от уведомлений WISE).",
                  )}
                </p>
              </div>

              <div className={styles.remindersList}>
                {activeReminderCategories.map((cat) => {
                  const meta = CATEGORY_META[cat];
                  const list = Array.isArray(
                    effectiveDraft.reminderPreferences[cat],
                  )
                    ? effectiveDraft.reminderPreferences[cat]
                    : [];
                  return (
                    <div key={cat} className={styles.reminderRow}>
                      <div className={styles.reminderRowHead}>
                        <span className={styles.reminderCatName}>
                          {tr(meta.en, meta.ru)}
                        </span>
                        <button
                          type="button"
                          className={styles.addReminderBtn}
                          disabled={
                            saving ||
                            syncing ||
                            list.length >= MAX_REMINDERS_PER_CATEGORY
                          }
                          onClick={() => addReminderItem(cat)}
                        >
                          <Plus size={12} />
                          {tr("Add reminder", "Добавить")}
                        </button>
                      </div>

                      {list.length === 0 ? (
                        <span className={styles.sectionHint}>
                          {tr(
                            "No custom Google Calendar reminders for this category.",
                            "Напоминания Google Календаря для этой категории отключены.",
                          )}
                        </span>
                      ) : (
                        <div className={styles.reminderChips}>
                          {list.map((rem, idx) => (
                            <div
                              key={`${cat}-${idx}`}
                              className={styles.reminderChip}
                            >
                              <select
                                aria-label={tr(
                                  "Reminder timing",
                                  "Время напоминания",
                                )}
                                className={styles.reminderSelect}
                                value={String(rem.minutes)}
                                disabled={saving || syncing}
                                onChange={(e) =>
                                  updateReminderItem(
                                    cat,
                                    idx,
                                    "minutes",
                                    Number(e.target.value),
                                  )
                                }
                              >
                                {REMINDER_MINUTE_PRESETS.map((preset) => (
                                  <option
                                    key={preset.value}
                                    value={String(preset.value)}
                                  >
                                    {tr(preset.en, preset.ru)}
                                  </option>
                                ))}
                              </select>
                              <select
                                aria-label={tr(
                                  "Reminder method",
                                  "Способ напоминания",
                                )}
                                className={styles.reminderSelect}
                                value={rem.method}
                                disabled={saving || syncing}
                                onChange={(e) =>
                                  updateReminderItem(
                                    cat,
                                    idx,
                                    "method",
                                    e.target.value,
                                  )
                                }
                              >
                                <option value="popup">
                                  {tr("Notification", "Уведомление")}
                                </option>
                                <option value="email">
                                  {tr("Email", "Email")}
                                </option>
                              </select>
                              <button
                                type="button"
                                className={styles.iconBtn}
                                aria-label={tr(
                                  "Remove reminder",
                                  "Удалить напоминание",
                                )}
                                disabled={saving || syncing}
                                onClick={() => removeReminderItem(cat, idx)}
                              >
                                <X size={13} />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className={styles.footerActions}>
            <span className={styles.sectionHint}>
              {dirty
                ? tr(
                    "You have unsaved sync changes.",
                    "Есть несохранённые изменения.",
                  )
                : tr(
                    "All sync preferences are up to date.",
                    "Все настройки синхронизации сохранены.",
                  )}
            </span>
            <button
              type="button"
              className={adminStyles.primaryButton}
              disabled={!dirty || saving || syncing}
              onClick={handleSaveSettings}
            >
              {saving ? (
                <Loader2 size={14} className={styles.spin} />
              ) : (
                <Save size={14} />
              )}
              {saving
                ? tr("Saving...", "Сохранение...")
                : tr("Save calendar preferences", "Сохранить настройки")}
            </button>
          </div>
        </>
      )}

      {showDisconnectModal && (
        <Modal
          title={tr("Disconnect Google Calendar", "Отключить Google Календарь")}
          onClose={() => {
            if (!disconnecting) {
              setShowDisconnectModal(false);
              setRemoveSyncedOnDisconnect(false);
            }
          }}
        >
          <div className={styles.disconnectBox}>
            <p style={{ margin: 0 }}>
              {tr(
                "Disconnecting stops all future automatic synchronization and revokes stored Google tokens. Your existing calendar events are preserved by default — unrelated personal Google Calendar events are never touched.",
                "Отключение остановит всю дальнейшую автосинхронизацию и отзовёт сохранённые токены Google. Ваши существующие события в календаре сохраняются по умолчанию — сторонние личные события Google Календаря никогда не изменяются.",
              )}
            </p>
            <label className={styles.disconnectCheck}>
              <input
                type="checkbox"
                checked={removeSyncedOnDisconnect}
                disabled={disconnecting}
                onChange={(e) =>
                  setRemoveSyncedOnDisconnect(e.target.checked)
                }
              />
              <span>
                {tr(
                  "Also remove previously synchronized WISE-created events from my Google Calendar",
                  "Также удалить ранее синхронизированные события, созданные WISE, из моего Google Календаря",
                )}
              </span>
            </label>
            <div
              style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}
            >
              <button
                type="button"
                className={adminStyles.secondaryButton}
                disabled={disconnecting}
                onClick={() => {
                  setShowDisconnectModal(false);
                  setRemoveSyncedOnDisconnect(false);
                }}
              >
                {tr("Cancel", "Отмена")}
              </button>
              <button
                type="button"
                className={
                  adminStyles.dangerButton || adminStyles.primaryButton
                }
                disabled={disconnecting}
                onClick={handleConfirmDisconnect}
              >
                {disconnecting ? (
                  <Loader2 size={14} className={styles.spin} />
                ) : (
                  <Link2Off size={14} />
                )}
                {disconnecting
                  ? tr("Disconnecting...", "Отключение...")
                  : tr("Confirm disconnect", "Подтвердить отключение")}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </section>
  );
}
