"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  PauseCircle,
  RefreshCw,
  Settings,
} from "lucide-react";
import adminStyles from "../../app/admin/Admin.module.css";
import { useAuth } from "../../app/providers/AuthProvider";
import { useLanguage } from "../../i18n/LanguageContext";
import { formatDateTime } from "../../lib/formatters";
import { googleCalendarApi } from "../../lib/services/googleCalendarApi";
import styles from "./GoogleCalendarConnectCard.module.css";

function getSettingsHrefForRole(role) {
  if (role === "ADMIN") return "/admin/settings";
  if (role === "CURATOR") return "/profile/curator?tab=settings";
  if (role === "MENTOR") return "/profile/mentor";
  return "/student/profile?tab=integrations";
}

export default function GoogleCalendarConnectCard() {
  const { tr } = useLanguage();
  const { user } = useAuth();
  const timezone = user?.timezone || "UTC";
  const settingsHref = getSettingsHrefForRole(user?.role);

  const [status, setStatus] = useState(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");

  const fetchStatus = useCallback(async () => {
    try {
      const res = await googleCalendarApi.getStatus();
      setStatus(res);
    } catch {
      // Fail gracefully without interrupting meetings UI
    }
  }, []);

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
              "Google Calendar connected! Initial event synchronization has started.",
              "Google Календарь подключён! Начальная синхронизация событий запущена.",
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
              "Google Calendar connection was cancelled.",
              "Подключение Google Календаря было отменено.",
            ),
            token_exchange_failed: tr(
              "Could not complete Google OAuth token exchange. Check your Google redirect URI and client credentials.",
              "Не удалось завершить обмен OAuth-токенов Google. Проверьте Redirect URI и настройки клиента.",
            ),
          };
          setError(
            errorMessages[calError] ||
              tr(
                "Google Calendar connection failed. Please try again.",
                "Ошибка подключения Google Календаря. Попробуйте снова.",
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

  const handleConnect = async () => {
    setBusy(true);
    setError("");
    setFeedback("");
    try {
      const returnPath =
        typeof window !== "undefined" ? window.location.pathname : undefined;
      const res = await googleCalendarApi.getConnectUrl(returnPath);
      if (res?.authUrl) {
        window.location.assign(res.authUrl);
      }
    } catch (err) {
      setError(
        err?.message ||
          tr(
            "Google Calendar OAuth is not configured on the server yet.",
            "Интеграция Google Calendar OAuth пока не настроена на сервере.",
          ),
      );
      setBusy(false);
    }
  };

  const handleSync = async () => {
    setBusy(true);
    setError("");
    setFeedback("");
    try {
      const res = await googleCalendarApi.syncNow();
      setFeedback(
        tr(
          `Synced (${res?.created ?? 0} created, ${res?.updated ?? 0} updated, ${res?.cancelled ?? 0} removed).`,
          `Синхронизировано (создано: ${res?.created ?? 0}, обновлено: ${res?.updated ?? 0}, удалено: ${res?.cancelled ?? 0}).`,
        ),
      );
      await fetchStatus();
    } catch (err) {
      setError(
        err?.message || tr("Synchronization failed.", "Ошибка синхронизации."),
      );
    } finally {
      setBusy(false);
    }
  };

  const isReauth =
    Boolean(status?.reauthorizationRequired) ||
    status?.connectionStatus === "REAUTH_REQUIRED";
  const isPaused =
    Boolean(status?.connected) &&
    (status?.connectionStatus === "PAUSED" || !status?.syncEnabled);
  const isPartialError =
    Boolean(status?.connected) &&
    (status?.connectionStatus === "PARTIAL_ERROR" ||
      (status?.failedEventsCount ?? 0) > 0);

  return (
    <div className={styles.bar}>
      <div className={styles.row}>
        <div className={styles.left}>
          <div className={styles.iconBox}>
            <Calendar size={16} />
          </div>
          <div>
            <div className={styles.titleRow}>
              <span>{tr("Google Calendar", "Google Календарь")}</span>
              {status?.connected && !isPaused && !isPartialError && (
                <span className={styles.statusPillConnected}>
                  <CheckCircle2 size={11} /> {status.googleEmail}
                </span>
              )}
              {isPaused && (
                <span className={styles.statusPillPaused}>
                  <PauseCircle size={11} /> {tr("Paused", "Приостановлено")}
                </span>
              )}
              {isPartialError && (
                <span className={styles.statusPillRevoked}>
                  <AlertTriangle size={11} />{" "}
                  {tr("Sync needs attention", "Синхронизация требует внимания")}
                </span>
              )}
              {isReauth && (
                <span className={styles.statusPillRevoked}>
                  <AlertTriangle size={11} />{" "}
                  {tr("Reconnect Required", "Требуется переподключение")}
                </span>
              )}
            </div>
            <div className={styles.sub}>
              {status?.connected
                ? `${tr("Synced events:", "Событий:")} ${status.syncedEventsCount}${
                    status.lastSuccessfulSyncAt || status.lastSyncAt
                      ? ` · ${tr("Last sync:", "Последняя:")} ${formatDateTime(
                          status.lastSuccessfulSyncAt || status.lastSyncAt,
                          timezone,
                        )}`
                      : ""
                  }`
                : isReauth
                  ? tr(
                      "Google authorization expired or was revoked. Reconnect to resume sync.",
                      "Авторизация Google истекла или отозвана. Переподключите для возобновления синхронизации.",
                    )
                  : status?.configured === false
                    ? tr(
                        "OAuth credentials (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET) are not configured on this server.",
                        "OAuth-учётные данные (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET) ещё не заданы на сервере.",
                      )
                    : tr(
                        "Connect your Google account to automatically sync WISE deadlines, tasks and meetings.",
                        "Подключите Google аккаунт для автосинхронизации дедлайнов, задач и встреч WISE.",
                      )}
            </div>
          </div>
        </div>

        <div className={styles.actions}>
          {status?.connected ? (
            <>
              <button
                type="button"
                className={adminStyles.secondaryBtn}
                disabled={busy}
                onClick={handleSync}
              >
                <RefreshCw size={14} />{" "}
                {isPartialError
                  ? tr("Retry sync", "Повторить")
                  : tr("Sync Now", "Синхронизировать")}
              </button>
              <Link href={settingsHref} className={adminStyles.secondaryBtn}>
                <Settings size={14} /> {tr("Settings", "Настройки")}
              </Link>
            </>
          ) : (
            <button
              type="button"
              className={adminStyles.primaryBtn}
              disabled={busy || status?.configured === false}
              onClick={handleConnect}
            >
              <Calendar size={14} />{" "}
              {isReauth
                ? tr("Reconnect Google Calendar", "Переподключить Google Календарь")
                : tr("Connect Google Calendar", "Подключить Google Календарь")}
            </button>
          )}
        </div>
      </div>

      {error && <div className={adminStyles.errorBanner}>{error}</div>}
      {feedback && <div className={styles.feedback}>{feedback}</div>}
    </div>
  );
}
