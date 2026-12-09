import { apiClient } from "../apiClient.js";
import { mapStudentRequest, normalizePaginatedResponse } from "../apiMappers.js";

function cleanPayload(obj) {
  const cleaned = {};
  for (const [key, value] of Object.entries(obj || {})) {
    if (value !== undefined && value !== "") {
      cleaned[key] = value;
    }
  }
  return cleaned;
}

function toIsoDate(value) {
  if (!value) return undefined;
  if (typeof value === "string" && value.includes("T")) return value;
  return `${value}T23:59:59.000Z`;
}

/**
 * Student Requests to Curator service.
 */
export const requestsApi = {
  async list(params = {}, options = {}) {
    const response = await apiClient.get("/requests", {
      signal: options.signal,
      query: {
        page: params.page,
        limit: params.limit,
        studentId: params.studentId || undefined,
        status: params.status || undefined,
        requestType: params.requestType || undefined,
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
      requestType: payload.requestType || "GENERAL",
      description: payload.description?.trim(),
      deadlineAt: toIsoDate(payload.deadlineAt || payload.deadline),
      ...(Array.isArray(payload.documentIds) && payload.documentIds.length > 0
        ? { documentIds: payload.documentIds }
        : {}),
      ...(Array.isArray(payload.links) && payload.links.length > 0
        ? { links: payload.links }
        : {}),
    });
    const raw = await apiClient.post("/requests", body);
    return mapStudentRequest(raw);
  },

  async resubmit(requestId, payload = {}) {
    const body = cleanPayload({
      description: payload.description?.trim(),
      deadlineAt: toIsoDate(payload.deadlineAt || payload.deadline),
      ...(Array.isArray(payload.documentIds)
        ? { documentIds: payload.documentIds }
        : {}),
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

  async archive(requestId) {
    return apiClient.delete(`/requests/${requestId}`);
  },
};
