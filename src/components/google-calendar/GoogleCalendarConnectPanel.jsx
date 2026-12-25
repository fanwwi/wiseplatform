"use client";

import { useState } from "react";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Loader2,
  PauseCircle,
  RefreshCw,
  Settings,
  X,
} from "lucide-react";

import { Modal } from "../../app/admin/components/AdminUI";
import { useAuth } from "../../app/providers/AuthProvider";
import { useLanguage } from "../../i18n/LanguageContext";
import { formatDateTime } from "../../lib/formatters";
import GoogleCalendarSettings from "../integrations/GoogleCalendarSettings/GoogleCalendarSettings";
import { useGoogleCalendarConnection } from "./useGoogleCalendarConnection";
import styles from "./GoogleCalendarConnectPanel.module.css";

/**
 * Shared Google Calendar connection banner used across Deadlines, Assignments,
 * and Meetings for Student, Curator, Mentor, and Admin portals.
 * Uses the shared connection store so OAuth connection, sync, and settings stay
 * synchronized across every page without duplicate requests.
 */
export default function GoogleCalendarConnectPanel({ returnPath }) {
  const { tr } = useLanguage();
  const { user } = useAuth();
  const timezone = user?.timezone || "UTC";
  const role = user?.role || "STUDENT";

  const {
    status,
    loading,
    connecting,
    syncing,
    error,
    feedback,
    connect,
    syncNow,
    refresh,
    clearError,
    clearFeedback,
  } = useGoogleCalendarConnection();

  const [showSettingsModal, setShowSettingsModal] = useState(false);

  if (loading && !status) {
    return (
      <div
        className={styles.panel}
        aria-busy="true"
        aria-label={tr("Checking Google Calendar status", "Проверка статуса Google Календаря")}
      >
        <div className={styles.skeletonRow}>
          <div style={{ display: "flex", alignItems: "center", gap: 12, flex: 1 }}>
            <div className={styles.skeletonBlock} style={{ width: 36, height: 36, borderRadius: 10 }} />
            <div style={{ display: "flex", flexDirection: "column", gap: 6, flex: 1, maxWidth: 340 }}>
              <div className={styles.skeletonBlock} style={{ width: "55%", height: 13 }} />
              <div className={styles.skeletonBlock} style={{ width: "85%", height: 11 }} />
            </div>
          </div>
          <div className={styles.skeletonBlock} style={{ width: 130, height: 34, borderRadius: 9 }} />
        </div>
      </div>
    );
  }

  const isReauth =
    Boolean(status?.reauthorizationRequired) ||
    status?.connectionStatus === "REAUTH_REQUIRED";
  const isConnected = Boolean(status?.connected) && !isReauth;
  const isPaused =
    isConnected &&
    (status?.connectionStatus === "PAUSED" || !status?.syncEnabled);
  const isPartialError =
    isConnected &&
    (status?.connectionStatus === "PARTIAL_ERROR" ||
      (status?.failedEventsCount ?? 0) > 0);
  const busy = connecting || syncing;

  const studentScope =
    status?.studentSyncConfig?.scope ||
    (role === "STUDENT" ? "NONE" : "ALL_AUTHORIZED");
  const hasStudentSyncEnabled =
    role !== "STUDENT" &&
    studentScope !== "NONE" &&
    Boolean(
      status?.enabledCategories?.studentAssignments ||
        status?.enabledCategories?.studentDeadlines ||
        status?.enabledCategories?.studentExams ||
        status?.enabledCategories?.studentApplications ||
        status?.enabledCategories?.studentGoalsMilestones,
    );

  const disconnectedCopy =
    role === "CURATOR" || role === "MENTOR"
      ? tr(
          "Automatically synchronize your personal tasks, meetings, and all assigned students' deadlines with Google Calendar.",
          "Автоматически синхронизируйте личные задачи, встречи и дедлайны всех ваших студентов с Google Календарём.",
        )
      : role === "ADMIN"
        ? tr(
            "Automatically synchronize all students' deadlines, platform meetings, and all staff tasks into your Google Calendar.",
            "Автоматически синхронизируйте дедлайны всех студентов, все встречи платформы и задачи сотрудников в ваш Google Календарь.",
          )
        : tr(
            "Automatically synchronize your deadlines, assignments, exams and meetings with Google Calendar.",
            "Автоматически синхронизируйте ваши дедлайны, задания, экзамены и встречи с Google Календарём.",
          );

  const connectedCopy = syncing
    ? tr("Synchronization in progress...", "Выполняется синхронизация...")
    : isPaused
      ? tr(
          "Automatic synchronization is paused. Existing calendar events are preserved.",
          "Автосинхронизация приостановлена. Существующие события в календаре сохранены.",
        )
      : `${
          role === "ADMIN" && hasStudentSyncEnabled
            ? tr(
                "All platform students, meetings & staff tasks synced",
                "Все студенты, встречи и задачи сотрудников синхронизируются",
              )
            : hasStudentSyncEnabled
              ? tr(
                  "Personal schedule + assigned student deadlines synced",
                  "Личное расписание + дедлайны назначенных студентов синхронизируются",
                )
              : tr("Synced events:", "Событий:")
        } (${status?.syncedEventsCount ?? 0})${
          status?.lastSuccessfulSyncAt || status?.lastSyncAt
            ? ` · ${tr("Last synchronized:", "Последняя:")} ${formatDateTime(
                status.lastSuccessfulSyncAt || status.lastSyncAt,
                timezone,
              )}`
            : ""
        }`;

  return (
    <>
      <section
        className={styles.panel}
        aria-label={tr("Google Calendar Connection", "Подключение Google Календаря")}
      >
        <div className={styles.row}>
          <div className={styles.left}>
            <div
              className={`${styles.iconBox} ${
                isReauth
                  ? styles.iconBoxDanger
                  : isPartialError
                    ? styles.iconBoxWarning
                    : ""
              }`}
            >
              <Calendar size={17} />
            </div>
            <div className={styles.textGroup}>
              <div className={styles.titleRow}>
                <span>{tr("Google Calendar", "Google Календарь")}</span>

                {syncing && (
                  <span className={styles.pillMuted}>
                    <Loader2 size={11} className={styles.spin} />
                    {tr("Synchronization in progress", "Идёт синхронизация")}
                  </span>
                )}

                {!syncing && isConnected && !isPaused && !isPartialError && (
                  <span className={styles.pillConnected}>
                    <CheckCircle2 size={11} />
                    {status?.googleEmail || tr("Connected", "Подключён")}
                  </span>
                )}

                {!syncing && isPaused && (
                  <span className={styles.pillPaused}>
                    <PauseCircle size={11} />
                    {tr("Paused", "Приостановлено")}
                  </span>
                )}

                {!syncing && isPartialError && (
                  <span className={styles.pillWarning}>
                    <AlertTriangle size={11} />
                    {tr("Sync needs attention", "Требует внимания")}
                  </span>
                )}

                {!syncing && isReauth && (
                  <span className={styles.pillDanger}>
                    <AlertTriangle size={11} />
                    {tr("Reconnect required", "Требуется переподключение")}
                  </span>
                )}
              </div>

              <div className={styles.sub}>
                {isConnected
                  ? connectedCopy
                  : isReauth
                    ? tr(
                        "Google Calendar needs to be reconnected. Your authorization expired or was revoked.",
                        "Необходимо переподключить Google Календарь. Срок действия авторизации истёк или доступ был отозван.",
                      )
                    : status?.configured === false
                      ? tr(
                          "Google Calendar OAuth credentials are not configured on this server yet.",
                          "Учётные данные Google Calendar OAuth пока не настроены на сервере.",
                        )
                      : disconnectedCopy}
              </div>
            </div>
          </div>

          <div className={styles.actions}>
            {isConnected ? (
              <>
                <button
                  type="button"
                  className={styles.secondaryBtn}
                  disabled={busy}
                  onClick={() => void syncNow()}
                >
                  <RefreshCw size={14} className={syncing ? styles.spin : ""} />
                  {syncing
                    ? tr("Syncing...", "Синхронизация...")
                    : isPartialError
                      ? tr("Retry", "Повторить")
                      : tr("Sync Now", "Синхронизировать")}
                </button>
                <button
                  type="button"
                  className={styles.secondaryBtn}
                  disabled={connecting}
                  onClick={() => setShowSettingsModal(true)}
                >
                  <Settings size={14} />
                  {tr("Settings", "Настройки")}
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className={styles.primaryBtn}
                  disabled={busy || status?.configured === false}
                  onClick={() => void connect(returnPath)}
                >
                  {connecting ? (
                    <Loader2 size={14} className={styles.spin} />
                  ) : (
                    <Calendar size={14} />
                  )}
                  {connecting
                    ? tr("Connecting...", "Подключение...")
                    : isReauth
                      ? tr("Reconnect Google Calendar", "Переподключить Google Календарь")
                      : tr("Connect Google Calendar", "Подключить Google Календарь")}
                </button>
                {isReauth && (
                  <button
                    type="button"
                    className={styles.secondaryBtn}
                    disabled={connecting}
                    onClick={() => setShowSettingsModal(true)}
                  >
                    <Settings size={14} />
                    {tr("Settings", "Настройки")}
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        {error && (
          <div className={styles.bannerError} role="alert">
            <span>{error}</span>
            <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <button
                type="button"
                className={styles.dismissBtn}
                onClick={() => void refresh()}
                title={tr("Retry", "Повторить")}
              >
                <RefreshCw size={13} />
              </button>
              <button
                type="button"
                className={styles.dismissBtn}
                aria-label={tr("Dismiss error", "Закрыть ошибку")}
                onClick={clearError}
              >
                <X size={14} />
              </button>
            </div>
          </div>
        )}

        {feedback && (
          <div className={styles.bannerSuccess} role="status">
            <span>{feedback}</span>
            <button
              type="button"
              className={styles.dismissBtn}
              aria-label={tr("Dismiss message", "Закрыть сообщение")}
              onClick={clearFeedback}
            >
              <X size={14} />
            </button>
          </div>
        )}
      </section>

      {showSettingsModal && (
        <Modal
          title={tr("Google Calendar Settings", "Настройки Google Календаря")}
          subtitle={tr(
            "Configure personal events, authorized student academic deadlines, and native Google Calendar reminders.",
            "Настройте личные события, дедлайны студентов и нативные напоминания Google Календаря.",
          )}
          maxWidth={720}
          onClose={() => setShowSettingsModal(false)}
        >
          <GoogleCalendarSettings
            returnPath={returnPath}
            embedded
          />
        </Modal>
      )}
    </>
  );
}
