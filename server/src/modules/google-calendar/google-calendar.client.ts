import { Logger } from '@nestjs/common';

export const GOOGLE_AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
export const GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
export const GOOGLE_REVOKE_ENDPOINT = 'https://oauth2.googleapis.com/revoke';
export const GOOGLE_USERINFO_ENDPOINT =
  'https://www.googleapis.com/oauth2/v2/userinfo';

export function buildCalendarEventsUrl(calendarId = 'primary'): string {
  return `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId || 'primary')}/events`;
}

export interface GoogleApiCallResult<T = any> {
  ok: boolean;
  status: number;
  data?: T;
  authRevoked: boolean;
  notFound: boolean;
  rateLimited: boolean;
  errorCode?: string;
  errorMessage?: string;
}

export interface RetryConfig {
  maxAttempts?: number;
  baseDelayMs?: number;
  sleepFn?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

const INSUFFICIENT_PERMISSION_REASONS = new Set([
  'insufficientPermissions',
  'authError',
]);

async function parseGoogleErrorDetails(res: Response): Promise<{
  reason?: string;
  message?: string;
}> {
  try {
    if (typeof res.json === 'function') {
      const body: any = await res.json().catch(() => null);
      if (body && typeof body === 'object') {
        const reason =
          body?.error?.errors?.[0]?.reason ||
          (typeof body?.error === 'string' ? body.error : undefined);
        const rawMessage =
          body?.error?.message ||
          body?.error_description ||
          (typeof body?.message === 'string' ? body.message : undefined);
        const message = rawMessage
          ? String(rawMessage).replace(/\s+/g, ' ').trim().slice(0, 200)
          : undefined;
        return {
          reason: reason ? String(reason).trim() : undefined,
          message,
        };
      }
    }
  } catch {
    // Ignore unparseable error bodies
  }
  return {};
}

/**
 * Production-grade Google Calendar API HTTP client with exponential backoff retry
 * on HTTP 429 / 5xx / transient network failures and zero retries on 401/403 revocations.
 * Never logs tokens or confidential event descriptions.
 */
export class GoogleCalendarClient {
  private readonly logger = new Logger(GoogleCalendarClient.name);

  async requestWithRetry<T = any>(
    url: string,
    init: RequestInit,
    fetchFn: typeof fetch = fetch,
    retry: RetryConfig = {},
  ): Promise<GoogleApiCallResult<T>> {
    const maxAttempts = Math.max(1, retry.maxAttempts ?? 3);
    const baseDelayMs = retry.baseDelayMs ?? 300;
    const sleepFn = retry.sleepFn ?? defaultSleep;

    let lastStatus = 0;
    let lastError = 'Network error communicating with Google Calendar API.';

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const res = await fetchFn(url, init);
        lastStatus = res.status;

        if (res.ok) {
          const data =
            res.status === 204
              ? undefined
              : ((await res.json().catch(() => undefined)) as T | undefined);
          return {
            ok: true,
            status: res.status,
            data,
            authRevoked: false,
            notFound: false,
            rateLimited: false,
          };
        }

        if (res.status === 401) {
          const details = await parseGoogleErrorDetails(res);
          this.logger.warn(
            `Google Calendar API returned 401 (${details.reason || 'AUTH_REVOKED'})`,
          );
          return {
            ok: false,
            status: 401,
            authRevoked: true,
            notFound: false,
            rateLimited: false,
            errorCode: 'AUTH_REVOKED',
            errorMessage:
              'Google Calendar authorization expired or was revoked. Please reconnect.',
          };
        }

        if (res.status === 404 || res.status === 410) {
          return {
            ok: false,
            status: res.status,
            authRevoked: false,
            notFound: true,
            rateLimited: false,
            errorCode: 'NOT_FOUND',
            errorMessage: `Google Calendar event not found (${res.status}).`,
          };
        }

        const isRetryable = res.status === 429 || (res.status >= 500 && res.status < 600);
        if (isRetryable && attempt < maxAttempts) {
          const retryAfterHeader =
            typeof res.headers?.get === 'function'
              ? res.headers.get('retry-after')
              : null;
          const retryAfterSec = retryAfterHeader ? Number(retryAfterHeader) : NaN;
          const delayMs =
            Number.isFinite(retryAfterSec) && retryAfterSec > 0
              ? Math.min(retryAfterSec * 1000, 5000)
              : baseDelayMs * Math.pow(2, attempt - 1);
          this.logger.warn(
            `Google Calendar API transient status=${res.status}; retrying attempt ${attempt + 1}/${maxAttempts}`,
          );
          await sleepFn(delayMs);
          continue;
        }

        const details = await parseGoogleErrorDetails(res);

        if (
          res.status === 403 &&
          details.reason &&
          INSUFFICIENT_PERMISSION_REASONS.has(details.reason)
        ) {
          this.logger.warn(
            `Google Calendar API returned 403 (${details.reason}): reauthorization required`,
          );
          return {
            ok: false,
            status: 403,
            authRevoked: true,
            notFound: false,
            rateLimited: false,
            errorCode: 'INSUFFICIENT_SCOPE',
            errorMessage:
              'Google Calendar permission is missing or insufficient. Please reconnect and allow Calendar access.',
          };
        }

        if (
          res.status === 403 &&
          (details.reason === 'accessNotConfigured' ||
            (details.message &&
              /calendar api has not been used|not enabled/i.test(details.message)))
        ) {
          this.logger.warn(
            'Google Calendar API returned 403 (CALENDAR_API_NOT_ENABLED)',
          );
          return {
            ok: false,
            status: 403,
            authRevoked: false,
            notFound: false,
            rateLimited: false,
            errorCode: 'CALENDAR_API_NOT_ENABLED',
            errorMessage:
              'Google Calendar API is not enabled in the configured Google Cloud project.',
          };
        }

        const errorCode =
          res.status === 429
            ? 'RATE_LIMITED'
            : details.reason
              ? `GOOGLE_${details.reason.replace(/[^a-zA-Z0-9]+/g, '_').toUpperCase()}`
              : `HTTP_${res.status}`;
        const errorMessage = details.message
          ? `Google Calendar API error (${res.status}): ${details.message}`
          : `Google Calendar API error (${res.status}).`;

        this.logger.warn(
          `Google Calendar API non-OK response status=${res.status} code=${errorCode}`,
        );

        return {
          ok: false,
          status: res.status,
          authRevoked: false,
          notFound: false,
          rateLimited: res.status === 429,
          errorCode,
          errorMessage,
        };
      } catch (err: any) {
        lastError = err?.message || 'Network error communicating with Google Calendar API.';
        if (attempt < maxAttempts) {
          await sleepFn(baseDelayMs * Math.pow(2, attempt - 1));
          continue;
        }
      }
    }

    return {
      ok: false,
      status: lastStatus,
      authRevoked: false,
      notFound: false,
      rateLimited: lastStatus === 429,
      errorCode: lastStatus ? `HTTP_${lastStatus}` : 'NETWORK_ERROR',
      errorMessage: lastError,
    };
  }

  async createEvent(
    accessToken: string,
    calendarId: string,
    body: Record<string, unknown>,
    fetchFn: typeof fetch = fetch,
    retry?: RetryConfig,
  ) {
    return this.requestWithRetry<{ id: string }>(
      buildCalendarEventsUrl(calendarId),
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      },
      fetchFn,
      retry,
    );
  }

  async patchEvent(
    accessToken: string,
    calendarId: string,
    googleEventId: string,
    body: Record<string, unknown>,
    fetchFn: typeof fetch = fetch,
    retry?: RetryConfig,
  ) {
    // Google Calendar PATCH merges start/end subfields; explicitly null out the
    // opposite representation so transitioning timed <-> all-day never triggers HTTP 400.
    const patchBody: Record<string, unknown> = { ...body };
    const startObj = patchBody.start as Record<string, unknown> | undefined;
    const endObj = patchBody.end as Record<string, unknown> | undefined;
    if (startObj && typeof startObj === 'object') {
      patchBody.start =
        'date' in startObj
          ? { date: startObj.date, dateTime: null, timeZone: null }
          : { ...startObj, date: null };
    }
    if (endObj && typeof endObj === 'object') {
      patchBody.end =
        'date' in endObj
          ? { date: endObj.date, dateTime: null, timeZone: null }
          : { ...endObj, date: null };
    }

    return this.requestWithRetry<{ id: string }>(
      `${buildCalendarEventsUrl(calendarId)}/${encodeURIComponent(googleEventId)}`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(patchBody),
      },
      fetchFn,
      retry,
    );
  }

  async deleteEvent(
    accessToken: string,
    calendarId: string,
    googleEventId: string,
    fetchFn: typeof fetch = fetch,
    retry?: RetryConfig,
  ) {
    return this.requestWithRetry<void>(
      `${buildCalendarEventsUrl(calendarId)}/${encodeURIComponent(googleEventId)}`,
      {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      },
      fetchFn,
      retry,
    );
  }
}
