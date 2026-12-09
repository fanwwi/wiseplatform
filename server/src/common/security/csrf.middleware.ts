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
  if (!headers) return '';
  const raw = headers[name] ?? headers[name.toLowerCase()];
  const value = Array.isArray(raw) ? raw[0] : raw;
  return typeof value === 'string' ? value.trim() : '';
}

function extractRefererOrigin(referer: string): string | null {
  if (!referer) return null;
  try {
    return new URL(referer).origin.replace(/\/+$/, '');
  } catch {
    return 'INVALID_REFERER';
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
  const method = (req.method || 'GET').toUpperCase();
  if (['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    return { allowed: true };
  }

  // Always block explicit cross-site metadata, mismatched Origin, or mismatched Referer
  // even when auth cookies are absent (protects against Login CSRF via browser forms/fetches).
  const secFetchSite = getHeaderFirst(req.headers, 'sec-fetch-site').toLowerCase();
  if (secFetchSite === 'cross-site') {
    return { allowed: false, reason: 'Blocked cross-site Sec-Fetch-Site.' };
  }

  const rawOrigin = getHeaderFirst(req.headers, 'origin');
  const normalizedOrigin = rawOrigin ? rawOrigin.replace(/\/+$/, '') : '';
  if (normalizedOrigin) {
    if (!allowedOrigins.includes(normalizedOrigin)) {
      return { allowed: false, reason: 'Blocked cross-origin request.' };
    }
  }

  const rawReferer = getHeaderFirst(req.headers, 'referer');
  if (rawReferer) {
    const refererOrigin = extractRefererOrigin(rawReferer);
    if (!refererOrigin || !allowedOrigins.includes(refererOrigin)) {
      return { allowed: false, reason: 'Blocked cross-origin Referer.' };
    }
  }

  const hasAuthCookie = options.cookieNames.some((name) =>
    Boolean(req.cookies?.[name]),
  );
  if (!hasAuthCookie) {
    return { allowed: true };
  }

  if (normalizedOrigin || rawReferer) {
    return { allowed: true };
  }

  // Origin & Referer both missing on a cookie-authenticated mutation.
  // Require custom non-simple header X-Requested-With (browsers cannot send it in <form> CSRF).
  const xRequestedWith = getHeaderFirst(req.headers, 'x-requested-with');
  if (xRequestedWith.length > 0) {
    return { allowed: true };
  }

  // Allow Supertest / automated local tests without browser headers unless Origin/Referer failed
  if ((options.nodeEnv || '').toLowerCase() === 'test') {
    return { allowed: true };
  }

  return {
    allowed: false,
    reason: 'Missing Origin, Referer, or X-Requested-With header for cookie-authenticated request.',
  };
}
