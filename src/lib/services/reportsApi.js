import { API_BASE_URL, apiClient } from "../apiClient.js";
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
        studentStatus: params.studentStatus || undefined,
      },
    });
  },

  async exportCsv(params = {}) {
    const url = new URL(`${API_BASE_URL}/reports/export`);
    for (const [key, value] of Object.entries(params || {})) {
      if (value !== undefined && value !== null && value !== "") {
        url.searchParams.set(key, String(value));
      }
    }
    const response = await fetch(url.toString(), {
      method: "GET",
      credentials: "include",
    });
    if (!response.ok) {
      throw new Error(`Export failed with status ${response.status}`);
    }
    return response.text();
  },

  async listActivityLogs({ limit = 20 } = {}, options = {}) {
    const list = await apiClient.get("/activity-logs", {
      ...options,
      query: { limit },
    });
    return Array.isArray(list) ? list.map(mapActivityLog) : [];
  },
};
