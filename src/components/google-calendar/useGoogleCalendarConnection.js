"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { useAuth } from "../../app/providers/AuthProvider";
import { useLanguage } from "../../i18n/LanguageContext";
import { googleCalendarApi } from "../../lib/services/googleCalendarApi";

const CACHE_TTL_MS = 30_000;

let storeState = {
  userId: null,
  status: null,
  loading: false,
  fetchedAt: 0,
  connecting: false,
  syncing: false,
  saving: false,
  disconnecting: false,
  error: "",
  feedback: "",
};

let inflightFetch = null;
const listeners = new Set();

function emitChange() {
  for (const listener of listeners) {
    listener();
  }
}

function setStore(patch) {
  storeState = { ...storeState, ...patch };
  emitChange();
}

function resetStoreForUser(nextUserId) {
  inflightFetch = null;
  storeState = {
    userId: nextUserId,
    status: null,
    loading: Boolean(nextUserId),
    fetchedAt: 0,
    connecting: false,
    syncing: false,
    saving: false,
    disconnecting: false,
    error: "",
    feedback: "",
  };
  emitChange();
}

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot() {
  return storeState;
}

async function fetchCalendarStatusInternal(userId, { force = false } = {}) {
  if (!userId) return null;
  if (storeState.userId !== userId) {
    resetStoreForUser(userId);
  }
  const now = Date.now();
  if (
    !force &&
    storeState.status &&
    now - storeState.fetchedAt < CACHE_TTL_MS
  ) {
    return storeState.status;
  }
  if (inflightFetch) {
    return inflightFetch;
  }

  setStore({ loading: !storeState.status });
  inflightFetch = googleCalendarApi
    .getStatus()
    .then((res) => {
      if (storeState.userId === userId) {
        setStore({
          status: res,
          loading: false,
          fetchedAt: Date.now(),
        });
      }
      return res;
    })
    .catch((err) => {
      if (storeState.userId === userId) {
        setStore({
          loading: false,
          error:
            err?.message ||
            "Unable to load Google Calendar integration status.",
        });
      }
      return null;
    })
    .finally(() => {
      inflightFetch = null;
    });

  return inflightFetch;
}

/**
 * Shared Google Calendar connection hook used across Deadlines, Assignments,
 * Meetings, and Profile/Settings pages. Guarantees a single consistent state,
 * prevents duplicate status fetches, and cleanly processes OAuth callback params.
 */
export function useGoogleCalendarConnection() {
  const { user } = useAuth();
  const { tr } = useLanguage();
  const userId = user?.id || null;
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  useEffect(() => {
    if (!userId) {
      if (storeState.userId !== null) {
        resetStoreForUser(null);
      }
      return;
    }

    let callbackTriggered = false;
    if (typeof window !== "undefined") {
      const searchParams = new URLSearchParams(window.location.search);
      const calStatus = searchParams.get("calendar");
      const calError = searchParams.get("calendar_error");
      if (calStatus === "connected") {
        callbackTriggered = true;
        setStore({
          error: "",
          feedback: tr(
            "Google Calendar connected! Initial synchronization of your WISE schedule has started.",
            "Google Календарь подключён! Начальная синхронизация вашего расписания WISE запущена.",
          ),
        });
        searchParams.delete("calendar");
        const nextQs = searchParams.toString();
        window.history.replaceState(
          {},
          "",
          `${window.location.pathname}${nextQs ? `?${nextQs}` : ""}${window.location.hash}`,
        );
      } else if (calError) {
        callbackTriggered = true;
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
          missing_calendar_scope: tr(
            "Google Calendar event permission was not granted. Please reconnect and check the Calendar access box on Google's consent screen.",
            "Доступ к событиям Google Календаря не был выдан. Повторите подключение и отметьте галочку доступа к Календарю на экране Google.",
          ),
        };
        setStore({
          feedback: "",
          error:
            errorMessages[calError] ||
            tr(
              "Could not connect Google Calendar. Please try again.",
              "Не удалось подключить Google Календарь. Попробуйте снова.",
            ),
        });
        searchParams.delete("calendar_error");
        const nextQs = searchParams.toString();
        window.history.replaceState(
          {},
          "",
          `${window.location.pathname}${nextQs ? `?${nextQs}` : ""}${window.location.hash}`,
        );
      }
    }

    void fetchCalendarStatusInternal(userId, { force: callbackTriggered });
  }, [userId, tr]);

  const refresh = useCallback(
    () => fetchCalendarStatusInternal(userId, { force: true }),
    [userId],
  );

  const connect = useCallback(
    async (explicitReturnPath) => {
      if (storeState.connecting) return;
      setStore({ connecting: true, error: "", feedback: "" });
      try {
        const returnPath =
          explicitReturnPath ||
          (typeof window !== "undefined" ? window.location.pathname : undefined);
        const res = await googleCalendarApi.getConnectUrl(returnPath);
        if (res?.authUrl) {
          window.location.assign(res.authUrl);
          return;
        }
        setStore({ connecting: false });
      } catch (err) {
        setStore({
          connecting: false,
          error:
            err?.message ||
            tr(
              "Google Calendar OAuth is not configured on this server yet.",
              "Google Calendar OAuth пока не настроен на сервере.",
            ),
        });
      }
    },
    [tr],
  );

  const syncNow = useCallback(async () => {
    if (storeState.syncing || storeState.saving || storeState.disconnecting) {
      return null;
    }
    setStore({ syncing: true, error: "", feedback: "" });
    try {
      const res = await googleCalendarApi.syncNow();
      if (res?.skipped) {
        const skipMessages = {
          PAUSED: tr(
            "Synchronization is currently paused. Open Settings and enable automatic sync to push events to Google Calendar.",
            "Синхронизация приостановлена. Откройте «Настройки» и включите автосинхронизацию, чтобы передавать события в Google Календарь.",
          ),
          REAUTH_REQUIRED: tr(
            "Google Calendar authorization expired or was revoked. Please reconnect Google Calendar.",
            "Авторизация Google Календаря истекла или была отозвана. Пожалуйста, переподключите Google Календарь.",
          ),
          MISSING_CALENDAR_SCOPE: tr(
            "Google Calendar permission is missing. Please reconnect and allow Google Calendar access.",
            "Отсутствует разрешение доступа к Google Календарю. Переподключите аккаунт и разрешите доступ к Календарю.",
          ),
          TOKEN_DECRYPT_FAILED: tr(
            "Stored Google Calendar credentials could not be read. Please reconnect Google Calendar.",
            "Не удалось прочитать сохранённые учётные данные Google Календаря. Пожалуйста, переподключите аккаунт.",
          ),
          NOT_CONNECTED: tr(
            "Google Calendar is not connected yet. Click Connect Google Calendar first.",
            "Google Календарь ещё не подключён. Сначала нажмите «Подключить Google Календарь».",
          ),
        };
        setStore({
          error:
            skipMessages[res.skipReason] ||
            res.lastError ||
            tr(
              "Synchronization was skipped. Please check your Google Calendar connection and settings.",
              "Синхронизация была пропущена. Проверьте подключение и настройки Google Календаря.",
            ),
        });
      } else if (res?.syncStatus === "REAUTH_REQUIRED") {
        setStore({
          error:
            res.lastError ||
            tr(
              "Google Calendar authorization expired or lacks Calendar permission. Please reconnect.",
              "Авторизация Google Календаря истекла или не хватает прав доступа. Пожалуйста, переподключите аккаунт.",
            ),
        });
      } else if (
        res?.failed > 0 &&
        (res?.created ?? 0) === 0 &&
        (res?.updated ?? 0) === 0 &&
        (res?.cancelled ?? 0) === 0
      ) {
        setStore({
          error:
            res.lastError ||
            tr(
              `Synchronization failed for ${res.failed} event(s). Please check your Google Calendar permissions and try again.`,
              `Не удалось синхронизировать события (${res.failed}). Проверьте разрешения Google Календаря и попробуйте снова.`,
            ),
        });
      } else if (res?.failed > 0) {
        setStore({
          error: tr(
            `Synchronization completed with ${res.failed} issue(s) (${res.created ?? 0} created, ${res.updated ?? 0} updated, ${res.cancelled ?? 0} removed).${res.lastError ? ` ${res.lastError}` : ""}`,
            `Синхронизация завершена с ошибками (${res.failed}): создано ${res.created ?? 0}, обновлено ${res.updated ?? 0}, удалено ${res.cancelled ?? 0}.${res.lastError ? ` ${res.lastError}` : ""}`,
          ),
        });
      } else if (
        (res?.created ?? 0) === 0 &&
        (res?.updated ?? 0) === 0 &&
        (res?.cancelled ?? 0) === 0
      ) {
        const unchangedCount = res?.unchanged ?? 0;
        const msg =
          unchangedCount > 0
            ? tr(
                `Synchronization complete — all ${unchangedCount} upcoming event(s) are already up to date in Google Calendar.`,
                `Синхронизация завершена — все предстоящие события (${unchangedCount}) уже актуальны в Google Календаре.`,
              )
            : tr(
                "Synchronization complete — no upcoming deadlines, tasks, or meetings matched your current sync settings.",
                "Синхронизация завершена — нет предстоящих дедлайнов, задач или встреч для текущих настроек синхронизации.",
              );
        setStore({ feedback: msg });
      } else {
        setStore({
          feedback: tr(
            `Last synchronization completed (${res?.created ?? 0} created, ${res?.updated ?? 0} updated, ${res?.cancelled ?? 0} removed).`,
            `Синхронизация завершена (создано: ${res?.created ?? 0}, обновлено: ${res?.updated ?? 0}, удалено: ${res?.cancelled ?? 0}).`,
          ),
        });
      }
      await fetchCalendarStatusInternal(userId, { force: true });
      return res;
    } catch (err) {
      setStore({
        error:
          err?.message ||
          tr("Synchronization failed.", "Ошибка синхронизации."),
      });
      await fetchCalendarStatusInternal(userId, { force: true });
      return null;
    } finally {
      setStore({ syncing: false });
    }
  }, [userId, tr]);

  const updateSettings = useCallback(
    async (payload, successText) => {
      if (storeState.saving || storeState.syncing) return null;
      setStore({ saving: true, error: "", feedback: "" });
      try {
        const updated = await googleCalendarApi.updateSettings(payload);
        setStore({
          status: updated,
          fetchedAt: Date.now(),
          feedback:
            successText ||
            tr(
              "Google Calendar preferences saved.",
              "Настройки Google Календаря сохранены.",
            ),
        });
        return updated;
      } catch (err) {
        setStore({
          error:
            err?.message ||
            tr(
              "Could not save Google Calendar settings.",
              "Не удалось сохранить настройки Google Календаря.",
            ),
        });
        return null;
      } finally {
        setStore({ saving: false });
      }
    },
    [tr],
  );

  const disconnect = useCallback(
    async ({ removeSyncedEvents = false } = {}) => {
      if (storeState.disconnecting) return null;
      setStore({ disconnecting: true, error: "", feedback: "" });
      try {
        const res = await googleCalendarApi.disconnect({ removeSyncedEvents });
        setStore({
          feedback: removeSyncedEvents
            ? tr(
                `Google Calendar disconnected (${res?.removedEventsCount ?? 0} WISE events removed).`,
                `Google Календарь отключён (удалено событий WISE: ${res?.removedEventsCount ?? 0}).`,
              )
            : tr(
                "Google Calendar disconnected. Existing calendar events were preserved.",
                "Google Календарь отключён. Существующие события в календаре сохранены.",
              ),
        });
        await fetchCalendarStatusInternal(userId, { force: true });
        return res;
      } catch (err) {
        setStore({
          error:
            err?.message ||
            tr(
              "Failed to disconnect Google Calendar.",
              "Не удалось отключить Google Календарь.",
            ),
        });
        return null;
      } finally {
        setStore({ disconnecting: false });
      }
    },
    [userId, tr],
  );

  const clearMessages = useCallback(() => {
    setStore({ error: "", feedback: "" });
  }, []);

  const clearError = useCallback(() => setStore({ error: "" }), []);
  const clearFeedback = useCallback(() => setStore({ feedback: "" }), []);

  return {
    ...snapshot,
    refresh,
    connect,
    syncNow,
    updateSettings,
    disconnect,
    clearMessages,
    clearError,
    clearFeedback,
  };
}
