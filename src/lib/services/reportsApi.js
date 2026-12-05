import { apiClient } from "../apiClient.js";
import { mapActivityLog } from "../apiMappers.js";

export const reportsApi = {
  async getOverview(options = {}) {
    return apiClient.get("/reports/overview", options);
  },

  async listActivityLogs({ limit = 20 } = {}, options = {}) {
    const list = await apiClient.get("/activity-logs", {
      ...options,
      query: { limit },
    });
    return Array.isArray(list) ? list.map(mapActivityLog) : [];
  },
};
