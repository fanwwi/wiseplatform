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

  async updateAvailability({ curatorId, mentorId, slots }) {
    const body = cleanPayload({
      curatorId: curatorId || undefined,
      mentorId: mentorId || undefined,
      slots: Array.isArray(slots) ? slots : [],
    });
    return apiClient.put("/meetings/availability", body);
  },

  async create(payload) {
    const body = cleanPayload({
      curatorId: payload.curatorId || undefined,
      mentorId: payload.mentorId || undefined,
      hostRole: payload.hostRole || undefined,
      studentId: payload.studentId || undefined,
      title: payload.title?.trim(),
      topic: payload.topic?.trim(),
      notes: payload.notes?.trim(),
      meetingUrl: payload.meetingUrl?.trim(),
      scheduledStartAt: toIsoDate(payload.scheduledStartAt),
      durationMinutes:
        payload.durationMinutes !== undefined
          ? Number(payload.durationMinutes)
          : 30,
    });
    const raw = await apiClient.post("/meetings", body);
    return mapMeeting(raw);
  },

  async update(id, payload) {
    const body = cleanPayload({
      title: payload.title?.trim(),
      topic: payload.topic !== undefined ? payload.topic?.trim() || "" : undefined,
      notes: payload.notes !== undefined ? payload.notes?.trim() || "" : undefined,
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
