import { apiClient } from "../apiClient.js";
import { cleanPayload, toIsoDate } from "../payloadUtils.js";
import { mapAssignment, normalizePaginatedResponse } from "../apiMappers.js";

function mapAdminStaffTask(raw) {
  if (!raw) return null;
  return {
    id: raw.id,
    sourceType: raw.sourceType || "PERSONAL",
    sourceId: raw.sourceId || raw.taskId || raw.requestId || raw.id,
    taskId: raw.taskId || null,
    requestId: raw.requestId || null,
    title: raw.title || "",
    description: raw.description ?? null,
    notes: raw.notes ?? null,
    ownerUserId: raw.ownerUserId || null,
    ownerProfileId: raw.ownerProfileId || null,
    ownerName: raw.ownerName || "",
    ownerInitials: raw.ownerInitials || null,
    ownerEmail: raw.ownerEmail || null,
    ownerRole: raw.ownerRole || "CURATOR",
    relatedStudentId: raw.relatedStudentId || raw.studentId || null,
    studentId: raw.studentId || raw.relatedStudentId || null,
    studentName: raw.studentName || null,
    studentEmail: raw.studentEmail || null,
    relatedMeetingId: raw.relatedMeetingId || raw.meetingId || null,
    meetingId: raw.meetingId || raw.relatedMeetingId || null,
    meetingTitle: raw.meetingTitle || null,
    meetingStartAt: raw.meetingStartAt || null,
    deadline: raw.deadline || raw.deadlineAt || null,
    deadlineAt: raw.deadlineAt || raw.deadline || null,
    priority: raw.priority || "MEDIUM",
    status: raw.status || "PENDING",
    rawStatus: raw.rawStatus || raw.status || "PENDING",
    isCompleted: Boolean(raw.isCompleted),
    isOverdue: Boolean(raw.isOverdue),
    isUpcoming: Boolean(raw.isUpcoming),
    requestType: raw.requestType || null,
    requestCategoryName: raw.requestCategoryName || null,
    requestCategoryNameRu: raw.requestCategoryNameRu || null,
    requestCategoryColor: raw.requestCategoryColor || null,
    requestLinks: Array.isArray(raw.requestLinks) ? raw.requestLinks : [],
    requestFeedback: raw.requestFeedback || null,
    revisionCount: Number(raw.revisionCount ?? 0),
    requestHref: raw.requestHref || null,
    canEdit: Boolean(raw.canEdit),
    canDelete: Boolean(raw.canDelete),
    canReviewRequest: Boolean(raw.canReviewRequest),
    createdAt: raw.createdAt || null,
    updatedAt: raw.updatedAt || null,
    completedAt: raw.completedAt || null,
  };
}

const EMPTY_STAFF_SUMMARY = {
  total: 0,
  open: 0,
  overdue: 0,
  upcoming: 0,
  dueThisWeek: 0,
  bySource: { STUDENT_REQUEST: 0, MEETING_FOLLOW_UP: 0, PERSONAL: 0 },
  byStatus: { PENDING: 0, IN_PROGRESS: 0, COMPLETED: 0, OVERDUE: 0 },
};

/**
 * Centralized Admin Assignments API — strictly separates:
 * 1. Students (/admin/assignments/students) — student-facing homework/assignments
 * 2. Curator Tasks (/admin/assignments/curator-tasks) — curator operational tasks
 * 3. Mentor Tasks (/admin/assignments/mentor-tasks) — mentor operational tasks
 */
export const adminAssignmentsApi = {
  async getSummary(options = {}) {
    const res = await apiClient.get("/admin/assignments/summary", {
      signal: options.signal,
    });
    return {
      students: Number(res?.students ?? 0),
      curatorTasks: res?.curatorTasks || EMPTY_STAFF_SUMMARY,
      mentorTasks: res?.mentorTasks || EMPTY_STAFF_SUMMARY,
    };
  },

  async listStudents(params = {}, options = {}) {
    const response = await apiClient.get("/admin/assignments/students", {
      signal: options.signal,
      query: {
        page: params.page,
        limit: params.limit,
        includeArchived: params.includeArchived,
        search: params.search?.trim() || undefined,
        status: params.status || undefined,
        priority: params.priority || undefined,
        categoryId: params.categoryId || undefined,
        studentId: params.studentId || undefined,
        curatorId: params.curatorId || undefined,
        mentorId: params.mentorId || undefined,
        ownerRole: params.ownerRole || undefined,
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

  async listStaffTasks(role, params = {}, options = {}) {
    const endpoint =
      role === "MENTOR"
        ? "/admin/assignments/mentor-tasks"
        : "/admin/assignments/curator-tasks";
    const response = await apiClient.get(endpoint, {
      signal: options.signal,
      query: {
        page: params.page,
        limit: params.limit,
        ownerUserId: params.ownerUserId || undefined,
        curatorId: role === "CURATOR" ? params.curatorId || undefined : undefined,
        mentorId: role === "MENTOR" ? params.mentorId || undefined : undefined,
        status: params.status && params.status !== "ALL" ? params.status : undefined,
        priority: params.priority || undefined,
        source: params.source && params.source !== "ALL" ? params.source : undefined,
        deadlineFrom: params.deadlineFrom || undefined,
        deadlineTo: params.deadlineTo || undefined,
        overdueOnly:
          params.overdueOnly !== undefined
            ? Boolean(params.overdueOnly)
            : undefined,
        search: params.search?.trim() || undefined,
        sortBy: params.sortBy || undefined,
        sortOrder: params.sortOrder || undefined,
      },
    });
    const normalized = normalizePaginatedResponse(response, mapAdminStaffTask);
    return {
      ...normalized,
      summary: response?.summary || EMPTY_STAFF_SUMMARY,
    };
  },

  async listCuratorTasks(params = {}, options = {}) {
    return this.listStaffTasks("CURATOR", params, options);
  },

  async listMentorTasks(params = {}, options = {}) {
    return this.listStaffTasks("MENTOR", params, options);
  },

  async createStaffTask(payload) {
    const body = cleanPayload({
      ownerUserId: payload.ownerUserId,
      ownerRole: payload.ownerRole,
      title: payload.title?.trim(),
      description: payload.description?.trim() || undefined,
      notes: payload.notes?.trim() || undefined,
      dueAt: payload.dueAt ? toIsoDate(payload.dueAt) : undefined,
      priority: payload.priority || undefined,
      status: payload.status || undefined,
      studentId: payload.studentId || undefined,
      meetingId: payload.meetingId || undefined,
    });
    return apiClient.post("/admin/assignments/staff-tasks", body);
  },

  async updateStaffTask(taskId, payload) {
    const body = cleanPayload(
      {
        title: payload.title !== undefined ? payload.title.trim() : undefined,
        description:
          payload.description === null
            ? null
            : payload.description !== undefined
              ? payload.description.trim() || null
              : undefined,
        notes:
          payload.notes === null
            ? null
            : payload.notes !== undefined
              ? payload.notes.trim() || null
              : undefined,
        dueAt:
          payload.dueAt === null
            ? null
            : payload.dueAt !== undefined
              ? toIsoDate(payload.dueAt)
              : undefined,
        studentId:
          payload.studentId === null
            ? null
            : payload.studentId !== undefined
              ? payload.studentId || null
              : undefined,
        priority: payload.priority || undefined,
        status: payload.status || undefined,
        isCompleted:
          payload.isCompleted !== undefined
            ? Boolean(payload.isCompleted)
            : undefined,
      },
      { preserveNull: true },
    );
    return apiClient.patch(`/admin/assignments/staff-tasks/${taskId}`, body);
  },

  async deleteStaffTask(taskId) {
    return apiClient.delete(`/admin/assignments/staff-tasks/${taskId}`);
  },
};
