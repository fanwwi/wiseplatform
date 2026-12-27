import {
  formatApiErrorMessage,
  getDefaultMessageForStatus,
} from "./errorMessages.js";

function resolveApiBaseUrl() {
  const fallback =
    process.env.NODE_ENV === "production"
      ? "/api/v1"
      : "http://localhost:4000/api/v1";
  const raw = (process.env.NEXT_PUBLIC_API_URL || fallback)
    .trim()
    .replace(/\/+$/, "");
  if (!raw) return fallback;
  // Auto-append /api/v1 if a bare backend origin URL was configured without prefix
  if (/^https?:\/\/[^/]+$/i.test(raw)) {
    return `${raw}/api/v1`;
  }
  return raw;
}

export const API_BASE_URL = resolveApiBaseUrl();

const AUTH_NO_REFRESH_PATHS = new Set([
  "/auth/login",
  "/auth/refresh",
  "/auth/logout",
]);

let activeRefreshPromise = null;
let authFailureHandler = null;

export class ApiError extends Error {
  constructor(
    message,
    { status = 0, code = "API_ERROR", details = null, path = "", rawMessage = "" } = {},
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
    this.path = path;
    this.rawMessage = rawMessage || message;
  }
}

export function setAuthFailureHandler(handler) {
  authFailureHandler = typeof handler === "function" ? handler : null;
}

function buildUrl(path, query) {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const raw = `${API_BASE_URL}${normalizedPath}`;
  const url = /^https?:\/\//i.test(raw)
    ? new URL(raw)
    : new URL(
        raw,
        typeof window !== "undefined" ? window.location.origin : "http://localhost:3000",
      );

  if (query && typeof query === "object") {
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null && value !== "") {
        url.searchParams.set(key, String(value));
      }
    }
  }

  return url.toString();
}

function extractRawErrorMessage(payload, fallback) {
  if (!payload) return fallback;
  if (typeof payload === "string") return payload;
  if (Array.isArray(payload.message)) {
    return payload.message.filter(Boolean).join(". ") || fallback;
  }
  if (typeof payload.message === "string" && payload.message.trim()) {
    return payload.message;
  }
  if (typeof payload.error === "string" && payload.error.trim()) {
    return payload.error;
  }
  return fallback;
}

async function parseResponseBody(response) {
  if (response.status === 204) return null;
  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    try {
      return await response.json();
    } catch {
      return null;
    }
  }
  try {
    const text = await response.text();
    return text || null;
  } catch {
    return null;
  }
}

/**
 * Single-flight refresh token exchange.
 * Concurrent 401 responses share one in-flight POST /auth/refresh request
 * to prevent refresh-token rotation race conditions and false family revocation.
 */
export async function refreshAuthSessionSingleFlight() {
  if (activeRefreshPromise) {
    return activeRefreshPromise;
  }

  activeRefreshPromise = (async () => {
    try {
      const response = await fetch(buildUrl("/auth/refresh"), {
        method: "POST",
        credentials: "include",
        headers: {
          Accept: "application/json",
          "X-Requested-With": "WISE-Web",
        },
      });

      if (!response.ok) {
        return { ok: false, status: response.status, user: null };
      }

      const payload = await parseResponseBody(response);
      return { ok: true, status: response.status, user: payload?.user || null };
    } catch {
      return { ok: false, status: 0, user: null };
    } finally {
      activeRefreshPromise = null;
    }
  })();

  return activeRefreshPromise;
}

export async function apiRequest(
  path,
  {
    method = "GET",
    body,
    query,
    headers = {},
    signal,
    skipAuthRefresh = false,
    _retried = false,
  } = {},
) {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const isFormData =
    typeof FormData !== "undefined" && body instanceof FormData;

  const requestHeaders = {
    Accept: "application/json",
    ...(method.toUpperCase() !== "GET" && method.toUpperCase() !== "HEAD"
      ? { "X-Requested-With": "WISE-Web" }
      : {}),
    ...headers,
  };

  let serializedBody;
  if (body !== undefined && body !== null) {
    if (isFormData) {
      serializedBody = body;
    } else if (typeof body === "string") {
      if (!requestHeaders["Content-Type"]) {
        requestHeaders["Content-Type"] = "application/json";
      }
      serializedBody = body;
    } else {
      requestHeaders["Content-Type"] = "application/json";
      serializedBody = JSON.stringify(body);
    }
  }

  let response;
  try {
    response = await fetch(buildUrl(normalizedPath, query), {
      method,
      credentials: "include",
      cache: "no-store",
      headers: requestHeaders,
      body: serializedBody,
      signal,
    });
  } catch (err) {
    if (err?.name === "AbortError" || signal?.aborted) {
      throw err;
    }
    throw new ApiError(
      getDefaultMessageForStatus(0, "NETWORK_ERROR"),
      {
        status: 0,
        code: "NETWORK_ERROR",
        path: normalizedPath,
        rawMessage:
          err instanceof Error && err.message ? err.message : "NETWORK_ERROR",
      },
    );
  }

  const payload = await parseResponseBody(response);

  if (response.ok) {
    return payload;
  }

  const canAttemptRefresh =
    response.status === 401 &&
    !skipAuthRefresh &&
    !_retried &&
    !AUTH_NO_REFRESH_PATHS.has(normalizedPath);

  if (canAttemptRefresh) {
    const refreshResult = await refreshAuthSessionSingleFlight();
    if (refreshResult.ok) {
      return apiRequest(normalizedPath, {
        method,
        body,
        query,
        headers,
        signal,
        skipAuthRefresh: true,
        _retried: true,
      });
    }

    if (authFailureHandler) {
      authFailureHandler();
    }
  } else if (
    response.status === 401 &&
    _retried &&
    !AUTH_NO_REFRESH_PATHS.has(normalizedPath) &&
    authFailureHandler
  ) {
    authFailureHandler();
  }

  const errorCode =
    payload && typeof payload === "object" && payload.error
      ? payload.error
      : `HTTP_${response.status}`;
  const rawMessage = extractRawErrorMessage(
    payload,
    `HTTP_${response.status}`,
  );
  const friendlyMessage = formatApiErrorMessage(payload, {
    status: response.status,
    code: errorCode,
  });

  throw new ApiError(friendlyMessage, {
    status: response.status,
    code: errorCode,
    details: payload,
    path: normalizedPath,
    rawMessage,
  });
}

export const apiClient = {
  get: (path, options = {}) => apiRequest(path, { ...options, method: "GET" }),
  post: (path, body, options = {}) =>
    apiRequest(path, { ...options, method: "POST", body }),
  put: (path, body, options = {}) =>
    apiRequest(path, { ...options, method: "PUT", body }),
  patch: (path, body, options = {}) =>
    apiRequest(path, { ...options, method: "PATCH", body }),
  delete: (path, options = {}) =>
    apiRequest(path, { ...options, method: "DELETE" }),
};
