"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Bell,
  Calendar,
  CheckCircle2,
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
import styles from "./GoogleCalendarSettings.module.css";

const CATEGORY_META = {
  assignments: {
    en: "Assignment deadlines",
    ru: "Дедлайны заданий",
    descEn: "Homework and coursework assigned to you.",
    descRu: "Домашние и учебные задания, назначенные вам.",
  },
  personalTasks: {
    en: "Personal tasks",
    ru: "Личные задачи",
    descEn: "Your own operational tasks from My Tasks.",
    descRu: "Ваши личные рабочие задачи из «Моих задач».",
  },
  studentRequests: {
    en: "Student Requests",
    ru: "Запросы студентов",
    descEn: "Requests assigned to you that have a real deadline.",
    descRu: "Назначенные вам запросы студентов с реальным сроком.",
  },
  meetingFollowUps: {
    en: "Meeting follow-ups",
    ru: "Задачи после встреч",
    descEn: "Follow-up tasks created from your meetings.",
    descRu: "Последующие задачи, созданные по итогам встреч.",
  },
  meetings: {
    en: "Meetings",
    ru: "Встречи",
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

export default function GoogleCalendarSettings({ returnPath }) {
  const { tr } = useLanguage();
  const { user } = useAuth();
  const timezone = user?.timezone || "UTC";

  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [connecting, setConnecting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);

  const [showDisconnectModal, setShowDisconnectModal] = useState(false);
  const [removeSyncedOnDisconnect, setRemoveSyncedOnDisconnect] = useState(false);

  const [draftSyncEnabled, setDraftSyncEnabled] = useState(true);
  const [draftCategories, setDraftCategories] = useState({});
  const [draftReminders, setDraftReminders] = useState({});
  const [dirty, setDirty] = useState(false);

  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");

  const applyStatusToDrafts = useCallback((res) => {
    setStatus(res);
    setDraftSyncEnabled(Boolean(res?.syncEnabled ?? true));
    setDraftCategories({ ...(res?.enabledCategories || {}) });
    setDraftReminders(cloneReminders(res?.reminderPreferences));
    setDirty(false);
  }, []);

  const fetchStatus = useCallback(async () => {
    try {
      const res = await googleCalendarApi.getStatus();
      applyStatusToDrafts(res);
      setError("");
    } catch (err) {
      setError(
        err?.message ||
          tr(
            "Unable to load Google Calendar integration status.",
            "Не удалось загрузить статус интеграции Google Календаря.",
          ),
      );
    } finally {
      setLoading(false);
    }
  }, [applyStatusToDrafts, tr]);

  useEffect(() => {
    let active = true;
    async function init() {
      await Promise.resolve();
      if (!active) return;

      if (typeof window !== "undefined") {
        const searchParams = new URLSearchParams(window.location.search);
        const calStatus = searchParams.get("calendar");
        const calError = searchParams.get("calendar_error");
        if (calStatus === "connected") {
          setFeedback(
            tr(
              "Google Calendar connected! Initial synchronization of your upcoming WISE schedule has started.",
              "Google Календарь подключён! Начальная синхронизация ваших предстоящих событий WISE запущена.",
            ),
          );
          searchParams.delete("calendar");
          const nextQs = searchParams.toString();
          window.history.replaceState(
            {},
            "",
            `${window.location.pathname}${nextQs ? `?${nextQs}` : ""}${window.location.hash}`,
          );
        } else if (calError) {
          const errorMessages = {
            access_denied: tr(
              "Google Calendar authorization was cancelled.",
              "Авторизация Google Календаря была отменена.",
            ),
            invalid_state: tr(
              "OAuth session expired or invalid. Please click Connect again.",
              "Сессия OAuth истекла или некорректна. Повторите подключение.",
            ),
            token_exchange_failed: tr(
              "Google OAuth token exchange failed. Please verify OAuth redirect URI and server credentials.",
              "Не удалось завершить обмен токенами Google OAuth. Проверьте Redirect URI и настройки сервера.",
            ),
            oauth_not_configured: tr(
              "Google Calendar OAuth is not configured on this server yet.",
              "Google Calendar OAuth пока не настроен на сервере.",
            ),
          };
          setError(
            errorMessages[calError] ||
              tr(
                "Could not connect Google Calendar. Please try again.",
                "Не удалось подключить Google Календарь. Попробуйте снова.",
              ),
          );
          searchParams.delete("calendar_error");
          const nextQs = searchParams.toString();
          window.history.replaceState(
            {},
            "",
            `${window.location.pathname}${nextQs ? `?${nextQs}` : ""}${window.location.hash}`,
          );
        }
      }

      await fetchStatus();
    }
    void init();
    return () => {
      active = false;
    };
  }, [fetchStatus, tr]);

  const uiState = useMemo(() => {
    if (connecting) return "CONNECTING";
    if (syncing) return "SYNCING";
    if (!status) return "DISCONNECTED";
    if (status.reauthorizationRequired || status.connectionStatus === "REAUTH_REQUIRED") {
      return "REAUTH_REQUIRED";
    }
    if (!status.connected) return "DISCONNECTED";
    if (status.connectionStatus === "PAUSED" || !status.syncEnabled) return "PAUSED";
    if (status.connectionStatus === "PARTIAL_ERROR" || status.failedEventsCount > 0) {
      return "PARTIAL_ERROR";
    }
    return "CONNECTED";
  }, [connecting, syncing, status]);

  const allowedCategories = useMemo(() => {
    const raw = status?.allowedCategories;
    return Array.isArray(raw) ? raw.filter((cat) => Boolean(CATEGORY_META[cat])) : [];
  }, [status]);

  const handleConnect = async () => {
    if (connecting) return;
    setConnecting(true);
    setError("");
    setFeedback("");
    try {
      const targetPath =
        returnPath ||
        (typeof window !== "undefined" ? window.location.pathname : undefined);
      const res = await googleCalendarApi.getConnectUrl(targetPath);
      if (res?.authUrl) {
        window.location.assign(res.authUrl);
        return;
      }
      setConnecting(false);
    } catch (err) {
      setError(
        err?.message ||
          tr(
            "Google Calendar OAuth is not configured on the server yet.",
            "Google Calendar OAuth пока не настроен на сервере.",
          ),
      );
      setConnecting(false);
    }
  };

  const handleSyncNow = async () => {
    if (syncing || saving || disconnecting) return;
    setSyncing(true);
    setError("");
    setFeedback("");
    try {
      const res = await googleCalendarApi.syncNow();
      if (res?.failed > 0) {
        setFeedback(
          tr(
            `Sync completed with ${res.failed} issue(s) (${res.created ?? 0} created, ${res.updated ?? 0} updated, ${res.cancelled ?? 0} removed).`,
            `Синхронизация завершена с ошибками (${res.failed}): создано ${res.created ?? 0}, обновлено ${res.updated ?? 0}, удалено ${res.cancelled ?? 0}.`,
          ),
        );
      } else {
        setFeedback(
          tr(
            `Calendar synchronized (${res?.created ?? 0} created, ${res?.updated ?? 0} updated, ${res?.cancelled ?? 0} removed).`,
            `Календарь синхронизирован (создано: ${res?.created ?? 0}, обновлено: ${res?.updated ?? 0}, удалено: ${res?.cancelled ?? 0}).`,
          ),
        );
      }
      await fetchStatus();
    } catch (err) {
      setError(
        err?.message ||
          tr("Calendar synchronization failed.", "Ошибка синхронизации календаря."),
      );
      await fetchStatus();
    } finally {
      setSyncing(false);
    }
  };

  const handleSaveSettings = async () => {
    if (saving || syncing) return;
    setSaving(true);
    setError("");
    setFeedback("");
    try {
      const enabledCategoriesPayload = {};
      for (const cat of allowedCategories) {
        enabledCategoriesPayload[cat] = Boolean(draftCategories[cat]);
      }
      const reminderPreferencesPayload = {};
      for (const cat of allowedCategories) {
        const list = Array.isArray(draftReminders[cat]) ? draftReminders[cat] : [];
        reminderPreferencesPayload[cat] = list.slice(0, MAX_REMINDERS_PER_CATEGORY);
      }
      const updated = await googleCalendarApi.updateSettings({
        syncEnabled: draftSyncEnabled,
        enabledCategories: enabledCategoriesPayload,
        reminderPreferences: reminderPreferencesPayload,
      });
      applyStatusToDrafts(updated);
      setFeedback(
        draftSyncEnabled
          ? tr(
              "Google Calendar sync preferences saved.",
              "Настройки синхронизации Google Календаря сохранены.",
            )
          : tr(
              "Automatic synchronization paused. Existing events in your Google Calendar are preserved.",
              "Автоматическая синхронизация приостановлена. Существующие события в Google Календаре сохранены.",
            ),
      );
    } catch (err) {
      setError(
        err?.message ||
          tr(
            "Could not save Google Calendar settings.",
            "Не удалось сохранить настройки Google Календаря.",
          ),
      );
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDisconnect = async () => {
    if (disconnecting) return;
    setDisconnecting(true);
    setError("");
    setFeedback("");
    try {
      const res = await googleCalendarApi.disconnect({
        removeSyncedEvents: removeSyncedOnDisconnect,
      });
      setShowDisconnectModal(false);
      setRemoveSyncedOnDisconnect(false);
      setFeedback(
        removeSyncedOnDisconnect
          ? tr(
              `Google Calendar disconnected (${res?.removedEventsCount ?? 0} WISE events removed).`,
              `Google Календарь отключён (удалено событий WISE: ${res?.removedEventsCount ?? 0}).`,
            )
          : tr(
              "Google Calendar disconnected. Existing calendar events were preserved.",
              "Google Календарь отключён. Существующие события в календаре сохранены.",
            ),
      );
      await fetchStatus();
    } catch (err) {
      setError(
        err?.message ||
          tr(
            "Failed to disconnect Google Calendar.",
            "Не удалось отключить Google Календарь.",
          ),
      );
    } finally {
      setDisconnecting(false);
    }
  };

  const toggleCategory = (cat) => {
    setDraftCategories((prev) => ({ ...prev, [cat]: !prev[cat] }));
    setDirty(true);
  };

  const updateReminderItem = (cat, index, field, value) => {
    setDraftReminders((prev) => {
      const current = Array.isArray(prev[cat]) ? [...prev[cat]] : [];
      if (!current[index]) return prev;
      current[index] = {
        ...current[index],
        [field]: field === "minutes" ? Number(value) : value,
      };
      return { ...prev, [cat]: current };
    });
    setDirty(true);
  };

  const addReminderItem = (cat) => {
    setDraftReminders((prev) => {
      const current = Array.isArray(prev[cat]) ? [...prev[cat]] : [];
      if (current.length >= MAX_REMINDERS_PER_CATEGORY) return prev;
      const usedMinutes = new Set(current.map((r) => Number(r.minutes)));
      const nextPreset =
        REMINDER_MINUTE_PRESETS.find((p) => !usedMinutes.has(p.value)) ||
        REMINDER_MINUTE_PRESETS[2];
      return {
        ...prev,
        [cat]: [...current, { method: "popup", minutes: nextPreset.value }],
      };
    });
    setDirty(true);
  };

  const removeReminderItem = (cat, index) => {
    setDraftReminders((prev) => {
      const current = Array.isArray(prev[cat]) ? [...prev[cat]] : [];
      current.splice(index, 1);
      return { ...prev, [cat]: current };
    });
    setDirty(true);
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

  return (
    <section
      className={styles.card}
      aria-label={tr("Google Calendar Integration", "Интеграция Google Календаря")}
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
                    "Automatically sync your personal WISE deadlines, tasks, assignments and meetings with native Google Calendar reminders.",
                    "Автоматическая синхронизация ваших личных дедлайнов, задач, заданий и встреч WISE с нативными напоминаниями Google Календаря.",
                  )
                : tr(
                    "Connect your Google account to automatically receive all your WISE deadlines, tasks and meetings directly in Google Calendar.",
                    "Подключите свой аккаунт Google, чтобы автоматически получать все ваши дедлайны, задачи и встречи WISE прямо в Google Календаре.",
                  )}
            </p>
          </div>
        </div>

        <div className={styles.headerActions}>
          {loading ? (
            <span className={styles.pillMuted}>
              <Loader2 size={12} className={styles.spin} />
              {tr("Loading...", "Загрузка...")}
            </span>
          ) : uiState === "DISCONNECTED" || uiState === "CONNECTING" ? (
            <button
              type="button"
              className={adminStyles.primaryButton}
              disabled={connecting || status?.configured === false}
              onClick={handleConnect}
            >
              {connecting ? (
                <Loader2 size={14} className={styles.spin} />
              ) : (
                <Calendar size={14} />
              )}
              {connecting
                ? tr("Connecting Google Calendar...", "Подключение Google Календаря...")
                : tr("Connect Google Calendar", "Подключить Google Календарь")}
            </button>
          ) : uiState === "REAUTH_REQUIRED" ? (
            <>
              <button
                type="button"
                className={adminStyles.primaryButton}
                disabled={connecting}
                onClick={handleConnect}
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
                onClick={handleSyncNow}
              >
                <RefreshCw size={14} className={syncing ? styles.spin : ""} />
                {syncing
                  ? tr("Synchronizing...", "Синхронизация...")
                  : uiState === "PARTIAL_ERROR"
                    ? tr("Retry synchronization", "Повторить синхронизацию")
                    : tr("Sync now", "Синхронизировать")}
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

      {/* Role clarity note for ADMIN */}
      {user?.role === "ADMIN" && (
        <div className={styles.bannerInfo}>
          <div className={styles.bannerContent}>
            <ShieldCheck size={16} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>
              {tr(
                "Personal Admin calendar only: only your own personal tasks and meetings are synchronized to your Google Calendar — never other users' private tasks or the platform-wide student database.",
                "Только личный календарь администратора: в ваш Google Календарь синхронизируются только ваши личные задачи и встречи — никогда не выгружается общая база студентов или чужие задачи.",
              )}
            </span>
          </div>
        </div>
      )}

      {/* Server OAuth unconfigured notice */}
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

      {/* Reauthorization required banner */}
      {uiState === "REAUTH_REQUIRED" && (
        <div className={styles.bannerDanger}>
          <div className={styles.bannerContent}>
            <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
            <div>
              <strong>
                {tr("Reconnect Google Calendar", "Переподключите Google Календарь")}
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

      {/* Partial failure banner */}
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

      {/* Feedback & Errors */}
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
            onClick={() => setFeedback("")}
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
            onClick={() => setError("")}
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Connection summary metadata */}
      {isConnectedOrNeedsReauth && (
        <div className={styles.metaBar}>
          <div className={styles.metaItem}>
            <span className={styles.metaLabel}>{tr("Account:", "Аккаунт:")}</span>
            <span className={styles.metaValue}>{status?.googleEmail || "—"}</span>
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
            <span className={styles.metaValue}>{status?.syncedEventsCount ?? 0}</span>
          </div>
          <div className={styles.metaItem}>
            <span className={styles.metaLabel}>
              {tr("Last successful sync:", "Последняя синхронизация:")}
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

      {/* Connected settings controls */}
      {status?.connected && (
        <>
          <div className={styles.section}>
            <div className={styles.toggleRow}>
              <div className={styles.toggleText}>
                <span className={styles.toggleLabel}>
                  {tr("Automatic synchronization", "Автоматическая синхронизация")}
                </span>
                <span className={styles.toggleSub}>
                  {draftSyncEnabled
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
                  checked={draftSyncEnabled}
                  disabled={saving || syncing}
                  onChange={(e) => {
                    setDraftSyncEnabled(e.target.checked);
                    setDirty(true);
                  }}
                />
                <span>{draftSyncEnabled ? tr("ON", "ВКЛ") : tr("OFF", "ВЫКЛ")}</span>
              </label>
            </div>
          </div>

          {allowedCategories.length > 0 && (
            <div className={styles.section}>
              <div className={styles.sectionHeader}>
                <h3 className={styles.sectionTitle}>
                  {tr("What to synchronize", "Что синхронизировать")}
                </h3>
                <p className={styles.sectionHint}>
                  {tr(
                    "Only events owned by or assigned to your account are synced.",
                    "Синхронизируются только события, принадлежащие или назначенные вашему аккаунту.",
                  )}
                </p>
              </div>

              <div className={styles.categoryGrid}>
                {allowedCategories.map((cat) => {
                  const meta = CATEGORY_META[cat];
                  const checked = Boolean(draftCategories[cat]);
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

          {allowedCategories.length > 0 && (
            <div className={styles.section}>
              <div className={styles.sectionHeader}>
                <h3 className={styles.sectionTitle}>
                  <Bell
                    size={14}
                    style={{ verticalAlign: "middle", marginRight: 6 }}
                  />
                  {tr("Google Calendar native reminders", "Напоминания Google Календаря")}
                </h3>
                <p className={styles.sectionHint}>
                  {tr(
                    "Delivered by Google Calendar according to your Google account & device notification settings (separate from WISE in-app notifications).",
                    "Отправляются Google Календарём согласно настройкам вашего Google аккаунта и устройства (отдельно от уведомлений WISE).",
                  )}
                </p>
              </div>

              <div className={styles.remindersList}>
                {allowedCategories
                  .filter((cat) => Boolean(draftCategories[cat]))
                  .map((cat) => {
                    const meta = CATEGORY_META[cat];
                    const list = Array.isArray(draftReminders[cat])
                      ? draftReminders[cat]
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
                              <div key={`${cat}-${idx}`} className={styles.reminderChip}>
                                <select
                                  aria-label={tr("Reminder timing", "Время напоминания")}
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
                                    <option key={preset.value} value={String(preset.value)}>
                                      {tr(preset.en, preset.ru)}
                                    </option>
                                  ))}
                                </select>
                                <select
                                  aria-label={tr("Reminder method", "Способ напоминания")}
                                  className={styles.reminderSelect}
                                  value={rem.method}
                                  disabled={saving || syncing}
                                  onChange={(e) =>
                                    updateReminderItem(cat, idx, "method", e.target.value)
                                  }
                                >
                                  <option value="popup">
                                    {tr("Notification", "Уведомление")}
                                  </option>
                                  <option value="email">{tr("Email", "Email")}</option>
                                </select>
                                <button
                                  type="button"
                                  className={styles.iconBtn}
                                  aria-label={tr("Remove reminder", "Удалить напоминание")}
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
                ? tr("You have unsaved sync changes.", "Есть несохранённые изменения.")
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

      {/* Safe Disconnect Confirmation Modal */}
      {showDisconnectModal && (
        <Modal
          title={tr("Disconnect Google Calendar", "Отключить Google Календарь")}
          onClose={() => {
            if (!disconnecting) setShowDisconnectModal(false);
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
                onChange={(e) => setRemoveSyncedOnDisconnect(e.target.checked)}
              />
              <span>
                {tr(
                  "Also remove previously synchronized WISE-created events from my Google Calendar",
                  "Также удалить ранее синхронизированные события, созданные WISE, из моего Google Календаря",
                )}
              </span>
            </label>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button
                type="button"
                className={adminStyles.secondaryButton}
                disabled={disconnecting}
                onClick={() => setShowDisconnectModal(false)}
              >
                {tr("Cancel", "Отмена")}
              </button>
              <button
                type="button"
                className={adminStyles.dangerButton || adminStyles.primaryButton}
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
