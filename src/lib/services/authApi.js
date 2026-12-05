import {
  apiClient,
  refreshAuthSessionSingleFlight,
} from "../apiClient.js";

export const authApi = {
  /**
   * Authenticates email + password via backend and sets HttpOnly JWT cookies.
   * Returns { user }.
   */
  login(email, password) {
    return apiClient.post(
      "/auth/login",
      { email, password },
      { skipAuthRefresh: true },
    );
  },

  /**
   * Retrieves the authenticated user profile from GET /auth/me using HttpOnly cookies.
   */
  getCurrentUser(options = {}) {
    return apiClient.get("/auth/me", options);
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
};
