import { apiClient } from '../apiClient.js';

export const learningApi = {
  getModules(params = {}) {
    const query = {};
    if (params.includeArchived) query.includeArchived = true;
    if (params.archivedOnly) query.archivedOnly = true;
    return apiClient.get('/learning/modules', {
      query: Object.keys(query).length > 0 ? query : undefined,
    });
  },
  getModule(moduleId) {
    return apiClient.get(`/learning/modules/${moduleId}`);
  },
  getModuleStages(moduleId) {
    return apiClient.get(`/learning/modules/${moduleId}/stages`);
  },
  getLesson(lessonId) {
    return apiClient.get(`/learning/lessons/${lessonId}`);
  },
  requestPlayback(lessonId, payload = {}) {
    return apiClient.post(`/learning/lessons/${lessonId}/playback`, payload);
  },
  getMyProgress() {
    return apiClient.get('/learning/my-progress');
  },
  getMyStaffAccess() {
    return apiClient.get('/learning/my-staff-access');
  },
  listSubtitles(lessonId, params = {}) {
    return apiClient.get(`/learning/lessons/${lessonId}/subtitles`, {
      query: params,
    });
  },
  getSubtitle(lessonId, subtitleId) {
    return apiClient.get(`/learning/lessons/${lessonId}/subtitles/${subtitleId}`);
  },
  createSubtitle(lessonId, payload) {
    return apiClient.post(`/learning/lessons/${lessonId}/subtitles`, payload);
  },
  uploadSubtitle(lessonId, { file, videoId, languageCode, languageLabel, isDefault, replaceExisting }) {
    const formData = new FormData();
    formData.append('file', file);
    if (videoId) formData.append('videoId', videoId);
    formData.append('languageCode', languageCode);
    if (languageLabel) formData.append('languageLabel', languageLabel);
    if (isDefault !== undefined) formData.append('isDefault', String(Boolean(isDefault)));
    if (replaceExisting !== undefined) formData.append('replaceExisting', String(Boolean(replaceExisting)));
    return apiClient.post(`/learning/lessons/${lessonId}/subtitles/upload`, formData);
  },
  updateSubtitle(lessonId, subtitleId, payload) {
    return apiClient.patch(`/learning/lessons/${lessonId}/subtitles/${subtitleId}`, payload);
  },
  replaceSubtitle(lessonId, subtitleId, { file, languageCode, languageLabel, isDefault, content }) {
    if (file) {
      const formData = new FormData();
      formData.append('file', file);
      if (languageCode) formData.append('languageCode', languageCode);
      if (languageLabel) formData.append('languageLabel', languageLabel);
      if (isDefault !== undefined) formData.append('isDefault', String(Boolean(isDefault)));
      return apiClient.put(`/learning/lessons/${lessonId}/subtitles/${subtitleId}/replace`, formData);
    }
    return apiClient.put(`/learning/lessons/${lessonId}/subtitles/${subtitleId}/replace`, {
      ...(languageCode ? { languageCode } : {}),
      ...(languageLabel ? { languageLabel } : {}),
      ...(isDefault !== undefined ? { isDefault } : {}),
      ...(content !== undefined ? { content } : {}),
    });
  },
  deleteSubtitle(lessonId, subtitleId) {
    return apiClient.delete(`/learning/lessons/${lessonId}/subtitles/${subtitleId}`);
  },
  getReports(params = {}) {
    return apiClient.get('/learning/reports', { query: params });
  },
  createModule(payload) {
    return apiClient.post('/learning/modules', payload);
  },
  updateModule(moduleId, payload) {
    return apiClient.patch(`/learning/modules/${moduleId}`, payload);
  },
  restoreModule(moduleId) {
    return apiClient.post(`/learning/modules/${moduleId}/restore`, {});
  },
  getModuleDeleteImpact(moduleId) {
    return apiClient.get(`/learning/modules/${moduleId}/delete-impact`);
  },
  deleteModule(moduleId) {
    return apiClient.delete(`/learning/modules/${moduleId}`);
  },
  reorderModules(orderedIds) {
    return apiClient.patch('/learning/modules/reorder', { orderedIds });
  },
  createStage(payload) {
    return apiClient.post('/learning/stages', payload);
  },
  updateStage(stageId, payload) {
    return apiClient.patch(`/learning/stages/${stageId}`, payload);
  },
  reorderStages(moduleId, orderedIds) {
    return apiClient.patch(`/learning/modules/${moduleId}/stages/reorder`, {
      orderedIds,
    });
  },
  createLesson(payload) {
    return apiClient.post('/learning/lessons', payload);
  },
  updateLesson(lessonId, payload) {
    return apiClient.patch(`/learning/lessons/${lessonId}`, payload);
  },
  reorderLessons(stageId, orderedIds) {
    return apiClient.patch(`/learning/stages/${stageId}/lessons/reorder`, {
      orderedIds,
    });
  },
  upsertQuiz(lessonId, payload) {
    return apiClient.put(`/learning/lessons/${lessonId}/quiz`, payload);
  },
  recordProgress(lessonId, payload) {
    return apiClient.post(`/learning/lessons/${lessonId}/progress`, payload);
  },
  submitQuizAttempt(quizId, answers) {
    return apiClient.post(`/learning/quizzes/${quizId}/attempt`, { answers });
  },
  resetStudentAttempts(studentId, quizId) {
    return apiClient.post(
      `/learning/students/${studentId}/quizzes/${quizId}/reset-attempts`,
      {},
    );
  },
  getStudentAccess(studentId) {
    return apiClient.get(`/learning/students/${studentId}/access`);
  },
  setStudentModuleAccess(studentId, moduleId, action) {
    return apiClient.put(
      `/learning/students/${studentId}/modules/${moduleId}/access`,
      { action },
    );
  },
  setStudentLessonAccess(studentId, lessonId, action) {
    return apiClient.put(
      `/learning/students/${studentId}/lessons/${lessonId}/access`,
      { action },
    );
  },
  getGroupAccess(groupId) {
    return apiClient.get(`/learning/groups/${groupId}/access`);
  },
  updateGroupAccess(groupId, payload) {
    return apiClient.put(`/learning/groups/${groupId}/access`, payload);
  },
  getStaffAccess() {
    return apiClient.get('/learning/staff-access');
  },
  updateModuleStaffAccess(moduleId, staffUserIds) {
    return apiClient.put(`/learning/modules/${moduleId}/staff-access`, {
      staffUserIds,
    });
  },
  updateStageStaffAccess(stageId, staffUserIds) {
    return apiClient.put(`/learning/stages/${stageId}/staff-access`, {
      staffUserIds,
    });
  },
  updateLessonStaffAccess(lessonId, staffUserIds) {
    return apiClient.put(`/learning/lessons/${lessonId}/staff-access`, {
      staffUserIds,
    });
  },
  setStaffMemberModules(userId, moduleIds) {
    return apiClient.put(`/learning/staff/${userId}/modules`, {
      moduleIds,
    });
  },
  bulkUpdateStaffModules({ staffUserIds, moduleIds, mode = 'SET' }) {
    return apiClient.put('/learning/staff-access/bulk', {
      staffUserIds,
      moduleIds,
      mode,
    });
  },
};
