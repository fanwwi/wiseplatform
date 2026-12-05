import { apiClient } from "../apiClient.js";
import {
  mapCurator,
  mapCuratorAssignedStudentRow,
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

export const curatorsApi = {
  async list(params = {}) {
    const response = await apiClient.get("/curators", {
      query: {
        page: params.page,
        limit: params.limit,
        includeArchived: params.includeArchived,
        search: params.search?.trim() || undefined,
        status: params.status || undefined,
        region: params.region?.trim() || undefined,
        sortBy: params.sortBy || undefined,
        sortOrder: params.sortOrder || undefined,
      },
    });
    return normalizePaginatedResponse(response, mapCurator);
  },

  async getById(curatorId) {
    const raw = await apiClient.get(`/curators/${curatorId}`);
    return mapCurator(raw);
  },

  async create(payload) {
    const body = cleanPayload({
      email: payload.email?.trim().toLowerCase(),
      password: payload.password,
      fullName: payload.fullName?.trim(),
      phone: payload.phone?.trim(),
      specialization: payload.specialization?.trim(),
      region: payload.region?.trim(),
      capacity:
        payload.capacity !== undefined && payload.capacity !== ""
          ? Number(payload.capacity)
          : undefined,
      status: payload.status || undefined,
      bio: payload.bio?.trim(),
      locale: payload.locale,
      timezone: payload.timezone,
    });
    const raw = await apiClient.post("/curators", body);
    return mapCurator(raw);
  },

  async update(curatorId, payload) {
    const body = cleanPayload({
      fullName: payload.fullName?.trim(),
      phone: payload.phone?.trim(),
      photoUrl: payload.photoUrl?.trim(),
      specialization: payload.specialization?.trim(),
      region: payload.region?.trim(),
      capacity:
        payload.capacity !== undefined && payload.capacity !== ""
          ? Number(payload.capacity)
          : undefined,
      status: payload.status || undefined,
      bio: payload.bio?.trim(),
      locale: payload.locale,
      timezone: payload.timezone,
    });
    const raw = await apiClient.patch(`/curators/${curatorId}`, body);
    return mapCurator(raw);
  },

  async archive(curatorId) {
    const raw = await apiClient.post(`/curators/${curatorId}/archive`);
    return mapCurator(raw);
  },

  async assignStudents(curatorId, { studentIds, assignmentRole = "PRIMARY", reason }) {
    const body = cleanPayload({
      studentIds,
      assignmentRole,
      reason: reason?.trim(),
    });
    return apiClient.post(`/curators/${curatorId}/assignments`, body);
  },

  async getAssignedStudents(curatorId, params = {}) {
    const response = await apiClient.get(`/curators/${curatorId}/students`, {
      query: {
        page: params.page,
        limit: params.limit,
        includeHistory: params.includeHistory,
      },
    });
    return normalizePaginatedResponse(response, mapCuratorAssignedStudentRow);
  },

  async getMyStudents(params = {}) {
    const response = await apiClient.get("/curators/me/students", {
      query: {
        page: params.page,
        limit: params.limit,
      },
    });
    return normalizePaginatedResponse(response, mapCuratorAssignedStudentRow);
  },

  async getWorkload(curatorId) {
    return apiClient.get(`/curators/${curatorId}/workload`);
  },

  async getMyWorkload() {
    return apiClient.get("/curators/me/workload");
  },
};
