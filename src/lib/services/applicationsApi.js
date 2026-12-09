import { apiClient } from "../apiClient.js";
import {
  mapApplicationRequirement,
  mapUniversityApplication,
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

function toIsoDate(value) {
  if (!value) return undefined;
  if (typeof value === "string" && value.includes("T")) return value;
  return `${value}T23:59:59.000Z`;
}

/**
 * Student University Applications & Checklist Requirements service.
 * Separate from shared University Catalog (see universitiesApi.js).
 */
export const applicationsApi = {
  async listByStudent(studentId, options = {}) {
    const list = await apiClient.get(
      `/applications/students/${studentId}`,
      options,
    );
    return Array.isArray(list) ? list.map(mapUniversityApplication) : [];
  },

  async getById(applicationId) {
    const raw = await apiClient.get(`/applications/${applicationId}`);
    return mapUniversityApplication(raw);
  },

  /**
   * Add a catalog university to a student's application list (Admin & Primary Curator only).
   */
  async create(studentId, payload) {
    const body = cleanPayload({
      universityId: payload.universityId,
      programId: payload.programId || undefined,
      admissionCycleId: payload.admissionCycleId || undefined,
      intendedProgramName: payload.intendedProgramName?.trim(),
      major: payload.major?.trim(),
      applicationType: payload.applicationType || undefined,
      deadlineAt: toIsoDate(payload.deadlineAt || payload.deadline),
      status: payload.status || undefined,
      notes: payload.notes?.trim(),
      internalNotes: payload.internalNotes?.trim(),
    });
    const raw = await apiClient.post(`/applications/students/${studentId}`, body);
    return mapUniversityApplication(raw);
  },

  /**
   * Update a student's university application.
   * For Students, pass { isStudent: true } so staff-only fields (deadlineAt, admissionCycleId, internalNotes) are omitted.
   */
  async update(applicationId, payload, { isStudent = false } = {}) {
    const body = cleanPayload({
      programId: payload.programId || undefined,
      admissionCycleId: payload.admissionCycleId || undefined,
      deadlineAt: toIsoDate(payload.deadlineAt || payload.deadline),
      intendedProgramName: payload.intendedProgramName?.trim(),
      major: payload.major?.trim(),
      applicationType: payload.applicationType || undefined,
      status: payload.status || undefined,
      notes: payload.notes?.trim(),
      submittedAt: toIsoDate(payload.submittedAt),
      ...(!isStudent
        ? {
            internalNotes: payload.internalNotes?.trim(),
          }
        : {}),
    });
    const raw = await apiClient.patch(`/applications/${applicationId}`, body);
    return mapUniversityApplication(raw);
  },

  async reviewReadiness(applicationId, { readinessStatus, internalNotes }) {
    const body = cleanPayload({
      readinessStatus,
      internalNotes: internalNotes?.trim(),
    });
    const raw = await apiClient.post(
      `/applications/${applicationId}/readiness-review`,
      body,
    );
    return mapUniversityApplication(raw);
  },

  async archive(applicationId) {
    return apiClient.post(`/applications/${applicationId}/archive`);
  },

  async getCollegeListStatus(studentId, options = {}) {
    return apiClient.get(
      `/applications/students/${studentId}/college-list-status`,
      options,
    );
  },

  async submitCollegeList(studentId, { note } = {}) {
    const body = cleanPayload({
      note: note?.trim(),
    });
    return apiClient.post(
      `/applications/students/${studentId}/college-list/submit`,
      body,
    );
  },

  async reviewCollegeList(studentId, { decision, feedback }) {
    const body = cleanPayload({
      decision,
      feedback: feedback?.trim(),
    });
    return apiClient.post(
      `/applications/students/${studentId}/college-list/review`,
      body,
    );
  },

  // --- Application Checklist Requirements ---

  async listRequirements(applicationId) {
    const raw = await apiClient.get(`/applications/${applicationId}/requirements`);
    const list = Array.isArray(raw?.requirements)
      ? raw.requirements
      : Array.isArray(raw)
        ? raw
        : [];
    return {
      requirements: list.map(mapApplicationRequirement),
      requirementProgress: raw?.progress || raw?.requirementProgress || null,
    };
  },

  async addRequirement(applicationId, payload) {
    const body = cleanPayload({
      title: payload.title?.trim(),
      description: payload.description?.trim(),
      requirementType: payload.requirementType,
      dueAt: toIsoDate(payload.dueAt),
      responsibleUserId: payload.responsibleUserId || undefined,
      responsibleName: payload.responsibleName?.trim(),
      documentId: payload.documentId || undefined,
      notes: payload.notes?.trim(),
    });
    const raw = await apiClient.post(
      `/applications/${applicationId}/requirements`,
      body,
    );
    return mapApplicationRequirement(raw?.requirement || raw);
  },

  async updateRequirement(
    applicationId,
    requirementId,
    payload,
    { isStudent = false } = {},
  ) {
    const allowedStatus =
      payload.status &&
      payload.status !== "COMPLETED" &&
      (!isStudent || payload.status !== "WAIVED")
        ? payload.status
        : undefined;

    const body = cleanPayload({
      description: payload.description?.trim(),
      status: allowedStatus,
      documentId: payload.documentId || undefined,
      notes: payload.notes?.trim(),
      ...(!isStudent
        ? {
            title: payload.title?.trim(),
            requirementType: payload.requirementType || undefined,
            dueAt: toIsoDate(payload.dueAt),
            responsibleUserId: payload.responsibleUserId || undefined,
            responsibleName: payload.responsibleName?.trim(),
          }
        : {}),
    });
    const raw = await apiClient.patch(
      `/applications/${applicationId}/requirements/${requirementId}`,
      body,
    );
    return mapApplicationRequirement(raw?.requirement || raw);
  },

  async submitRequirement(applicationId, requirementId, { documentId, notes } = {}) {
    const body = cleanPayload({
      documentId: documentId || undefined,
      notes: notes?.trim(),
    });
    const raw = await apiClient.post(
      `/applications/${applicationId}/requirements/${requirementId}/submit`,
      body,
    );
    return mapApplicationRequirement(raw?.requirement || raw);
  },

  async reviewRequirement(applicationId, requirementId, { decision, feedback }) {
    const body = cleanPayload({
      decision,
      feedback: feedback?.trim(),
    });
    const raw = await apiClient.post(
      `/applications/${applicationId}/requirements/${requirementId}/review`,
      body,
    );
    return mapApplicationRequirement(raw?.requirement || raw);
  },

  async archiveRequirement(applicationId, requirementId) {
    return apiClient.delete(
      `/applications/${applicationId}/requirements/${requirementId}`,
    );
  },
};
