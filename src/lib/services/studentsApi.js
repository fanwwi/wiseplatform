import { apiClient } from "../apiClient.js";
import {
  mapCuratorAssignment,
  mapInvitation,
  mapStudentDetail,
  mapStudentListItem,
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

export const studentsApi = {
  async list(params = {}, options = {}) {
    const response = await apiClient.get("/students", {
      signal: options.signal,
      query: {
        page: params.page,
        limit: params.limit,
        includeArchived:
          params.includeArchived !== undefined
            ? Boolean(params.includeArchived)
            : undefined,
        search: params.search?.trim() || undefined,
        status: params.status || undefined,
        admissionCycleId: params.admissionCycleId || undefined,
        groupId: params.groupId || undefined,
        curatorId: params.curatorId || undefined,
        unassignedOnly: params.unassignedOnly ? true : undefined,
        targetCountry: params.targetCountry || undefined,
        sortBy: params.sortBy || undefined,
        sortOrder: params.sortOrder || undefined,
      },
    });
    return normalizePaginatedResponse(response, mapStudentListItem);
  },

  async getById(studentId) {
    const raw = await apiClient.get(`/students/${studentId}`);
    return mapStudentDetail(raw);
  },

  async create(payload) {
    const body = cleanPayload({
      email: payload.email?.trim().toLowerCase(),
      fullName: payload.fullName?.trim(),
      phone: payload.phone?.trim(),
      locale: payload.locale,
      timezone: payload.timezone,
      country: payload.country?.trim(),
      city: payload.city?.trim(),
      targetCountry: payload.targetCountry?.trim(),
      targetCountries: Array.isArray(payload.targetCountries)
        ? payload.targetCountries.filter(Boolean)
        : undefined,
      major: payload.major?.trim(),
      grade: payload.grade?.trim(),
      graduationYear:
        payload.graduationYear !== undefined && payload.graduationYear !== ""
          ? Number(payload.graduationYear)
          : undefined,
      programStartDate: payload.programStartDate,
      admissionCycleId: payload.admissionCycleId || undefined,
      groupId: payload.groupId || undefined,
      primaryCuratorId: payload.primaryCuratorId || undefined,
      sendInvitation: Boolean(payload.sendInvitation),
      gpa: payload.gpa?.trim(),
      gradingScale: payload.gradingScale?.trim(),
      satScore: payload.satScore?.trim(),
      ieltsScore: payload.ieltsScore?.trim(),
      toeflScore: payload.toeflScore?.trim(),
      attentionReason: payload.attentionReason?.trim(),
    });

    const response = await apiClient.post("/students", body);
    return {
      student: mapStudentListItem(response?.student),
      invitation: response?.invitation
        ? mapInvitation(response.invitation)
        : null,
    };
  },

  async update(studentId, payload) {
    const body = cleanPayload({
      fullName: payload.fullName?.trim(),
      phone: payload.phone?.trim(),
      photoUrl: payload.photoUrl?.trim(),
      locale: payload.locale,
      timezone: payload.timezone,
      country: payload.country?.trim(),
      city: payload.city?.trim(),
      targetCountry: payload.targetCountry?.trim(),
      targetCountries: Array.isArray(payload.targetCountries)
        ? payload.targetCountries.filter(Boolean)
        : undefined,
      major: payload.major?.trim(),
      grade: payload.grade?.trim(),
      graduationYear:
        payload.graduationYear !== undefined && payload.graduationYear !== ""
          ? Number(payload.graduationYear)
          : undefined,
      programStartDate: payload.programStartDate,
      admissionCycleId: payload.admissionCycleId || undefined,
      groupId: payload.groupId || undefined,
      status: payload.status || undefined,
      attentionReason: payload.attentionReason?.trim(),
      gpa: payload.gpa?.trim(),
      gradingScale: payload.gradingScale?.trim(),
      satScore: payload.satScore?.trim(),
      ieltsScore: payload.ieltsScore?.trim(),
      toeflScore: payload.toeflScore?.trim(),
    });

    const raw = await apiClient.patch(`/students/${studentId}`, body);
    return mapStudentListItem(raw);
  },

  async archive(studentId) {
    const raw = await apiClient.post(`/students/${studentId}/archive`);
    return mapStudentListItem(raw);
  },

  async assignPrimaryCurator(studentId, payload) {
    const body = cleanPayload({
      curatorId: payload.curatorId,
      reason: payload.reason?.trim(),
      sendInvitationIfPending: Boolean(payload.sendInvitationIfPending),
    });
    const response = await apiClient.put(
      `/students/${studentId}/primary-curator`,
      body,
    );
    return {
      assignment: mapCuratorAssignment(response?.assignment),
      invitation: response?.invitation
        ? mapInvitation(response.invitation)
        : null,
    };
  },

  async assignSecondaryCurator(studentId, curatorId) {
    const raw = await apiClient.post(
      `/students/${studentId}/secondary-curators`,
      { curatorId },
    );
    return mapCuratorAssignment(raw);
  },

  async removeSecondaryCurator(studentId, curatorId, reason) {
    const raw = await apiClient.delete(
      `/students/${studentId}/secondary-curators/${curatorId}`,
      reason ? { body: { reason } } : {},
    );
    return mapCuratorAssignment(raw);
  },

  async getCuratorHistory(studentId) {
    const list = await apiClient.get(`/students/${studentId}/curator-history`);
    return Array.isArray(list) ? list.map(mapCuratorAssignment) : [];
  },

  async createNote(studentId, { body, adminOnly = false }) {
    return apiClient.post(`/notes/students/${studentId}`, {
      body: body.trim(),
      ...(adminOnly ? { adminOnly: true } : {}),
    });
  },

  async getSettingsReference() {
    return apiClient.get("/settings");
  },
};
