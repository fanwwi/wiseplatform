import { apiClient } from "../apiClient.js";
import { cleanPayload } from "../payloadUtils.js";
import {
  mapMentor,
  mapMentorAssignedStudentRow,
  normalizePaginatedResponse,
} from "../apiMappers.js";

export const mentorsApi = {
  async list(params = {}) {
    const response = await apiClient.get("/mentors", {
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
    return normalizePaginatedResponse(response, mapMentor);
  },

  async getById(mentorId) {
    const raw = await apiClient.get(`/mentors/${mentorId}`);
    return mapMentor(raw);
  },

  async getCredentials(mentorId) {
    return apiClient.get(`/mentors/${mentorId}/credentials`);
  },

  async create(payload) {
    const body = cleanPayload({
      email: payload.email?.trim().toLowerCase(),
      password: payload.password,
      firstName: payload.firstName?.trim(),
      lastName: payload.lastName?.trim(),
      fullName:
        payload.fullName?.trim() ||
        [payload.firstName?.trim(), payload.lastName?.trim()]
          .filter(Boolean)
          .join(" "),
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
    const raw = await apiClient.post("/mentors", body);
    const mapped = mapMentor(raw?.mentor ?? raw);
    return {
      ...mapped,
      mentor: mapped,
      generatedCredentials: raw?.generatedCredentials || null,
    };
  },

  async update(mentorId, payload) {
    const body = cleanPayload(
      {
        email: payload.email?.trim().toLowerCase(),
        fullName: payload.fullName?.trim(),
        phone: payload.phone?.trim(),
        photoUrl:
          payload.photoUrl === null
            ? null
            : payload.photoUrl !== undefined
              ? payload.photoUrl.trim()
              : undefined,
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
      },
      { preserveNull: true },
    );
    const raw = await apiClient.patch(`/mentors/${mentorId}`, body);
    return mapMentor(raw);
  },

  async activate(mentorId) {
    const raw = await apiClient.post(`/mentors/${mentorId}/activate`);
    return mapMentor(raw);
  },

  async deactivate(mentorId) {
    const raw = await apiClient.post(`/mentors/${mentorId}/deactivate`);
    return mapMentor(raw);
  },

  async activateSelf() {
    const raw = await apiClient.post("/mentors/me/activate");
    return mapMentor(raw);
  },

  async archive(mentorId) {
    const raw = await apiClient.post(`/mentors/${mentorId}/archive`);
    return mapMentor(raw);
  },

  async restore(mentorId) {
    const raw = await apiClient.post(`/mentors/${mentorId}/restore`);
    return mapMentor(raw);
  },

  async delete(mentorId) {
    return apiClient.delete(`/mentors/${mentorId}`);
  },

  async assignStudents(mentorId, { studentIds, reason } = {}) {
    const body = cleanPayload({
      studentIds,
      reason: reason?.trim(),
    });
    return apiClient.post(`/mentors/${mentorId}/assignments`, body);
  },

  async unassignStudent(mentorId, studentId, reason) {
    return apiClient.delete(
      `/mentors/${mentorId}/assignments/${studentId}`,
      reason ? { body: { reason } } : {},
    );
  },

  async getAssignedStudents(mentorId, params = {}) {
    const response = await apiClient.get(`/mentors/${mentorId}/students`, {
      query: {
        page: params.page,
        limit: params.limit,
        includeHistory: params.includeHistory,
      },
    });
    return normalizePaginatedResponse(response, mapMentorAssignedStudentRow);
  },

  async getMyStudents(params = {}) {
    const response = await apiClient.get("/mentors/me/students", {
      query: {
        page: params.page,
        limit: params.limit,
      },
    });
    return normalizePaginatedResponse(response, mapMentorAssignedStudentRow);
  },

  async getWorkload(mentorId) {
    return apiClient.get(`/mentors/${mentorId}/workload`);
  },

  async getMyWorkload() {
    return apiClient.get("/mentors/me/workload");
  },
};
