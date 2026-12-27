import { API_BASE_URL, apiClient, refreshAuthSessionSingleFlight } from '../apiClient.js';
import { formatApiErrorMessage } from '../errorMessages.js';

export const statisticsApi = {
  get(params = {}) {
    return apiClient.get('/statistics', { query: params });
  },

  async downloadPdf(params = {}) {
    const query = new URLSearchParams();
    if (params.from) query.set('from', params.from);
    if (params.to) query.set('to', params.to);
    if (params.admissionCycleId) {
      query.set('admissionCycleId', params.admissionCycleId);
    }
    if (params.studentId) {
      query.set('studentId', params.studentId);
    }
    if (params.curatorId) {
      query.set('curatorId', params.curatorId);
    }
    if (params.mentorId) {
      query.set('mentorId', params.mentorId);
    }
    const qs = query.toString();
    const url = `${API_BASE_URL}/statistics/export/pdf${qs ? `?${qs}` : ''}`;

    let res = await fetch(url, {
      method: 'GET',
      credentials: 'include',
    });
    if (res.status === 401) {
      const refreshed = await refreshAuthSessionSingleFlight();
      if (refreshed.ok) {
        res = await fetch(url, {
          method: 'GET',
          credentials: 'include',
        });
      }
    }
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(
        formatApiErrorMessage(errText, {
          status: res.status,
        }),
      );
    }

    const blob = await res.blob();
    const disposition = res.headers.get('content-disposition') || '';
    const match = disposition.match(/filename="([^"]+)"/);
    const filename = match?.[1] || `wise-statistics-${new Date().toISOString().slice(0, 10)}.pdf`;

    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objectUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    }
    return { filename, size: blob.size };
  },
};
