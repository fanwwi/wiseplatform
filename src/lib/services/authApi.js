import {
  apiClient,
  refreshAuthSessionSingleFlight,
} from "../apiClient.js";

function normalizeAuthUser(raw) {
  if (!raw) return null;
  return {
    ...raw,
    curatorProfileId: raw.curatorProfileId ?? raw.curatorProfile?.id ?? null,
    curatorStatus: raw.curatorStatus ?? raw.curatorProfile?.status ?? null,
    mentorProfileId: raw.mentorProfileId ?? raw.mentorProfile?.id ?? null,
    mentorStatus: raw.mentorStatus ?? raw.mentorProfile?.status ?? null,
    studentProfileId: raw.studentProfileId ?? raw.studentProfile?.id ?? null,
  };
}

export const authApi = {
  /**
   * Authenticates email + password via backend and sets HttpOnly JWT cookies.
   * Returns { user }.
   */
  async login(email, password) {
    const res = await apiClient.post(
      "/auth/login",
      { email, password },
      { skipAuthRefresh: true },
    );
    return res ? { ...res, user: normalizeAuthUser(res.user) } : res;
  },

  /**
   * Retrieves the authenticated user profile from GET /auth/me using HttpOnly cookies.
   */
  async getCurrentUser(options = {}) {
    const raw = await apiClient.get("/auth/me", options);
    return normalizeAuthUser(raw);
  },

  /**
   * Rotates the HttpOnly refresh token using single-flight locking.
   * Returns { ok: boolean, user: object | null }.
   */
  refreshSession() {
    return refreshAuthSessionSingleFlight();
  },

  /**
   * Revokes the active refresh token family and clears HttpOnly cookies on the backend.
   */
  logout() {
    return apiClient.post("/auth/logout", undefined, { skipAuthRefresh: true });
  },

  /**
   * Persists language (EN/RU) & timezone preferences on the authenticated user record (TZ §3.3).
   */
  async updateMyPreferences({ locale, timezone }) {
    const raw = await apiClient.patch("/auth/me/preferences", {
      ...(locale ? { locale: String(locale).toUpperCase() } : {}),
      ...(timezone ? { timezone } : {}),
    });
    return normalizeAuthUser(raw);
  },
};
