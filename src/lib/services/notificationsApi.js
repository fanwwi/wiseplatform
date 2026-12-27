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
    const body = cleanPayload({
      eventType: payload.eventType || "NEW_PLAN_VERSION",
      title: payload.title?.trim(),
      message: payload.message?.trim(),
      recipientScope: payload.recipientScope || "ALL_STUDENTS",
      targetGroupId:
        payload.recipientScope === "GROUP"
          ? payload.targetGroupId || undefined
          : undefined,
      targetStudentId:
        payload.recipientScope === "INDIVIDUAL_STUDENT"
          ? payload.targetStudentId || undefined
          : undefined,
      targetHref: payload.targetHref?.trim(),
    });
    const raw = await apiClient.post("/notifications/broadcasts", body);
    return {
      broadcast: mapNotificationBroadcast(raw?.broadcast || raw),
      deliveredCount: Number(raw?.deliveredCount ?? raw?.totalRecipients ?? 0),
    };
  },

  async sendStaffReminder(payload) {
    const curatorIds = Array.isArray(payload.curatorIds)
      ? Array.from(new Set(payload.curatorIds.filter(Boolean)))
      : [];
    const mentorIds = Array.isArray(payload.mentorIds)
      ? Array.from(new Set(payload.mentorIds.filter(Boolean)))
      : [];
    const body = cleanPayload({
      title: payload.title?.trim(),
      message: payload.message?.trim(),
      curatorIds: curatorIds.length > 0 ? curatorIds : undefined,
      mentorIds: mentorIds.length > 0 ? mentorIds : undefined,
      studentId: payload.studentId || undefined,
    });
    const raw = await apiClient.post("/notifications/reminders/send", body);
    return {
      deliveredCount: Number(raw?.deliveredCount ?? 0),
      curatorCount: Number(raw?.curatorCount ?? 0),
      mentorCount: Number(raw?.mentorCount ?? 0),
    };
  },

  async runReminders() {
    return apiClient.post("/notifications/reminders/run");
  },
};
