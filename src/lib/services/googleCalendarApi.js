import { apiClient } from '../apiClient.js';

export const googleCalendarApi = {
  getStatus() {
    return apiClient.get('/integrations/google-calendar/status');
  },
  getEligibleStudents() {
    return apiClient.get('/integrations/google-calendar/eligible-students');
  },
  getConnectUrl(returnPath) {
    const query = returnPath
      ? `?returnPath=${encodeURIComponent(returnPath)}`
      : '';
    return apiClient.get(`/integrations/google-calendar/connect${query}`);
  },
  updateSettings(payload) {
    const body =
      typeof payload === 'boolean'
        ? { syncEnabled: payload }
        : payload && typeof payload === 'object'
          ? payload
          : {};
    return apiClient.patch('/integrations/google-calendar/settings', body);
  },
  syncNow() {
    return apiClient.post('/integrations/google-calendar/sync', {});
  },
  disconnect({ removeSyncedEvents = false } = {}) {
    const query = removeSyncedEvents ? '?removeSyncedEvents=true' : '';
    return apiClient.delete(`/integrations/google-calendar/disconnect${query}`);
  },
};
