import { apiClient } from '../apiClient.js';

export const googleCalendarApi = {
  getStatus() {
    return apiClient.get('/integrations/google-calendar/status');
  },
  getConnectUrl() {
    return apiClient.get('/integrations/google-calendar/connect');
  },
  updateSettings(syncEnabled) {
    return apiClient.patch('/integrations/google-calendar/settings', {
      syncEnabled,
    });
  },
  syncNow() {
    return apiClient.post('/integrations/google-calendar/sync', {});
  },
  disconnect() {
    return apiClient.delete('/integrations/google-calendar/disconnect');
  },
};
