import { apiClient } from "../apiClient.js";
import { cleanPayload } from "../payloadUtils.js";
import {
  mapCuratorAssignment,
  mapMentorAssignment,
  mapStudentDetail,
  mapStudentGroup,
  mapStudentListItem,
  normalizePaginatedResponse,
} from "../apiMappers.js";

function cleanPhoneInput(value) {
  if (typeof value !== "string") return value;
  return value
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, "")
    .replace(/[\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]/g, " ")
    .replace(/[\u2010-\u2015\u2212\uFE58\uFE63\uFF0D]/g, "-")
    .replace(/\uFF0B/g, "+")
    .replace(/[\uFF10-\uFF19]/g, (ch) =>
      String.fromCharCode(ch.charCodeAt(0) - 0xfee0),
    )
    .replace(/\s+/g, " ")
    .trim();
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
        groupCategory: params.groupCategory || undefined,
        mainGroupId: params.mainGroupId || undefined,
        subgroupId: params.subgroupId || undefined,
        subgroupColor: params.subgroupColor || undefined,
        colorTag: params.colorTag || undefined,
        subgroupSearch: params.subgroupSearch?.trim() || undefined,
        curatorId: params.curatorId || undefined,
        mentorId: params.mentorId || undefined,
        unassignedOnly: params.unassignedOnly ? true : undefined,
        unassignedMentorOnly: params.unassignedMentorOnly ? true : undefined,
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

  async getCredentials(studentId) {
    return apiClient.get(`/students/${studentId}/credentials`);
  },

  async create(payload) {
    const normalizedTargetCountries = Array.isArray(payload.targetCountries)
      ? Array.from(
          new Set(
            payload.targetCountries
              .map((c) => String(c || "").trim())
              .filter(Boolean),
          ),
        )
      : undefined;

    const body = cleanPayload({
      email: payload.email?.trim().toLowerCase(),
      firstName: payload.firstName?.trim(),
      lastName: payload.lastName?.trim(),
      fullName:
        payload.fullName?.trim() ||
        [payload.firstName?.trim(), payload.lastName?.trim()]
          .filter(Boolean)
          .join(" "),
      phone: cleanPhoneInput(payload.phone),
      locale: payload.locale,
      timezone: payload.timezone,
      country: payload.country?.trim(),
      city: payload.city?.trim(),
      targetCountry:
        payload.targetCountry?.trim() ||
        (normalizedTargetCountries && normalizedTargetCountries[0]) ||
        undefined,
      targetCountries:
        normalizedTargetCountries && normalizedTargetCountries.length > 0
          ? normalizedTargetCountries
          : undefined,
      major: payload.major?.trim(),
      grade: payload.grade?.trim(),
      graduationYear:
        payload.graduationYear !== undefined && payload.graduationYear !== ""
          ? Number(payload.graduationYear)
          : undefined,
      programStartDate: payload.programStartDate || payload.startDate,
      programEndDate: payload.programEndDate || payload.endDate,
      citizenship: payload.citizenship?.trim(),
      citizenships: Array.isArray(payload.citizenships)
        ? payload.citizenships.map((c) => String(c || "").trim()).filter(Boolean)
        : undefined,
      parentPhone: cleanPhoneInput(payload.parentPhone) || undefined,
      admissionCycleId: payload.admissionCycleId || undefined,
      groupId: payload.groupId || undefined,
      primaryCuratorId: payload.primaryCuratorId || undefined,
      mentorId: payload.mentorId || undefined,
      autoGeneratePassword:
        payload.autoGeneratePassword !== undefined
          ? Boolean(payload.autoGeneratePassword)
          : undefined,
      password: payload.password || undefined,
      gpa: payload.gpa?.trim(),
      gradingScale: payload.gradingScale?.trim(),
      satScore: payload.satScore?.trim(),
      ieltsScore: payload.ieltsScore?.trim(),
      toeflScore: payload.toeflScore?.trim(),
      colorTag: payload.colorTag || undefined,
      roadmapUrl:
        payload.roadmapUrl === "" || payload.roadmapUrl === null
          ? null
          : payload.roadmapUrl?.trim(),
      attentionReason: payload.attentionReason?.trim(),
      initialNote: payload.initialNote?.trim(),
    });

    const response = await apiClient.post("/students", body);
    return {
      student: mapStudentListItem(response?.student),
      generatedCredentials: response?.generatedCredentials || null,
    };
  },

  async update(studentId, payload) {
    const body = cleanPayload({
      fullName: payload.fullName?.trim(),
      phone: cleanPhoneInput(payload.phone),
      photoUrl: payload.photoUrl?.trim(),
      locale: payload.locale,
      timezone: payload.timezone,
      country: payload.country?.trim(),
      city: payload.city?.trim(),
      targetCountries: Array.isArray(payload.targetCountries)
        ? payload.targetCountries.filter(Boolean)
        : undefined,
      major: payload.major?.trim(),
      grade: payload.grade?.trim(),
      graduationYear:
        payload.graduationYear !== undefined && payload.graduationYear !== ""
          ? Number(payload.graduationYear)
          : undefined,
      programStartDate:
        payload.programStartDate === ""
          ? null
          : payload.programStartDate || payload.startDate,
      programEndDate:
        payload.programEndDate === ""
          ? null
          : payload.programEndDate || payload.endDate,
      citizenship: payload.citizenship?.trim(),
      citizenships: Array.isArray(payload.citizenships)
        ? payload.citizenships.map((c) => String(c || "").trim()).filter(Boolean)
        : undefined,
      parentPhone:
        payload.parentPhone === undefined
          ? undefined
          : payload.parentPhone === null ||
              cleanPhoneInput(payload.parentPhone) === ""
            ? null
            : cleanPhoneInput(payload.parentPhone),
      admissionCycleId: payload.admissionCycleId || undefined,
      groupId: payload.groupId || undefined,
      status: payload.status || undefined,
      colorTag:
        payload.colorTag === "" || payload.colorTag === null
          ? null
          : payload.colorTag || undefined,
      roadmapUrl:
        payload.roadmapUrl === undefined
          ? undefined
          : payload.roadmapUrl === null || String(payload.roadmapUrl).trim() === ""
            ? null
            : String(payload.roadmapUrl).trim(),
      attentionReason: payload.attentionReason?.trim(),
      gpa: payload.gpa?.trim(),
      gradingScale: payload.gradingScale?.trim(),
      satScore: payload.satScore?.trim(),
      ieltsScore: payload.ieltsScore?.trim(),
      toeflScore: payload.toeflScore?.trim(),
    });

    if (Array.isArray(payload.targetCountries)) {
      const normalized = Array.from(
        new Set(
          payload.targetCountries
            .map((c) => String(c || "").trim())
            .filter(Boolean),
        ),
      );
      body.targetCountries = normalized;
      body.targetCountry = normalized[0] || "";
    } else if (payload.targetCountry !== undefined) {
      body.targetCountry = String(payload.targetCountry ?? "").trim();
    }

    const raw = await apiClient.patch(`/students/${studentId}`, body);
    return mapStudentListItem(raw);
  },

  async archive(studentId) {
    const raw = await apiClient.post(`/students/${studentId}/archive`);
    return mapStudentListItem(raw);
  },

  async restore(studentId) {
    const raw = await apiClient.post(`/students/${studentId}/restore`);
    return mapStudentListItem(raw);
  },

  async delete(studentId) {
    return apiClient.delete(`/students/${studentId}`);
  },

  // --- Student Groups ---

  async listGroups({ includeArchived = false, mainGroupId, color, search } = {}, options = {}) {
    const list = await apiClient.get("/students/groups", {
      signal: options.signal,
      query: {
        ...(includeArchived ? { includeArchived: true } : {}),
        ...(mainGroupId ? { mainGroupId } : {}),
        ...(color ? { color } : {}),
        ...(search?.trim() ? { search: search.trim() } : {}),
      },
    });
    return Array.isArray(list) ? list.map(mapStudentGroup).filter(Boolean) : [];
  },

  async createGroup(payload) {
    const body = cleanPayload({
      name: payload.name?.trim(),
      category: payload.category?.trim() || "General",
      color: payload.color || undefined,
      parentGroupId: payload.parentGroupId || undefined,
      description: payload.description?.trim(),
    });
    const raw = await apiClient.post("/students/groups", body);
    if (Array.isArray(payload.studentIds) && payload.studentIds.length > 0 && raw?.id) {
      const withMembers = await apiClient.post(
        `/students/groups/${raw.id}/members`,
        { studentIds: payload.studentIds },
      );
      return mapStudentGroup(withMembers);
    }
    return mapStudentGroup(raw);
  },

  async updateGroup(groupId, payload) {
    const body = cleanPayload({
      name: payload.name?.trim(),
      category: payload.category?.trim(),
      color: payload.color || undefined,
      parentGroupId: payload.parentGroupId !== undefined ? payload.parentGroupId : undefined,
      description: payload.description !== undefined ? payload.description : undefined,
    });
    const raw = await apiClient.patch(`/students/groups/${groupId}`, body);
    return mapStudentGroup(raw);
  },

  async archiveGroup(groupId) {
    return apiClient.post(`/students/groups/${groupId}/archive`);
  },

  async addGroupMembers(groupId, studentIds) {
    const raw = await apiClient.post(`/students/groups/${groupId}/members`, {
      studentIds,
    });
    return mapStudentGroup(raw);
  },

  async removeGroupMember(groupId, studentId) {
    const raw = await apiClient.delete(
      `/students/groups/${groupId}/members/${studentId}`,
    );
    return mapStudentGroup(raw);
  },

  async getGroupHistory(groupId) {
    const list = await apiClient.get(`/students/groups/${groupId}/history`);
    return Array.isArray(list) ? list : [];
  },

  async assignPrimaryCurator(studentId, payload) {
    const body = cleanPayload({
      curatorId: payload.curatorId,
      reason: payload.reason?.trim(),
    });
    const response = await apiClient.put(
      `/students/${studentId}/primary-curator`,
      body,
    );
    return {
      assignment: mapCuratorAssignment(response?.assignment),
    };
  },

  async removePrimaryCurator(studentId, reason) {
    return apiClient.delete(
      `/students/${studentId}/primary-curator`,
      reason ? { body: { reason } } : {},
    );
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

  async assignMentor(studentId, payload) {
    const body = cleanPayload({
      mentorId: payload.mentorId,
      reason: payload.reason?.trim(),
    });
    const response = await apiClient.put(`/students/${studentId}/mentor`, body);
    return {
      assignment: mapMentorAssignment(response?.assignment),
    };
  },

  async removeMentor(studentId, reason) {
    return apiClient.delete(
      `/students/${studentId}/mentor`,
      reason ? { body: { reason } } : {},
    );
  },

  async getMentorHistory(studentId) {
    const list = await apiClient.get(`/students/${studentId}/mentor-history`);
    return Array.isArray(list) ? list.map(mapMentorAssignment) : [];
  },

  async createNote(
    studentId,
    { body, category = "General", adminOnly = false, curatorOnly = false },
  ) {
    return apiClient.post(`/notes/students/${studentId}`, {
      body: body.trim(),
      category: category || "General",
      ...(adminOnly ? { adminOnly: true } : {}),
      ...(curatorOnly ? { curatorOnly: true } : {}),
    });
  },

  async listSharedNotes(studentId) {
    const list = await apiClient.get(`/notes/students/${studentId}/shared`);
    return Array.isArray(list) ? list : [];
  },

  async getDiscipline(studentId, options = {}) {
    return apiClient.get(`/students/${studentId}/discipline`, options);
  },

  async getSettingsReference() {
    return apiClient.get("/settings/reference");
  },
};
