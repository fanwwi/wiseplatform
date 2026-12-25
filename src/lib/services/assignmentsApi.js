import { apiClient } from "../apiClient.js";
import { cleanPayload, toIsoDate } from "../payloadUtils.js";
import {
  mapAssignment,
  mapAssignmentCategory,
  mapAssignmentChecklistItem,
  mapAssignmentDistributionBatch,
  mapAssignmentHistory,
  mapAssignmentReview,
  mapAssignmentSubmission,
  mapAssignmentTemplate,
  mapReviewComment,
  normalizePaginatedResponse,
} from "../apiMappers.js";

/**
 * Phase 4.1 Assignments, Templates, Categories, Distributions, Submissions, Reviews & Comments API service.
 */
export const assignmentsApi = {
  // --- Global Role-Scoped Directory ---

  async list(params = {}, options = {}) {
    const response = await apiClient.get("/assignments", {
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
        priority: params.priority || undefined,
        categoryId: params.categoryId || undefined,
        studentId: params.studentId || undefined,
        curatorId: params.curatorId || undefined,
        curatorSearch: params.curatorSearch?.trim() || undefined,
        mentorId: params.mentorId || undefined,
        mentorSearch: params.mentorSearch?.trim() || undefined,
        ownerRole:
          params.ownerRole && params.ownerRole !== "ALL"
            ? params.ownerRole
            : undefined,
        creatorRole:
          params.creatorRole && params.creatorRole !== "ALL"
            ? params.creatorRole
            : undefined,
        scope: params.scope || undefined,
        goalId: params.goalId || undefined,
        milestoneId: params.milestoneId || undefined,
        overdueOnly:
          params.overdueOnly !== undefined
            ? Boolean(params.overdueOnly)
            : undefined,
        deadlineFrom: params.deadlineFrom || undefined,
        deadlineTo: params.deadlineTo || undefined,
        sortBy: params.sortBy || undefined,
        sortOrder: params.sortOrder || undefined,
      },
    });
    const normalized = normalizePaginatedResponse(response, mapAssignment);
    return {
      ...normalized,
      summary: response?.summary || {
        total: normalized.meta.total,
        assigned: 0,
        inProgress: 0,
        requiresCheck: 0,
        submitted: 0,
        underReview: 0,
        revisionRequired: 0,
        pendingReview: 0,
        approved: 0,
        notAccepted: 0,
        overdue: 0,
        dueThisWeek: 0,
        missedDeadlines: 0,
        byRole: null,
      },
    };
  },

  async listStudentWorkspace(params = {}, options = {}) {
    const response = await apiClient.get("/assignments/student-workspace", {
      signal: options.signal,
      query: {
        page: params.page,
        limit: params.limit,
        search: params.search?.trim() || undefined,
        status: params.status || undefined,
        priority: params.priority || undefined,
        categoryId: params.categoryId || undefined,
        studentId: params.studentId || undefined,
        goalId: params.goalId || undefined,
        milestoneId: params.milestoneId || undefined,
        overdueOnly:
          params.overdueOnly !== undefined
            ? Boolean(params.overdueOnly)
            : undefined,
        deadlineFrom: params.deadlineFrom || undefined,
        deadlineTo: params.deadlineTo || undefined,
        sortBy: params.sortBy || undefined,
        sortOrder: params.sortOrder || undefined,
      },
    });
    const normalized = normalizePaginatedResponse(response, mapAssignment);
    return {
      ...normalized,
      summary: response?.summary || {
        total: normalized.meta.total,
        assigned: 0,
        inProgress: 0,
        requiresCheck: 0,
        submitted: 0,
        underReview: 0,
        revisionRequired: 0,
        pendingReview: 0,
        approved: 0,
        notAccepted: 0,
        overdue: 0,
        dueThisWeek: 0,
        missedDeadlines: 0,
      },
    };
  },

  async listByStudent(studentId, params = {}, options = {}) {
    const isSignalOnly = params && ("signal" in params || "headers" in params);
    const effectiveOptions = isSignalOnly ? params : options;
    const effectiveParams = isSignalOnly ? {} : params || {};
    const list = await apiClient.get(`/assignments/students/${studentId}`, {
      ...effectiveOptions,
      query: {
        ownerRole:
          effectiveParams.ownerRole && effectiveParams.ownerRole !== "ALL"
            ? effectiveParams.ownerRole
            : undefined,
        status: effectiveParams.status || undefined,
        overdueOnly:
          effectiveParams.overdueOnly !== undefined
            ? Boolean(effectiveParams.overdueOnly)
            : undefined,
        search: effectiveParams.search?.trim() || undefined,
      },
    });
    return Array.isArray(list) ? list.map(mapAssignment).filter(Boolean) : [];
  },

  async getById(assignmentId, options = {}) {
    const raw = await apiClient.get(`/assignments/${assignmentId}`, options);
    return mapAssignment(raw);
  },

  async createForStudent(studentId, payload) {
    const body = cleanPayload({
      title: payload.title?.trim(),
      description: payload.description?.trim(),
      instructions: payload.instructions?.trim(),
      personalInstruction: payload.personalInstruction?.trim(),
      submissionRequirements: payload.submissionRequirements?.trim(),
      externalLinks: Array.isArray(payload.externalLinks)
        ? payload.externalLinks
        : undefined,
      checklist: Array.isArray(payload.checklist)
        ? payload.checklist
        : undefined,
      categoryId: payload.categoryId || undefined,
      templateId: payload.templateId || undefined,
      goalId: payload.goalId || undefined,
      milestoneId: payload.milestoneId || undefined,
      newMilestone:
        payload.newMilestone &&
        payload.newMilestone.goalId &&
        payload.newMilestone.title?.trim()
          ? cleanPayload({
              goalId: payload.newMilestone.goalId,
              title: payload.newMilestone.title.trim(),
              description: payload.newMilestone.description?.trim(),
              dueAt: toIsoDate(payload.newMilestone.dueAt),
            })
          : undefined,
      priority: payload.priority || undefined,
      deadlineAt: toIsoDate(payload.deadlineAt || payload.deadline),
      allowResubmission:
        payload.allowResubmission !== undefined
          ? Boolean(payload.allowResubmission)
          : undefined,
      ownerRole: payload.ownerRole || undefined,
    });
    const raw = await apiClient.post(`/assignments/students/${studentId}`, body);
    return mapAssignment(raw);
  },

  async previewDistribution(payload) {
    const body = cleanPayload({
      mode: payload.mode || undefined,
      templateId: payload.templateId || undefined,
      title: payload.title?.trim(),
      ownerRole: payload.ownerRole || undefined,
      defaultDeadlineAt: toIsoDate(
        payload.defaultDeadlineAt || payload.defaultDeadline,
      ),
      groupId: payload.groupId || undefined,
      ...(Array.isArray(payload.groupIds) && payload.groupIds.length > 0
        ? { groupIds: payload.groupIds }
        : {}),
      subgroupId: payload.subgroupId || undefined,
      ...(Array.isArray(payload.subgroupIds) && payload.subgroupIds.length > 0
        ? { subgroupIds: payload.subgroupIds }
        : {}),
      ...(Array.isArray(payload.studentIds) && payload.studentIds.length > 0
        ? { studentIds: payload.studentIds }
        : {}),
      ...(Array.isArray(payload.excludeStudentIds) &&
      payload.excludeStudentIds.length > 0
        ? { excludeStudentIds: payload.excludeStudentIds }
        : {}),
      ...(Array.isArray(payload.targets) && payload.targets.length > 0
        ? {
            targets: payload.targets
              .filter((t) => t && t.studentId)
              .map((t) =>
                cleanPayload({
                  studentId: t.studentId,
                  deadlineAt: toIsoDate(t.deadlineAt || t.deadline),
                  personalInstruction: t.personalInstruction?.trim(),
                  priority: t.priority || undefined,
                  goalId: t.goalId || undefined,
                }),
              ),
          }
        : {}),
    });

    return apiClient.post("/assignments/distribute/preview", body);
  },

  async distribute(payload) {
    const targets = Array.isArray(payload.targets)
      ? payload.targets
          .filter((t) => t && t.studentId)
          .map((t) =>
            cleanPayload({
              studentId: t.studentId,
              deadlineAt: toIsoDate(t.deadlineAt || t.deadline),
              personalInstruction: t.personalInstruction?.trim(),
              priority: t.priority || undefined,
              goalId: t.goalId || undefined,
              milestoneId: t.milestoneId || undefined,
              newMilestone:
                t.newMilestone &&
                t.newMilestone.goalId &&
                t.newMilestone.title?.trim()
                  ? cleanPayload({
                      goalId: t.newMilestone.goalId,
                      title: t.newMilestone.title.trim(),
                      description: t.newMilestone.description?.trim(),
                      dueAt: toIsoDate(t.newMilestone.dueAt),
                    })
                  : undefined,
            }),
          )
      : undefined;

    const body = cleanPayload({
      mode: payload.mode || undefined,
      templateId: payload.templateId || undefined,
      title: payload.title?.trim(),
      description: payload.description?.trim(),
      instructions: payload.instructions?.trim(),
      personalInstruction: payload.personalInstruction?.trim(),
      submissionRequirements: payload.submissionRequirements?.trim(),
      externalLinks: Array.isArray(payload.externalLinks)
        ? payload.externalLinks
        : undefined,
      checklist: Array.isArray(payload.checklist)
        ? payload.checklist
        : undefined,
      categoryId: payload.categoryId || undefined,
      goalId: payload.goalId || undefined,
      milestoneId: payload.milestoneId || undefined,
      newMilestone:
        payload.newMilestone &&
        payload.newMilestone.goalId &&
        payload.newMilestone.title?.trim()
          ? cleanPayload({
              goalId: payload.newMilestone.goalId,
              title: payload.newMilestone.title.trim(),
              description: payload.newMilestone.description?.trim(),
              dueAt: toIsoDate(payload.newMilestone.dueAt),
            })
          : undefined,
      priority: payload.priority || undefined,
      defaultDeadlineAt: toIsoDate(
        payload.defaultDeadlineAt || payload.defaultDeadline,
      ),
      allowResubmission:
        payload.allowResubmission !== undefined
          ? Boolean(payload.allowResubmission)
          : undefined,
      skipDuplicates:
        payload.skipDuplicates !== undefined
          ? Boolean(payload.skipDuplicates)
          : undefined,
      targetLabel: payload.targetLabel?.trim(),
      groupId: payload.groupId || undefined,
      ...(Array.isArray(payload.groupIds) && payload.groupIds.length > 0
        ? { groupIds: payload.groupIds }
        : {}),
      subgroupId: payload.subgroupId || undefined,
      ...(Array.isArray(payload.subgroupIds) && payload.subgroupIds.length > 0
        ? { subgroupIds: payload.subgroupIds }
        : {}),
      ...(Array.isArray(payload.studentIds) && payload.studentIds.length > 0
        ? { studentIds: payload.studentIds }
        : {}),
      ...(Array.isArray(payload.excludeStudentIds) &&
      payload.excludeStudentIds.length > 0
        ? { excludeStudentIds: payload.excludeStudentIds }
        : {}),
      ...(targets && targets.length > 0 ? { targets } : {}),
      ownerRole: payload.ownerRole || undefined,
    });

    const raw = await apiClient.post("/assignments/distribute", body);
    return {
      batch: mapAssignmentDistributionBatch(raw?.batch),
      assignedCount: Number(raw?.assignedCount ?? 0),
      skippedDuplicatesCount: Number(raw?.skippedDuplicatesCount ?? 0),
      assignments: Array.isArray(raw?.assignments)
        ? raw.assignments.map(mapAssignment).filter(Boolean)
        : [],
    };
  },

  async listDistributions(params = {}, options = {}) {
    const response = await apiClient.get("/assignments/distributions", {
      signal: options.signal,
      query: {
        page: params.page,
        limit: params.limit,
      },
    });
    return normalizePaginatedResponse(response, mapAssignmentDistributionBatch);
  },

  async update(assignmentId, payload) {
    const body = cleanPayload({
      title: payload.title?.trim(),
      externalLinks: Array.isArray(payload.externalLinks)
        ? payload.externalLinks
        : undefined,
      checklist: Array.isArray(payload.checklist)
        ? payload.checklist
        : undefined,
      categoryId: payload.categoryId || undefined,
      goalId: payload.goalId !== undefined ? payload.goalId : undefined,
      milestoneId: payload.milestoneId !== undefined ? payload.milestoneId : undefined,
      priority: payload.priority || undefined,
      status: payload.status || undefined,
      sortOrder:
        payload.sortOrder !== undefined ? Number(payload.sortOrder) : undefined,
      currentDeadlineAt: toIsoDate(
        payload.currentDeadlineAt || payload.deadline,
      ),
      rescheduleReason: payload.rescheduleReason?.trim(),
      allowResubmission:
        payload.allowResubmission !== undefined
          ? Boolean(payload.allowResubmission)
          : undefined,
      overrideReason: payload.overrideReason?.trim(),
    });
    if (payload.description !== undefined) {
      body.description = String(payload.description ?? "").trim();
    }
    if (payload.instructions !== undefined) {
      body.instructions = String(payload.instructions ?? "").trim();
    }
    if (payload.personalInstruction !== undefined) {
      body.personalInstruction = String(payload.personalInstruction ?? "").trim();
    }
    if (payload.submissionRequirements !== undefined) {
      body.submissionRequirements = String(
        payload.submissionRequirements ?? "",
      ).trim();
    }
    const raw = await apiClient.patch(`/assignments/${assignmentId}`, body);
    return mapAssignment(raw);
  },

  async reassignReviewer(assignmentId, { responsibleReviewerId, reason }) {
    const raw = await apiClient.patch(
      `/assignments/${assignmentId}/reassign-reviewer`,
      {
        responsibleReviewerId,
        reason: String(reason || "").trim(),
      },
    );
    return mapAssignment(raw);
  },

  async toggleChecklistItem(assignmentId, itemId, isCompleted) {
    const raw = await apiClient.patch(
      `/assignments/${assignmentId}/checklist/${itemId}`,
      { isCompleted: Boolean(isCompleted) },
    );
    return mapAssignmentChecklistItem(raw);
  },

  async start(assignmentId) {
    const raw = await apiClient.post(`/assignments/${assignmentId}/start`);
    return mapAssignment(raw);
  },

  async archive(assignmentId) {
    const raw = await apiClient.post(`/assignments/${assignmentId}/archive`);
    return mapAssignment(raw);
  },

  async restore(assignmentId) {
    const raw = await apiClient.post(`/assignments/${assignmentId}/restore`);
    return mapAssignment(raw);
  },

  async getHistory(assignmentId, options = {}) {
    const raw = await apiClient.get(`/assignments/${assignmentId}/history`, options);
    return mapAssignmentHistory(raw);
  },

  // --- Categories ---

  async listCategories({ includeArchived = false } = {}, options = {}) {
    const list = await apiClient.get("/assignments/categories", {
      signal: options.signal,
      query: includeArchived ? { includeArchived: true } : undefined,
    });
    return Array.isArray(list)
      ? list.map(mapAssignmentCategory).filter(Boolean)
      : [];
  },

  async createCategory({ name }) {
    const raw = await apiClient.post("/assignments/categories", {
      name: String(name || "").trim(),
    });
    return mapAssignmentCategory(raw);
  },

  async updateCategory(categoryId, { name }) {
    const raw = await apiClient.patch(`/assignments/categories/${categoryId}`, {
      name: String(name || "").trim(),
    });
    return mapAssignmentCategory(raw);
  },

  async archiveCategory(categoryId) {
    const raw = await apiClient.post(
      `/assignments/categories/${categoryId}/archive`,
    );
    return mapAssignmentCategory(raw);
  },

  // --- Templates ---

  async listTemplates(params = {}, options = {}) {
    const response = await apiClient.get("/assignments/templates", {
      signal: options.signal,
      query: {
        page: params.page,
        limit: params.limit,
        includeArchived:
          params.includeArchived !== undefined
            ? Boolean(params.includeArchived)
            : undefined,
        search: params.search?.trim() || undefined,
        categoryId: params.categoryId || undefined,
        subcategory: params.subcategory?.trim() || undefined,
        priority: params.priority || undefined,
        country: params.country || undefined,
        educationLevel: params.educationLevel || undefined,
        programStage: params.programStage || undefined,
        assignmentType: params.assignmentType || undefined,
        visibility: params.visibility || undefined,
        sortBy: params.sortBy || undefined,
        sortOrder: params.sortOrder || undefined,
      },
    });
    return normalizePaginatedResponse(response, mapAssignmentTemplate);
  },

  async getTemplateById(templateId) {
    const raw = await apiClient.get(`/assignments/templates/${templateId}`);
    return mapAssignmentTemplate(raw);
  },

  async createTemplate(payload) {
    const body = cleanPayload({
      title: payload.title?.trim(),
      titleRu: payload.titleRu?.trim(),
      description: payload.description?.trim(),
      descriptionRu: payload.descriptionRu?.trim(),
      instructions: payload.instructions?.trim(),
      categoryId: payload.categoryId || undefined,
      priority: payload.priority || undefined,
      programStage: payload.programStage || undefined,
      assignmentType: payload.assignmentType || undefined,
      subcategory: payload.subcategory?.trim(),
      submissionFormat: payload.submissionFormat?.trim(),
      visibility: payload.visibility || undefined,
      targetCountries: Array.isArray(payload.targetCountries)
        ? payload.targetCountries.filter(Boolean)
        : undefined,
      educationLevels: Array.isArray(payload.educationLevels)
        ? payload.educationLevels.filter(Boolean)
        : undefined,
      checklist: Array.isArray(payload.checklist)
        ? payload.checklist.filter(Boolean)
        : undefined,
      estimatedMinutes:
        payload.estimatedMinutes !== undefined && payload.estimatedMinutes !== ""
          ? Number(payload.estimatedMinutes)
          : undefined,
      defaultDays:
        payload.defaultDays !== undefined && payload.defaultDays !== ""
          ? Number(payload.defaultDays)
          : undefined,
    });
    const raw = await apiClient.post("/assignments/templates", body);
    return mapAssignmentTemplate(raw);
  },

  async updateTemplate(templateId, payload) {
    const body = cleanPayload({
      title: payload.title?.trim(),
      titleRu: payload.titleRu?.trim(),
      description: payload.description?.trim(),
      descriptionRu: payload.descriptionRu?.trim(),
      instructions: payload.instructions?.trim(),
      categoryId: payload.categoryId || undefined,
      priority: payload.priority || undefined,
      programStage: payload.programStage || undefined,
      assignmentType: payload.assignmentType || undefined,
      subcategory: payload.subcategory?.trim(),
      submissionFormat: payload.submissionFormat?.trim(),
      visibility: payload.visibility || undefined,
      targetCountries: Array.isArray(payload.targetCountries)
        ? payload.targetCountries.filter(Boolean)
        : undefined,
      educationLevels: Array.isArray(payload.educationLevels)
        ? payload.educationLevels.filter(Boolean)
        : undefined,
      checklist: Array.isArray(payload.checklist)
        ? payload.checklist.filter(Boolean)
        : undefined,
      estimatedMinutes:
        payload.estimatedMinutes !== undefined && payload.estimatedMinutes !== ""
          ? Number(payload.estimatedMinutes)
          : undefined,
      defaultDays:
        payload.defaultDays !== undefined && payload.defaultDays !== ""
          ? Number(payload.defaultDays)
          : undefined,
    });
    const raw = await apiClient.patch(`/assignments/templates/${templateId}`, body);
    return mapAssignmentTemplate(raw);
  },

  async duplicateTemplate(templateId) {
    const raw = await apiClient.post(
      `/assignments/templates/${templateId}/duplicate`,
    );
    return mapAssignmentTemplate(raw);
  },

  async archiveTemplate(templateId) {
    const raw = await apiClient.post(
      `/assignments/templates/${templateId}/archive`,
    );
    return mapAssignmentTemplate(raw);
  },

  async restoreTemplate(templateId) {
    const raw = await apiClient.post(
      `/assignments/templates/${templateId}/restore`,
    );
    return mapAssignmentTemplate(raw);
  },

  async deleteTemplate(templateId) {
    return apiClient.delete(`/assignments/templates/${templateId}`);
  },

  // --- Submissions ---

  async listSubmissions(assignmentId, options = {}) {
    const list = await apiClient.get(
      `/assignments/${assignmentId}/submissions`,
      options,
    );
    return Array.isArray(list)
      ? list.map(mapAssignmentSubmission).filter(Boolean)
      : [];
  },

  async listStudentSubmissions(studentId, options = {}) {
    const list = await apiClient.get(
      `/submissions/students/${studentId}`,
      options,
    );
    return Array.isArray(list)
      ? list.map(mapAssignmentSubmission).filter(Boolean)
      : [];
  },

  async submitWork(assignmentId, payload) {
    const attachments = Array.isArray(payload.attachments)
      ? payload.attachments
          .filter((a) => a && a.fileName)
          .map((a) =>
            cleanPayload({
              fileName: String(a.fileName).trim(),
              mimeType: String(a.mimeType || "application/octet-stream").trim(),
              fileSizeBytes: Math.max(0, Number(a.fileSizeBytes ?? 0)),
              storageKey: a.storageKey?.trim(),
            }),
          )
      : undefined;

    const body = cleanPayload({
      textContent: payload.textContent?.trim(),
      externalLink: payload.externalLink?.trim(),
      structuredResponse:
        payload.structuredResponse &&
        typeof payload.structuredResponse === "object" &&
        Object.keys(payload.structuredResponse).length > 0
          ? payload.structuredResponse
          : undefined,
      ...(Array.isArray(payload.documentIds) && payload.documentIds.length > 0
        ? { documentIds: payload.documentIds }
        : {}),
      ...(attachments && attachments.length > 0 ? { attachments } : {}),
    });

    const raw = await apiClient.post(
      `/assignments/${assignmentId}/submissions`,
      body,
    );
    return {
      submission: mapAssignmentSubmission(raw?.submission || raw),
      assignmentStatus: raw?.assignmentStatus || "SUBMITTED",
    };
  },

  // --- Reviews & Comments ---

  async listReviews(assignmentId, options = {}) {
    const list = await apiClient.get(
      `/assignments/${assignmentId}/reviews`,
      options,
    );
    return Array.isArray(list)
      ? list.map(mapAssignmentReview).filter(Boolean)
      : [];
  },

  async createReview(
    assignmentId,
    { decision, feedback, rejectionReason, overrideReason, submissionId },
  ) {
    const body = cleanPayload({
      decision,
      feedback: feedback?.trim(),
      rejectionReason: rejectionReason?.trim(),
      overrideReason: overrideReason?.trim(),
      submissionId: submissionId || undefined,
    });
    const raw = await apiClient.post(`/assignments/${assignmentId}/reviews`, body);
    return {
      review: mapAssignmentReview(raw?.review || raw),
      assignment: raw?.assignment ? mapAssignment(raw.assignment) : null,
    };
  },

  async listComments(assignmentId, options = {}) {
    const list = await apiClient.get(
      `/assignments/${assignmentId}/comments`,
      options,
    );
    return Array.isArray(list)
      ? list.map(mapReviewComment).filter(Boolean)
      : [];
  },

  async addComment(assignmentId, { body, reviewId }) {
    const payload = cleanPayload({
      body: String(body || "").trim(),
      reviewId: reviewId || undefined,
    });
    const raw = await apiClient.post(
      `/assignments/${assignmentId}/comments`,
      payload,
    );
    return mapReviewComment(raw);
  },

  async deleteComment(assignmentId, commentId) {
    return apiClient.delete(
      `/assignments/${assignmentId}/comments/${commentId}`,
    );
  },

  // --- Student Documents (for submission attachment linking) ---

  async listStudentDocuments(studentId, options = {}) {
    const list = await apiClient.get(`/documents/students/${studentId}`, options);
    return Array.isArray(list) ? list : [];
  },

  async getDocumentDownloadUrl(documentId) {
    return apiClient.get(`/documents/${documentId}/download-url`);
  },
};
