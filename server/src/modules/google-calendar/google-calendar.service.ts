import { createHash } from 'crypto';
import {
  BadRequestException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AssignmentStatus,
  CalendarSyncEntityType,
  CalendarSyncStatus,
  MeetingStatus,
  UserRole,
} from '@prisma/client';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { PrismaService } from '../../prisma/prisma.service';
import {
  decryptGoogleToken,
  encryptGoogleToken,
  signOAuthState,
  verifyOAuthState,
} from './google-calendar.crypto';

const GOOGLE_AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const GOOGLE_REVOKE_ENDPOINT = 'https://oauth2.googleapis.com/revoke';
const GOOGLE_USERINFO_ENDPOINT =
  'https://www.googleapis.com/oauth2/v2/userinfo';
const GOOGLE_CALENDAR_EVENTS_ENDPOINT =
  'https://www.googleapis.com/calendar/v3/calendars/primary/events';

const REQUIRED_SCOPES = [
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/userinfo.email',
].join(' ');

interface SyncCandidateEvent {
  entityType: CalendarSyncEntityType;
  entityId: string;
  active: boolean;
  summary: string;
  description: string;
  startIso: string;
  endIso: string;
  timezone: string;
}

@Injectable()
export class GoogleCalendarService {
  private readonly logger = new Logger(GoogleCalendarService.name);
  private readonly activeSyncs = new Map<string, Promise<any>>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  private getOAuthConfig() {
    const clientId = this.config.get<string>('GOOGLE_CLIENT_ID')?.trim() || '';
    const clientSecret =
      this.config.get<string>('GOOGLE_CLIENT_SECRET')?.trim() || '';
    const redirectUri =
      this.config.get<string>('GOOGLE_REDIRECT_URI')?.trim() ||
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

  getFrontendMeetingsRedirect(
    role: UserRole,
    queryParam: string,
    returnOrigin?: string,
  ): string {
    const { frontendOrigin } = this.getOAuthConfig();
    const safeOrigin = this.resolveAllowedReturnOrigin(returnOrigin) || frontendOrigin;
    const base = safeOrigin.replace(/\/+$/, '');
    const path =
      role === UserRole.ADMIN
        ? '/admin/meetings'
        : role === UserRole.CURATOR
          ? '/curator/meetings'
          : role === UserRole.MENTOR
            ? '/mentor/meetings'
            : '/student/meetings';
    return `${base}${path}?${queryParam}`;
  }

  async getConnectionStatus(actor: AuthenticatedUser) {
    const { configured } = this.getOAuthConfig();
    const conn = await this.prisma.googleCalendarConnection.findUnique({
      where: { userId: actor.id },
      select: {
        id: true,
        googleEmail: true,
        scope: true,
        syncEnabled: true,
        lastSyncAt: true,
        lastSyncError: true,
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

    return {
      configured,
      connected: Boolean(conn && !conn.revokedAt),
      revoked: Boolean(conn?.revokedAt),
      googleEmail: conn?.googleEmail ?? null,
      syncEnabled: conn?.syncEnabled ?? false,
      lastSyncAt: conn?.lastSyncAt ?? null,
      lastSyncError: conn?.lastSyncError ?? null,
      syncedEventsCount: conn?._count.syncedEvents ?? 0,
      requiredScopes: REQUIRED_SCOPES.split(' '),
    };
  }

  buildConnectUrl(
    actor: AuthenticatedUser,
    callerOriginOrReferer?: string,
  ): { authUrl: string } {
    const cfg = this.getOAuthConfig();
    if (!cfg.configured) {
      throw new ServiceUnavailableException(
        'Google Calendar OAuth is not configured on this server (missing GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET).',
      );
    }

    const validatedReturnOrigin =
      this.resolveAllowedReturnOrigin(callerOriginOrReferer);
    const state = signOAuthState(actor.id, actor.role, validatedReturnOrigin);
    const params = new URLSearchParams({
      client_id: cfg.clientId,
      redirect_uri: cfg.redirectUri,
      response_type: 'code',
      scope: REQUIRED_SCOPES,
      access_type: 'offline',
      prompt: 'consent',
      include_granted_scopes: 'true',
      state,
    });

    return { authUrl: `${GOOGLE_AUTH_ENDPOINT}?${params.toString()}` };
  }

  async handleOAuthCallback(
    params: { code?: string; state?: string; error?: string },
    fetchFn: typeof fetch = fetch,
  ): Promise<{ redirectUrl: string }> {
    const parsedState = verifyOAuthState(params.state);
    if (!parsedState) {
      throw new BadRequestException(
        'Invalid or expired Google OAuth state parameter.',
      );
    }

    if (params.error || !params.code) {
      return {
        redirectUrl: this.getFrontendMeetingsRedirect(
          parsedState.role,
          `calendar_error=${encodeURIComponent(params.error || 'access_denied')}`,
          parsedState.returnOrigin,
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
        `Google token exchange failed for user ${parsedState.userId} (status=${tokenRes.status})`,
      );
      return {
        redirectUrl: this.getFrontendMeetingsRedirect(
          parsedState.role,
          'calendar_error=token_exchange_failed',
          parsedState.returnOrigin,
        ),
      };
    }

    let googleEmail = 'connected-google-account';
    try {
      const profileRes = await fetchFn(GOOGLE_USERINFO_ENDPOINT, {
        headers: { Authorization: `Bearer ${tokenBody.access_token}` },
      });
      if (profileRes.ok) {
        const profile: any = await profileRes.json();
        if (profile?.email) googleEmail = String(profile.email);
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
          encryptedAccessToken: encAccess,
          encryptedRefreshToken: encRefresh ?? null,
          tokenExpiresAt,
          scope: tokenBody.scope ? String(tokenBody.scope) : REQUIRED_SCOPES,
          syncEnabled: true,
          revokedAt: null,
          lastSyncError: null,
        },
        update: {
          googleEmail,
          encryptedAccessToken: encAccess,
          encryptedRefreshToken:
            encRefresh ?? existing?.encryptedRefreshToken ?? null,
          tokenExpiresAt,
          scope: tokenBody.scope ? String(tokenBody.scope) : REQUIRED_SCOPES,
          syncEnabled: true,
          revokedAt: null,
          lastSyncError: null,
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

    // Kick off non-blocking initial sync
    void this.syncUserEventsByUserId(parsedState.userId, fetchFn).catch(() => {});

    return {
      redirectUrl: this.getFrontendMeetingsRedirect(
        parsedState.role,
        'calendar=connected',
        parsedState.returnOrigin,
      ),
    };
  }

  async updateSettings(
    actor: AuthenticatedUser,
    syncEnabled: boolean,
  ) {
    const conn = await this.prisma.googleCalendarConnection.findUnique({
      where: { userId: actor.id },
    });
    if (!conn) {
      throw new BadRequestException('Google Calendar is not connected.');
    }
    await this.prisma.googleCalendarConnection.update({
      where: { id: conn.id },
      data: { syncEnabled },
    });
    return this.getConnectionStatus(actor);
  }

  async disconnect(actor: AuthenticatedUser, fetchFn: typeof fetch = fetch) {
    const conn = await this.prisma.googleCalendarConnection.findUnique({
      where: { userId: actor.id },
    });
    if (!conn) {
      return { disconnected: true };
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

    return { disconnected: true };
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

    const nowPlusBuffer = Date.now() + 60_000;
    if (conn.tokenExpiresAt && conn.tokenExpiresAt.getTime() > nowPlusBuffer) {
      return decryptGoogleToken(conn.encryptedAccessToken);
    }

    const refreshToken = decryptGoogleToken(conn.encryptedRefreshToken);
    if (!refreshToken) {
      await this.prisma.googleCalendarConnection.update({
        where: { id: conn.id },
        data: {
          revokedAt: new Date(),
          syncEnabled: false,
          lastSyncError: 'Missing Google refresh token. Please reconnect your Google account.',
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
      const body: any = await res.json().catch(() => ({}));

      if (!res.ok || !body.access_token) {
        const isRevoked =
          res.status === 400 ||
          res.status === 401 ||
          body?.error === 'invalid_grant';
        await this.prisma.googleCalendarConnection.update({
          where: { id: conn.id },
          data: {
            ...(isRevoked ? { revokedAt: new Date(), syncEnabled: false } : {}),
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
            ? { encryptedRefreshToken: encryptGoogleToken(String(body.refresh_token)) }
            : {}),
          tokenExpiresAt: new Date(Date.now() + expiresIn * 1000),
          lastSyncError: null,
        },
      });
      return newAccess;
    } catch (err: any) {
      await this.prisma.googleCalendarConnection.update({
        where: { id: conn.id },
        data: {
          lastSyncError: err?.message || 'Network error refreshing Google token.',
        },
      });
      return null;
    }
  }

  private async collectUserSyncEvents(userId: string): Promise<SyncCandidateEvent[]> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        role: true,
        timezone: true,
        studentProfile: { select: { id: true } },
        curatorProfile: { select: { id: true } },
        mentorProfile: { select: { id: true } },
      },
    });
    if (!user) return [];

    const tz = user.timezone || 'UTC';
    const events: SyncCandidateEvent[] = [];
    const windowStart = new Date(Date.now() - 7 * 86_400_000);
    const windowEnd = new Date(Date.now() + 180 * 86_400_000);

    // 1. Meetings
    const meetingWhere =
      user.role === UserRole.STUDENT && user.studentProfile
        ? { studentId: user.studentProfile.id }
        : user.role === UserRole.CURATOR && user.curatorProfile
          ? { curatorId: user.curatorProfile.id }
          : user.role === UserRole.MENTOR && user.mentorProfile
            ? { mentorId: user.mentorProfile.id }
            : { createdById: user.id };

    const meetings = await this.prisma.meeting.findMany({
      where: {
        ...meetingWhere,
        scheduledStartAt: { gte: windowStart, lte: windowEnd },
      },
      include: {
        curator: { include: { user: { select: { fullName: true } } } },
        student: { include: { user: { select: { fullName: true } } } },
      },
    });

    for (const m of meetings) {
      const isActive =
        !m.archivedAt &&
        (m.status === MeetingStatus.SCHEDULED ||
          m.status === MeetingStatus.RESCHEDULED);
      events.push({
        entityType: CalendarSyncEntityType.MEETING,
        entityId: m.id,
        active: isActive,
        summary: `WISE Meeting: ${m.title}`,
        description: [
          `Student: ${m.student?.user?.fullName || ''}`,
          `Curator: ${m.curator?.user?.fullName || ''}`,
          m.topic ? `Topic: ${m.topic}` : null,
          m.notes ? `Notes: ${m.notes}` : null,
          m.meetingUrl ? `Link: ${m.meetingUrl}` : null,
        ]
          .filter(Boolean)
          .join('\n'),
        startIso: new Date(m.scheduledStartAt).toISOString(),
        endIso: new Date(m.scheduledEndAt).toISOString(),
        timezone: tz,
      });
    }

    // 2. Deadlines & Assignments for Students
    if (user.role === UserRole.STUDENT && user.studentProfile) {
      const [deadlines, assignments] = await Promise.all([
        this.prisma.deadline.findMany({
          where: {
            studentId: user.studentProfile.id,
            currentDueAt: { gte: windowStart, lte: windowEnd },
          },
        }),
        this.prisma.studentAssignment.findMany({
          where: {
            studentId: user.studentProfile.id,
            currentDeadlineAt: { gte: windowStart, lte: windowEnd },
          },
        }),
      ]);

      for (const d of deadlines) {
        const start = new Date(d.currentDueAt);
        const end = new Date(start.getTime() + 60 * 60_000);
        events.push({
          entityType: CalendarSyncEntityType.DEADLINE,
          entityId: d.id,
          active: !d.archivedAt && !d.isCompleted,
          summary: `WISE Deadline: ${d.title}`,
          description: `Category: ${d.category}${d.notes ? `\n${d.notes}` : ''}`,
          startIso: start.toISOString(),
          endIso: end.toISOString(),
          timezone: tz,
        });
      }

      for (const a of assignments) {
        if (!a.currentDeadlineAt) continue;
        const start = new Date(a.currentDeadlineAt);
        const end = new Date(start.getTime() + 60 * 60_000);
        events.push({
          entityType: CalendarSyncEntityType.ASSIGNMENT,
          entityId: a.id,
          active:
            !a.archivedAt &&
            a.status !== AssignmentStatus.APPROVED &&
            a.status !== AssignmentStatus.REQUIRES_CHECK &&
            a.status !== AssignmentStatus.SUBMITTED &&
            a.status !== AssignmentStatus.UNDER_REVIEW,
          summary: `WISE Task Due: ${a.title}`,
          description: a.instructions || a.description || 'WISE Platform Assignment',
          startIso: start.toISOString(),
          endIso: end.toISOString(),
          timezone: tz,
        });
      }
    }

    return events;
  }

  async syncUserEvents(
    actor: AuthenticatedUser,
    fetchFn: typeof fetch = fetch,
  ) {
    return this.syncUserEventsByUserId(actor.id, fetchFn);
  }

  async syncUserEventsByUserId(
    userId: string,
    fetchFn: typeof fetch = fetch,
  ) {
    const prev = this.activeSyncs.get(userId) || Promise.resolve();
    const runPromise = prev
      .catch(() => {})
      .then(() => this.runSyncUserEvents(userId, fetchFn));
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
  ) {
    const conn = await this.prisma.googleCalendarConnection.findUnique({
      where: { userId },
    });
    if (!conn || !conn.syncEnabled || conn.revokedAt) {
      return { skipped: true, created: 0, updated: 0, cancelled: 0 };
    }

    const accessToken = await this.ensureValidAccessToken(conn.id, fetchFn);
    if (!accessToken) {
      return { skipped: true, created: 0, updated: 0, cancelled: 0 };
    }

    const candidates = await this.collectUserSyncEvents(userId);
    const existingSyncs = await this.prisma.calendarEventSync.findMany({
      where: { connectionId: conn.id },
    });
    const syncMap = new Map(
      existingSyncs.map((s) => [`${s.entityType}:${s.entityId}`, s]),
    );

    let created = 0;
    let updated = 0;
    let cancelled = 0;
    let lastError: string | null = null;
    let authRevoked = false;

    for (const ev of candidates) {
      if (authRevoked) break;
      const key = `${ev.entityType}:${ev.entityId}`;
      const existing = syncMap.get(key);
      const payloadHash = createHash('sha256')
        .update(
          JSON.stringify({
            s: ev.summary,
            d: ev.description,
            st: ev.startIso,
            en: ev.endIso,
            tz: ev.timezone,
          }),
        )
        .digest('hex');

      try {
        if (!ev.active) {
          if (existing && existing.status === CalendarSyncStatus.SYNCED) {
            const delRes = await fetchFn(
              `${GOOGLE_CALENDAR_EVENTS_ENDPOINT}/${encodeURIComponent(existing.googleEventId)}`,
              {
                method: 'DELETE',
                headers: { Authorization: `Bearer ${accessToken}` },
              },
            );
            if (delRes.ok || delRes.status === 404 || delRes.status === 410) {
              await this.prisma.calendarEventSync.update({
                where: { id: existing.id },
                data: {
                  status: CalendarSyncStatus.CANCELLED,
                  lastSyncedAt: new Date(),
                  lastError: null,
                },
              });
              cancelled += 1;
            } else if (delRes.status === 401) {
              authRevoked = true;
              lastError =
                'Google Calendar authorization expired or was revoked. Please reconnect.';
            }
          }
          continue;
        }

        const googleBody = {
          summary: ev.summary,
          description: ev.description,
          start: { dateTime: ev.startIso, timeZone: ev.timezone },
          end: { dateTime: ev.endIso, timeZone: ev.timezone },
          extendedProperties: {
            private: {
              wiseEntityType: ev.entityType,
              wiseEntityId: ev.entityId,
            },
          },
        };

        if (!existing) {
          const createRes = await fetchFn(GOOGLE_CALENDAR_EVENTS_ENDPOINT, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(googleBody),
          });
          if (createRes.ok) {
            const createdJson: any = await createRes.json();
            await this.prisma.calendarEventSync.create({
              data: {
                connectionId: conn.id,
                entityType: ev.entityType,
                entityId: ev.entityId,
                googleEventId: String(createdJson.id),
                lastSyncedHash: payloadHash,
                status: CalendarSyncStatus.SYNCED,
                lastSyncedAt: new Date(),
              },
            });
            created += 1;
          } else if (createRes.status === 401) {
            authRevoked = true;
            lastError =
              'Google Calendar authorization expired or was revoked. Please reconnect.';
          } else {
            lastError = `Google Calendar create error (${createRes.status})`;
          }
        } else if (
          existing.lastSyncedHash !== payloadHash ||
          existing.status !== CalendarSyncStatus.SYNCED
        ) {
          const patchRes = await fetchFn(
            `${GOOGLE_CALENDAR_EVENTS_ENDPOINT}/${encodeURIComponent(existing.googleEventId)}`,
            {
              method: 'PATCH',
              headers: {
                Authorization: `Bearer ${accessToken}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify(googleBody),
            },
          );
          if (patchRes.ok) {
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
          } else if (patchRes.status === 404 || patchRes.status === 410) {
            // Re-create if user manually deleted the Google Calendar copy
            const recreateRes = await fetchFn(GOOGLE_CALENDAR_EVENTS_ENDPOINT, {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${accessToken}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify(googleBody),
            });
            if (recreateRes.ok) {
              const createdJson: any = await recreateRes.json();
              await this.prisma.calendarEventSync.update({
                where: { id: existing.id },
                data: {
                  googleEventId: String(createdJson.id),
                  lastSyncedHash: payloadHash,
                  status: CalendarSyncStatus.SYNCED,
                  lastSyncedAt: new Date(),
                  lastError: null,
                },
              });
              created += 1;
            } else if (recreateRes.status === 401) {
              authRevoked = true;
              lastError =
                'Google Calendar authorization expired or was revoked. Please reconnect.';
            }
          } else if (patchRes.status === 401) {
            authRevoked = true;
            lastError =
              'Google Calendar authorization expired or was revoked. Please reconnect.';
          } else {
            lastError = `Google Calendar update error (${patchRes.status})`;
          }
        }
      } catch (err: any) {
        lastError = err?.message || 'Google Calendar sync failed.';
      }
    }

    await this.prisma.googleCalendarConnection.update({
      where: { id: conn.id },
      data: {
        lastSyncAt: new Date(),
        lastSyncError: lastError,
        ...(authRevoked ? { revokedAt: new Date(), syncEnabled: false } : {}),
      },
    });

    return { skipped: false, created, updated, cancelled, lastError };
  }

  /**
   * Fire-and-forget helper called when WISE meetings/deadlines/assignments change.
   * Never throws or delays primary WISE requests.
   */
  triggerNonBlockingSyncForUsers(userIds: Array<string | null | undefined>) {
    const unique = Array.from(new Set(userIds.filter((x): x is string => Boolean(x))));
    for (const uid of unique) {
      void this.syncUserEventsByUserId(uid).catch((err) => {
        this.logger.warn(`Async Google Calendar sync error for ${uid}: ${err?.message}`);
      });
    }
  }
}
