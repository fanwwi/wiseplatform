"use client";

import { useCallback, useEffect, useState } from "react";
import { Calendar, CheckCircle2, Link2Off, RefreshCw, AlertTriangle } from "lucide-react";
import styles from "../../app/admin/Admin.module.css";
import { useLanguage } from "../../i18n/LanguageContext";
import { googleCalendarApi } from "../../lib/services/googleCalendarApi";
import { formatDateTime } from "../../lib/formatters";
import { useAuth } from "../../app/providers/AuthProvider";

export default function GoogleCalendarConnectCard() {
  const { tr } = useLanguage();
  const { user } = useAuth();
  const timezone = user?.timezone || "UTC";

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
                `Google Calendar connection failed (${calError}).`,
                `Ошибка подключения Google Календаря (${calError}).`,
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
    init();
    return () => {
      active = false;
    };
  }, [fetchStatus, tr]);

  const handleConnect = async () => {
    setBusy(true);
    setError("");
    setFeedback("");
    try {
      const res = await googleCalendarApi.getConnectUrl();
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
          `Synced (${res?.created ?? 0} created, ${res?.updated ?? 0} updated, ${res?.cancelled ?? 0} cancelled).`,
          `Синхронизировано (создано: ${res?.created ?? 0}, обновлено: ${res?.updated ?? 0}, отменено: ${res?.cancelled ?? 0}).`,
        ),
      );
      await fetchStatus();
    } catch (err) {
      setError(err?.message || tr("Synchronization failed.", "Ошибка синхронизации."));
    } finally {
      setBusy(false);
    }
  };

  const handleToggleAutoSync = async (nextVal) => {
    setBusy(true);
    setError("");
    try {
      const updated = await googleCalendarApi.updateSettings(nextVal);
      setStatus(updated);
    } catch (err) {
      setError(err?.message || tr("Failed to update setting.", "Не удалось обновить настройку."));
    } finally {
      setBusy(false);
    }
  };

  const handleDisconnect = async () => {
    setBusy(true);
    setError("");
    setFeedback("");
    try {
      await googleCalendarApi.disconnect();
      setFeedback(tr("Google Calendar disconnected.", "Google Календарь отключён."));
      await fetchStatus();
    } catch (err) {
      setError(err?.message || tr("Disconnect failed.", "Не удалось отключить."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className={styles.card}
      style={{
        padding: 16,
        marginBottom: 16,
        display: "flex",
        flexDirection: "column",
        gap: 10,
      }}
    >
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 12,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <Calendar size={20} color="var(--wise-info-dot)" />
          <div>
            <div style={{ fontWeight: 700, fontSize: 14, display: "flex", alignItems: "center", gap: 8 }}>
              <span>{tr("Google Calendar Sync", "Синхронизация с Google Календарём")}</span>
              {status?.connected && (
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 600,
                    padding: "2px 8px",
                    borderRadius: 999,
                    background: "var(--wise-success-bg)",
                    color: "var(--wise-success-text)",
                    border: "1px solid var(--wise-success-border)",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                  }}
                >
                  <CheckCircle2 size={11} /> {status.googleEmail}
                </span>
              )}
              {status?.revoked && (
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 600,
                    padding: "2px 8px",
                    borderRadius: 999,
                    background: "var(--wise-danger-bg)",
                    color: "var(--wise-danger-text)",
                    border: "1px solid var(--wise-danger-border)",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                  }}
                >
                  <AlertTriangle size={11} /> {tr("Reconnect Required", "Требуется переподключение")}
                </span>
              )}
            </div>
            <div className={styles.mutedText} style={{ fontSize: 12, marginTop: 2 }}>
              {status?.connected
                ? `${tr("Synced events:", "Событий:")} ${status.syncedEventsCount}${
                    status.lastSyncAt
                      ? ` • ${tr("Last sync:", "Последняя:")} ${formatDateTime(status.lastSyncAt, timezone)}`
                      : ""
                  }`
                : status?.configured === false
                  ? tr(
                      "OAuth credentials (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET) are not configured on this server.",
                      "OAuth-учётные данные (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET) ещё не заданы на сервере.",
                    )
                  : tr(
                      "Connect any Google account via OAuth 2.0 to automatically sync meetings & deadlines.",
                      "Подключите Google аккаунт через OAuth 2.0 для синхронизации встреч и дедлайнов.",
                    )}
            </div>
          </div>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
          {status?.connected ? (
            <>
              <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={!!status.syncEnabled}
                  disabled={busy}
                  onChange={(e) => handleToggleAutoSync(e.target.checked)}
                />
                {tr("Auto-sync", "Авто-синхронизация")}
              </label>
              <button
                type="button"
                className={styles.secondaryBtn}
                disabled={busy}
                onClick={handleSync}
              >
                <RefreshCw size={14} /> {tr("Sync Now", "Синхронизировать")}
              </button>
              <button
                type="button"
                className={styles.secondaryBtn}
                disabled={busy}
                onClick={handleDisconnect}
              >
                <Link2Off size={14} /> {tr("Disconnect", "Отключить")}
              </button>
            </>
          ) : (
            <button
              type="button"
              className={styles.primaryBtn}
              disabled={busy}
              onClick={handleConnect}
            >
              <Calendar size={14} /> {tr("Connect Google Calendar", "Подключить Google Календарь")}
            </button>
          )}
        </div>
      </div>

      {status?.lastSyncError && (
        <div className={styles.mutedText} style={{ fontSize: 12, color: "var(--wise-danger-text)" }}>
          {status.lastSyncError}
        </div>
      )}
      {error && (
        <div className={styles.errorBanner} style={{ margin: 0 }}>
          {error}
        </div>
      )}
      {feedback && (
        <div style={{ fontSize: 12, fontWeight: 600, color: "var(--wise-success-text)" }}>
          {feedback}
        </div>
      )}
    </div>
  );
}
