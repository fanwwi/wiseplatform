import { apiClient } from "../apiClient.js";
import {
  mapResource,
  mapResourceCategory,
  normalizePaginatedResponse,
} from "../apiMappers.js";

function cleanPayload(obj) {
  const cleaned = {};
  for (const [key, value] of Object.entries(obj || {})) {
    if (value !== undefined && value !== "") {
      cleaned[key] = value;
    }
  }
  return cleaned;
}

export const resourcesApi = {
  async list(params = {}, options = {}) {
    const response = await apiClient.get("/resources", {
      signal: options.signal,
      query: {
        page: params.page,
        limit: params.limit,
        search: params.search?.trim() || undefined,
        categoryId: params.categoryId || undefined,
        resourceType: params.resourceType || undefined,
        visibility: params.visibility || undefined,
        audienceType: params.audienceType || undefined,
        language: params.language && params.language !== "all" ? params.language : undefined,
        bookmarkedOnly: params.bookmarkedOnly ? true : undefined,
        includeArchived: params.includeArchived ? true : undefined,
      },
    });
    return normalizePaginatedResponse(
      {
        data: response?.data || response?.items || (Array.isArray(response) ? response : []),
        meta: response?.meta || {},
      },
      mapResource,
    );
  },

  async getById(resourceId, options = {}) {
    const raw = await apiClient.get(`/resources/${resourceId}`, options);
    return mapResource(raw);
  },

  async create(payload) {
    const body = cleanPayload({
      categoryId: payload.categoryId,
      title: payload.title?.trim(),
      description: payload.description?.trim(),
      content: payload.content?.trim(),
      language: payload.language || "en",
      resourceType: payload.resourceType || "GUIDE",
      visibility: payload.visibility || "PUBLISHED",
      audienceType: payload.audienceType || "ALL_STUDENTS",
      targetGroupId:
        payload.audienceType === "GROUP" ? payload.targetGroupId || undefined : undefined,
      targetStudentId:
        payload.audienceType === "INDIVIDUAL_STUDENT"
          ? payload.targetStudentId || undefined
          : undefined,
      externalUrl: payload.externalUrl?.trim(),
      documentId: payload.documentId || undefined,
    });
    const raw = await apiClient.post("/resources", body);
    return mapResource(raw);
  },

  async update(resourceId, payload) {
    const body = cleanPayload({
      categoryId: payload.categoryId || undefined,
      title: payload.title?.trim(),
      description: payload.description !== undefined ? payload.description : undefined,
      content: payload.content !== undefined ? payload.content : undefined,
      language: payload.language || undefined,
      resourceType: payload.resourceType || undefined,
      visibility: payload.visibility || undefined,
      audienceType: payload.audienceType || undefined,
      targetGroupId:
        payload.audienceType === "GROUP" ? payload.targetGroupId || undefined : undefined,
      targetStudentId:
        payload.audienceType === "INDIVIDUAL_STUDENT"
          ? payload.targetStudentId || undefined
          : undefined,
      externalUrl: payload.externalUrl !== undefined ? payload.externalUrl : undefined,
      documentId: payload.documentId !== undefined ? payload.documentId : undefined,
    });
    const raw = await apiClient.patch(`/resources/${resourceId}`, body);
    return mapResource(raw);
  },

  async archive(resourceId) {
    return apiClient.delete(`/resources/${resourceId}`);
  },

  async listCategories(options = {}) {
    const list = await apiClient.get("/resources/categories", options);
    return Array.isArray(list) ? list.map(mapResourceCategory).filter(Boolean) : [];
  },

  async createCategory(name) {
    const raw = await apiClient.post("/resources/categories", {
      name: String(name || "").trim(),
    });
    return mapResourceCategory(raw);
  },

  async updateCategory(categoryId, name) {
    const raw = await apiClient.patch(`/resources/categories/${categoryId}`, {
      name: String(name || "").trim(),
    });
    return mapResourceCategory(raw);
  },

  async archiveCategory(categoryId) {
    return apiClient.delete(`/resources/categories/${categoryId}`);
  },

  async toggleBookmark(resourceId) {
    return apiClient.post(`/resources/${resourceId}/bookmark`);
  },

  async listBookmarks(options = {}) {
    const list = await apiClient.get("/resources/bookmarks", options);
    return Array.isArray(list) ? list.map(mapResource).filter(Boolean) : [];
  },

  async updateProgress(resourceId, payload) {
    return apiClient.put(`/resources/${resourceId}/progress`, cleanPayload(payload));
  },
};
