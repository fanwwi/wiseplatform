import { apiClient, apiRequest } from "../apiClient.js";
import { cleanPayload } from "../payloadUtils.js";
import { mapActivityLog } from "../apiMappers.js";

export const reportsApi = {
  async getOverview(options = {}) {
    return apiClient.get("/reports/overview", options);
  },

  async getAnalytics(params = {}, options = {}) {
    return apiClient.get("/reports/analytics", {
      ...options,
      query: {
        from: params.from || undefined,
        to: params.to || undefined,
        admissionCycleId: params.admissionCycleId || undefined,
        country: params.country?.trim() || undefined,
        curatorId: params.curatorId || undefined,
        mentorId: params.mentorId || undefined,
        studentStatus: params.studentStatus || undefined,
      },
    });
  },

  async exportCsv(params = {}, options = {}) {
    const result = await apiRequest("/reports/export", {
      ...options,
      method: "GET",
      query: cleanPayload(params),
      headers: {
        Accept: "text/csv, */*",
      },
    });
    return typeof result === "string" ? result : "";
  },

  async listActivityLogs({ limit = 20 } = {}, options = {}) {
    const list = await apiClient.get("/activity-logs", {
      ...options,
      query: { limit },
    });
    return Array.isArray(list) ? list.map(mapActivityLog) : [];
  },
};
