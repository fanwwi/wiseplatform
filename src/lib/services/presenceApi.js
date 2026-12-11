import { apiClient } from "../apiClient.js";

export const presenceApi = {
  heartbeat() {
    return apiClient.post("/presence/heartbeat", undefined, {
      skipAuthRefresh: false,
    });
  },

  offline() {
    return apiClient.post("/presence/offline", undefined, {
      skipAuthRefresh: true,
    });
  },

  getStudentsPresence() {
    return apiClient.get("/presence/students");
  },

  getCuratorsPresence() {
    return apiClient.get("/presence/curators");
  },
};
