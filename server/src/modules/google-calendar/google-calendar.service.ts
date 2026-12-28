import {
  BadRequestException,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CalendarSyncStatus, UserRole } from '@prisma/client';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { PrismaService } from '../../prisma/prisma.service';
import { BackgroundEventService } from '../../redis/background-event.service';
import { RedisService } from '../../redis/redis.service';
import { collectAllCalendarCandidates } from './adapters/calendar-source.adapters';
import {
  resolveAllAuthorizedStudentsForStaff,
  resolveCalendarEventRecipients,
  resolveEffectiveStudentIdsForStaffCalendar,
} from './calendar-recipient.resolver';
import {
  CalendarSyncCategory,
  getAllowedCategoriesForRole,
  mergeEnabledCategories,
  mergeStudentSyncConfig,
  STUDENT_SYNC_SCOPES,
} from './calendar-sync.types';
import {
  buildGoogleCalendarEventBody,
  computeCalendarPayloadHash,
  mergeReminderPreferences,
  normalizeIanaTimezone,
  validateAndNormalizeReminderPreferences,
} from './calendar-sync.utils';
import { UpdateCalendarSyncSettingsDto } from './dto/google-calendar.dto';
import {
  GOOGLE_AUTH_ENDPOINT,
  GOOGLE_REVOKE_ENDPOINT,
  GOOGLE_TOKEN_ENDPOINT,
  GOOGLE_USERINFO_ENDPOINT,
  GoogleCalendarClient,
  RetryConfig,
} from './google-calendar.client';
import {
  decryptGoogleToken,
  encryptGoogleToken,
  signOAuthState,
  verifyOAuthNonceCookie,
  verifyOAuthState,
} from './google-calendar.crypto';

const REQUIRED_SCOPES = [
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/userinfo.email',
].join(' ');

const CALENDAR_WRITE_SCOPES = new Set([
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/calendar',
]);

export function hasRequiredCalendarScope(scope?: string | null): boolean {
  if (!scope || typeof scope !== 'string') return false;
  const granted = scope
    .split(/\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return granted.some((s) => CALENDAR_WRITE_SCOPES.has(s));
}

const ALLOWLISTED_RETURN_PATHS: Record<UserRole, Set<string>> = {
  [UserRole.STUDENT]: new Set([
    '/student/meetings',
    '/student/profile',
    '/student/deadlines',
    '/student/assignments',
  ]),
  [UserRole.CURATOR]: new Set([
    '/curator/meetings',
    '/profile/curator',
    '/curator/deadlines',
    '/curator/assignments',
  ]),
  [UserRole.MENTOR]: new Set([
    '/mentor/meetings',
    '/profile/mentor',
    '/mentor/deadlines',
    '/mentor/assignments',
  ]),
  [UserRole.ADMIN]: new Set([
    '/admin/meetings',
    '/admin/settings',
    '/admin/deadlines',
    '/admin/assignments',
  ]),
};

export type CalendarConnectionStatusState =
  | 'DISCONNECTED'
  | 'CONNECTED'
  | 'PAUSED'
  | 'REAUTH_REQUIRED'
  | 'PARTIAL_ERROR';

@Injectable()
export class GoogleCalendarService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(GoogleCalendarService.name);
  private readonly client = new GoogleCalendarClient();
  private readonly activeSyncs = new Map<string, Promise<any>>();
  private readonly lastManualSyncAt = new Map<string, number>();
  private readonly consumedOAuthNonces = new Map<string, number>();
  private reconcileTimer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    @Optional() private readonly backgroundEvents?: BackgroundEventService,
    @Optional() private readonly redisService?: RedisService,
  ) {}

  private async consumeOAuthNonceOnce(nonce: string, expMs: number): Promise<boolean> {
    if (!nonce) return false;
    const now = Date.now();
    const ttlMs = Math.max(60_000, expMs - now);

    const redis = this.redisService?.getClient?.() ?? null;
    if (redis && redis.status === 'ready') {
      try {
        const result = await redis.set(
          `wise:gcal:oauth_nonce:${nonce}`,
          '1',
          'PX',
          ttlMs,
          'NX',
        );
        return result === 'OK';
      } catch (err) {
        this.logger.warn(
          `Redis OAuth nonce check fallback to memory: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }

    // Bounded in-memory fallback with expiry pruning
    for (const [k, expiry] of this.consumedOAuthNonces.entries()) {
      if (expiry <= now) {
        this.consumedOAuthNonces.delete(k);
      }
    }
    if (this.consumedOAuthNonces.has(nonce)) {
      return false;
    }
    if (this.consumedOAuthNonces.size >= 5_000) {
      const oldestKey = this.consumedOAuthNonces.keys().next().value;
      if (oldestKey) this.consumedOAuthNonces.delete(oldestKey);
    }
    this.consumedOAuthNonces.set(nonce, now + ttlMs);
    return true;
  }

  onModuleInit() {
    const nodeEnv = (process.env.NODE_ENV || 'development').toLowerCase();
    const disabled =
      String(process.env.GOOGLE_CALENDAR_RECONCILE_DISABLED || '').toLowerCase() ===
      'true';
    if (nodeEnv === 'test' || process.env.JEST_WORKER_ID || disabled) {
      return;
    }
    const intervalMs = Math.max(
      60_000,
      Number(this.config.get<string>('GOOGLE_CALENDAR_RECONCILE_INTERVAL_MS') || 900_000),
    );
    this.reconcileTimer = setInterval(() => {
      void this.reconcileStaleConnections(20).catch((err) => {
        this.logger.warn(`Scheduled calendar reconciliation error: ${err?.message}`);
      });
    }, intervalMs);
    if (typeof this.reconcileTimer.unref === 'function') {
      this.reconcileTimer.unref();
    }
  }

  onModuleDestroy() {
    if (this.reconcileTimer) {
      clearInterval(this.reconcileTimer);
      this.reconcileTimer = null;
    }
  }

  private getOAuthConfig() {
    const clientId = this.config.get<string>('GOOGLE_CLIENT_ID')?.trim() || '';
    const clientSecret =
      this.config.get<string>('GOOGLE_CLIENT_SECRET')?.trim() || '';
    const redirectUri =
      this.config.get<string>('GOOGLE_REDIRECT_URI')?.trim() ||
      this.config.get<string>('GOOGLE_CALENDAR_REDIRECT_URI')?.trim() ||
      `http://localhost:${this.config.get<number>('PORT') || 4000}/${this.config.get<string>('API_PREFIX') || 'api/v1'}/integrations/google-calendar/callback`;
    const rawFrontendOrigins =
      this.config.get<string>('FRONTEND_ORIGIN')?.trim() ||
      'http://localhost:3000';
    const allowedOrigins = rawFrontendOrigins
      .split(',')
      .map((origin) => origin.trim().replace(/\/+$/, ''))
      .filter((origin) => Boolean(origin) && origin !== '*');
    const frontendOrigin = allowedOrigins[0] || 'http://localhost:3000';
    return {
      clientId,
      clientSecret,
      redirectUri,
      frontendOrigin,
      allowedOrigins,
      configured: Boolean(clientId && clientSecret),
    };
  }

  private resolveAllowedReturnOrigin(candidate?: string): string | undefined {
    if (!candidate) return undefined;
    try {
      const normalized = new URL(candidate).origin.replace(/\/+$/, '');
      const { allowedOrigins } = this.getOAuthConfig();
      if (allowedOrigins.includes(normalized)) {
        return normalized;
      }
    } catch {
      // Ignore malformed origin/referer
    }
    return undefined;
  }

  private resolveAllowedReturnPath(
    role: UserRole,
    candidate?: string,
  ): string | undefined {
    if (!candidate) return undefined;
    const clean = candidate.trim().split('?')[0].split('#')[0];
    if (ALLOWLISTED_RETURN_PATHS[role]?.has(clean)) {
      return clean;
    }
    return undefined;
  }

  getFrontendMeetingsRedirect(
    role: UserRole,
    queryParam: string,
    returnOrigin?: string,
    returnPath?: string,
  ): string {
    const { frontendOrigin } = this.getOAuthConfig();
    const safeOrigin =
      this.resolveAllowedReturnOrigin(returnOrigin) || frontendOrigin;
    const base = safeOrigin.replace(/\/+$/, '');
    const defaultPath =
      role === UserRole.ADMIN
        ? '/admin/meetings'
        : role === UserRole.CURATOR
          ? '/curator/meetings'
          : role === UserRole.MENTOR
            ? '/mentor/meetings'
            : '/student/meetings';
    const safePath =
      this.resolveAllowedReturnPath(role, returnPath) || defaultPath;
    return `${base}${safePath}?${queryParam}`;
  }

  async getConnectionStatus(actor: AuthenticatedUser) {
    const { configured } = this.getOAuthConfig();
    const conn = await this.prisma.googleCalendarConnection.findUnique({
      where: { userId: actor.id },
      select: {
        id: true,
        googleEmail: true,
        calendarId: true,
        scope: true,
        encryptedAccessToken: true,
        encryptedRefreshToken: true,
        syncEnabled: true,
        enabledCategories: true,
        reminderPreferences: true,
        studentSyncConfig: true,
        lastSyncAt: true,
        lastSyncError: true,
        lastErrorAt: true,
        lastErrorCode: true,
        revokedAt: true,
        createdAt: true,
        _count: {
          select: {
            syncedEvents: {
              where: { status: CalendarSyncStatus.SYNCED },
            },
          },
        },
      },
    });

    const failedEventsCount =
      conn && typeof this.prisma.calendarEventSync?.count === 'function'
        ? await this.prisma.calendarEventSync.count({
            where: {
              connectionId: conn.id,
              status: CalendarSyncStatus.FAILED,
            },
          })
        : 0;

    const scopeMissing = Boolean(
      conn &&
        !conn.revokedAt &&
        typeof conn.scope === 'string' &&
        conn.scope.trim().length > 0 &&
        !hasRequiredCalendarScope(conn.scope),
    );
    const hasTokenFields = Boolean(
      conn &&
        (conn.encryptedAccessToken !== undefined ||
          conn.encryptedRefreshToken !== undefined),
    );
    const tokenUndecryptable = Boolean(
      conn &&
        !conn.revokedAt &&
        hasTokenFields &&
        !decryptGoogleToken(conn.encryptedAccessToken) &&
        !decryptGoogleToken(conn.encryptedRefreshToken),
    );

    const revoked = Boolean(conn?.revokedAt) || scopeMissing || tokenUndecryptable;
    const connected = Boolean(conn && !revoked);
    let connectionStatus: CalendarConnectionStatusState = 'DISCONNECTED';
    if (revoked) {
      connectionStatus = 'REAUTH_REQUIRED';
    } else if (connected && !conn!.syncEnabled) {
      connectionStatus = 'PAUSED';
    } else if (connected && (failedEventsCount > 0 || Boolean(conn?.lastSyncError))) {
      connectionStatus = 'PARTIAL_ERROR';
    } else if (connected) {
      connectionStatus = 'CONNECTED';
    }

    const effectiveErrorCode =
      conn?.lastErrorCode ??
      (scopeMissing
        ? 'MISSING_CALENDAR_SCOPE'
        : tokenUndecryptable
          ? 'TOKEN_DECRYPT_FAILED'
          : null);
    const effectiveSyncError =
      conn?.lastSyncError ??
      (scopeMissing
        ? 'Google Calendar permission is missing. Please reconnect and allow Calendar access.'
        : tokenUndecryptable
          ? 'Stored Google Calendar credentials could not be decrypted. Please reconnect Google Calendar.'
          : null);

    const allowedCategories = getAllowedCategoriesForRole(actor.role);
    const enabledCategories = mergeEnabledCategories(
      actor.role,
      conn?.enabledCategories,
    );
    const reminderPreferences = mergeReminderPreferences(
      conn?.reminderPreferences,
    );
    const studentSyncConfig = mergeStudentSyncConfig(
      actor.role,
      conn?.studentSyncConfig,
    );

    return {
      configured,
      connected,
      revoked,
      reauthorizationRequired: revoked,
      connectionStatus,
      googleEmail: conn?.googleEmail ?? null,
      connectedEmail: conn?.googleEmail ?? null,
      calendarId: conn?.calendarId ?? 'primary',
      syncEnabled: conn?.syncEnabled ?? false,
      allowedCategories,
      enabledCategories,
      reminderPreferences,
      studentSyncConfig,
      canSyncStudentEvents: actor.role !== UserRole.STUDENT,
      lastSyncAt: conn?.lastSyncAt ?? null,
      lastSuccessfulSyncAt: conn?.lastSyncAt ?? null,
      lastSyncError: effectiveSyncError,
      lastErrorAt: conn?.lastErrorAt ?? null,
      lastErrorCode: effectiveErrorCode,
      syncedEventsCount: conn?._count?.syncedEvents ?? 0,
      failedEventsCount,
      requiredScopes: REQUIRED_SCOPES.split(' '),
    };
  }

  buildConnectUrl(
    actor: AuthenticatedUser,
    callerOriginOrReferer?: string,
    returnPath?: string,
  ): { authUrl: string } {
    const cfg = this.getOAuthConfig();
    if (!cfg.configured) {
      throw new ServiceUnavailableException(
        'Google Calendar OAuth is not configured on this server (missing GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET).',
      );
    }

    const validatedReturnOrigin =
      this.resolveAllowedReturnOrigin(callerOriginOrReferer);
    const validatedReturnPath = this.resolveAllowedReturnPath(
      actor.role,
      returnPath,
    );
    const state = signOAuthState(
      actor.id,
      actor.role,
      validatedReturnOrigin,
      validatedReturnPath,
    );
    const params = new URLSearchParams({
      client_id: cfg.clientId,
      redirect_uri: cfg.redirectUri,
      response_type: 'code',
      scope: REQUIRED_SCOPES,
      access_type: 'offline',
      prompt: 'consent',
      include_granted_scopes: 'true',
      ...(actor.email ? { login_hint: actor.email } : {}),
      state,
    });

    return { authUrl: `${GOOGLE_AUTH_ENDPOINT}?${params.toString()}` };
  }

  async handleOAuthCallback(
    params: { code?: string; state?: string; error?: string },
    fetchFn: typeof fetch = fetch,
    options?: {
      expectedNonceCookieHash?: string;
      requireSessionBinding?: boolean;
    },
  ): Promise<{ redirectUrl: string }> {
    const parsedState = verifyOAuthState(params.state);
    if (!parsedState) {
      throw new BadRequestException(
        'Invalid or expired Google OAuth state parameter.',
      );
    }

    if (
      options?.requireSessionBinding &&
      !verifyOAuthNonceCookie(parsedState.nonce, options.expectedNonceCookieHash)
    ) {
      throw new BadRequestException(
        'Google OAuth session state mismatch. Please restart connection from WISE.',
      );
    }

    const nonceAccepted = await this.consumeOAuthNonceOnce(
      parsedState.nonce,
      parsedState.exp,
    );
    if (!nonceAccepted) {
      throw new BadRequestException(
        'Google OAuth state parameter has already been used.',
      );
    }

    if (params.error || !params.code) {
      return {
        redirectUrl: this.getFrontendMeetingsRedirect(
          parsedState.role,
          `calendar_error=${encodeURIComponent(params.error || 'access_denied')}`,
          parsedState.returnOrigin,
          parsedState.returnPath,
        ),
      };
    }

    const cfg = this.getOAuthConfig();
    if (!cfg.configured) {
      throw new ServiceUnavailableException(
        'Google Calendar OAuth credentials are not configured.',
      );
    }

    const tokenRes = await fetchFn(GOOGLE_TOKEN_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code: params.code,
        client_id: cfg.clientId,
        client_secret: cfg.clientSecret,
        redirect_uri: cfg.redirectUri,
        grant_type: 'authorization_code',
      }),
    });

    const tokenBody: any = await tokenRes.json().catch(() => ({}));
    if (!tokenRes.ok || !tokenBody.access_token) {
      this.logger.warn(
        `[GoogleCalendar] OAuth token exchange failed for userId=${parsedState.userId} (status=${tokenRes.status})`,
      );
      return {
        redirectUrl: this.getFrontendMeetingsRedirect(
          parsedState.role,
          'calendar_error=token_exchange_failed',
          parsedState.returnOrigin,
          parsedState.returnPath,
        ),
      };
    }

    if (
      typeof tokenBody.scope === 'string' &&
      tokenBody.scope.trim().length > 0 &&
      !hasRequiredCalendarScope(tokenBody.scope)
    ) {
      this.logger.warn(
        `[GoogleCalendar] OAuth callback rejected for userId=${parsedState.userId}: missing required calendar.events scope`,
      );
      return {
        redirectUrl: this.getFrontendMeetingsRedirect(
          parsedState.role,
          'calendar_error=missing_calendar_scope',
          parsedState.returnOrigin,
          parsedState.returnPath,
        ),
      };
    }

    let googleEmail = 'connected-google-account';
    let googleAccountId: string | null = null;
    try {
      const profileRes = await fetchFn(GOOGLE_USERINFO_ENDPOINT, {
        headers: { Authorization: `Bearer ${tokenBody.access_token}` },
      });
      if (profileRes.ok) {
        const profile: any = await profileRes.json();
        if (profile?.email) googleEmail = String(profile.email);
        if (profile?.id) googleAccountId = String(profile.id);
      }
    } catch {
      // Keep placeholder if userinfo fails transiently
    }

    const expiresInSec = Number(tokenBody.expires_in || 3600);
    const tokenExpiresAt = new Date(Date.now() + expiresInSec * 1000);
    const encAccess = encryptGoogleToken(String(tokenBody.access_token));
    const encRefresh = tokenBody.refresh_token
      ? encryptGoogleToken(String(tokenBody.refresh_token))
      : undefined;

    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.googleCalendarConnection.findUnique({
        where: { userId: parsedState.userId },
        select: { encryptedRefreshToken: true },
      });

      await tx.googleCalendarConnection.upsert({
        where: { userId: parsedState.userId },
        create: {
          userId: parsedState.userId,
          googleEmail,
          googleAccountId,
          calendarId: 'primary',
          encryptedAccessToken: encAccess,
          encryptedRefreshToken: encRefresh ?? null,
          tokenExpiresAt,
          scope: tokenBody.scope ? String(tokenBody.scope) : REQUIRED_SCOPES,
          syncEnabled: true,
          revokedAt: null,
          lastSyncError: null,
          lastErrorAt: null,
          lastErrorCode: null,
        },
        update: {
          googleEmail,
          ...(googleAccountId ? { googleAccountId } : {}),
          encryptedAccessToken: encAccess,
          encryptedRefreshToken:
            encRefresh ?? existing?.encryptedRefreshToken ?? null,
          tokenExpiresAt,
          scope: tokenBody.scope ? String(tokenBody.scope) : REQUIRED_SCOPES,
          syncEnabled: true,
          revokedAt: null,
          lastSyncError: null,
          lastErrorAt: null,
          lastErrorCode: null,
        },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: parsedState.userId,
          category: 'integration',
          actionType: 'GOOGLE_CALENDAR_CONNECTED',
          actionDescription: `Connected Google Calendar (${googleEmail})`,
          entityType: 'google_calendar_connection',
        },
      });
    });

    // Kick off non-blocking initial synchronization of upcoming authorized events
    void this.syncUserEventsByUserId(parsedState.userId, fetchFn).catch((err) => {
      this.logger.warn(
        `[GoogleCalendar] Initial sync failed after OAuth callback userId=${parsedState.userId}: ${err?.message || 'unknown error'}`,
      );
    });

    return {
      redirectUrl: this.getFrontendMeetingsRedirect(
        parsedState.role,
        'calendar=connected',
        parsedState.returnOrigin,
        parsedState.returnPath,
      ),
    };
  }

  async updateSettings(
    actor: AuthenticatedUser,
    input: boolean | UpdateCalendarSyncSettingsDto,
  ) {
    const conn = await this.prisma.googleCalendarConnection.findUnique({
      where: { userId: actor.id },
    });
    if (!conn) {
      throw new BadRequestException('Google Calendar is not connected.');
    }

    const dto: UpdateCalendarSyncSettingsDto =
      typeof input === 'boolean' ? { syncEnabled: input } : input;

    const patch: Record<string, unknown> = {};
    if (dto.syncEnabled !== undefined) {
      patch.syncEnabled = Boolean(dto.syncEnabled);
    }

    if (dto.enabledCategories !== undefined) {
      const allowed = new Set(getAllowedCategoriesForRole(actor.role));
      for (const key of Object.keys(dto.enabledCategories)) {
        if (!allowed.has(key as CalendarSyncCategory)) {
          throw new BadRequestException(
            `Category "${key}" is not available for role ${actor.role}.`,
          );
        }
      }
      const merged = mergeEnabledCategories(actor.role, {
        ...((conn.enabledCategories as Record<string, unknown>) || {}),
        ...dto.enabledCategories,
      });
      patch.enabledCategories = merged;
    }

    if (dto.reminderPreferences !== undefined) {
      const validated = validateAndNormalizeReminderPreferences(
        dto.reminderPreferences,
      );
      const mergedReminders = mergeReminderPreferences({
        ...((conn.reminderPreferences as Record<string, unknown>) || {}),
        ...validated,
      });
      patch.reminderPreferences = mergedReminders;
    }

    if (dto.studentSyncConfig !== undefined) {
      if (actor.role === UserRole.STUDENT) {
        throw new BadRequestException(
          'Student accounts cannot configure staff student academic synchronization.',
        );
      }
      const rawCfg = dto.studentSyncConfig;
      if (
        rawCfg.scope !== undefined &&
        !(STUDENT_SYNC_SCOPES as readonly string[]).includes(
          String(rawCfg.scope).toUpperCase(),
        )
      ) {
        throw new BadRequestException(
          `Invalid studentSyncConfig.scope "${rawCfg.scope}". Allowed: NONE, ALL_AUTHORIZED, SELECTED.`,
        );
      }
      const nextCfg = mergeStudentSyncConfig(actor.role, {
        ...((conn.studentSyncConfig as Record<string, unknown>) || {}),
        ...rawCfg,
      });
      // Strictly validate selectedStudentIds against server-side authorization
      if (nextCfg.scope === 'SELECTED' && nextCfg.selectedStudentIds.length > 0) {
        const authorized = await resolveAllAuthorizedStudentsForStaff(
          this.prisma,
          {
            role: actor.role,
            curatorProfileId: actor.curatorProfileId ?? null,
            mentorProfileId: actor.mentorProfileId ?? null,
          },
        );
        const authorizedSet = new Set(authorized.map((s) => s.id));
        nextCfg.selectedStudentIds = nextCfg.selectedStudentIds.filter((id) =>
          authorizedSet.has(id),
        );
      }
      patch.studentSyncConfig = nextCfg;
    }

    if (Object.keys(patch).length > 0) {
      await this.prisma.googleCalendarConnection.update({
        where: { id: conn.id },
        data: patch,
      });
    }

    const effectiveEnabled =
      dto.syncEnabled !== undefined ? dto.syncEnabled : conn.syncEnabled;
    if (effectiveEnabled && !conn.revokedAt) {
      this.triggerNonBlockingSyncForUsers([actor.id]);
    }

    return this.getConnectionStatus(actor);
  }

  async disconnect(
    actor: AuthenticatedUser,
    fetchFn: typeof fetch = fetch,
    options?: { removeSyncedEvents?: boolean },
  ) {
    const conn = await this.prisma.googleCalendarConnection.findUnique({
      where: { userId: actor.id },
    });
    if (!conn) {
      return { disconnected: true, removedEventsCount: 0 };
    }

    let removedEventsCount = 0;

    // Preserve existing calendar events by default; only remove WISE-created events when explicitly requested
    if (options?.removeSyncedEvents) {
      const accessToken = await this.ensureValidAccessToken(conn.id, fetchFn);
      if (accessToken) {
        const syncedRows = await this.prisma.calendarEventSync.findMany({
          where: {
            connectionId: conn.id,
            status: CalendarSyncStatus.SYNCED,
          },
        });
        for (const row of syncedRows) {
          const del = await this.client.deleteEvent(
            accessToken,
            row.googleCalendarId || conn.calendarId || 'primary',
            row.googleEventId,
            fetchFn,
            { maxAttempts: 2, baseDelayMs: 100 },
          );
          if (del.ok || del.notFound) {
            removedEventsCount += 1;
          }
        }
      }
    }

    const tokenToRevoke =
      decryptGoogleToken(conn.encryptedRefreshToken) ||
      decryptGoogleToken(conn.encryptedAccessToken);

    if (tokenToRevoke) {
      try {
        await fetchFn(GOOGLE_REVOKE_ENDPOINT, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ token: tokenToRevoke }),
        });
      } catch {
        // Never block disconnecting locally if Google revoke endpoint is unreachable
      }
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.googleCalendarConnection.delete({
        where: { id: conn.id },
      });
      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          category: 'integration',
          actionType: 'GOOGLE_CALENDAR_DISCONNECTED',
          actionDescription: `${actor.fullName} disconnected Google Calendar (${conn.googleEmail})`,
          entityType: 'google_calendar_connection',
        },
      });
    });

    return { disconnected: true, removedEventsCount };
  }

  async ensureValidAccessToken(
    connectionId: string,
    fetchFn: typeof fetch = fetch,
  ): Promise<string | null> {
    const conn = await this.prisma.googleCalendarConnection.findUnique({
      where: { id: connectionId },
    });
    if (!conn || !conn.syncEnabled || conn.revokedAt) {
      return null;
    }

    if (
      typeof conn.scope === 'string' &&
      conn.scope.trim().length > 0 &&
      !hasRequiredCalendarScope(conn.scope)
    ) {
      const now = new Date();
      await this.prisma.googleCalendarConnection.update({
        where: { id: conn.id },
        data: {
          revokedAt: now,
          syncEnabled: false,
          lastErrorAt: now,
          lastErrorCode: 'MISSING_CALENDAR_SCOPE',
          lastSyncError:
            'Google Calendar permission is missing. Please reconnect and allow Calendar access.',
        },
      });
      return null;
    }

    const nowPlusBuffer = Date.now() + 60_000;
    if (conn.tokenExpiresAt && conn.tokenExpiresAt.getTime() > nowPlusBuffer) {
      const decryptedAccess = decryptGoogleToken(conn.encryptedAccessToken);
      if (decryptedAccess) {
        return decryptedAccess;
      }
      this.logger.warn(
        `[GoogleCalendar] Access token decryption failed for connectionId=${conn.id}; attempting refresh fallback`,
      );
    }

    const refreshToken = decryptGoogleToken(conn.encryptedRefreshToken);
    if (!refreshToken) {
      const now = new Date();
      const decryptFailure = Boolean(
        conn.encryptedRefreshToken || conn.encryptedAccessToken,
      );
      const errorCode = decryptFailure
        ? 'TOKEN_DECRYPT_FAILED'
        : 'MISSING_REFRESH_TOKEN';
      const errorMessage = decryptFailure
        ? 'Stored Google Calendar credentials could not be decrypted. Please reconnect Google Calendar.'
        : 'Missing Google refresh token. Please reconnect your Google account.';
      this.logger.warn(
        `[GoogleCalendar] Token validation failed connectionId=${conn.id} code=${errorCode}`,
      );
      await this.prisma.googleCalendarConnection.update({
        where: { id: conn.id },
        data: {
          revokedAt: now,
          syncEnabled: false,
          lastErrorAt: now,
          lastErrorCode: errorCode,
          lastSyncError: errorMessage,
        },
      });
      return null;
    }

    const cfg = this.getOAuthConfig();
    if (!cfg.configured) {
      return null;
    }

    try {
      const res = await fetchFn(GOOGLE_TOKEN_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: cfg.clientId,
          client_secret: cfg.clientSecret,
          refresh_token: refreshToken,
          grant_type: 'refresh_token',
        }),
      });
      const body: any =
        typeof res.json === 'function' ? await res.json().catch(() => ({})) : {};

      if (!res.ok || !body.access_token) {
        const isRevoked =
          res.status === 400 ||
          res.status === 401 ||
          body?.error === 'invalid_grant';
        const now = new Date();
        await this.prisma.googleCalendarConnection.update({
          where: { id: conn.id },
          data: {
            ...(isRevoked ? { revokedAt: now, syncEnabled: false } : {}),
            lastErrorAt: now,
            lastErrorCode: isRevoked ? 'INVALID_GRANT' : `TOKEN_HTTP_${res.status}`,
            lastSyncError: isRevoked
              ? 'Google Calendar authorization expired or was revoked. Please reconnect.'
              : `Google token refresh failed (${res.status})`,
          },
        });
        return null;
      }

      const newAccess = String(body.access_token);
      const expiresIn = Number(body.expires_in || 3600);
      await this.prisma.googleCalendarConnection.update({
        where: { id: conn.id },
        data: {
          encryptedAccessToken: encryptGoogleToken(newAccess),
          ...(body.refresh_token
            ? {
                encryptedRefreshToken: encryptGoogleToken(
                  String(body.refresh_token),
                ),
              }
            : {}),
          tokenExpiresAt: new Date(Date.now() + expiresIn * 1000),
          lastSyncError: null,
          lastErrorAt: null,
          lastErrorCode: null,
        },
      });
      return newAccess;
    } catch (err: any) {
      const now = new Date();
      await this.prisma.googleCalendarConnection.update({
        where: { id: conn.id },
        data: {
          lastErrorAt: now,
          lastErrorCode: 'TOKEN_NETWORK_ERROR',
          lastSyncError:
            err?.message || 'Network error refreshing Google token.',
        },
      });
      return null;
    }
  }

  async syncUserEvents(
    actor: AuthenticatedUser,
    fetchFn: typeof fetch = fetch,
    retry?: RetryConfig,
  ) {
    // Coalesce rapid repeated manual clicks cleanly (reuses in-flight sync if already running)
    const inFlight = this.activeSyncs.get(actor.id);
    if (inFlight && fetchFn === fetch) {
      return inFlight;
    }
    this.lastManualSyncAt.set(actor.id, Date.now());
    return this.syncUserEventsByUserId(actor.id, fetchFn, retry);
  }

  async syncUserEventsByUserId(
    userId: string,
    fetchFn: typeof fetch = fetch,
    retry?: RetryConfig,
  ) {
    const prev = this.activeSyncs.get(userId) || Promise.resolve();
    const runPromise = prev
      .catch(() => {})
      .then(() => this.runSyncUserEvents(userId, fetchFn, retry));
    this.activeSyncs.set(userId, runPromise);
    try {
      return await runPromise;
    } finally {
      if (this.activeSyncs.get(userId) === runPromise) {
        this.activeSyncs.delete(userId);
      }
    }
  }

  private async runSyncUserEvents(
    userId: string,
    fetchFn: typeof fetch = fetch,
    retry?: RetryConfig,
  ) {
    this.logger.log(`[GoogleCalendar] Sync requested userId=${userId}`);

    const conn = await this.prisma.googleCalendarConnection.findUnique({
      where: { userId },
    });
    if (!conn) {
      this.logger.log(
        `[GoogleCalendar] Sync skipped userId=${userId} reason=NOT_CONNECTED`,
      );
      return {
        skipped: true,
        skipReason: 'NOT_CONNECTED',
        syncStatus: 'SYNC_SKIPPED',
        eligibleCount: 0,
        unchanged: 0,
        created: 0,
        updated: 0,
        cancelled: 0,
        failed: 0,
        lastError: 'Google Calendar is not connected.',
        lastErrorCode: 'NOT_CONNECTED',
      };
    }

    if (conn.revokedAt) {
      const reason = conn.lastErrorCode || 'REAUTH_REQUIRED';
      const errMsg =
        conn.lastSyncError ||
        'Google Calendar authorization expired or was revoked. Please reconnect.';
      this.logger.warn(
        `[GoogleCalendar] Sync skipped userId=${userId} reason=${reason}`,
      );
      return {
        skipped: true,
        skipReason: 'REAUTH_REQUIRED',
        syncStatus: 'REAUTH_REQUIRED',
        eligibleCount: 0,
        unchanged: 0,
        created: 0,
        updated: 0,
        cancelled: 0,
        failed: 0,
        lastError: errMsg,
        lastErrorCode: reason,
      };
    }

    if (
      typeof conn.scope === 'string' &&
      conn.scope.trim().length > 0 &&
      !hasRequiredCalendarScope(conn.scope)
    ) {
      const now = new Date();
      const errMsg =
        'Google Calendar permission is missing. Please reconnect and allow Calendar access.';
      await this.prisma.googleCalendarConnection.update({
        where: { id: conn.id },
        data: {
          revokedAt: now,
          syncEnabled: false,
          lastErrorAt: now,
          lastErrorCode: 'MISSING_CALENDAR_SCOPE',
          lastSyncError: errMsg,
        },
      });
      this.logger.warn(
        `[GoogleCalendar] Sync skipped userId=${userId} reason=MISSING_CALENDAR_SCOPE`,
      );
      return {
        skipped: true,
        skipReason: 'MISSING_CALENDAR_SCOPE',
        syncStatus: 'REAUTH_REQUIRED',
        eligibleCount: 0,
        unchanged: 0,
        created: 0,
        updated: 0,
        cancelled: 0,
        failed: 0,
        lastError: errMsg,
        lastErrorCode: 'MISSING_CALENDAR_SCOPE',
      };
    }

    if (!conn.syncEnabled) {
      this.logger.log(
        `[GoogleCalendar] Sync skipped userId=${userId} reason=PAUSED`,
      );
      return {
        skipped: true,
        skipReason: 'PAUSED',
        syncStatus: 'SYNC_SKIPPED',
        eligibleCount: 0,
        unchanged: 0,
        created: 0,
        updated: 0,
        cancelled: 0,
        failed: 0,
        lastError: 'Automatic synchronization is paused in Google Calendar Settings.',
        lastErrorCode: 'PAUSED',
      };
    }

    const accessToken = await this.ensureValidAccessToken(conn.id, fetchFn);
    if (!accessToken) {
      const refreshedConn = await this.prisma.googleCalendarConnection.findUnique({
        where: { id: conn.id },
        select: { lastErrorCode: true, lastSyncError: true, revokedAt: true },
      });
      const skipCode = refreshedConn?.lastErrorCode || 'TOKEN_REFRESH_FAILED';
      const skipMsg =
        refreshedConn?.lastSyncError ||
        'Unable to obtain a valid Google Calendar access token. Please reconnect.';
      this.logger.warn(
        `[GoogleCalendar] Sync skipped userId=${userId} reason=${skipCode}`,
      );
      return {
        skipped: true,
        skipReason: skipCode,
        syncStatus: refreshedConn?.revokedAt ? 'REAUTH_REQUIRED' : 'SYNC_SKIPPED',
        eligibleCount: 0,
        unchanged: 0,
        created: 0,
        updated: 0,
        cancelled: 0,
        failed: 0,
        lastError: skipMsg,
        lastErrorCode: skipCode,
      };
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        fullName: true,
        role: true,
        timezone: true,
        studentProfile: { select: { id: true } },
        curatorProfile: { select: { id: true } },
        mentorProfile: { select: { id: true } },
      },
    });
    if (!user) {
      this.logger.warn(
        `[GoogleCalendar] Sync skipped userId=${userId} reason=USER_NOT_FOUND`,
      );
      return {
        skipped: true,
        skipReason: 'USER_NOT_FOUND',
        syncStatus: 'SYNC_SKIPPED',
        eligibleCount: 0,
        unchanged: 0,
        created: 0,
        updated: 0,
        cancelled: 0,
        failed: 0,
        lastError: 'Authenticated user record was not found.',
        lastErrorCode: 'USER_NOT_FOUND',
      };
    }

    const { frontendOrigin } = this.getOAuthConfig();
    const calendarId = conn.calendarId || 'primary';
    const enabledCategories = mergeEnabledCategories(
      user.role,
      conn.enabledCategories,
    );
    const reminderPreferences = mergeReminderPreferences(
      conn.reminderPreferences,
    );
    const studentSyncConfig = mergeStudentSyncConfig(
      user.role,
      conn.studentSyncConfig,
    );
    const authorizedStudentIds =
      await resolveEffectiveStudentIdsForStaffCalendar(this.prisma, {
        role: user.role,
        curatorProfileId: user.curatorProfile?.id ?? null,
        mentorProfileId: user.mentorProfile?.id ?? null,
        studentSyncConfig,
      });

    const now = new Date();
    const ctx = {
      userId: user.id,
      role: user.role,
      timezone: normalizeIanaTimezone(user.timezone),
      fullName: user.fullName || 'WISE User',
      studentProfileId: user.studentProfile?.id ?? null,
      curatorProfileId: user.curatorProfile?.id ?? null,
      mentorProfileId: user.mentorProfile?.id ?? null,
      authorizedStudentIds,
      frontendOrigin,
      windowStart: new Date(now.getTime() - 30 * 86_400_000),
      windowEnd: new Date(now.getTime() + 365 * 86_400_000),
    };

    const candidates = await collectAllCalendarCandidates(
      this.prisma,
      ctx,
      enabledCategories,
    );
    const eligibleCount = candidates.filter((c) => c.active).length;

    const existingSyncs = await this.prisma.calendarEventSync.findMany({
      where: { connectionId: conn.id },
    });
    const makeKey = (entityType: string, entityId: string, purpose?: string | null) =>
      `${entityType}:${entityId}:${purpose || 'PRIMARY'}`;

    const syncMap = new Map(
      existingSyncs.map((s) => [
        makeKey(s.entityType, s.entityId, s.eventPurpose),
        s,
      ]),
    );
    const seenCandidateKeys = new Set<string>();

    let created = 0;
    let updated = 0;
    let cancelled = 0;
    let unchanged = 0;
    let failed = 0;
    let lastError: string | null = null;
    let lastErrorCode: string | null = null;
    let authRevoked = false;

    for (const ev of candidates) {
      if (authRevoked) break;
      const key = makeKey(ev.entityType, ev.entityId, ev.eventPurpose);
      seenCandidateKeys.add(key);
      const existing = syncMap.get(key);

      if (!ev.active) {
        if (existing && existing.status === CalendarSyncStatus.SYNCED) {
          const del = await this.client.deleteEvent(
            accessToken,
            existing.googleCalendarId || calendarId,
            existing.googleEventId,
            fetchFn,
            retry,
          );
          if (del.ok || del.notFound) {
            await this.prisma.calendarEventSync.update({
              where: { id: existing.id },
              data: {
                status: CalendarSyncStatus.CANCELLED,
                lastSyncedAt: new Date(),
                lastError: null,
              },
            });
            cancelled += 1;
          } else if (del.authRevoked) {
            authRevoked = true;
            lastError = del.errorMessage ?? null;
            lastErrorCode = del.errorCode ?? 'AUTH_REVOKED';
          } else {
            failed += 1;
            lastError = del.errorMessage ?? 'Failed to cancel calendar event.';
            lastErrorCode = del.errorCode ?? 'DELETE_FAILED';
            await this.prisma.calendarEventSync.update({
              where: { id: existing.id },
              data: {
                status: CalendarSyncStatus.FAILED,
                lastError,
              },
            });
          }
        }
        continue;
      }

      const googleBody = buildGoogleCalendarEventBody(
        ev,
        reminderPreferences,
        now,
      );
      const payloadHash = computeCalendarPayloadHash(googleBody);

      if (
        !existing ||
        !existing.googleEventId ||
        existing.status === CalendarSyncStatus.CANCELLED
      ) {
        const res = await this.client.createEvent(
          accessToken,
          calendarId,
          googleBody,
          fetchFn,
          retry,
        );
        if (res.ok && res.data?.id) {
          if (existing) {
            await this.prisma.calendarEventSync.update({
              where: { id: existing.id },
              data: {
                googleCalendarId: calendarId,
                googleEventId: String(res.data.id),
                lastSyncedHash: payloadHash,
                status: CalendarSyncStatus.SYNCED,
                lastSyncedAt: new Date(),
                lastError: null,
              },
            });
          } else {
            await this.prisma.calendarEventSync.create({
              data: {
                connectionId: conn.id,
                entityType: ev.entityType,
                entityId: ev.entityId,
                eventPurpose: ev.eventPurpose,
                googleCalendarId: calendarId,
                googleEventId: String(res.data.id),
                lastSyncedHash: payloadHash,
                status: CalendarSyncStatus.SYNCED,
                lastSyncedAt: new Date(),
                lastError: null,
              },
            });
          }
          created += 1;
        } else if (res.authRevoked) {
          authRevoked = true;
          lastError = res.errorMessage ?? null;
          lastErrorCode = res.errorCode ?? 'AUTH_REVOKED';
        } else {
          failed += 1;
          lastError = res.errorMessage ?? 'Google Calendar create failed.';
          lastErrorCode = res.errorCode ?? 'CREATE_FAILED';
          if (existing) {
            await this.prisma.calendarEventSync.update({
              where: { id: existing.id },
              data: {
                status: CalendarSyncStatus.FAILED,
                lastError,
              },
            });
          } else {
            await this.prisma.calendarEventSync.create({
              data: {
                connectionId: conn.id,
                entityType: ev.entityType,
                entityId: ev.entityId,
                eventPurpose: ev.eventPurpose,
                googleCalendarId: calendarId,
                googleEventId: '',
                lastSyncedHash: null,
                status: CalendarSyncStatus.FAILED,
                lastError,
              },
            });
          }
        }
      } else if (
        existing.lastSyncedHash !== payloadHash ||
        existing.status !== CalendarSyncStatus.SYNCED
      ) {
        const patch = await this.client.patchEvent(
          accessToken,
          existing.googleCalendarId || calendarId,
          existing.googleEventId,
          googleBody,
          fetchFn,
          retry,
        );
        if (patch.ok) {
          await this.prisma.calendarEventSync.update({
            where: { id: existing.id },
            data: {
              lastSyncedHash: payloadHash,
              status: CalendarSyncStatus.SYNCED,
              lastSyncedAt: new Date(),
              lastError: null,
            },
          });
          updated += 1;
        } else if (patch.notFound) {
          // Self-heal: event was manually deleted in Google Calendar -> recreate cleanly
          const recreate = await this.client.createEvent(
            accessToken,
            calendarId,
            googleBody,
            fetchFn,
            retry,
          );
          if (recreate.ok && recreate.data?.id) {
            await this.prisma.calendarEventSync.update({
              where: { id: existing.id },
              data: {
                googleCalendarId: calendarId,
                googleEventId: String(recreate.data.id),
                lastSyncedHash: payloadHash,
                status: CalendarSyncStatus.SYNCED,
                lastSyncedAt: new Date(),
                lastError: null,
              },
            });
            created += 1;
          } else if (recreate.authRevoked) {
            authRevoked = true;
            lastError = recreate.errorMessage ?? null;
            lastErrorCode = recreate.errorCode ?? 'AUTH_REVOKED';
          } else {
            failed += 1;
            lastError = recreate.errorMessage ?? 'Google Calendar recreate failed.';
            lastErrorCode = recreate.errorCode ?? 'RECREATE_FAILED';
            await this.prisma.calendarEventSync.update({
              where: { id: existing.id },
              data: {
                status: CalendarSyncStatus.FAILED,
                lastError,
              },
            });
          }
        } else if (patch.authRevoked) {
          authRevoked = true;
          lastError = patch.errorMessage ?? null;
          lastErrorCode = patch.errorCode ?? 'AUTH_REVOKED';
        } else {
          failed += 1;
          lastError = patch.errorMessage ?? 'Google Calendar update failed.';
          lastErrorCode = patch.errorCode ?? 'UPDATE_FAILED';
          await this.prisma.calendarEventSync.update({
            where: { id: existing.id },
            data: {
              status: CalendarSyncStatus.FAILED,
              lastError,
            },
          });
        }
      } else {
        unchanged += 1;
      }
    }

    // Reconcile orphaned / deleted / deadline-removed / reassigned / category-disabled events:
    // Any previously SYNCED or FAILED mapping no longer returned by active adapters must be cleaned up.
    if (!authRevoked) {
      for (const existing of existingSyncs) {
        if (authRevoked) break;
        if (existing.status === CalendarSyncStatus.CANCELLED) continue;
        const key = makeKey(
          existing.entityType,
          existing.entityId,
          existing.eventPurpose,
        );
        if (seenCandidateKeys.has(key)) continue;

        if (!existing.googleEventId) {
          await this.prisma.calendarEventSync.update({
            where: { id: existing.id },
            data: {
              status: CalendarSyncStatus.CANCELLED,
              lastSyncedAt: new Date(),
              lastError: null,
            },
          });
          cancelled += 1;
          continue;
        }

        const del = await this.client.deleteEvent(
          accessToken,
          existing.googleCalendarId || calendarId,
          existing.googleEventId,
          fetchFn,
          retry,
        );
        if (del.ok || del.notFound) {
          await this.prisma.calendarEventSync.update({
            where: { id: existing.id },
            data: {
              status: CalendarSyncStatus.CANCELLED,
              lastSyncedAt: new Date(),
              lastError: null,
            },
          });
          cancelled += 1;
        } else if (del.authRevoked) {
          authRevoked = true;
          lastError = del.errorMessage ?? null;
          lastErrorCode = del.errorCode ?? 'AUTH_REVOKED';
        } else {
          failed += 1;
          lastError = del.errorMessage ?? 'Failed to remove stale calendar event.';
          lastErrorCode = del.errorCode ?? 'CLEANUP_FAILED';
          await this.prisma.calendarEventSync.update({
            where: { id: existing.id },
            data: {
              status: CalendarSyncStatus.FAILED,
              lastError,
            },
          });
        }
      }
    }

    const finishedAt = new Date();
    await this.prisma.googleCalendarConnection.update({
      where: { id: conn.id },
      data: {
        lastSyncAt: finishedAt,
        lastSyncError: lastError,
        ...(lastError
          ? { lastErrorAt: finishedAt, lastErrorCode }
          : { lastErrorAt: null, lastErrorCode: null }),
        ...(authRevoked ? { revokedAt: finishedAt, syncEnabled: false } : {}),
      },
    });

    const syncStatus = authRevoked
      ? 'REAUTH_REQUIRED'
      : failed > 0 && created === 0 && updated === 0 && cancelled === 0
        ? 'SYNC_FAILED'
        : failed > 0
          ? 'SYNC_PARTIAL'
          : 'SYNC_COMPLETED';

    this.logger.log(
      `[GoogleCalendar] Sync finished userId=${userId} role=${user.role} status=${syncStatus} authorizedStudents=${authorizedStudentIds.length} eligible=${eligibleCount} created=${created} updated=${updated} cancelled=${cancelled} unchanged=${unchanged} failed=${failed}${lastErrorCode ? ` errorCode=${lastErrorCode}` : ''}`,
    );

    return {
      skipped: false,
      skipReason: null,
      syncStatus,
      eligibleCount,
      unchanged,
      created,
      updated,
      cancelled,
      failed,
      lastError,
      lastErrorCode,
    };
  }

  /**
   * Bounded periodic reconciliation for active connections with failed mappings
   * or stale sync timestamps. Never touches revoked or paused connections.
   */
  async reconcileStaleConnections(
    batchSize = 20,
    fetchFn: typeof fetch = fetch,
    retry?: RetryConfig,
  ) {
    if (typeof this.prisma.googleCalendarConnection?.findMany !== 'function') {
      return { processed: 0 };
    }
    const staleCutoff = new Date(Date.now() - 15 * 60_000);
    const connections = await this.prisma.googleCalendarConnection.findMany({
      where: {
        syncEnabled: true,
        revokedAt: null,
        OR: [
          { lastSyncAt: null },
          { lastSyncAt: { lt: staleCutoff } },
          { lastSyncError: { not: null } },
          {
            syncedEvents: {
              some: { status: CalendarSyncStatus.FAILED },
            },
          },
        ],
      },
      select: { userId: true },
      orderBy: [{ lastSyncAt: 'asc' }],
      take: Math.max(1, Math.min(batchSize, 50)),
    });

    let processed = 0;
    for (const c of connections) {
      await this.syncUserEventsByUserId(c.userId, fetchFn, retry);
      processed += 1;
    }
    return { processed };
  }

  async getEligibleStudentsForCalendar(actor: AuthenticatedUser) {
    if (actor.role === UserRole.STUDENT) {
      return { students: [] };
    }
    const students = await resolveAllAuthorizedStudentsForStaff(this.prisma, {
      role: actor.role,
      curatorProfileId: actor.curatorProfileId ?? null,
      mentorProfileId: actor.mentorProfileId ?? null,
    });
    return { students };
  }

  /**
   * Non-blocking helper that resolves a StudentProfile ID to ALL authorized recipients
   * via the centralized recipient resolver: the Student, active Curators, active Mentors,
   * and connected Admins with global/matching visibility.
   * Never throws or blocks primary WISE transactions.
   */
  triggerNonBlockingSyncForStudent(
    studentProfileId: string | null | undefined,
    eventKey?: string,
  ) {
    if (!studentProfileId) return;

    void resolveCalendarEventRecipients(this.prisma, {
      kind: 'STUDENT_ACADEMIC',
      studentProfileId,
    })
      .then((recipients) => {
        if (recipients.length > 0) {
          this.triggerNonBlockingSyncForUsers(recipients, eventKey);
        }
      })
      .catch(() => {});
  }

  /**
   * Non-blocking helper for Meeting mutations: resolves Student, host(s), all active Curators
   * & Mentors assigned to that student, and all connected Admins.
   */
  triggerNonBlockingSyncForMeeting(
    params: {
      studentProfileId: string | null | undefined;
      hostUserIds?: Array<string | null | undefined>;
      curatorId?: string | null;
      mentorId?: string | null;
    },
    eventKey?: string,
  ) {
    if (!params.studentProfileId) {
      this.triggerNonBlockingSyncForUsers(params.hostUserIds || [], eventKey);
      return;
    }

    void resolveCalendarEventRecipients(this.prisma, {
      kind: 'MEETING',
      studentProfileId: params.studentProfileId,
      hostUserIds: params.hostUserIds,
      curatorId: params.curatorId,
      mentorId: params.mentorId,
    })
      .then((recipients) => {
        if (recipients.length > 0) {
          this.triggerNonBlockingSyncForUsers(recipients, eventKey);
        }
      })
      .catch(() => {});
  }

  /**
   * Non-blocking helper for Staff Personal Tasks & Private Meeting Follow-ups:
   * triggers sync exclusively for the task owner AND connected Admins (never other staff or students).
   */
  triggerNonBlockingSyncForStaffTask(
    ownerUserId: string | null | undefined,
    kind: 'STAFF_PERSONAL_TASK' | 'STAFF_MEETING_FOLLOW_UP' = 'STAFF_PERSONAL_TASK',
    eventKey?: string,
  ) {
    if (!ownerUserId) return;

    void resolveCalendarEventRecipients(this.prisma, {
      kind,
      ownerUserId,
    })
      .then((recipients) => {
        if (recipients.length > 0) {
          this.triggerNonBlockingSyncForUsers(recipients, eventKey);
        }
      })
      .catch(() => {});
  }

  /**
   * Non-blocking helper that resolves Curator/Mentor profile IDs (and connected Admins when
   * `includeAdmins !== false`) and triggers sync. Used when Student Requests mutate/reassign
   * or when a student's Curator/Mentor assignment changes.
   */
  triggerNonBlockingSyncForStaffProfiles(
    params: {
      curatorIds?: Array<string | null | undefined>;
      mentorIds?: Array<string | null | undefined>;
      includeAdmins?: boolean;
    },
    eventKey?: string,
  ) {
    const includeAdmins = params.includeAdmins !== false;
    const curatorIds = Array.from(
      new Set((params.curatorIds || []).filter((x): x is string => Boolean(x))),
    );
    const mentorIds = Array.from(
      new Set((params.mentorIds || []).filter((x): x is string => Boolean(x))),
    );
    if (curatorIds.length === 0 && mentorIds.length === 0 && !includeAdmins) {
      return;
    }

    if (includeAdmins) {
      void resolveCalendarEventRecipients(this.prisma, {
        kind: 'STUDENT_REQUEST',
        curatorIds,
        mentorIds,
      })
        .then((recipients) => {
          if (recipients.length > 0) {
            this.triggerNonBlockingSyncForUsers(recipients, eventKey);
          }
        })
        .catch(() => {});
      return;
    }

    void Promise.all([
      curatorIds.length > 0 &&
      typeof this.prisma.curatorProfile?.findMany === 'function'
        ? this.prisma.curatorProfile.findMany({
            where: { id: { in: curatorIds } },
            select: { userId: true },
          })
        : Promise.resolve([]),
      mentorIds.length > 0 &&
      typeof this.prisma.mentorProfile?.findMany === 'function'
        ? this.prisma.mentorProfile.findMany({
            where: { id: { in: mentorIds } },
            select: { userId: true },
          })
        : Promise.resolve([]),
    ])
      .then(([curators, mentors]) => {
        const userIds = [
          ...curators.map((c) => c.userId),
          ...mentors.map((m) => m.userId),
        ];
        this.triggerNonBlockingSyncForUsers(userIds, eventKey);
      })
      .catch(() => {});
  }

  /**
   * Non-blocking idempotent trigger invoked when WISE business records mutate.
   * Never throws or blocks primary WISE transactions.
   */
  triggerNonBlockingSyncForUsers(
    userIds: Array<string | null | undefined>,
    eventKey?: string,
  ) {
    const unique = Array.from(
      new Set(userIds.filter((x): x is string => Boolean(x))),
    );
    for (const uid of unique) {
      const execute = () =>
        this.syncUserEventsByUserId(uid).catch((err) => {
          this.logger.warn(
            `Async Google Calendar sync error for userId=${uid}: ${err?.message}`,
          );
        });

      if (this.backgroundEvents && eventKey) {
        void this.backgroundEvents
          .runOnce(
            {
              idempotencyKey: `gcal:${eventKey}:${uid}`,
              queueName: 'wise-calendar-sync',
              jobName: 'sync-user-calendar',
              payload: { userId: uid, eventKey },
            },
            execute,
          )
          .catch(() => {
            void execute();
          });
      } else {
        void execute();
      }
    }
  }
}
