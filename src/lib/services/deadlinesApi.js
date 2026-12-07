import { apiClient } from "../apiClient.js";
import { mapDeadline, normalizePaginatedResponse } from "../apiMappers.js";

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

export const deadlinesApi = {
  async list(params = {}, options = {}) {
    const response = await apiClient.get("/deadlines", {
      signal: options.signal,
      query: {
        page: params.page,
        limit: params.limit,
        search: params.search?.trim() || undefined,
        studentId: params.studentId || undefined,
        category: params.category || undefined,
        completed:
          params.completed !== undefined && params.completed !== ""
            ? Boolean(params.completed)
            : undefined,
        overdueOnly: params.overdueOnly ? true : undefined,
        upcomingOnly: params.upcomingOnly ? true : undefined,
        todayOnly: params.todayOnly ? true : undefined,
        from: params.from || undefined,
        to: params.to || undefined,
        includeArchived: params.includeArchived ? true : undefined,
      },
    });
    const normalized = normalizePaginatedResponse(
      {
        data: response?.data || response?.items || [],
        meta: response?.meta || {},
      },
      mapDeadline,
    );
    return {
      ...normalized,
      summary: {
        total: response?.summary?.total ?? normalized.meta.total,
        completed: response?.summary?.completed ?? 0,
        overdue: response?.summary?.overdue ?? 0,
        upcoming: response?.summary?.upcoming ?? response?.summary?.upcoming7d ?? 0,
        upcoming7d: response?.summary?.upcoming7d ?? 0,
        today: response?.summary?.today ?? 0,
      },
    };
  },

  async listByStudent(studentId, options = {}) {
    const list = await apiClient.get(`/deadlines/students/${studentId}`, options);
    return Array.isArray(list) ? list.map(mapDeadline).filter(Boolean) : [];
  },

  async getById(deadlineId, options = {}) {
    const raw = await apiClient.get(`/deadlines/${deadlineId}`, options);
    return mapDeadline(raw);
  },

  async create(payload) {
    const body = cleanPayload({
      studentId: payload.studentId,
      title: payload.title?.trim(),
      category: payload.category?.trim() || "General",
      dueAt: toIsoDate(payload.dueAt || payload.date),
      goalId: payload.goalId || undefined,
      applicationId: payload.applicationId || undefined,
      isUrgent: payload.isUrgent !== undefined ? Boolean(payload.isUrgent) : undefined,
      notes: payload.notes?.trim(),
    });
    const raw = await apiClient.post("/deadlines", body);
    return mapDeadline(raw);
  },

  async update(deadlineId, payload) {
    const body = cleanPayload({
      title: payload.title?.trim(),
      category: payload.category?.trim(),
      isUrgent: payload.isUrgent !== undefined ? Boolean(payload.isUrgent) : undefined,
      isCompleted:
        payload.isCompleted !== undefined
          ? Boolean(payload.isCompleted)
          : undefined,
      notes: payload.notes !== undefined ? payload.notes : undefined,
    });
    const raw = await apiClient.patch(`/deadlines/${deadlineId}`, body);
    return mapDeadline(raw);
  },

  async reschedule(deadlineId, { newDueAt, reason }) {
    const raw = await apiClient.post(`/deadlines/${deadlineId}/reschedule`, {
      newDueAt: toIsoDate(newDueAt),
      reason: String(reason || "").trim(),
    });
    return mapDeadline(raw);
  },

  async archive(deadlineId) {
    return apiClient.delete(`/deadlines/${deadlineId}`);
  },

  async deletePermanent(deadlineId) {
    return apiClient.delete(`/deadlines/${deadlineId}/permanent`);
  },
};
