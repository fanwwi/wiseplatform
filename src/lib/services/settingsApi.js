import { apiClient } from "../apiClient.js";

function cleanPayload(obj) {
  const cleaned = {};
  for (const [key, value] of Object.entries(obj || {})) {
    if (value !== undefined) {
      cleaned[key] = value;
    }
  }
  return cleaned;
}

export const settingsApi = {
  async get(options = {}) {
    return apiClient.get("/settings", options);
  },

  async update(payload) {
    return apiClient.patch(
      "/settings",
      cleanPayload({
        platformName: payload.platformName?.trim(),
        defaultCycleId:
          payload.defaultCycleId === "" ? null : payload.defaultCycleId,
        defaultTimezone: payload.defaultTimezone?.trim(),
        autoDeadlineReminders: payload.autoDeadlineReminders,
        deadlineReminderDaysBefore:
          payload.deadlineReminderDaysBefore !== undefined
            ? Number(payload.deadlineReminderDaysBefore)
            : undefined,
        escalateOverdueTasks: payload.escalateOverdueTasks,
        allowStudentSelfArchive: payload.allowStudentSelfArchive,
        requireCuratorApproval: payload.requireCuratorApproval,
        notifyOnSubmission: payload.notifyOnSubmission,
        digestFrequency: payload.digestFrequency,
      }),
    );
  },

  async getReference(options = {}) {
    return apiClient.get("/settings/reference", options);
  },
};
