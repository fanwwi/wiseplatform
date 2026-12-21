import { apiClient } from "../apiClient.js";
import { cleanPayload, toIsoDate as formatIsoDate } from "../payloadUtils.js";
import {
  mapAcademicRecord,
  mapAcademicRecordHistoryEntry,
  mapFullAcademicProfile,
  mapSchool,
  mapStudentActivity,
  mapTestScore,
} from "../apiMappers.js";

const toIsoDate = (value) => formatIsoDate(value, false);

export const academicProfileApi = {
  async getFullProfile(studentId, options = {}) {
    const raw = await apiClient.get(`/students/${studentId}/academic`, options);
    return mapFullAcademicProfile(raw);
  },

  async updateProfile(studentId, payload) {
    const body = cleanPayload({
      gpa: payload.gpa?.trim(),
      gradingScale: payload.gradingScale?.trim(),
      satScore: payload.satScore?.trim(),
      actScore: payload.actScore?.trim(),
      ieltsScore: payload.ieltsScore?.trim(),
      toeflScore: payload.toeflScore?.trim(),
      intendedMajors: Array.isArray(payload.intendedMajors)
        ? payload.intendedMajors.map((m) => String(m).trim()).filter(Boolean)
        : undefined,
      academicSummary: payload.academicSummary?.trim(),
    });
    return apiClient.patch(`/students/${studentId}/academic`, body);
  },

  // --- Schools ---

  async addSchool(studentId, payload) {
    const body = cleanPayload({
      name: payload.name?.trim(),
      location: payload.location?.trim(),
      years: payload.years?.trim(),
      curriculum: payload.curriculum?.trim(),
      isCurrent:
        payload.isCurrent !== undefined ? Boolean(payload.isCurrent) : undefined,
      startDate: toIsoDate(payload.startDate),
      endDate: toIsoDate(payload.endDate),
      gpa: payload.gpa?.trim(),
      notes: payload.notes?.trim(),
    });
    const raw = await apiClient.post(`/students/${studentId}/academic/schools`, body);
    return mapSchool(raw);
  },

  async updateSchool(studentId, schoolId, payload) {
    const body = cleanPayload({
      name: payload.name?.trim(),
      location: payload.location?.trim(),
      years: payload.years?.trim(),
      curriculum: payload.curriculum?.trim(),
      isCurrent:
        payload.isCurrent !== undefined ? Boolean(payload.isCurrent) : undefined,
      startDate: toIsoDate(payload.startDate),
      endDate: toIsoDate(payload.endDate),
      gpa: payload.gpa?.trim(),
      notes: payload.notes?.trim(),
    });
    const raw = await apiClient.patch(
      `/students/${studentId}/academic/schools/${schoolId}`,
      body,
    );
    return mapSchool(raw);
  },

  async archiveSchool(studentId, schoolId) {
    return apiClient.delete(`/students/${studentId}/academic/schools/${schoolId}`);
  },

  // --- Academic Term Records & Versioned History ---

  async addRecord(studentId, payload, { allowVerification = false } = {}) {
    const body = cleanPayload({
      term: payload.term?.trim(),
      academicYear: payload.academicYear?.trim(),
      gpa: payload.gpa?.trim(),
      gradingScale: payload.gradingScale?.trim(),
      classRank: payload.classRank?.trim(),
      notes: payload.notes?.trim(),
      ...(allowVerification && payload.verificationStatus
        ? { verificationStatus: payload.verificationStatus }
        : {}),
    });
    const raw = await apiClient.post(`/students/${studentId}/academic/records`, body);
    return mapAcademicRecord(raw);
  },

  async updateRecord(
    studentId,
    recordId,
    payload,
    { allowVerification = false } = {},
  ) {
    const body = cleanPayload({
      term: payload.term?.trim(),
      academicYear: payload.academicYear?.trim(),
      gpa: payload.gpa?.trim(),
      gradingScale: payload.gradingScale?.trim(),
      classRank: payload.classRank?.trim(),
      notes: payload.notes?.trim(),
      changeReason: payload.changeReason?.trim(),
      ...(allowVerification && payload.verificationStatus
        ? { verificationStatus: payload.verificationStatus }
        : {}),
    });
    const raw = await apiClient.patch(
      `/students/${studentId}/academic/records/${recordId}`,
      body,
    );
    return mapAcademicRecord(raw);
  },

  async getRecordHistory(studentId, recordId) {
    const list = await apiClient.get(
      `/students/${studentId}/academic/records/${recordId}/history`,
    );
    return Array.isArray(list)
      ? list.map(mapAcademicRecordHistoryEntry).filter(Boolean)
      : [];
  },

  async archiveRecord(studentId, recordId) {
    return apiClient.delete(`/students/${studentId}/academic/records/${recordId}`);
  },

  // --- Flexible Examinations & Test Scores ---

  async addTestScore(studentId, payload, { allowVerification = false } = {}) {
    const body = cleanPayload({
      testType: payload.testType || "OTHER",
      name: payload.name?.trim(),
      examCategory: payload.examCategory?.trim() || undefined,
      score:
        payload.score !== undefined && payload.score !== null
          ? String(payload.score).trim()
          : "",
      maxScore: payload.maxScore ? String(payload.maxScore).trim() : undefined,
      scoreFormat: payload.scoreFormat?.trim() || undefined,
      sectionScores:
        payload.sectionScores && typeof payload.sectionScores === "object"
          ? payload.sectionScores
          : undefined,
      testDate: toIsoDate(payload.testDate),
      registrationDate: toIsoDate(payload.registrationDate),
      resultStatus: payload.resultStatus || undefined,
      reportUrl: payload.reportUrl?.trim(),
      documentId: payload.documentId || undefined,
      notes: payload.notes?.trim(),
      additionalDetails:
        payload.additionalDetails &&
        typeof payload.additionalDetails === "object" &&
        Object.keys(payload.additionalDetails).length > 0
          ? payload.additionalDetails
          : undefined,
      ...(allowVerification && payload.isVerified !== undefined
        ? { isVerified: Boolean(payload.isVerified) }
        : {}),
    });
    const raw = await apiClient.post(
      `/students/${studentId}/academic/test-scores`,
      body,
    );
    return mapTestScore(raw);
  },

  async updateTestScore(
    studentId,
    testScoreId,
    payload,
    { allowVerification = false } = {},
  ) {
    const body = cleanPayload({
      testType: payload.testType,
      name: payload.name?.trim(),
      examCategory:
        payload.examCategory === "" || payload.examCategory === null
          ? null
          : payload.examCategory?.trim(),
      score:
        payload.score !== undefined ? String(payload.score).trim() : undefined,
      maxScore:
        payload.maxScore === "" || payload.maxScore === null
          ? null
          : payload.maxScore
            ? String(payload.maxScore).trim()
            : undefined,
      scoreFormat:
        payload.scoreFormat === "" || payload.scoreFormat === null
          ? null
          : payload.scoreFormat?.trim(),
      sectionScores:
        payload.sectionScores && typeof payload.sectionScores === "object"
          ? payload.sectionScores
          : undefined,
      testDate:
        payload.testDate === "" || payload.testDate === null
          ? null
          : toIsoDate(payload.testDate),
      registrationDate:
        payload.registrationDate === "" || payload.registrationDate === null
          ? null
          : toIsoDate(payload.registrationDate),
      resultStatus: payload.resultStatus || undefined,
      reportUrl:
        payload.reportUrl === "" || payload.reportUrl === null
          ? null
          : payload.reportUrl?.trim(),
      documentId:
        payload.documentId === "" || payload.documentId === null
          ? null
          : payload.documentId || undefined,
      notes: payload.notes?.trim(),
      additionalDetails:
        payload.additionalDetails !== undefined
          ? payload.additionalDetails
          : undefined,
      ...(allowVerification && payload.isVerified !== undefined
        ? { isVerified: Boolean(payload.isVerified) }
        : {}),
    });
    const raw = await apiClient.patch(
      `/students/${studentId}/academic/test-scores/${testScoreId}`,
      body,
    );
    return mapTestScore(raw);
  },

  async archiveTestScore(studentId, testScoreId) {
    return apiClient.delete(
      `/students/${studentId}/academic/test-scores/${testScoreId}`,
    );
  },

  // --- Extracurricular Activities, Projects, Research & Honors ---

  async addActivity(studentId, payload) {
    const body = cleanPayload({
      category: payload.category,
      title: payload.title?.trim(),
      organization: payload.organization?.trim(),
      role: payload.role?.trim(),
      period: payload.period?.trim(),
      hoursPerWeek:
        payload.hoursPerWeek !== undefined && payload.hoursPerWeek !== ""
          ? Number(payload.hoursPerWeek)
          : undefined,
      weeksPerYear:
        payload.weeksPerYear !== undefined && payload.weeksPerYear !== ""
          ? Number(payload.weeksPerYear)
          : undefined,
      recognitionLevel: payload.recognitionLevel?.trim(),
      awardDate: toIsoDate(payload.awardDate),
      impact: payload.impact?.trim(),
      externalUrl: payload.externalUrl?.trim(),
    });
    const raw = await apiClient.post(
      `/students/${studentId}/academic/activities`,
      body,
    );
    return mapStudentActivity(raw);
  },

  async updateActivity(studentId, activityId, payload) {
    const body = cleanPayload({
      category: payload.category,
      title: payload.title?.trim(),
      organization: payload.organization?.trim(),
      role: payload.role?.trim(),
      period: payload.period?.trim(),
      hoursPerWeek:
        payload.hoursPerWeek !== undefined && payload.hoursPerWeek !== ""
          ? Number(payload.hoursPerWeek)
          : undefined,
      weeksPerYear:
        payload.weeksPerYear !== undefined && payload.weeksPerYear !== ""
          ? Number(payload.weeksPerYear)
          : undefined,
      recognitionLevel: payload.recognitionLevel?.trim(),
      awardDate: toIsoDate(payload.awardDate),
      impact: payload.impact?.trim(),
      externalUrl: payload.externalUrl?.trim(),
    });
    const raw = await apiClient.patch(
      `/students/${studentId}/academic/activities/${activityId}`,
      body,
    );
    return mapStudentActivity(raw);
  },

  async archiveActivity(studentId, activityId) {
    return apiClient.delete(
      `/students/${studentId}/academic/activities/${activityId}`,
    );
  },
};
