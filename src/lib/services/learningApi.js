import { apiClient } from '../apiClient.js';

export const learningApi = {
  getModules(params = {}) {
    return apiClient.get('/learning/modules', {
      query: params.includeArchived ? { includeArchived: true } : undefined,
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
  getMyProgress() {
    return apiClient.get('/learning/my-progress');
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
};
