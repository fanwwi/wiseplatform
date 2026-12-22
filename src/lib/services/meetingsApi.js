import { apiClient } from "../apiClient.js";
import { cleanPayload, toIsoDate } from "../payloadUtils.js";
import { mapMeeting, normalizePaginatedResponse } from "../apiMappers.js";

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
};
