import { apiClient } from "../apiClient.js";
import {
  mapAdmissionCycle,
  mapCatalogUniversity,
  mapUniversityProgram,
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

function toIsoDate(value) {
  if (!value) return undefined;
  if (typeof value === "string" && value.includes("T")) return value;
  return `${value}T23:59:59.000Z`;
}

/**
 * Shared University Catalog & Admission Cycles service.
 * Strictly separate from per-student applications (see applicationsApi.js).
 */
export const universitiesApi = {
  async list(params = {}, options = {}) {
    const response = await apiClient.get("/universities", {
      signal: options.signal,
      query: {
        page: params.page,
        limit: params.limit,
        includeArchived:
          params.includeArchived !== undefined
            ? Boolean(params.includeArchived)
            : undefined,
        search: params.search?.trim() || undefined,
        country: params.country?.trim() || undefined,
        financialAidAvailable:
          params.financialAidAvailable !== undefined
            ? Boolean(params.financialAidAvailable)
            : undefined,
        sortBy: params.sortBy || undefined,
        sortOrder: params.sortOrder || undefined,
      },
    });
    return normalizePaginatedResponse(response, mapCatalogUniversity);
  },

  async getById(universityId) {
    const raw = await apiClient.get(`/universities/${universityId}`);
    return mapCatalogUniversity(raw);
  },

  async createCustom(payload) {
    const body = cleanPayload({
      name: payload.name?.trim(),
      country: payload.country?.trim(),
      city: payload.city?.trim(),
      website: payload.website?.trim(),
      description: payload.description?.trim(),
      universityType: payload.universityType?.trim(),
      applicationFee: payload.applicationFee?.trim(),
      tuitionInfo: payload.tuitionInfo?.trim(),
      financialAidAvailable:
        payload.financialAidAvailable !== undefined
          ? Boolean(payload.financialAidAvailable)
          : undefined,
      financialAidInfo: payload.financialAidInfo?.trim(),
      englishProficiencyReq: payload.englishProficiencyReq?.trim(),
      standardizedTestPolicy: payload.standardizedTestPolicy?.trim(),
    });
    const raw = await apiClient.post("/universities/custom", body);
    return mapCatalogUniversity(raw);
  },

  async create(payload) {
    const body = cleanPayload({
      name: payload.name?.trim(),
      country: payload.country?.trim(),
      city: payload.city?.trim(),
      website: payload.website?.trim(),
      description: payload.description?.trim(),
      universityType: payload.universityType?.trim(),
      applicationFee: payload.applicationFee?.trim(),
      tuitionInfo: payload.tuitionInfo?.trim(),
      financialAidAvailable:
        payload.financialAidAvailable !== undefined
          ? Boolean(payload.financialAidAvailable)
          : undefined,
      financialAidInfo: payload.financialAidInfo?.trim(),
      englishProficiencyReq: payload.englishProficiencyReq?.trim(),
      standardizedTestPolicy: payload.standardizedTestPolicy?.trim(),
      applicationDeadlines: payload.applicationDeadlines,
      admissionRequirements: payload.admissionRequirements,
    });
    const raw = await apiClient.post("/universities", body);
    return mapCatalogUniversity(raw);
  },

  async update(universityId, payload) {
    const body = cleanPayload({
      name: payload.name?.trim(),
      country: payload.country?.trim(),
      city: payload.city?.trim(),
      website: payload.website?.trim(),
      description: payload.description?.trim(),
      universityType: payload.universityType?.trim(),
      applicationFee: payload.applicationFee?.trim(),
      tuitionInfo: payload.tuitionInfo?.trim(),
      financialAidAvailable:
        payload.financialAidAvailable !== undefined
          ? Boolean(payload.financialAidAvailable)
          : undefined,
      financialAidInfo: payload.financialAidInfo?.trim(),
      englishProficiencyReq: payload.englishProficiencyReq?.trim(),
      standardizedTestPolicy: payload.standardizedTestPolicy?.trim(),
      applicationDeadlines: payload.applicationDeadlines,
      admissionRequirements: payload.admissionRequirements,
    });
    const raw = await apiClient.patch(`/universities/${universityId}`, body);
    return mapCatalogUniversity(raw);
  },

  async archive(universityId) {
    return apiClient.post(`/universities/${universityId}/archive`);
  },

  async addProgram(universityId, payload) {
    const body = cleanPayload({
      name: payload.name?.trim(),
      degreeLevel: payload.degreeLevel?.trim(),
      major: payload.major?.trim(),
      description: payload.description?.trim(),
      tuitionInfo: payload.tuitionInfo?.trim(),
      admissionRequirements: payload.admissionRequirements?.trim(),
      applicationDeadlineAt: toIsoDate(payload.applicationDeadlineAt),
    });
    const raw = await apiClient.post(`/universities/${universityId}/programs`, body);
    return mapUniversityProgram(raw);
  },

  async listCycles({ includeArchived = false } = {}, options = {}) {
    const list = await apiClient.get("/universities/cycles", {
      signal: options.signal,
      query: includeArchived ? { includeArchived: true } : undefined,
    });
    return Array.isArray(list) ? list.map(mapAdmissionCycle) : [];
  },

  async createCycle(payload) {
    const body = cleanPayload({
      name: payload.name?.trim(),
      status: payload.status || undefined,
      deadlineAt: toIsoDate(payload.deadlineAt),
    });
    const raw = await apiClient.post("/universities/cycles", body);
    return mapAdmissionCycle(raw);
  },
};
