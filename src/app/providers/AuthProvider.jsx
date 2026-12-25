"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import {
  ApiError,
  setAuthFailureHandler,
} from "../../lib/apiClient";
import { authApi } from "../../lib/services/authApi";
import { presenceApi } from "../../lib/services/presenceApi";
import { setLocaleSyncAuthenticated } from "../../i18n/LanguageContext";

const AuthContext = createContext(null);

const PUBLIC_PATHS = new Set([
  "/",
  "/login",
  "/terms",
  "/privacy",
  "/privacy-policy",
]);

function isPublicPath(pathname) {
  if (!pathname) return true;
  return PUBLIC_PATHS.has(pathname);
}

export function AuthProvider({ children }) {
  const router = useRouter();

  const [user, setUser] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const expiryHandledRef = useRef(false);
  const lastActivityRef = useRef(0);

  const handleSessionExpired = useCallback(() => {
    setUser(null);
    const currentPath =
      typeof window !== "undefined" ? window.location.pathname : "";
    if (!isPublicPath(currentPath) && !expiryHandledRef.current) {
      expiryHandledRef.current = true;
      router.replace("/login");
    }
  }, [router]);

  useEffect(() => {
    setAuthFailureHandler(handleSessionExpired);
    return () => setAuthFailureHandler(null);
  }, [handleSessionExpired]);

  useEffect(() => {
    setLocaleSyncAuthenticated(Boolean(user), user?.locale);
  }, [user]);

  // Track user activity, send throttled presence heartbeats, and extend session safely while active
  useEffect(() => {
    if (!user?.id) return;
    const isPendingCurator =
      user.role === "CURATOR" &&
      (user.curatorStatus === "PENDING" || user.curatorProfile?.status === "PENDING");
    const isPendingMentor =
      user.role === "MENTOR" &&
      (user.mentorStatus === "PENDING" || user.mentorProfile?.status === "PENDING");
    if (isPendingCurator || isPendingMentor) return;

    lastActivityRef.current = Date.now();
    const markActive = () => {
      lastActivityRef.current = Date.now();
    };

    const sendHeartbeat = () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") {
        return;
      }
      presenceApi.heartbeat().catch(() => {});
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        markActive();
        sendHeartbeat();
      }
    };

    sendHeartbeat();
    const heartbeatTimer = window.setInterval(sendHeartbeat, 60_000);
    // Proactive silent refresh every 20 minutes if user was active in the last 25 minutes
    const sessionKeepAliveTimer = window.setInterval(() => {
      if (Date.now() - lastActivityRef.current <= 25 * 60_000) {
        authApi.refreshSession().catch(() => {});
      }
    }, 20 * 60_000);

    window.addEventListener("pointerdown", markActive, { passive: true });
    window.addEventListener("keydown", markActive, { passive: true });
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      window.clearInterval(heartbeatTimer);
      window.clearInterval(sessionKeepAliveTimer);
      window.removeEventListener("pointerdown", markActive);
      window.removeEventListener("keydown", markActive);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [
    user?.id,
    user?.role,
    user?.curatorStatus,
    user?.curatorProfile?.status,
    user?.mentorStatus,
    user?.mentorProfile?.status,
  ]);

  const getCurrentUser = useCallback(async (options = {}) => {
    const profile = await authApi.getCurrentUser(options);
    expiryHandledRef.current = false;
    setUser(profile);
    return profile;
  }, []);

  const refreshSession = useCallback(async () => {
    const refreshed = await authApi.refreshSession();
    if (!refreshed.ok) {
      setUser(null);
      return null;
    }

    try {
      const profile = await authApi.getCurrentUser({ skipAuthRefresh: true });
      expiryHandledRef.current = false;
      setUser(profile);
      return profile;
    } catch {
      if (refreshed.user) {
        expiryHandledRef.current = false;
        setUser(refreshed.user);
        return refreshed.user;
      }
      setUser(null);
      return null;
    }
  }, []);

  // Application bootstrap: validate HttpOnly cookie session via GET /auth/me,
  // attempting at most one refresh if unauthorized. Never creates fake sessions.
  useEffect(() => {
    let active = true;

    try {
      // Remove any legacy mock localStorage session key; never trust client storage for auth.
      window.localStorage.removeItem("wise_auth_session");
    } catch {
      // Ignore storage access errors
    }

    async function initializeSession() {
      const currentPath =
        typeof window !== "undefined" ? window.location.pathname : "";
      const onPublic = isPublicPath(currentPath);

      try {
        const profile = await authApi.getCurrentUser({ skipAuthRefresh: true });
        if (active) {
          expiryHandledRef.current = false;
          setUser(profile);
        }
      } catch (err) {
        if (!onPublic && err instanceof ApiError && err.status === 401) {
          const refreshed = await authApi.refreshSession();
          if (refreshed.ok) {
            try {
              const profile = await authApi.getCurrentUser({
                skipAuthRefresh: true,
              });
              if (active) {
                expiryHandledRef.current = false;
                setUser(profile);
              }
            } catch {
              if (active) {
                if (refreshed.user) expiryHandledRef.current = false;
                setUser(refreshed.user || null);
              }
            }
          } else if (active) {
            setUser(null);
          }
        } else if (active) {
          setUser(null);
        }
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    }

    void initializeSession();

    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(async (email, password) => {
    try {
      const loginResponse = await authApi.login(email, password);
      const immediateUser = loginResponse?.user || null;
      if (immediateUser) {
        expiryHandledRef.current = false;
        setUser(immediateUser);
        // Hydrate extended profile fields asynchronously without blocking navigation
        authApi
          .getCurrentUser({ skipAuthRefresh: true })
          .then((fullProfile) => {
            if (fullProfile) {
              setUser((prev) => (prev ? fullProfile : prev));
            }
          })
          .catch(() => {});
        return { ok: true, user: immediateUser };
      }
      const fullProfile = await authApi.getCurrentUser({
        skipAuthRefresh: true,
      });
      expiryHandledRef.current = false;
      setUser(fullProfile);
      return { ok: true, user: fullProfile };
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : "Authentication failed. Please try again.";
      return { ok: false, error: message };
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await presenceApi.offline().catch(() => {});
      await authApi.logout();
    } catch {
      // Even if session is already expired on the server, clear local state cleanly
    } finally {
      setUser(null);
    }
  }, []);

  const value = useMemo(
    () => ({
      user,
      isAuthenticated: Boolean(user),
      isLoading,
      login,
      logout,
      refreshSession,
      getCurrentUser,
    }),
    [user, isLoading, login, logout, refreshSession, getCurrentUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return ctx;
}
