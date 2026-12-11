import { apiClient } from "../apiClient.js";
import { cleanPayload, toIsoDate } from "../payloadUtils.js";
import {
  mapGoal,
  mapGoalHistoryEntry,
  mapGoalMilestone,
  mapMilestoneReview,
  normalizePaginatedResponse,
} from "../apiMappers.js";

export const goalsApi = {
  async list(params = {}, options = {}) {
    const response = await apiClient.get("/goals", {
      ...options,
      query: {
        page: params.page,
        limit: params.limit,
        includeArchived:
          params.includeArchived !== undefined
            ? Boolean(params.includeArchived)
            : undefined,
        search: params.search?.trim() || undefined,
        status: params.status || undefined,
        stage: params.stage || undefined,
        studentId: params.studentId || undefined,
        curatorId: params.curatorId || undefined,
        curatorSearch: params.curatorSearch?.trim() || undefined,
        sortBy: params.sortBy || undefined,
        sortOrder: params.sortOrder || undefined,
      },
    });
    return normalizePaginatedResponse(response, mapGoal);
  },

  async listByStudent(studentId, { includeArchived = false } = {}, options = {}) {
    const raw = await apiClient.get(`/goals/students/${studentId}`, {
      ...options,
      query: includeArchived ? { includeArchived: true } : undefined,
    });
    return {
      weightedProgressPercent: Number(raw?.weightedProgressPercent ?? 0),
      goals: Array.isArray(raw?.goals) ? raw.goals.map(mapGoal) : [],
    };
  },

  async getById(goalId) {
    const raw = await apiClient.get(`/goals/${goalId}`);
    return mapGoal(raw);
  },

  async create(studentId, payload) {
    const milestones = Array.isArray(payload.milestones)
      ? payload.milestones
          .filter((m) => m && String(m.title || "").trim())
          .map((m, idx) =>
            cleanPayload({
              title: String(m.title).trim(),
              description: m.description ? String(m.description).trim() : undefined,
              isCompleted:
                m.isCompleted !== undefined ? Boolean(m.isCompleted) : undefined,
              dueAt: toIsoDate(m.dueAt || m.dueDate),
              sortOrder: m.sortOrder ?? idx,
              links: Array.isArray(m.links) ? m.links : undefined,
              documentIds: Array.isArray(m.documentIds)
                ? m.documentIds
                : undefined,
              curatorId: m.curatorId || undefined,
              existingAssignmentIds: Array.isArray(m.existingAssignmentIds)
                ? m.existingAssignmentIds
                : undefined,
              templateIds: Array.isArray(m.templateIds)
                ? m.templateIds
                : undefined,
              newAssignments: Array.isArray(m.newAssignments)
                ? m.newAssignments
                : undefined,
            }),
          )
      : undefined;

    const body = cleanPayload({
      title: payload.title?.trim(),
      description: payload.description?.trim(),
      category: payload.category?.trim(),
      stage: payload.stage || undefined,
      priority: payload.priority || undefined,
      weight: Number(payload.weight ?? 20),
      targetDate: toIsoDate(payload.targetDate),
      requireSequential:
        payload.requireSequential !== undefined
          ? Boolean(payload.requireSequential)
          : undefined,
      completionCriteria: payload.completionCriteria?.trim(),
      notes: payload.notes?.trim(),
      ...(milestones && milestones.length > 0 ? { milestones } : {}),
    });

    const raw = await apiClient.post(`/goals/students/${studentId}`, body);
    return {
      goal: mapGoal(raw?.goal || raw),
      weightedProgressPercent:
        raw?.weightedProgressPercent !== undefined
          ? Number(raw.weightedProgressPercent)
          : undefined,
    };
  },

  async update(goalId, payload) {
    const body = cleanPayload({
      title: payload.title?.trim(),
      description: payload.description?.trim(),
      category: payload.category?.trim(),
      stage: payload.stage || undefined,
      priority: payload.priority || undefined,
      weight:
        payload.weight !== undefined && payload.weight !== ""
          ? Number(payload.weight)
          : undefined,
      targetDate: toIsoDate(payload.targetDate),
      requireSequential:
        payload.requireSequential !== undefined
          ? Boolean(payload.requireSequential)
          : undefined,
      // Note: backend forbids setting COMPLETED via PATCH; use review() instead.
      status:
        payload.status && payload.status !== "COMPLETED"
          ? payload.status
          : undefined,
      completionCriteria: payload.completionCriteria?.trim(),
      notes: payload.notes?.trim(),
    });
    const raw = await apiClient.patch(`/goals/${goalId}`, body);
    return {
      goal: mapGoal(raw?.goal || raw),
      weightedProgressPercent:
        raw?.weightedProgressPercent !== undefined
          ? Number(raw.weightedProgressPercent)
          : undefined,
    };
  },

  async archive(goalId) {
    return apiClient.post(`/goals/${goalId}/archive`);
  },

  async updateStudentProgress(goalId, { progressPercent, studentProgressNote }) {
    const body = cleanPayload({
      progressPercent:
        progressPercent !== undefined && progressPercent !== ""
          ? Number(progressPercent)
          : undefined,
      studentProgressNote: studentProgressNote?.trim(),
    });
    const raw = await apiClient.patch(`/goals/${goalId}/student-progress`, body);
    return mapGoal(raw?.goal || raw);
  },

  async submitForReview(goalId, { studentProgressNote } = {}) {
    const body = cleanPayload({
      studentProgressNote: studentProgressNote?.trim(),
    });
    const raw = await apiClient.post(`/goals/${goalId}/submit-review`, body);
    return mapGoal(raw?.goal || raw);
  },

  async review(goalId, { decision, feedback }) {
    const body = cleanPayload({
      decision,
      feedback: feedback?.trim(),
    });
    const raw = await apiClient.post(`/goals/${goalId}/review`, body);
    return {
      goal: mapGoal(raw?.goal || raw),
      weightedProgressPercent:
        raw?.weightedProgressPercent !== undefined
          ? Number(raw.weightedProgressPercent)
          : undefined,
    };
  },

  async getHistory(goalId) {
    const list = await apiClient.get(`/goals/${goalId}/history`);
    return Array.isArray(list)
      ? list.map(mapGoalHistoryEntry).filter(Boolean)
      : [];
  },

  // --- Milestones (Admin & Primary Curator + Student Submission/Review) ---

  async getMilestoneDetail(goalId, milestoneId, options = {}) {
    const raw = await apiClient.get(
      `/goals/${goalId}/milestones/${milestoneId}`,
      options,
    );
    return {
      goal: raw?.goal ? mapGoal(raw.goal) : null,
      milestone: raw?.milestone ? mapGoalMilestone(raw.milestone) : null,
    };
  },

  async addMilestone(goalId, payload) {
    const body = cleanPayload({
      title: payload.title?.trim(),
      description: payload.description?.trim(),
      isCompleted:
        payload.isCompleted !== undefined
          ? Boolean(payload.isCompleted)
          : undefined,
      dueAt: toIsoDate(payload.dueAt || payload.dueDate),
      sortOrder:
        payload.sortOrder !== undefined ? Number(payload.sortOrder) : undefined,
      curatorId: payload.curatorId || undefined,
      links: Array.isArray(payload.links) ? payload.links : undefined,
      documentIds: Array.isArray(payload.documentIds)
        ? payload.documentIds
        : undefined,
      existingAssignmentIds: Array.isArray(payload.existingAssignmentIds)
        ? payload.existingAssignmentIds
        : undefined,
      templateIds: Array.isArray(payload.templateIds)
        ? payload.templateIds
        : undefined,
      newAssignments: Array.isArray(payload.newAssignments)
        ? payload.newAssignments
        : undefined,
    });
    const raw = await apiClient.post(`/goals/${goalId}/milestones`, body);
    return mapGoalMilestone(raw);
  },

  async updateMilestone(goalId, milestoneId, payload) {
    const body = cleanPayload({
      title: payload.title?.trim(),
      description: payload.description?.trim(),
      isCompleted:
        payload.isCompleted !== undefined
          ? Boolean(payload.isCompleted)
          : undefined,
      status: payload.status || undefined,
      dueAt: toIsoDate(payload.dueAt || payload.dueDate),
      sortOrder:
        payload.sortOrder !== undefined ? Number(payload.sortOrder) : undefined,
      curatorId:
        payload.curatorId !== undefined ? payload.curatorId : undefined,
      links: Array.isArray(payload.links) ? payload.links : undefined,
      documentIds: Array.isArray(payload.documentIds)
        ? payload.documentIds
        : undefined,
      existingAssignmentIds: Array.isArray(payload.existingAssignmentIds)
        ? payload.existingAssignmentIds
        : undefined,
      templateIds: Array.isArray(payload.templateIds)
        ? payload.templateIds
        : undefined,
      newAssignments: Array.isArray(payload.newAssignments)
        ? payload.newAssignments
        : undefined,
      detachAssignmentIds: Array.isArray(payload.detachAssignmentIds)
        ? payload.detachAssignmentIds
        : undefined,
      orderedAssignmentIds: Array.isArray(payload.orderedAssignmentIds)
        ? payload.orderedAssignmentIds
        : undefined,
      assignmentEdits: Array.isArray(payload.assignmentEdits)
        ? payload.assignmentEdits
        : undefined,
    });
    const raw = await apiClient.patch(
      `/goals/${goalId}/milestones/${milestoneId}`,
      body,
    );
    return mapGoalMilestone(raw);
  },

  async submitMilestone(goalId, milestoneId, payload = {}) {
    const body = cleanPayload({
      submissionNote: payload.submissionNote?.trim(),
      links: Array.isArray(payload.links) ? payload.links : undefined,
      documentIds: Array.isArray(payload.documentIds)
        ? payload.documentIds
        : undefined,
      existingAssignmentIds: Array.isArray(payload.existingAssignmentIds)
        ? payload.existingAssignmentIds
        : undefined,
      templateIds: Array.isArray(payload.templateIds)
        ? payload.templateIds
        : undefined,
      newAssignments: Array.isArray(payload.newAssignments)
        ? payload.newAssignments
        : undefined,
      detachAssignmentIds: Array.isArray(payload.detachAssignmentIds)
        ? payload.detachAssignmentIds
        : undefined,
      orderedAssignmentIds: Array.isArray(payload.orderedAssignmentIds)
        ? payload.orderedAssignmentIds
        : undefined,
      assignmentEdits: Array.isArray(payload.assignmentEdits)
        ? payload.assignmentEdits
        : undefined,
    });
    const raw = await apiClient.post(
      `/goals/${goalId}/milestones/${milestoneId}/submit`,
      body,
    );
    return {
      milestone: mapGoalMilestone(raw?.milestone || raw),
      goal: raw?.goal ? mapGoal(raw.goal) : null,
      weightedProgressPercent:
        raw?.weightedProgressPercent !== undefined
          ? Number(raw.weightedProgressPercent)
          : undefined,
    };
  },

  async reviewMilestone(goalId, milestoneId, { decision, feedback }) {
    const body = cleanPayload({
      decision,
      feedback: feedback?.trim(),
    });
    const raw = await apiClient.post(
      `/goals/${goalId}/milestones/${milestoneId}/review`,
      body,
    );
    return {
      milestone: mapGoalMilestone(raw?.milestone || raw),
      goal: raw?.goal ? mapGoal(raw.goal) : null,
      weightedProgressPercent:
        raw?.weightedProgressPercent !== undefined
          ? Number(raw.weightedProgressPercent)
          : undefined,
    };
  },

  async getMilestoneReviews(goalId, milestoneId, options = {}) {
    const list = await apiClient.get(
      `/goals/${goalId}/milestones/${milestoneId}/reviews`,
      options,
    );
    return Array.isArray(list)
      ? list.map(mapMilestoneReview).filter(Boolean)
      : [];
  },

  async attachMilestoneAssignments(goalId, milestoneId, payload = {}) {
    const body = cleanPayload({
      existingAssignmentIds: Array.isArray(payload.existingAssignmentIds)
        ? payload.existingAssignmentIds
        : undefined,
      templateIds: Array.isArray(payload.templateIds)
        ? payload.templateIds
        : undefined,
      newAssignments: Array.isArray(payload.newAssignments)
        ? payload.newAssignments
        : undefined,
    });
    const raw = await apiClient.post(
      `/goals/${goalId}/milestones/${milestoneId}/assignments`,
      body,
    );
    return mapGoalMilestone(raw);
  },

  async detachMilestoneAssignment(goalId, milestoneId, assignmentId) {
    return apiClient.delete(
      `/goals/${goalId}/milestones/${milestoneId}/assignments/${assignmentId}`,
    );
  },

  async archiveMilestone(goalId, milestoneId) {
    return apiClient.delete(`/goals/${goalId}/milestones/${milestoneId}`);
  },
};
