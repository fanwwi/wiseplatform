import { apiClient } from "../apiClient.js";
import { cleanPayload, toIsoDate } from "../payloadUtils.js";
import {
  mapGoal,
  mapGoalHistoryEntry,
  mapGoalMilestone,
} from "../apiMappers.js";

export const goalsApi = {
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

  // --- Milestones (Admin & Primary Curator only) ---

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
      links: Array.isArray(payload.links) ? payload.links : undefined,
      documentIds: Array.isArray(payload.documentIds)
        ? payload.documentIds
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
      dueAt: toIsoDate(payload.dueAt || payload.dueDate),
      sortOrder:
        payload.sortOrder !== undefined ? Number(payload.sortOrder) : undefined,
      links: Array.isArray(payload.links) ? payload.links : undefined,
      documentIds: Array.isArray(payload.documentIds)
        ? payload.documentIds
        : undefined,
    });
    const raw = await apiClient.patch(
      `/goals/${goalId}/milestones/${milestoneId}`,
      body,
    );
    return mapGoalMilestone(raw);
  },

  async archiveMilestone(goalId, milestoneId) {
    return apiClient.delete(`/goals/${goalId}/milestones/${milestoneId}`);
  },
};
