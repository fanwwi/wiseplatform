import { apiClient } from "../apiClient.js";
import { mapIssue, normalizePaginatedResponse } from "../apiMappers.js";

function cleanPayload(obj) {
  const cleaned = {};
  for (const [key, value] of Object.entries(obj || {})) {
    if (value !== undefined && value !== "") {
      cleaned[key] = value;
    }
  }
  return cleaned;
}

export const issuesApi = {
  async list(params = {}, options = {}) {
    const response = await apiClient.get("/issues", {
      signal: options.signal,
      query: {
        page: params.page,
        limit: params.limit,
        search: params.search?.trim() || undefined,
        studentId: params.studentId || undefined,
        category: params.category || undefined,
        severity: params.severity || undefined,
        status: params.status || undefined,
        includeArchived: params.includeArchived ? true : undefined,
      },
    });
    const normalized = normalizePaginatedResponse(
      {
        data: response?.data || response?.items || [],
        meta: response?.meta || {},
      },
      mapIssue,
    );
    return {
      ...normalized,
      summary: response?.summary || {
        total: normalized.meta.total,
        open: 0,
        inProgress: 0,
        resolved: 0,
        highSeverity: 0,
      },
    };
  },

  async listByStudent(studentId, options = {}) {
    const list = await apiClient.get(`/issues/students/${studentId}`, options);
    return Array.isArray(list) ? list.map(mapIssue).filter(Boolean) : [];
  },

  async listSharedByStudent(studentId, options = {}) {
    const list = await apiClient.get(`/issues/students/${studentId}/shared`, options);
    return Array.isArray(list) ? list.map(mapIssue).filter(Boolean) : [];
  },

  async create(payload) {
    const body = cleanPayload({
      studentId: payload.studentId,
      category: payload.category || "OTHER_ISSUE",
      title: payload.title?.trim(),
      description: payload.description?.trim(),
      severity: payload.severity || "MEDIUM",
      curatorComment: payload.curatorComment?.trim(),
      nextAction: payload.nextAction?.trim(),
      relatedAssignmentId: payload.relatedAssignmentId || undefined,
      relatedDeadlineId: payload.relatedDeadlineId || undefined,
    });
    const raw = await apiClient.post("/issues", body);
    return mapIssue(raw);
  },

  async update(issueId, payload) {
    const body = cleanPayload({
      category: payload.category || undefined,
      title: payload.title?.trim(),
      description: payload.description !== undefined ? payload.description : undefined,
      severity: payload.severity || undefined,
      status: payload.status || undefined,
      curatorComment:
        payload.curatorComment !== undefined ? payload.curatorComment : undefined,
      nextAction: payload.nextAction !== undefined ? payload.nextAction : undefined,
      historyComment: payload.historyComment?.trim() || payload.comment?.trim(),
    });
    const raw = await apiClient.patch(`/issues/${issueId}`, body);
    return mapIssue(raw);
  },

  async archive(issueId) {
    return apiClient.delete(`/issues/${issueId}`);
  },
};
