import { apiClient } from "../apiClient.js";
import { cleanPayload } from "../payloadUtils.js";

export const settingsApi = {
  async get(options = {}) {
    return apiClient.get("/settings", options);
  },

  async update(payload) {
    return apiClient.patch(
      "/settings",
      cleanPayload(
        {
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
        },
        { preserveEmptyString: true },
      ),
    );
  },

  async getReference(options = {}) {
    return apiClient.get("/settings/reference", options);
  },
};
