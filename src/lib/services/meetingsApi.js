import { apiClient } from "../apiClient.js";
import { cleanPayload, toIsoDate } from "../payloadUtils.js";
import {
  mapMeeting,
  mapMeetingStaffTask,
  normalizePaginatedResponse,
} from "../apiMappers.js";

export const meetingsApi = {
  async list(params = {}, options = {}) {
    const response = await apiClient.get("/meetings", {
      signal: options.signal,
      query: {
        page: params.page,
        limit: params.limit,
        curatorId: params.curatorId || undefined,
        mentorId: params.mentorId || undefined,
        hostRole:
          params.hostRole && params.hostRole !== "ALL"
            ? params.hostRole
            : undefined,
        studentId: params.studentId || undefined,
        status: params.status || undefined,
        from: toIsoDate(params.from),
        to: toIsoDate(params.to),
      },
    });
    return normalizePaginatedResponse(response, mapMeeting);
  },

  async getById(id, options = {}) {
    const raw = await apiClient.get(`/meetings/${id}`, options);
    return mapMeeting(raw);
  },

  async getAvailability(params = {}, options = {}) {
    return apiClient.get("/meetings/availability", {
      signal: options.signal,
      query: {
        curatorId: params.curatorId || undefined,
        mentorId: params.mentorId || undefined,
        hostRole: params.hostRole || undefined,
        date: params.date || undefined,
      },
    });
  },

  async getAvailableSlots(params = {}, options = {}) {
    return apiClient.get("/meetings/availability/slots", {
      signal: options.signal,
      query: {
        curatorId: params.curatorId || undefined,
        mentorId: params.mentorId || undefined,
        hostRole: params.hostRole || undefined,
        studentId: params.studentId || undefined,
        date: params.date || undefined,
        fromDate: params.fromDate || undefined,
        toDate: params.toDate || undefined,
        timezone: params.timezone || undefined,
        excludeMeetingId: params.excludeMeetingId || undefined,
      },
    });
  },

  async listManagedSlots(params = {}, options = {}) {
    return apiClient.get("/meetings/availability/manage", {
      signal: options.signal,
      query: {
        curatorId: params.curatorId || undefined,
        mentorId: params.mentorId || undefined,
        hostRole: params.hostRole || undefined,
        status: params.status || undefined,
        date: params.date || undefined,
        fromDate: params.fromDate || undefined,
        toDate: params.toDate || undefined,
        includePast: params.includePast ? "true" : undefined,
        timezone: params.timezone || undefined,
      },
    });
  },

  async createAvailabilitySlot(payload) {
    const body = cleanPayload({
      curatorId: payload.curatorId || undefined,
      mentorId: payload.mentorId || undefined,
      hostRole: payload.hostRole || undefined,
      date: payload.date || undefined,
      startTime: payload.startTime || undefined,
      endTime: payload.endTime || undefined,
      startAt: payload.startAt ? toIsoDate(payload.startAt) : undefined,
      endAt: payload.endAt ? toIsoDate(payload.endAt) : undefined,
      durationMinutes:
        payload.durationMinutes !== undefined &&
        payload.durationMinutes !== "" &&
        payload.durationMinutes !== null
          ? Number(payload.durationMinutes)
          : undefined,
      timezone: payload.timezone || undefined,
      description: payload.description?.trim() || undefined,
    });
    return apiClient.post("/meetings/availability/slots", body);
  },

  async updateAvailabilitySlot(slotId, payload) {
    const body = cleanPayload({
      date: payload.date || undefined,
      startTime: payload.startTime || undefined,
      endTime: payload.endTime || undefined,
      startAt: payload.startAt ? toIsoDate(payload.startAt) : undefined,
      endAt: payload.endAt ? toIsoDate(payload.endAt) : undefined,
      durationMinutes:
        payload.durationMinutes !== undefined &&
        payload.durationMinutes !== "" &&
        payload.durationMinutes !== null
          ? Number(payload.durationMinutes)
          : undefined,
      timezone: payload.timezone || undefined,
      description:
        payload.description !== undefined
          ? payload.description?.trim() || ""
          : undefined,
      status: payload.status || undefined,
    });
    return apiClient.patch(`/meetings/availability/slots/${slotId}`, body);
  },

  async deleteAvailabilitySlot(slotId) {
    return apiClient.delete(`/meetings/availability/slots/${slotId}`);
  },

  async getAdminAvailabilityOverview(params = {}, options = {}) {
    return apiClient.get("/meetings/availability/admin/overview", {
      signal: options.signal,
      query: {
        hostRole: params.hostRole || undefined,
        search: params.search?.trim() || undefined,
      },
    });
  },

  async getMonthlyAvailability(params = {}, options = {}) {
    return apiClient.get("/meetings/availability/monthly", {
      signal: options.signal,
      query: {
        year: params.year,
        month: params.month,
        curatorId: params.curatorId || undefined,
        mentorId: params.mentorId || undefined,
        hostRole: params.hostRole || undefined,
        timezone: params.timezone || undefined,
      },
    });
  },

  async previewMonthlyAvailability(payload) {
    const body = cleanPayload({
      curatorId: payload.curatorId || undefined,
      mentorId: payload.mentorId || undefined,
      hostRole: payload.hostRole || undefined,
      year: Number(payload.year),
      month: Number(payload.month),
      timezone: payload.timezone,
      slotDurationMinutes: payload.slotDurationMinutes
        ? Number(payload.slotDurationMinutes)
        : 60,
      generationMode: payload.generationMode || undefined,
      weeklySchedule: payload.weeklySchedule,
      unavailableDates: Array.isArray(payload.unavailableDates)
        ? payload.unavailableDates
        : [],
      description: payload.description?.trim() || undefined,
      replaceUnbookedFutureSlots: Boolean(payload.replaceUnbookedFutureSlots),
    });
    return apiClient.post("/meetings/availability/monthly/preview", body);
  },

  async generateMonthlyAvailability(payload) {
    const body = cleanPayload({
      curatorId: payload.curatorId || undefined,
      mentorId: payload.mentorId || undefined,
      hostRole: payload.hostRole || undefined,
      year: Number(payload.year),
      month: Number(payload.month),
      timezone: payload.timezone,
      slotDurationMinutes: payload.slotDurationMinutes
        ? Number(payload.slotDurationMinutes)
        : 60,
      generationMode: payload.generationMode || undefined,
      weeklySchedule: payload.weeklySchedule,
      unavailableDates: Array.isArray(payload.unavailableDates)
        ? payload.unavailableDates
        : [],
      description: payload.description?.trim() || undefined,
      replaceUnbookedFutureSlots: Boolean(payload.replaceUnbookedFutureSlots),
    });
    return apiClient.post("/meetings/availability/monthly/generate", body);
  },

  async toggleMonthlyUnavailableDate(payload) {
    const body = cleanPayload({
      curatorId: payload.curatorId || undefined,
      mentorId: payload.mentorId || undefined,
      hostRole: payload.hostRole || undefined,
      date: payload.date,
      unavailable: Boolean(payload.unavailable),
      timezone: payload.timezone || undefined,
    });
    return apiClient.post("/meetings/availability/monthly/unavailable-date", body);
  },

  async create(payload) {
    const body = cleanPayload({
      slotId: payload.slotId || undefined,
      curatorId: payload.curatorId || undefined,
      mentorId: payload.mentorId || undefined,
      hostRole: payload.hostRole || undefined,
      studentId: payload.studentId || undefined,
      title: payload.title?.trim(),
      topic: payload.topic?.trim(),
      notes: payload.notes?.trim(),
      meetingUrl: payload.meetingUrl?.trim(),
      scheduledStartAt: payload.scheduledStartAt
        ? toIsoDate(payload.scheduledStartAt)
        : undefined,
      durationMinutes:
        payload.durationMinutes !== undefined
          ? Number(payload.durationMinutes)
          : undefined,
    });
    const raw = await apiClient.post("/meetings", body);
    return mapMeeting(raw);
  },

  async update(id, payload) {
    const body = cleanPayload({
      slotId: payload.slotId || undefined,
      title: payload.title?.trim(),
      topic:
        payload.topic !== undefined ? payload.topic?.trim() || "" : undefined,
      notes:
        payload.notes !== undefined ? payload.notes?.trim() || "" : undefined,
      meetingUrl:
        payload.meetingUrl !== undefined
          ? payload.meetingUrl?.trim() || ""
          : undefined,
      scheduledStartAt: payload.scheduledStartAt
        ? toIsoDate(payload.scheduledStartAt)
        : undefined,
      durationMinutes:
        payload.durationMinutes !== undefined
          ? Number(payload.durationMinutes)
          : undefined,
      status: payload.status || undefined,
    });
    const raw = await apiClient.patch(`/meetings/${id}`, body);
    return mapMeeting(raw);
  },

  async cancel(id, reason) {
    const body = cleanPayload({
      reason: reason?.trim(),
    });
    const raw = await apiClient.post(`/meetings/${id}/cancel`, body);
    return mapMeeting(raw);
  },

  async saveNotes(meetingId, payload) {
    const res = await apiClient.patch(`/meetings/${meetingId}/notes`, payload);
    return {
      ...res,
      meeting: res?.meeting ? mapMeeting(res.meeting) : null,
    };
  },

  async publishWorkspace(meetingId) {
    const res = await apiClient.post(`/meetings/${meetingId}/publish-workspace`, {});
    return {
      ...res,
      meeting: res?.meeting ? mapMeeting(res.meeting) : null,
    };
  },

  async createFollowUpTask(meetingId, payload) {
    const body = cleanPayload({
      title: payload.title?.trim(),
      description: payload.description?.trim() || undefined,
      additionalInstructions: payload.additionalInstructions?.trim() || undefined,
      deadlineAt: payload.deadlineAt ? toIsoDate(payload.deadlineAt) : undefined,
      priority: payload.priority || "MEDIUM",
      isPublished: Boolean(payload.isPublished),
    });
    return apiClient.post(`/meetings/${meetingId}/follow-up-tasks`, body);
  },

  async updateFollowUpTask(meetingId, taskId, payload) {
    const body = {};
    if (payload.title !== undefined) body.title = payload.title?.trim();
    if (payload.description !== undefined) body.description = payload.description;
    if (payload.additionalInstructions !== undefined) {
      body.additionalInstructions = payload.additionalInstructions;
    }
    if (payload.deadlineAt !== undefined) {
      body.deadlineAt = payload.deadlineAt ? toIsoDate(payload.deadlineAt) : null;
    }
    if (payload.priority !== undefined) body.priority = payload.priority;
    if (payload.isPublished !== undefined) body.isPublished = Boolean(payload.isPublished);
    if (payload.isCompleted !== undefined) body.isCompleted = Boolean(payload.isCompleted);
    return apiClient.patch(`/meetings/${meetingId}/follow-up-tasks/${taskId}`, body);
  },

  async deleteFollowUpTask(meetingId, taskId) {
    return apiClient.delete(`/meetings/${meetingId}/follow-up-tasks/${taskId}`);
  },

  async createHomework(meetingId, payload) {
    const body = cleanPayload({
      title: payload.title?.trim(),
      description: payload.description?.trim() || undefined,
      instructions: payload.instructions?.trim() || undefined,
      deadlineAt: toIsoDate(payload.deadlineAt),
      priority: payload.priority || "MEDIUM",
    });
    return apiClient.post(`/meetings/${meetingId}/homework`, body);
  },

  async updateHomework(meetingId, assignmentId, payload) {
    const body = {};
    if (payload.title !== undefined && payload.title?.trim()) {
      body.title = payload.title.trim();
    }
    if (payload.description !== undefined) body.description = payload.description;
    if (payload.instructions !== undefined) body.instructions = payload.instructions;
    if (payload.deadlineAt) body.deadlineAt = toIsoDate(payload.deadlineAt);
    if (payload.priority) body.priority = payload.priority;
    return apiClient.patch(`/meetings/${meetingId}/homework/${assignmentId}`, body);
  },

  async getPersonalTasksWorkspace(params = {}, options = {}) {
    const res = await apiClient.get("/meetings/staff-tasks/workspace", {
      signal: options.signal,
      query: {
        source:
          params.source && params.source !== "ALL" ? params.source : undefined,
        status:
          params.status && params.status !== "ALL" ? params.status : undefined,
        search: params.search?.trim() || undefined,
        sortBy: params.sortBy || undefined,
        meetingId: params.meetingId || undefined,
      },
    });
    return {
      items: Array.isArray(res?.items) ? res.items : [],
      summary: res?.summary || {
        total: 0,
        open: 0,
        bySource: { STUDENT_REQUEST: 0, MEETING_FOLLOW_UP: 0, PERSONAL: 0 },
        byStatus: { PENDING: 0, IN_PROGRESS: 0, COMPLETED: 0, OVERDUE: 0 },
        upcoming: 0,
        dueThisWeek: 0,
      },
    };
  },

  async listStaffTasks(params = {}, options = {}) {
    const res = await apiClient.get("/meetings/staff-tasks", {
      signal: options.signal,
      query: {
        meetingId: params.meetingId || undefined,
        status: params.status && params.status !== "ALL" ? params.status : undefined,
      },
    });
    const rawItems = Array.isArray(res?.items) ? res.items : [];
    return rawItems.map(mapMeetingStaffTask).filter(Boolean);
  },

  async createStaffTask(payload) {
    const body = cleanPayload({
      meetingId: payload.meetingId || undefined,
      studentId: payload.studentId || undefined,
      title: payload.title?.trim(),
      description: payload.description?.trim() || undefined,
      notes: payload.notes?.trim() || undefined,
      dueAt: payload.dueAt ? toIsoDate(payload.dueAt) : undefined,
      priority: payload.priority || "MEDIUM",
      status: payload.status || undefined,
    });
    const res = await apiClient.post("/meetings/staff-tasks", body);
    return res?.task ? mapMeetingStaffTask(res.task) : null;
  },

  async updateStaffTask(taskId, payload) {
    const body = {};
    if (payload.title !== undefined) body.title = payload.title?.trim();
    if (payload.description !== undefined) body.description = payload.description;
    if (payload.notes !== undefined) body.notes = payload.notes;
    if (payload.dueAt !== undefined) {
      body.dueAt = payload.dueAt ? toIsoDate(payload.dueAt) : null;
    }
    if (payload.studentId !== undefined) {
      body.studentId = payload.studentId || null;
    }
    if (payload.priority !== undefined) body.priority = payload.priority;
    if (payload.status !== undefined) body.status = payload.status;
    if (payload.isCompleted !== undefined) {
      body.isCompleted = Boolean(payload.isCompleted);
    }
    const res = await apiClient.patch(`/meetings/staff-tasks/${taskId}`, body);
    return res?.task ? mapMeetingStaffTask(res.task) : null;
  },

  async deleteStaffTask(taskId) {
    return apiClient.delete(`/meetings/staff-tasks/${taskId}`);
  },
};
