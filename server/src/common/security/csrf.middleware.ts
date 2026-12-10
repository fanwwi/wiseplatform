export interface CsrfCheckRequest {
  method?: string;
  headers?: Record<string, string | string[] | undefined>;
  cookies?: Record<string, string>;
}

export interface CsrfCheckResult {
  allowed: boolean;
  reason?: string;
}

function getHeaderFirst(
  headers: Record<string, string | string[] | undefined> | undefined,
  name: string,
): string {
  if (!headers) return "";

  const raw = headers[name] ?? headers[name.toLowerCase()];
  const value = Array.isArray(raw) ? raw[0] : raw;

  return typeof value === "string" ? value.trim() : "";
}

function extractRefererOrigin(referer: string): string | null {
  if (!referer) return null;

  try {
    return new URL(referer).origin.replace(/\/+$/, "");
  } catch {
    return null;
  }
}

export function evaluateCsrfRequest(
  req: CsrfCheckRequest,
  allowedOrigins: string[],
  options: {
    cookieNames: readonly string[];
    nodeEnv?: string;
  },
): CsrfCheckResult {
  const method = (req.method || "GET").toUpperCase();

  // Safe methods do not modify server state.
  if (["GET", "HEAD", "OPTIONS"].includes(method)) {
    return { allowed: true };
  }

  const secFetchSite = getHeaderFirst(
    req.headers,
    "sec-fetch-site",
  ).toLowerCase();

  const rawOrigin = getHeaderFirst(req.headers, "origin");
  const normalizedOrigin = rawOrigin ? rawOrigin.replace(/\/+$/, "") : "";

  // Cross-site requests must provide an Origin header.
  if (secFetchSite === "cross-site" && !normalizedOrigin) {
    return {
      allowed: false,
      reason: "Blocked cross-site request without Origin header.",
    };
  }

  // Validate the request Origin against the explicit allowlist.
  if (normalizedOrigin && !allowedOrigins.includes(normalizedOrigin)) {
    return {
      allowed: false,
      reason: "Blocked cross-origin request.",
    };
  }

  // Validate Referer independently when provided.
  const rawReferer = getHeaderFirst(req.headers, "referer");

  if (rawReferer) {
    const refererOrigin = extractRefererOrigin(rawReferer);

    if (!refererOrigin || !allowedOrigins.includes(refererOrigin)) {
      return {
        allowed: false,
        reason: "Blocked cross-origin Referer.",
      };
    }
  }

  // Check whether the request contains an authentication cookie.
  const hasAuthCookie = options.cookieNames.some((name) =>
    Boolean(req.cookies?.[name]),
  );

  // Requests without authentication cookies do not need the
  // additional cookie-authenticated mutation check.
  if (!hasAuthCookie) {
    return { allowed: true };
  }

  // An explicitly validated Origin or Referer is sufficient.
  if (normalizedOrigin || rawReferer) {
    return { allowed: true };
  }

  // If both Origin and Referer are missing, require a custom header.
  const xRequestedWith = getHeaderFirst(req.headers, "x-requested-with");

  if (xRequestedWith.length > 0) {
    return { allowed: true };
  }

  // Allow automated tests without browser request metadata.
  if ((options.nodeEnv || "").toLowerCase() === "test") {
    return { allowed: true };
  }

  return {
    allowed: false,
    reason:
      "Missing Origin, Referer, or X-Requested-With header for cookie-authenticated request.",
  };
}
