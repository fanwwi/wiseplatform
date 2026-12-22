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
        durationMinutes:
          params.durationMinutes !== undefined
            ? Number(params.durationMinutes)
            : undefined,
        timezone: params.timezone || undefined,
        excludeMeetingId: params.excludeMeetingId || undefined,
      },
    });
  },

  async updateAvailability({
    curatorId,
    mentorId,
    hostRole,
    timezone,
    defaultSlotDurationMinutes,
    bufferBeforeMinutes,
    bufferAfterMinutes,
    minAdvanceBookingMinutes,
    maxBookingHorizonDays,
    acknowledgeConflicts,
    slots,
  }) {
    const body = cleanPayload({
      curatorId: curatorId || undefined,
      mentorId: mentorId || undefined,
      hostRole: hostRole || undefined,
      timezone: timezone || undefined,
      defaultSlotDurationMinutes:
        defaultSlotDurationMinutes !== undefined
          ? Number(defaultSlotDurationMinutes)
          : undefined,
      bufferBeforeMinutes:
        bufferBeforeMinutes !== undefined
          ? Number(bufferBeforeMinutes)
          : undefined,
      bufferAfterMinutes:
        bufferAfterMinutes !== undefined
          ? Number(bufferAfterMinutes)
          : undefined,
      minAdvanceBookingMinutes:
        minAdvanceBookingMinutes !== undefined
          ? Number(minAdvanceBookingMinutes)
          : undefined,
      maxBookingHorizonDays:
        maxBookingHorizonDays !== undefined
          ? Number(maxBookingHorizonDays)
          : undefined,
      acknowledgeConflicts: acknowledgeConflicts ? true : undefined,
      slots: Array.isArray(slots) ? slots : [],
    });
    return apiClient.put("/meetings/availability", body);
  },

  async previewAvailabilityConflicts(payload) {
    const body = cleanPayload({
      curatorId: payload.curatorId || undefined,
      mentorId: payload.mentorId || undefined,
      hostRole: payload.hostRole || undefined,
      timezone: payload.timezone || undefined,
      slots: Array.isArray(payload.slots) ? payload.slots : undefined,
      addException: payload.addException || undefined,
      removeExceptionId: payload.removeExceptionId || undefined,
    });
    return apiClient.post("/meetings/availability/preview-conflicts", body);
  },

  async createAvailabilityException(payload) {
    const body = cleanPayload({
      curatorId: payload.curatorId || undefined,
      mentorId: payload.mentorId || undefined,
      hostRole: payload.hostRole || undefined,
      type: payload.type,
      date: payload.date,
      endDate: payload.endDate || undefined,
      startMinute:
        payload.startMinute !== undefined && payload.startMinute !== null
          ? Number(payload.startMinute)
          : undefined,
      endMinute:
        payload.endMinute !== undefined && payload.endMinute !== null
          ? Number(payload.endMinute)
          : undefined,
      slotDurationMinutes:
        payload.slotDurationMinutes !== undefined &&
        payload.slotDurationMinutes !== null
          ? Number(payload.slotDurationMinutes)
          : undefined,
      reason: payload.reason?.trim() || undefined,
      isHoliday: payload.isHoliday ? true : undefined,
      acknowledgeConflicts: payload.acknowledgeConflicts ? true : undefined,
    });
    return apiClient.post("/meetings/availability/exceptions", body);
  },

  async deleteAvailabilityException(exceptionId, { acknowledgeConflicts } = {}) {
    return apiClient.delete(`/meetings/availability/exceptions/${exceptionId}`, {
      query: {
        acknowledgeConflicts: acknowledgeConflicts ? "true" : undefined,
      },
    });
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
