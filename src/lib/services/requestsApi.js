import { apiClient } from "../apiClient.js";
import { cleanPayload, toIsoDate } from "../payloadUtils.js";
import {
  mapStudentRequest,
  mapStudentRequestCategory,
  normalizePaginatedResponse,
} from "../apiMappers.js";

/**
 * Student Requests & Categories service (link-only submissions).
 */
export const requestsApi = {
  async listCategories(
    { includeInactive = false, includeArchived = false } = {},
    options = {},
  ) {
    const list = await apiClient.get("/requests/categories", {
      signal: options.signal,
      query: cleanPayload({
        includeInactive: includeInactive ? true : undefined,
        includeArchived: includeArchived ? true : undefined,
      }),
    });
    return Array.isArray(list)
      ? list.map(mapStudentRequestCategory).filter(Boolean)
      : [];
  },

  async createCategory(payload) {
    const body = cleanPayload({
      nameEn: payload.nameEn?.trim(),
      nameRu: payload.nameRu?.trim(),
      description: payload.description?.trim(),
      descriptionRu: payload.descriptionRu?.trim(),
      color: payload.color?.trim(),
      isActive:
        payload.isActive !== undefined ? Boolean(payload.isActive) : undefined,
      sortOrder:
        payload.sortOrder !== undefined ? Number(payload.sortOrder) : undefined,
    });
    const raw = await apiClient.post("/requests/categories", body);
    return mapStudentRequestCategory(raw);
  },

  async updateCategory(categoryId, payload) {
    const body = cleanPayload({
      nameEn: payload.nameEn?.trim(),
      nameRu: payload.nameRu?.trim(),
      description: payload.description?.trim(),
      descriptionRu: payload.descriptionRu?.trim(),
      color: payload.color?.trim(),
      isActive:
        payload.isActive !== undefined ? Boolean(payload.isActive) : undefined,
      sortOrder:
        payload.sortOrder !== undefined ? Number(payload.sortOrder) : undefined,
    });
    const raw = await apiClient.patch(
      `/requests/categories/${categoryId}`,
      body,
    );
    return mapStudentRequestCategory(raw);
  },

  async deleteCategory(categoryId) {
    return apiClient.delete(`/requests/categories/${categoryId}`);
  },

  async list(params = {}, options = {}) {
    const response = await apiClient.get("/requests", {
      signal: options.signal,
      query: {
        page: params.page,
        limit: params.limit,
        studentId: params.studentId || undefined,
        status: params.status || undefined,
        categoryId: params.categoryId || undefined,
        requestType: params.requestType || undefined,
        targetRole:
          params.targetRole && params.targetRole !== "ALL"
            ? params.targetRole
            : undefined,
        dateFrom: params.dateFrom || undefined,
        dateTo: params.dateTo || undefined,
        search: params.search?.trim() || undefined,
        includeArchived:
          params.includeArchived !== undefined
            ? Boolean(params.includeArchived)
            : undefined,
      },
    });
    return normalizePaginatedResponse(response, mapStudentRequest);
  },

  async create(payload) {
    const body = cleanPayload({
      studentId: payload.studentId || undefined,
      title: payload.title?.trim(),
      categoryId: payload.categoryId,
      requestType: payload.requestType || undefined,
      targetRole:
        payload.targetRole && payload.targetRole !== "BOTH"
          ? payload.targetRole
          : undefined,
      description: payload.description?.trim(),
      deadlineAt: toIsoDate(payload.deadlineAt || payload.deadline),
      ...(Array.isArray(payload.links) && payload.links.length > 0
        ? { links: payload.links }
        : {}),
    });
    const raw = await apiClient.post("/requests", body);
    return mapStudentRequest(raw);
  },

  async resubmit(requestId, payload = {}) {
    const body = cleanPayload({
      title: payload.title?.trim(),
      categoryId: payload.categoryId || undefined,
      description: payload.description?.trim(),
      deadlineAt: toIsoDate(payload.deadlineAt || payload.deadline),
      ...(Array.isArray(payload.links)
        ? { links: payload.links }
        : {}),
    });
    const raw = await apiClient.post(`/requests/${requestId}/resubmit`, body);
    return mapStudentRequest(raw);
  },

  async review(requestId, { decision, feedback }) {
    const body = cleanPayload({
      decision,
      feedback: feedback?.trim(),
    });
    const raw = await apiClient.post(`/requests/${requestId}/review`, body);
    return mapStudentRequest(raw);
  },

  async reassign(requestId, { targetRole, curatorId, mentorId, reason }) {
    const body = cleanPayload({
      targetRole,
      curatorId: targetRole === "CURATOR" ? curatorId : undefined,
      mentorId: targetRole === "MENTOR" ? mentorId : undefined,
      reason: reason?.trim() || undefined,
    });
    const raw = await apiClient.patch(`/requests/${requestId}/reassign`, body);
    return mapStudentRequest(raw);
  },

  async archive(requestId) {
    return apiClient.delete(`/requests/${requestId}`);
  },
};
