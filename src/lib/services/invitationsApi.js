import { apiClient } from "../apiClient.js";
import { mapInvitation } from "../apiMappers.js";

export const invitationsApi = {
  async createForStudent(studentId, options = {}) {
    const body =
      options.expiresInHours !== undefined
        ? { expiresInHours: Number(options.expiresInHours) }
        : {};
    const raw = await apiClient.post(`/students/${studentId}/invitations`, body);
    return mapInvitation(raw);
  },

  async listForStudent(studentId) {
    const rawList = await apiClient.get(`/students/${studentId}/invitations`);
    return Array.isArray(rawList) ? rawList.map(mapInvitation) : [];
  },

  async verifyToken(token) {
    return apiClient.get("/invitations/verify", {
      query: { token },
      skipAuthRefresh: true,
    });
  },

  async activateAccount(token, password) {
    return apiClient.post(
      "/invitations/activate",
      { token, password },
      { skipAuthRefresh: true },
    );
  },
};
