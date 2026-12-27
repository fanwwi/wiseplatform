import { apiClient } from "../apiClient.js";
import { cleanPayload } from "../payloadUtils.js";
import {
  mapNotification,
  mapNotificationBroadcast,
  normalizePaginatedResponse,
} from "../apiMappers.js";

export const notificationsApi = {
  async list(params = {}, options = {}) {
    const response = await apiClient.get("/notifications", {
      signal: options.signal,
      query: {
        page: params.page,
        limit: params.limit,
        unreadOnly: params.unreadOnly ? true : undefined,
        eventType: params.eventType || undefined,
      },
    });
    const normalized = normalizePaginatedResponse(
      {
        data: response?.data || response?.items || [],
        meta: response?.meta || {},
      },
      mapNotification,
    );
    return {
      ...normalized,
      unreadCount: Number(response?.unreadCount ?? 0),
      mailProvider: response?.mailProvider || "memory",
    };
  },

  async getUnreadCount(options = {}) {
    const res = await apiClient.get("/notifications/unread-count", options);
    return Number(res?.unreadCount ?? 0);
  },

  async markRead(notificationId) {
    const raw = await apiClient.patch(`/notifications/${notificationId}/read`);
    return mapNotification(raw);
  },

  async markAllRead() {
    return apiClient.post("/notifications/read-all");
  },

  async archive(notificationId) {
    return apiClient.delete(`/notifications/${notificationId}`);
  },

  async getPreferences(options = {}) {
    return apiClient.get("/notifications/preferences", options);
  },

  async updatePreferences(payload) {
    return apiClient.patch("/notifications/preferences", payload);
  },

  async listBroadcasts(params = {}, options = {}) {
    const response = await apiClient.get("/notifications/broadcasts", {
      signal: options.signal,
      query: {
        page: params.page,
        limit: params.limit,
      },
    });
    return normalizePaginatedResponse(
      {
        data: response?.data || response?.items || [],
        meta: response?.meta || {},
      },
      mapNotificationBroadcast,
    );
  },

  async createBroadcast(payload) {
    const isSelectedCurators = payload.recipientScope === "SELECTED_CURATORS";
    const resolvedScope = isSelectedCurators
      ? "ALL_CURATORS"
      : payload.recipientScope || "ALL_STUDENTS";
    const selectedCuratorIds =
      isSelectedCurators && Array.isArray(payload.targetCuratorIds)
        ? Array.from(new Set(payload.targetCuratorIds.filter(Boolean)))
        : undefined;

    const body = cleanPayload({
      eventType: payload.eventType || "NEW_PLAN_VERSION",
      title: payload.title?.trim(),
      message: payload.message?.trim(),
      recipientScope: resolvedScope,
      targetGroupId:
        resolvedScope === "GROUP"
          ? payload.targetGroupId || undefined
          : undefined,
      targetStudentId:
        resolvedScope === "INDIVIDUAL_STUDENT"
          ? payload.targetStudentId || undefined
          : undefined,
      targetCuratorIds:
        selectedCuratorIds && selectedCuratorIds.length > 0
          ? selectedCuratorIds
          : undefined,
      targetHref: payload.targetHref?.trim(),
    });
    const raw = await apiClient.post("/notifications/broadcasts", body);
    return {
      broadcast: mapNotificationBroadcast(raw?.broadcast || raw),
      deliveredCount: Number(raw?.deliveredCount ?? raw?.totalRecipients ?? 0),
    };
  },

  async runReminders() {
    return apiClient.post("/notifications/reminders/run");
  },
};
