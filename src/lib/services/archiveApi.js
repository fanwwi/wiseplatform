import { apiClient } from "../apiClient.js";

export const archiveApi = {
  async list() {
    return apiClient.get("/archive");
  },

  async restore(category, id) {
    return apiClient.post(`/archive/${category}/${id}/restore`, {});
  },

  async deletePermanent(category, id) {
    return apiClient.delete(`/archive/${category}/${id}`);
  },
};
