import { apiClient } from "../apiClient.js";
import { cleanPayload, toIsoDate } from "../payloadUtils.js";
import {
  mapAdmissionCycle,
  mapCatalogUniversity,
  mapUniversityProgram,
  normalizePaginatedResponse,
} from "../apiMappers.js";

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
      startDate: toIsoDate(payload.startDate),
      endDate: toIsoDate(payload.endDate),
      deadlineAt: toIsoDate(payload.deadlineAt),
      description: payload.description?.trim(),
      setAsDefault: Boolean(payload.setAsDefault),
    });
    const raw = await apiClient.post("/universities/cycles", body);
    return mapAdmissionCycle(raw);
  },

  async updateCycle(cycleId, payload) {
    const body = cleanPayload(
      {
        name: payload.name?.trim(),
        status: payload.status || undefined,
        startDate: payload.startDate === "" ? null : toIsoDate(payload.startDate),
        endDate: payload.endDate === "" ? null : toIsoDate(payload.endDate),
        deadlineAt: payload.deadlineAt === "" ? null : toIsoDate(payload.deadlineAt),
        description:
          payload.description === "" ? null : payload.description?.trim(),
      },
      { preserveNull: true },
    );
    const raw = await apiClient.patch(`/universities/cycles/${cycleId}`, body);
    return mapAdmissionCycle(raw);
  },

  async activateCycle(cycleId, { setAsDefault = false } = {}) {
    const raw = await apiClient.post(`/universities/cycles/${cycleId}/activate`, {
      setAsDefault: Boolean(setAsDefault),
    });
    return mapAdmissionCycle(raw);
  },

  async deactivateCycle(cycleId) {
    const raw = await apiClient.post(`/universities/cycles/${cycleId}/deactivate`);
    return mapAdmissionCycle(raw);
  },

  async archiveCycle(cycleId) {
    const raw = await apiClient.post(`/universities/cycles/${cycleId}/archive`);
    return mapAdmissionCycle(raw);
  },

  async restoreCycle(cycleId) {
    const raw = await apiClient.post(`/universities/cycles/${cycleId}/restore`);
    return mapAdmissionCycle(raw);
  },

  async deleteCycle(cycleId) {
    return apiClient.delete(`/universities/cycles/${cycleId}`);
  },
};
