import { BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ApplicationStatus,
  AssignmentStatus,
  CalendarSyncEntityType,
  CalendarSyncStatus,
  GoalStatus,
  MeetingStatus,
  MilestoneStatus,
  RequirementStatus,
  StaffTaskStatus,
  StudentRequestStatus,
  UserRole,
} from '@prisma/client';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import {
  resolveCalendarEventRecipients,
  resolveConnectedStaffRecipientsForStudent,
} from './calendar-recipient.resolver';
import { DEFAULT_REMINDER_PREFERENCES } from './calendar-sync.types';
import {
  addDaysToDateOnly,
  buildGoogleCalendarEventBody,
  formatDateOnlyInTimezone,
  isDateOnlyTimestamp,
  normalizeIanaTimezone,
  validateAndNormalizeReminderPreferences,
} from './calendar-sync.utils';
import { GoogleCalendarClient } from './google-calendar.client';
import { GoogleCalendarController } from './google-calendar.controller';
import {
  decryptGoogleToken,
  encryptGoogleToken,
  verifyOAuthState,
} from './google-calendar.crypto';
import { GoogleCalendarService } from './google-calendar.service';

function makeActor(
  overrides: Partial<AuthenticatedUser> & { id: string; role: UserRole },
): AuthenticatedUser {
  return {
    email: `${overrides.id}@wise.test`,
    fullName: overrides.id,
    timezone: 'UTC',
    studentProfileId:
      overrides.role === UserRole.STUDENT ? `sp-${overrides.id}` : null,
    curatorProfileId:
      overrides.role === UserRole.CURATOR ? `cp-${overrides.id}` : null,
    mentorProfileId:
      overrides.role === UserRole.MENTOR ? `mp-${overrides.id}` : null,
    ...overrides,
  };
}

function makeConfig(overrides: Record<string, string> = {}): ConfigService {
  const map: Record<string, string> = {
    GOOGLE_CLIENT_ID: 'test-client-id.apps.googleusercontent.com',
    GOOGLE_CLIENT_SECRET: 'test-client-secret',
    GOOGLE_REDIRECT_URI:
      'https://api.wise.edu/api/v1/integrations/google-calendar/callback',
    FRONTEND_ORIGIN: 'https://wise.edu,http://localhost:3000',
    PORT: '4000',
    API_PREFIX: 'api/v1',
    ...overrides,
  };
  return {
    get: jest.fn((key: string) => map[key]),
  } as unknown as ConfigService;
}

interface MockDbState {
  users: Record<string, any>;
  connections: Record<string, any>; // keyed by userId
  syncedEvents: Map<string, any>; // keyed by `${connectionId}::${entityType}::${entityId}::${eventPurpose}`
  meetings: any[];
  assignments: any[];
  staffTasks: any[];
  followUpTasks: any[];
  studentRequests: any[];
  testScores: any[];
  applications: any[];
  requirements: any[];
  deadlines: any[];
  goals: any[];
  milestones: any[];
  curatorAssignments: any[];
  mentorAssignments: any[];
  activityLogs: any[];
}

function matchesIdFilter(actual: string | null | undefined, filter: any): boolean {
  if (!filter) return true;
  if (typeof filter === 'string') return actual === filter;
  if (Array.isArray(filter.in)) return filter.in.includes(actual);
  return true;
}

function createMockPrisma(initial?: Partial<MockDbState>) {
  const state: MockDbState = {
    users: {},
    connections: {},
    syncedEvents: new Map(),
    meetings: [],
    assignments: [],
    staffTasks: [],
    followUpTasks: [],
    studentRequests: [],
    testScores: [],
    applications: [],
    requirements: [],
    deadlines: [],
    goals: [],
    milestones: [],
    curatorAssignments: [],
    mentorAssignments: [],
    activityLogs: [],
    ...initial,
  };

  const syncKey = (
    connectionId: string,
    entityType: string,
    entityId: string,
    eventPurpose = 'PRIMARY',
  ) => `${connectionId}::${entityType}::${entityId}::${eventPurpose}`;

  const prisma: any = {
    _state: state,
    $transaction: jest.fn(async (cb: any) => cb(prisma)),
    activityLog: {
      create: jest.fn(async ({ data }: any) => {
        state.activityLogs.push(data);
        return data;
      }),
    },
    user: {
      findUnique: jest.fn(async ({ where }: any) => state.users[where.id] ?? null),
    },
    studentProfile: {
      findUnique: jest.fn(async ({ where }: any) => {
        const u = Object.values(state.users).find(
          (usr: any) => usr.studentProfile?.id === where.id,
        );
        return u ? { userId: u.id } : null;
      }),
      findMany: jest.fn(async () =>
        Object.values(state.users)
          .filter((usr: any) => Boolean(usr.studentProfile?.id))
          .map((usr: any) => ({
            id: usr.studentProfile.id,
            user: { fullName: usr.fullName || usr.id, email: usr.email },
          })),
      ),
    },
    curatorStudentAssignment: {
      findMany: jest.fn(async ({ where }: any) =>
        state.curatorAssignments
          .filter((ca) => {
            if (where?.curatorId && ca.curatorId !== where.curatorId) return false;
            if (where?.studentId && ca.studentId !== where.studentId) return false;
            if (where?.isActive !== undefined && ca.isActive !== where.isActive) {
              return false;
            }
            return true;
          })
          .map((ca) => {
            const stuUser = Object.values(state.users).find(
              (u: any) => u.studentProfile?.id === ca.studentId,
            );
            const curUser = Object.values(state.users).find(
              (u: any) => u.curatorProfile?.id === ca.curatorId,
            );
            return {
              ...ca,
              student: {
                id: ca.studentId,
                user: {
                  fullName: stuUser?.fullName || ca.studentId,
                  email: stuUser?.email || '',
                },
              },
              curator: curUser ? { userId: curUser.id } : null,
            };
          }),
      ),
    },
    mentorStudentAssignment: {
      findMany: jest.fn(async ({ where }: any) =>
        state.mentorAssignments
          .filter((ma) => {
            if (where?.mentorId && ma.mentorId !== where.mentorId) return false;
            if (where?.studentId && ma.studentId !== where.studentId) return false;
            if (where?.isActive !== undefined && ma.isActive !== where.isActive) {
              return false;
            }
            return true;
          })
          .map((ma) => {
            const stuUser = Object.values(state.users).find(
              (u: any) => u.studentProfile?.id === ma.studentId,
            );
            const menUser = Object.values(state.users).find(
              (u: any) => u.mentorProfile?.id === ma.mentorId,
            );
            return {
              ...ma,
              student: {
                id: ma.studentId,
                user: {
                  fullName: stuUser?.fullName || ma.studentId,
                  email: stuUser?.email || '',
                },
              },
              mentor: menUser ? { userId: menUser.id } : null,
            };
          }),
      ),
    },
    curatorProfile: {
      findUnique: jest.fn(async ({ where }: any) => {
        const usr = Object.values(state.users).find(
          (u: any) => u.curatorProfile?.id === where?.id,
        );
        return usr ? { userId: usr.id } : null;
      }),
      findMany: jest.fn(async ({ where }: any) => {
        const ids = where?.id?.in ?? [];
        return Object.values(state.users)
          .filter((usr: any) => ids.includes(usr.curatorProfile?.id))
          .map((usr: any) => ({ userId: usr.id }));
      }),
    },
    mentorProfile: {
      findUnique: jest.fn(async ({ where }: any) => {
        const usr = Object.values(state.users).find(
          (u: any) => u.mentorProfile?.id === where?.id,
        );
        return usr ? { userId: usr.id } : null;
      }),
      findMany: jest.fn(async ({ where }: any) => {
        const ids = where?.id?.in ?? [];
        return Object.values(state.users)
          .filter((usr: any) => ids.includes(usr.mentorProfile?.id))
          .map((usr: any) => ({ userId: usr.id }));
      }),
    },
    googleCalendarConnection: {
      findUnique: jest.fn(async ({ where }: any) => {
        const conn = where.userId
          ? (state.connections[where.userId] ?? null)
          : (Object.values(state.connections).find(
              (c: any) => c.id === where.id,
            ) ?? null);
        if (!conn) return null;
        const syncedCount = Array.from(state.syncedEvents.values()).filter(
          (e) =>
            e.connectionId === conn.id &&
            e.status === CalendarSyncStatus.SYNCED,
        ).length;
        return {
          ...conn,
          _count: { syncedEvents: syncedCount },
        };
      }),
      findMany: jest.fn(async ({ where }: any) =>
        Object.values(state.connections).filter((c: any) => {
          if (where?.syncEnabled !== undefined && c.syncEnabled !== where.syncEnabled) {
            return false;
          }
          if (where?.revokedAt === null && c.revokedAt !== null) return false;
          if (where?.user?.role) {
            const u = state.users[c.userId];
            if (!u || u.role !== where.user.role) return false;
          }
          return true;
        }),
      ),
      create: jest.fn(async ({ data }: any) => {
        const key = syncKey(
          data.connectionId,
          data.entityType,
          data.entityId,
          data.eventPurpose ?? 'PRIMARY',
        );
        const created = {
          id: `ev-sync-${state.syncedEvents.size + 1}`,
          eventPurpose: 'PRIMARY',
          ...data,
        };
        state.syncedEvents.set(key, created);
        return created;
      }),
      upsert: jest.fn(async ({ where, create, update }: any) => {
        const existing = state.connections[where.userId];
        if (existing) {
          const updated = { ...existing, ...update, updatedAt: new Date() };
          state.connections[where.userId] = updated;
          return updated;
        }
        const created = {
          id: `conn-${where.userId}`,
          calendarId: 'primary',
          enabledCategories: null,
          reminderPreferences: null,
          lastSyncAt: null,
          lastSyncError: null,
          lastErrorAt: null,
          lastErrorCode: null,
          revokedAt: null,
          createdAt: new Date(),
          ...create,
        };
        state.connections[where.userId] = created;
        return created;
      }),
      update: jest.fn(async ({ where, data }: any) => {
        const entry = Object.values(state.connections).find(
          (c: any) => c.id === where.id || c.userId === where.userId,
        );
        if (!entry) throw new Error('Connection not found');
        Object.assign(entry, data);
        return entry;
      }),
      delete: jest.fn(async ({ where }: any) => {
        const entry = Object.values(state.connections).find(
          (c: any) => c.id === where.id || c.userId === where.userId,
        );
        if (entry) {
          delete state.connections[entry.userId];
          for (const [k, ev] of state.syncedEvents.entries()) {
            if (ev.connectionId === entry.id) state.syncedEvents.delete(k);
          }
        }
        return entry;
      }),
    },
    calendarEventSync: {
      findMany: jest.fn(async ({ where }: any) =>
        Array.from(state.syncedEvents.values()).filter((e) => {
          if (where?.connectionId && e.connectionId !== where.connectionId) return false;
          if (where?.status && e.status !== where.status) return false;
          return true;
        }),
      ),
      count: jest.fn(async ({ where }: any) =>
        Array.from(state.syncedEvents.values()).filter((e) => {
          if (where?.connectionId && e.connectionId !== where.connectionId) return false;
          if (where?.status && e.status !== where.status) return false;
          return true;
        }).length,
      ),
      create: jest.fn(async ({ data }: any) => {
        const key = syncKey(
          data.connectionId,
          data.entityType,
          data.entityId,
          data.eventPurpose ?? 'PRIMARY',
        );
        const created = {
          id: `ev-sync-${state.syncedEvents.size + 1}`,
          eventPurpose: 'PRIMARY',
          ...data,
        };
        state.syncedEvents.set(key, created);
        return created;
      }),
      upsert: jest.fn(async ({ where, create, update }: any) => {
        const composite = where.connectionId_entityType_entityId_eventPurpose;
        const key = syncKey(
          composite.connectionId,
          composite.entityType,
          composite.entityId,
          composite.eventPurpose,
        );
        const existing = state.syncedEvents.get(key);
        const next = existing
          ? { ...existing, ...update }
          : { id: `ev-sync-${state.syncedEvents.size + 1}`, ...create };
        state.syncedEvents.set(key, next);
        return next;
      }),
      update: jest.fn(async ({ where, data }: any) => {
        for (const [k, ev] of state.syncedEvents.entries()) {
          if (ev.id === where.id) {
            const next = { ...ev, ...data };
            state.syncedEvents.set(k, next);
            return next;
          }
        }
        throw new Error('CalendarEventSync not found');
      }),
    },
    meeting: {
      findMany: jest.fn(async ({ where }: any) =>
        state.meetings.filter((m) => {
          if (where?.archivedAt === null && m.archivedAt) return false;
          if (where?.studentId && !matchesIdFilter(m.studentId, where.studentId)) {
            return false;
          }
          if (where?.curatorId && m.curatorId !== where.curatorId) return false;
          if (where?.mentorId && m.mentorId !== where.mentorId) return false;
          if (where?.createdById && m.createdById !== where.createdById) return false;
          if (where?.OR) {
            return where.OR.some((clause: any) => {
              if (clause.studentId && matchesIdFilter(m.studentId, clause.studentId)) {
                return true;
              }
              if (clause.curatorId && m.curatorId === clause.curatorId) return true;
              if (clause.mentorId && m.mentorId === clause.mentorId) return true;
              if (clause.createdById && m.createdById === clause.createdById) return true;
              if (
                clause.participants?.some?.userId &&
                (m.participants || []).some(
                  (p: any) => p.userId === clause.participants.some.userId,
                )
              ) {
                return true;
              }
              return false;
            });
          }
          return true;
        }),
      ),
    },
    studentAssignment: {
      findMany: jest.fn(async ({ where }: any) =>
        state.assignments.filter((a) => {
          if (!matchesIdFilter(a.studentId, where?.studentId)) return false;
          if (where?.archivedAt === null && a.archivedAt) return false;
          return true;
        }),
      ),
    },
    meetingStaffTask: {
      findMany: jest.fn(async ({ where }: any) =>
        state.staffTasks.filter((t) => {
          if (where?.ownerUserId && t.ownerUserId !== where.ownerUserId) return false;
          if (where?.archivedAt === null && t.archivedAt) return false;
          if (where?.dueAt?.not === null && !t.dueAt) return false;
          if (where?.meetingId === null && t.meetingId !== null) return false;
          if (where?.meetingId?.not === null && t.meetingId === null) return false;
          return true;
        }),
      ),
    },
    meetingFollowUpTask: {
      findMany: jest.fn(async ({ where }: any) =>
        state.followUpTasks.filter((t) => {
          if (!matchesIdFilter(t.studentId, where?.studentId)) return false;
          if (where?.archivedAt === null && t.archivedAt) return false;
          if (where?.isPublished === true && !t.isPublished) return false;
          if (where?.dueAt?.not === null && !t.dueAt) return false;
          if (where?.isStudentVisible === true && !t.isStudentVisible) return false;
          if (where?.meeting?.workspacePublished === true && !t.meeting?.workspacePublished) {
            return false;
          }
          return true;
        }),
      ),
    },
    studentRequest: {
      findMany: jest.fn(async ({ where }: any) =>
        state.studentRequests.filter((r) => {
          if (where?.archivedAt === null && r.archivedAt) return false;
          if (where?.deadlineAt?.not === null && !r.deadlineAt) return false;
          if (where?.curatorId && r.curatorId !== where.curatorId) return false;
          if (where?.mentorId && r.mentorId !== where.mentorId) return false;
          if (where?.OR) {
            const matchedOr = where.OR.some((clause: any) => {
              if (clause.targetRole !== undefined && clause.curatorId === undefined) {
                return r.targetRole === clause.targetRole;
              }
              if (clause.targetRole === null && clause.curatorId === null) {
                return r.targetRole === null && r.curatorId === null;
              }
              return false;
            });
            if (!matchedOr) return false;
          }
          return true;
        }),
      ),
    },
    testScore: {
      findMany: jest.fn(async ({ where }: any) =>
        state.testScores.filter((e) => {
          if (!matchesIdFilter(e.studentId, where?.studentId)) return false;
          if (where?.archivedAt === null && e.archivedAt) return false;
          return Boolean(e.testDate || e.registrationDate);
        }),
      ),
    },
    universityApplication: {
      findMany: jest.fn(async ({ where }: any) =>
        state.applications.filter((a) => {
          if (!matchesIdFilter(a.studentId, where?.studentId)) return false;
          if (where?.archivedAt === null && a.archivedAt) return false;
          if (where?.deadlineAt?.not === null && !a.deadlineAt) return false;
          return true;
        }),
      ),
    },
    applicationRequirement: {
      findMany: jest.fn(async ({ where }: any) =>
        state.requirements.filter((r) => {
          if (where?.archivedAt === null && r.archivedAt) return false;
          if (where?.dueAt?.not === null && !r.dueAt) return false;
          if (!matchesIdFilter(r.application?.studentId, where?.application?.studentId)) {
            return false;
          }
          return true;
        }),
      ),
    },
    deadline: {
      findMany: jest.fn(async ({ where }: any) =>
        state.deadlines.filter((d) => {
          if (!matchesIdFilter(d.studentId, where?.studentId)) return false;
          if (where?.archivedAt === null && d.archivedAt) return false;
          if (where?.assignmentId === null && d.assignmentId !== null) return false;
          return true;
        }),
      ),
    },
    goal: {
      findMany: jest.fn(async ({ where }: any) =>
        state.goals.filter((g) => {
          if (!matchesIdFilter(g.studentId, where?.studentId)) return false;
          if (where?.archivedAt === null && g.archivedAt) return false;
          if (where?.targetDate?.not === null && !g.targetDate) return false;
          return true;
        }),
      ),
    },
    goalMilestone: {
      findMany: jest.fn(async ({ where }: any) =>
        state.milestones.filter((m) => {
          if (where?.archivedAt === null && m.archivedAt) return false;
          if (where?.dueAt?.not === null && !m.dueAt) return false;
          if (!matchesIdFilter(m.goal?.studentId, where?.goal?.studentId)) {
            return false;
          }
          return true;
        }),
      ),
    },
  };

  return prisma;
}

function seedConnectedUser(
  prisma: any,
  user: {
    id: string;
    role: UserRole;
    email: string;
    timezone?: string;
    syncEnabled?: boolean;
    enabledCategories?: Record<string, boolean> | null;
    reminderPreferences?: Record<string, any[]> | null;
    tokenExpiresAt?: Date;
  },
) {
  prisma._state.users[user.id] = {
    id: user.id,
    role: user.role,
    email: user.email,
    timezone: user.timezone ?? 'UTC',
    studentProfile:
      user.role === UserRole.STUDENT ? { id: `sp-${user.id}` } : null,
    curatorProfile:
      user.role === UserRole.CURATOR ? { id: `cp-${user.id}` } : null,
    mentorProfile:
      user.role === UserRole.MENTOR ? { id: `mp-${user.id}` } : null,
  };
  prisma._state.connections[user.id] = {
    id: `conn-${user.id}`,
    userId: user.id,
    googleEmail: user.email,
    googleAccountId: `gid-${user.id}`,
    calendarId: 'primary',
    encryptedAccessToken: encryptGoogleToken(`access-${user.id}`),
    encryptedRefreshToken: encryptGoogleToken(`refresh-${user.id}`),
    tokenExpiresAt: user.tokenExpiresAt ?? new Date(Date.now() + 3600_000),
    scope:
      'https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/userinfo.email',
    syncEnabled: user.syncEnabled ?? true,
    enabledCategories: user.enabledCategories ?? null,
    reminderPreferences: user.reminderPreferences ?? null,
    lastSyncAt: null,
    lastSyncError: null,
    lastErrorAt: null,
    lastErrorCode: null,
    revokedAt: null,
    createdAt: new Date(),
  };
}

describe('WISE Full Automatic Google Calendar Synchronization & Native Reminders', () => {
  const fastRetry = { maxAttempts: 1, baseDelayMs: 1, sleepFn: async () => {} };

  afterEach(() => {
    jest.restoreAllMocks();
  });

  // =========================================================================
  // 1. CONNECTION, OAUTH, TOKEN PROTECTION & DISCONNECT / RECONNECT
  // =========================================================================
  describe('Connection, OAuth Security & Token Protection', () => {
    it('never exposes tokens in status DTO, encrypts tokens at rest, and declares private no-store cache headers', async () => {
      const prisma = createMockPrisma();
      seedConnectedUser(prisma, {
        id: 'stu-1',
        role: UserRole.STUDENT,
        email: 'amina@gmail.com',
      });
      const service = new GoogleCalendarService(prisma, makeConfig());
      const controller = new GoogleCalendarController(service);

      const actor = makeActor({
        id: 'stu-1',
        role: UserRole.STUDENT,
        email: 'amina@gmail.com',
      });
      const status = await controller.getStatus(actor);

      // Verify @Header metadata on controller includes Cache-Control: private, no-store
      const headersMeta = Reflect.getMetadata(
        '__headers__',
        GoogleCalendarController.prototype.getStatus,
      );
      expect(headersMeta).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            name: 'Cache-Control',
            value: 'private, no-store, max-age=0',
          }),
        ]),
      );

      expect(status.connected).toBe(true);
      expect(status.connectedEmail).toBe('amina@gmail.com');
      expect(status.connectionStatus).toBe('CONNECTED');
      const serialized = JSON.stringify(status);
      expect(serialized).not.toContain('access-stu-1');
      expect(serialized).not.toContain('refresh-stu-1');
      expect(serialized).not.toContain('encryptedAccessToken');
      expect(serialized).not.toContain('encryptedRefreshToken');
      expect(
        decryptGoogleToken(
          prisma._state.connections['stu-1'].encryptedRefreshToken,
        ),
      ).toBe('refresh-stu-1');
    });

    it('rejects tampered OAuth state and open redirects while preserving allowlisted returnPath', () => {
      const prisma = createMockPrisma();
      const service = new GoogleCalendarService(prisma, makeConfig());
      const actor = makeActor({
        id: 'cur-1',
        role: UserRole.CURATOR,
        email: 'cur@gmail.com',
      });

      const { authUrl } = service.buildConnectUrl(
        actor,
        'https://wise.edu',
        '/profile/curator',
      );
      const parsed = new URL(authUrl);
      expect(parsed.searchParams.get('login_hint')).toBe('cur@gmail.com');
      expect(parsed.searchParams.get('access_type')).toBe('offline');
      const stateToken = parsed.searchParams.get('state')!;
      const verified = verifyOAuthState(stateToken);
      expect(verified?.userId).toBe('cur-1');
      expect(verified?.returnPath).toBe('/profile/curator');

      // Tampered signature must fail
      expect(verifyOAuthState(`${stateToken}tampered`)).toBeNull();

      // Open redirect or cross-role path must fall back to role's safe default
      const evilRedirect = service.getFrontendMeetingsRedirect(
        UserRole.CURATOR,
        'calendar=connected',
        'https://evil.attacker.com',
        '/admin/settings',
      );
      expect(evilRedirect).toBe(
        'https://wise.edu/curator/meetings?calendar=connected',
      );
    });

    it('refreshes expired access token automatically and marks REAUTH_REQUIRED on revoked refresh token', async () => {
      const prisma = createMockPrisma();
      seedConnectedUser(prisma, {
        id: 'stu-1',
        role: UserRole.STUDENT,
        email: 'amina@gmail.com',
        tokenExpiresAt: new Date(Date.now() - 60_000), // expired
      });
      const futureDeadline = new Date(Date.now() + 3 * 86_400_000);
      prisma._state.assignments.push({
        id: 'asg-1',
        studentId: 'sp-stu-1',
        title: 'Motivation Letter',
        status: AssignmentStatus.IN_PROGRESS,
        currentDeadlineAt: futureDeadline,
        archivedAt: null,
        category: { name: 'Essays' },
        assignedBy: { role: UserRole.CURATOR },
      });

      let refreshCalls = 0;
      let createCalls = 0;
      const mockFetch = jest.fn(async (url: any, init?: any) => {
        const u = String(url);
        if (u.includes('oauth2.googleapis.com/token')) {
          refreshCalls += 1;
          return {
            ok: true,
            status: 200,
            json: async () => ({
              access_token: 'fresh-access-token',
              expires_in: 3600,
            }),
          } as any;
        }
        if (u.includes('/calendars/primary/events') && init?.method === 'POST') {
          createCalls += 1;
          expect(init.headers.Authorization).toBe('Bearer fresh-access-token');
          return {
            ok: true,
            status: 200,
            json: async () => ({ id: 'gcal-ev-1' }),
          } as any;
        }
        return { ok: true, status: 200, json: async () => ({}) } as any;
      }) as unknown as typeof fetch;

      const service = new GoogleCalendarService(prisma, makeConfig());
      const res = await service.syncUserEventsByUserId(
        'stu-1',
        mockFetch,
        fastRetry,
      );
      expect(refreshCalls).toBe(1);
      expect(createCalls).toBe(1);
      expect(res.created).toBe(1);

      // Now simulate revoked refresh token (invalid_grant)
      prisma._state.connections['stu-1'].tokenExpiresAt = new Date(
        Date.now() - 60_000,
      );
      const revokedFetch = jest.fn(async () => ({
        ok: false,
        status: 400,
        json: async () => ({ error: 'invalid_grant' }),
        text: async () => '{"error":"invalid_grant"}',
      })) as unknown as typeof fetch;

      const revokedRes = await service.syncUserEventsByUserId(
        'stu-1',
        revokedFetch,
        fastRetry,
      );
      expect(revokedRes.skipped).toBe(true);

      const statusAfter = await service.getConnectionStatus(
        makeActor({ id: 'stu-1', role: UserRole.STUDENT }),
      );
      expect(statusAfter.reauthorizationRequired).toBe(true);
      expect(statusAfter.connectionStatus).toBe('REAUTH_REQUIRED');
    });

    it('preserves existing Google events on default disconnect and removes WISE events only when explicitly requested', async () => {
      const prisma = createMockPrisma();
      seedConnectedUser(prisma, {
        id: 'stu-1',
        role: UserRole.STUDENT,
        email: 'amina@gmail.com',
      });
      prisma._state.syncedEvents.set(
        'conn-stu-1::ASSIGNMENT::asg-1::PRIMARY',
        {
          id: 'sync-1',
          connectionId: 'conn-stu-1',
          entityType: CalendarSyncEntityType.ASSIGNMENT,
          entityId: 'asg-1',
          eventPurpose: 'PRIMARY',
          googleCalendarId: 'primary',
          googleEventId: 'g-ev-1',
          status: CalendarSyncStatus.SYNCED,
        },
      );

      const deletedUrls: string[] = [];
      let revokeCalled = false;
      const mockFetch = jest.fn(async (url: any, init?: any) => {
        const u = String(url);
        if (u.includes('/revoke')) revokeCalled = true;
        if (init?.method === 'DELETE') deletedUrls.push(u);
        return { ok: true, status: 200, json: async () => ({}) } as any;
      }) as unknown as typeof fetch;

      const service = new GoogleCalendarService(prisma, makeConfig());
      const actor = makeActor({ id: 'stu-1', role: UserRole.STUDENT });

      // Default disconnect preserves existing events
      const res1 = await service.disconnect(actor, mockFetch, {
        removeSyncedEvents: false,
      });
      expect(res1.disconnected).toBe(true);
      expect(res1.removedEventsCount).toBe(0);
      expect(revokeCalled).toBe(true);
      expect(deletedUrls).toHaveLength(0);

      // Re-seed and explicitly request removal of WISE-created events
      seedConnectedUser(prisma, {
        id: 'stu-1',
        role: UserRole.STUDENT,
        email: 'amina@gmail.com',
      });
      prisma._state.syncedEvents.set(
        'conn-stu-1::ASSIGNMENT::asg-1::PRIMARY',
        {
          id: 'sync-2',
          connectionId: 'conn-stu-1',
          entityType: CalendarSyncEntityType.ASSIGNMENT,
          entityId: 'asg-1',
          eventPurpose: 'PRIMARY',
          googleCalendarId: 'primary',
          googleEventId: 'g-ev-2',
          status: CalendarSyncStatus.SYNCED,
        },
      );
      const res2 = await service.disconnect(actor, mockFetch, {
        removeSyncedEvents: true,
      });
      expect(res2.removedEventsCount).toBe(1);
      expect(deletedUrls.some((u) => u.includes('g-ev-2'))).toBe(true);
    });
  });

  // =========================================================================
  // 2. OWNERSHIP ISOLATION ACROSS ASSIGNMENTS, STAFF TASKS, REQUESTS & FOLLOW-UPS
  // =========================================================================
  describe('Business Ownership & Role-Based Synchronization', () => {
    it('syncs student assignments (created by Curator/Mentor/Admin) ONLY to Student calendar, handles updates/removal/completion', async () => {
      const prisma = createMockPrisma();
      seedConnectedUser(prisma, { id: 'stu-1', role: UserRole.STUDENT, email: 'stu@gmail.com' });
      seedConnectedUser(prisma, { id: 'cur-1', role: UserRole.CURATOR, email: 'cur@gmail.com' });
      seedConnectedUser(prisma, { id: 'men-1', role: UserRole.MENTOR, email: 'men@gmail.com' });
      seedConnectedUser(prisma, { id: 'adm-1', role: UserRole.ADMIN, email: 'adm@gmail.com' });

      const deadline1 = new Date(Date.now() + 4 * 86_400_000);
      prisma._state.assignments.push(
        {
          id: 'asg-cur',
          studentId: 'sp-stu-1',
          title: 'Essay Draft',
          status: AssignmentStatus.ASSIGNED,
          currentDeadlineAt: deadline1,
          archivedAt: null,
          assignedBy: { role: UserRole.CURATOR },
        },
        {
          id: 'asg-men',
          studentId: 'sp-stu-1',
          title: 'University Research',
          status: AssignmentStatus.IN_PROGRESS,
          currentDeadlineAt: deadline1,
          archivedAt: null,
          assignedBy: { role: UserRole.MENTOR },
        },
        {
          id: 'asg-adm',
          studentId: 'sp-stu-1',
          title: 'Admin Homework',
          status: AssignmentStatus.ASSIGNED,
          currentDeadlineAt: deadline1,
          archivedAt: null,
          assignedBy: { role: UserRole.ADMIN },
        },
        {
          id: 'asg-nodate',
          studentId: 'sp-stu-1',
          title: 'No Deadline Task',
          status: AssignmentStatus.ASSIGNED,
          currentDeadlineAt: null,
          archivedAt: null,
          assignedBy: { role: UserRole.CURATOR },
        },
      );

      const eventsByToken: Record<
        string,
        Array<{ method: string; id?: string; body?: any }>
      > = {};
      let counter = 1;
      const mockFetch = jest.fn(async (_url: any, init?: any) => {
        const auth = init?.headers?.Authorization || '';
        const method = init?.method || 'GET';
        const body = init?.body ? JSON.parse(init.body) : undefined;
        eventsByToken[auth] = eventsByToken[auth] || [];
        const id = `g-${counter++}`;
        eventsByToken[auth].push({ method, id, body });
        return { ok: true, status: 200, json: async () => ({ id }) } as any;
      }) as unknown as typeof fetch;

      const service = new GoogleCalendarService(prisma, makeConfig());

      // Student receives all 3 assignments with deadlines (not the one without deadline)
      const stuRes = await service.syncUserEventsByUserId('stu-1', mockFetch, fastRetry);
      expect(stuRes.created).toBe(3);

      // Unassigned Curator and Mentor receive ZERO of this student's homework events;
      // Admin has global visibility and receives all 3 student assignments via independent STUDENT_ACADEMIC mappings!
      expect((await service.syncUserEventsByUserId('cur-1', mockFetch, fastRetry)).created).toBe(0);
      expect((await service.syncUserEventsByUserId('men-1', mockFetch, fastRetry)).created).toBe(0);
      expect((await service.syncUserEventsByUserId('adm-1', mockFetch, fastRetry)).created).toBe(3);

      // Duplicate sync without changes sends ZERO Google API updates (hash idempotency)
      const beforeCalls = eventsByToken['Bearer access-stu-1'].length;
      const dupRes = await service.syncUserEventsByUserId('stu-1', mockFetch, fastRetry);
      expect(dupRes.created).toBe(0);
      expect(dupRes.updated).toBe(0);
      expect(eventsByToken['Bearer access-stu-1'].length).toBe(beforeCalls);

      // Update title + deadline -> PATCHes existing event without creating duplicates
      prisma._state.assignments[0].title = 'Essay Draft v2';
      prisma._state.assignments[0].currentDeadlineAt = new Date(
        Date.now() + 6 * 86_400_000,
      );
      const updRes = await service.syncUserEventsByUserId('stu-1', mockFetch, fastRetry);
      expect(updRes.updated).toBe(1);
      expect(updRes.created).toBe(0);

      // Mark as APPROVED (completed) -> cancels future reminder event; archive another -> deletes stale event
      prisma._state.assignments[0].status = AssignmentStatus.APPROVED;
      prisma._state.assignments[1].archivedAt = new Date();
      const cleanRes = await service.syncUserEventsByUserId('stu-1', mockFetch, fastRetry);
      expect(cleanRes.cancelled).toBe(2);
    });

    it('isolates personal staff tasks and private meeting follow-ups strictly to their owner, and handles Student Request reassignment', async () => {
      const prisma = createMockPrisma();
      seedConnectedUser(prisma, { id: 'stu-1', role: UserRole.STUDENT, email: 'stu@gmail.com' });
      seedConnectedUser(prisma, { id: 'cur-1', role: UserRole.CURATOR, email: 'cur1@gmail.com' });
      seedConnectedUser(prisma, { id: 'cur-2', role: UserRole.CURATOR, email: 'cur2@gmail.com' });
      seedConnectedUser(prisma, { id: 'men-1', role: UserRole.MENTOR, email: 'men1@gmail.com' });
      seedConnectedUser(prisma, { id: 'adm-1', role: UserRole.ADMIN, email: 'adm@gmail.com' });

      const future = new Date(Date.now() + 5 * 86_400_000);

      // Curator 1 personal task + private meeting follow-up
      prisma._state.staffTasks.push(
        {
          id: 'st-cur1',
          ownerUserId: 'cur-1',
          meetingId: null,
          title: 'Curator Personal Checklist',
          description: 'PRIVATE SECRET NOTE',
          priority: 'HIGH',
          status: StaffTaskStatus.PENDING,
          dueAt: future,
          archivedAt: null,
          student: { user: { fullName: 'Amina' } },
          meeting: null,
        },
        {
          id: 'mf-cur1',
          ownerUserId: 'cur-1',
          meetingId: 'mtg-1',
          title: 'Private Follow-up after Meeting',
          description: 'CONFIDENTIAL STAFF FEEDBACK',
          priority: 'MEDIUM',
          status: StaffTaskStatus.IN_PROGRESS,
          dueAt: future,
          archivedAt: null,
          student: { user: { fullName: 'Amina' } },
          meeting: { title: 'Strategy Call', startAt: future },
        },
        {
          id: 'st-adm1',
          ownerUserId: 'adm-1',
          meetingId: null,
          title: 'Admin Own Task',
          priority: 'NORMAL',
          status: StaffTaskStatus.PENDING,
          dueAt: future,
          archivedAt: null,
          student: null,
          meeting: null,
        },
      );

      // Student-facing published follow-up task (belongs to Student)
      prisma._state.followUpTasks.push({
        id: 'pub-fu-1',
        meetingId: 'mtg-1',
        studentId: 'sp-stu-1',
        title: 'Research 3 Universities',
        deadlineAt: future,
        isPublished: true,
        isCompleted: false,
        archivedAt: null,
        meeting: { id: 'mtg-1', title: 'Strategy Call' },
      });

      // Student Request assigned to Curator 1 (with real deadline) + one without deadline
      prisma._state.studentRequests.push(
        {
          id: 'req-1',
          studentId: 'sp-stu-1',
          curatorId: 'cp-cur-1',
          mentorId: null,
          targetRole: UserRole.CURATOR,
          title: 'Review University Shortlist',
          status: StudentRequestStatus.PENDING_REVIEW,
          deadlineAt: future,
          archivedAt: null,
          student: { user: { fullName: 'Amina' } },
          category: { nameEn: 'Applications' },
        },
        {
          id: 'req-nodate',
          studentId: 'sp-stu-1',
          curatorId: 'cp-cur-1',
          mentorId: null,
          targetRole: UserRole.CURATOR,
          title: 'No Deadline Request',
          status: StudentRequestStatus.PENDING_REVIEW,
          deadlineAt: null,
          archivedAt: null,
          student: { user: { fullName: 'Amina' } },
          category: null,
        },
      );

      const payloads: Record<string, any[]> = {};
      let counter = 1;
      const mockFetch = jest.fn(async (url: any, init?: any) => {
        const auth = init?.headers?.Authorization || '';
        payloads[auth] = payloads[auth] || [];
        payloads[auth].push({
          url: String(url),
          method: init?.method,
          body: init?.body ? JSON.parse(init.body) : null,
        });
        return { ok: true, status: 200, json: async () => ({ id: `ev-${counter++}` }) } as any;
      }) as unknown as typeof fetch;

      const service = new GoogleCalendarService(prisma, makeConfig());

      // Curator 1 gets: personal task (1) + private follow-up (1) + Student Request with deadline (1) = 3
      const cur1Res = await service.syncUserEventsByUserId('cur-1', mockFetch, fastRetry);
      expect(cur1Res.created).toBe(3);

      // Task owner sees their own task description in their own calendar, while other users never see it
      const cur1Serialized = JSON.stringify(payloads['Bearer access-cur-1']);
      expect(cur1Serialized).toContain('PRIVATE SECRET NOTE');
      expect(cur1Serialized).toContain('CONFIDENTIAL STAFF FEEDBACK');

      // Curator 2 gets ZERO (strict peer isolation)
      expect((await service.syncUserEventsByUserId('cur-2', mockFetch, fastRetry)).created).toBe(0);

      // Mentor 1 gets ZERO before reassignment
      expect((await service.syncUserEventsByUserId('men-1', mockFetch, fastRetry)).created).toBe(0);

      // Admin has global visibility: Admin's own personal task (1) + Curator 1 personal task (1)
      // + Curator 1 private follow-up (1) + Student Request with deadline (1) + Student published follow-up (1) = 5
      expect((await service.syncUserEventsByUserId('adm-1', mockFetch, fastRetry)).created).toBe(5);

      // Student gets ONLY the published student-facing follow-up (1), NEVER private staff tasks or staff requests
      const stuRes = await service.syncUserEventsByUserId('stu-1', mockFetch, fastRetry);
      expect(stuRes.created).toBe(1);
      expect(JSON.stringify(payloads['Bearer access-stu-1'])).toContain(
        'Research 3 Universities',
      );
      expect(JSON.stringify(payloads['Bearer access-stu-1'])).not.toContain(
        'Private Follow-up after Meeting',
      );

      // REASSIGN Student Request from Curator 1 -> Mentor 1
      prisma._state.studentRequests[0].targetRole = UserRole.MENTOR;
      prisma._state.studentRequests[0].curatorId = null;
      prisma._state.studentRequests[0].mentorId = 'mp-men-1';

      const cur1AfterReassign = await service.syncUserEventsByUserId('cur-1', mockFetch, fastRetry);
      expect(cur1AfterReassign.cancelled).toBe(1); // Removed from Curator 1's calendar!

      const men1AfterReassign = await service.syncUserEventsByUserId('men-1', mockFetch, fastRetry);
      expect(men1AfterReassign.created).toBe(1); // Created in Mentor 1's calendar!

      // Complete and reopen Curator 1 personal task
      prisma._state.staffTasks[0].status = StaffTaskStatus.COMPLETED;
      expect((await service.syncUserEventsByUserId('cur-1', mockFetch, fastRetry)).cancelled).toBe(1);
      prisma._state.staffTasks[0].status = StaffTaskStatus.IN_PROGRESS;
      expect((await service.syncUserEventsByUserId('cur-1', mockFetch, fastRetry)).created).toBe(1);
    });

    it('synchronizes meetings (without internalStaffNotes), exams (timed + date-only + registration), applications, document deadlines, goals & milestones', async () => {
      const prisma = createMockPrisma();
      seedConnectedUser(prisma, {
        id: 'stu-1',
        role: UserRole.STUDENT,
        email: 'stu1@gmail.com',
        timezone: 'Asia/Bishkek',
      });
      seedConnectedUser(prisma, {
        id: 'stu-2',
        role: UserRole.STUDENT,
        email: 'stu2@gmail.com',
      });

      const scheduledStartAt = new Date(Date.now() + 2 * 86_400_000);
      const scheduledEndAt = new Date(scheduledStartAt.getTime() + 30 * 60_000);
      const dateOnlyExam = new Date('2027-05-15T00:00:00.000Z');
      const timedExam = new Date('2027-06-10T09:00:00.000Z');
      const regDeadline = new Date('2027-04-20T00:00:00.000Z');

      prisma._state.meetings.push({
        id: 'mtg-1',
        studentId: 'sp-stu-1',
        curatorId: 'cp-cur-1',
        mentorId: null,
        createdById: 'cur-1',
        title: 'University Planning',
        meetingType: 'CURATOR',
        scheduledStartAt,
        scheduledEndAt,
        status: MeetingStatus.SCHEDULED,
        meetingUrl: 'https://meet.google.com/abc-defg-hij',
        internalStaffNotes: 'SUPER SECRET STAFF NOTE',
        archivedAt: null,
        participants: [],
      });

      prisma._state.testScores.push(
        {
          id: 'exam-date-only',
          studentId: 'sp-stu-1',
          name: 'SAT Reasoning',
          testType: 'SAT',
          resultStatus: 'PLANNED',
          testDate: dateOnlyExam,
          registrationDate: regDeadline,
          archivedAt: null,
        },
        {
          id: 'exam-timed',
          studentId: 'sp-stu-1',
          name: 'IELTS Academic',
          testType: 'IELTS',
          resultStatus: 'PLANNED',
          testDate: timedExam,
          registrationDate: null,
          archivedAt: null,
        },
      );

      prisma._state.applications.push({
        id: 'app-1',
        studentId: 'sp-stu-1',
        deadlineAt: new Date('2027-01-01T00:00:00.000Z'),
        status: ApplicationStatus.APPLYING,
        applicationType: 'REGULAR_DECISION',
        archivedAt: null,
        university: { name: 'MIT' },
        program: { name: 'Computer Science' },
      });

      prisma._state.requirements.push({
        id: 'req-doc-1',
        title: 'Upload Official Transcript',
        requirementType: 'TRANSCRIPT',
        status: RequirementStatus.PENDING,
        dueAt: new Date('2027-01-05T00:00:00.000Z'),
        archivedAt: null,
        application: {
          id: 'app-1',
          studentId: 'sp-stu-1',
          archivedAt: null,
          university: { name: 'MIT' },
        },
      });

      // Standalone non-assignment deadline + assignment-linked deadline (must be skipped!)
      prisma._state.deadlines.push(
        {
          id: 'dl-standalone',
          studentId: 'sp-stu-1',
          assignmentId: null,
          title: 'Financial Aid Form',
          category: 'Financial',
          currentDueAt: new Date('2027-02-01T00:00:00.000Z'),
          isCompleted: false,
          archivedAt: null,
        },
        {
          id: 'dl-linked-assignment',
          studentId: 'sp-stu-1',
          assignmentId: 'asg-1',
          title: 'Duplicate Assignment Deadline',
          category: 'Assignment',
          currentDueAt: new Date('2027-02-02T00:00:00.000Z'),
          isCompleted: false,
          archivedAt: null,
        },
      );

      prisma._state.goals.push({
        id: 'goal-1',
        studentId: 'sp-stu-1',
        title: 'Complete Essays',
        status: GoalStatus.IN_PROGRESS,
        targetDate: new Date('2027-03-01T00:00:00.000Z'),
        archivedAt: null,
      });

      prisma._state.milestones.push({
        id: 'ms-1',
        goalId: 'goal-1',
        title: 'First Draft Done',
        status: MilestoneStatus.IN_PROGRESS,
        isCompleted: false,
        dueAt: new Date('2027-02-15T00:00:00.000Z'),
        archivedAt: null,
        goal: {
          id: 'goal-1',
          studentId: 'sp-stu-1',
          title: 'Complete Essays',
          archivedAt: null,
        },
      });

      const createdBodies: any[] = [];
      let counter = 1;
      const mockFetch = jest.fn(async (_url: any, init?: any) => {
        if (init?.method === 'POST' && init?.body) {
          createdBodies.push(JSON.parse(init.body));
        }
        return { ok: true, status: 200, json: async () => ({ id: `g-${counter++}` }) } as any;
      }) as unknown as typeof fetch;

      const service = new GoogleCalendarService(prisma, makeConfig());
      const res = await service.syncUserEventsByUserId('stu-1', mockFetch, fastRetry);

      // 1 meeting + 2 events for SAT (exam + reg) + 1 IELTS + 1 application + 1 requirement + 1 standalone deadline + 1 goal + 1 milestone = 9
      expect(res.created).toBe(9);
      expect(JSON.stringify(createdBodies)).not.toContain('SUPER SECRET STAFF NOTE');
      expect(JSON.stringify(createdBodies)).not.toContain('Duplicate Assignment Deadline');

      // Verify date-only exam uses all-day event with exclusive next-day end date
      const satBody = createdBodies.find(
        (b) =>
          b.summary.includes('SAT Reasoning') && !b.summary.includes('Registration'),
      );
      expect(satBody.start).toEqual({ date: '2027-05-15' });
      expect(satBody.end).toEqual({ date: '2027-05-16' });

      // Verify timed exam uses dateTime + IANA timezone
      const ieltsBody = createdBodies.find((b) => b.summary.includes('IELTS Academic'));
      expect(ieltsBody.start.dateTime).toBe(timedExam.toISOString());
      expect(ieltsBody.start.timeZone).toBe('Asia/Bishkek');

      // Verify visibility is private and extendedProperties carry WISE identity
      expect(satBody.visibility).toBe('private');
      expect(satBody.extendedProperties.private.wiseManaged).toBe('true');

      // Unrelated Student 2 receives ZERO of Student 1's events
      expect((await service.syncUserEventsByUserId('stu-2', mockFetch, fastRetry)).created).toBe(0);
    });
  });

  // =========================================================================
  // 3. TIMEZONES, ALL-DAY BOUNDARIES, DST & NATIVE REMINDERS
  // =========================================================================
  describe('Timezones, All-Day Semantics & Native Google Calendar Reminders', () => {
    it('handles UTC, Asia/Bishkek, America/New_York DST transitions, and exclusive all-day end dates', () => {
      expect(normalizeIanaTimezone('Asia/Bishkek')).toBe('Asia/Bishkek');
      expect(normalizeIanaTimezone('America/New_York')).toBe('America/New_York');
      expect(normalizeIanaTimezone('Invalid/Zone')).toBe('UTC');

      // Leap year & month rollovers for exclusive Google all-day end date
      expect(addDaysToDateOnly('2026-12-31', 1)).toBe('2027-01-01');
      expect(addDaysToDateOnly('2028-02-28', 1)).toBe('2028-02-29');
      expect(addDaysToDateOnly('2028-02-29', 1)).toBe('2028-03-01');

      // Date-only detection
      expect(isDateOnlyTimestamp(new Date('2027-01-15T00:00:00.000Z'))).toBe(true);
      expect(isDateOnlyTimestamp(new Date('2027-01-15T18:00:00.000Z'))).toBe(false);

      // Midnight UTC converts to previous day in America/New_York across DST
      expect(
        formatDateOnlyInTimezone(
          new Date('2027-03-14T03:30:00.000Z'),
          'America/New_York',
        ),
      ).toBe('2027-03-13');
      expect(
        formatDateOnlyInTimezone(
          new Date('2027-03-14T07:30:00.000Z'),
          'America/New_York',
        ),
      ).toBe('2027-03-14');
    });

    it('enforces Google Calendar reminder bounds, rejects invalid methods, suppresses past reminders, and validates role categories', async () => {
      // Invalid reminder method rejected
      expect(() =>
        validateAndNormalizeReminderPreferences({
          meetings: [{ method: 'sms', minutes: 15 }],
        }),
      ).toThrow(/Unsupported Google Calendar reminder method/i);

      // Exceeding max 5 reminders rejected
      expect(() =>
        validateAndNormalizeReminderPreferences({
          meetings: [
            { method: 'popup', minutes: 10 },
            { method: 'popup', minutes: 20 },
            { method: 'popup', minutes: 30 },
            { method: 'popup', minutes: 40 },
            { method: 'popup', minutes: 50 },
            { method: 'popup', minutes: 60 },
          ],
        }),
      ).toThrow(/at most 5/i);

      // Exceeding 40320 minutes (4 weeks) rejected
      expect(() =>
        validateAndNormalizeReminderPreferences({
          assignments: [{ method: 'popup', minutes: 50000 }],
        }),
      ).toThrow(/between 0 and 40320/i);

      // Past event gets empty reminders.overrides (no reminder storm!)
      const pastStart = new Date(Date.now() - 2 * 86_400_000);
      const pastBody = buildGoogleCalendarEventBody(
        {
          entityType: CalendarSyncEntityType.ASSIGNMENT,
          entityId: 'a-past',
          eventPurpose: 'PRIMARY',
          category: 'assignments',
          summary: 'Assignment Deadline: Old Essay',
          description: 'WISE\nOpen in WISE: https://wise.edu/student/assignments',
          allDay: true,
          startValue: '2025-01-10',
          endValue: '2025-01-11',
          effectiveStartAt: pastStart,
          timezone: 'UTC',
          active: true,
        },
        DEFAULT_REMINDER_PREFERENCES,
      );
      expect(pastBody.reminders).toEqual({ useDefault: false, overrides: [] });

      // Future event gets configured Google Calendar reminders
      const futureStart = new Date(Date.now() + 2 * 86_400_000);
      const futureEnd = new Date(futureStart.getTime() + 1800_000);
      const futureBody = buildGoogleCalendarEventBody(
        {
          entityType: CalendarSyncEntityType.MEETING,
          entityId: 'm-future',
          eventPurpose: 'PRIMARY',
          category: 'meetings',
          summary: 'Meeting: Strategy Call',
          description: 'WISE\nOpen in WISE: https://wise.edu/student/meetings',
          allDay: false,
          startValue: futureStart.toISOString(),
          endValue: futureEnd.toISOString(),
          effectiveStartAt: futureStart,
          timezone: 'Asia/Bishkek',
          active: true,
        },
        {
          ...DEFAULT_REMINDER_PREFERENCES,
          meetings: [
            { method: 'popup', minutes: 30 },
            { method: 'email', minutes: 10 },
          ],
        },
      );
      expect(futureBody.reminders).toEqual({
        useDefault: false,
        overrides: [
          { method: 'popup', minutes: 30 },
          { method: 'email', minutes: 10 },
        ],
      });

      // Role category enforcement in updateSettings
      const prisma = createMockPrisma();
      seedConnectedUser(prisma, { id: 'stu-1', role: UserRole.STUDENT, email: 'stu@gmail.com' });
      const service = new GoogleCalendarService(prisma, makeConfig());
      const stuActor = makeActor({ id: 'stu-1', role: UserRole.STUDENT });

      await expect(
        service.updateSettings(stuActor, {
          enabledCategories: { studentRequests: true } as any,
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  // =========================================================================
  // 4. RELIABILITY: RETRY/BACKOFF, 404 SELF-HEAL, PARTIAL FAILURE & RECONCILIATION
  // =========================================================================
  describe('Reliability, Retries, Self-Healing & Reconciliation', () => {
    it('retries transient HTTP 429 and 503 errors with backoff in GoogleCalendarClient', async () => {
      const client = new GoogleCalendarClient();
      let attempts = 0;
      const mockFetch = jest.fn(async () => {
        attempts += 1;
        if (attempts < 3) {
          return {
            ok: false,
            status: attempts === 1 ? 429 : 503,
            text: async () => 'Transient error',
          } as any;
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({ id: 'created-after-retry' }),
        } as any;
      }) as unknown as typeof fetch;

      const result = await client.createEvent(
        'token',
        'primary',
        { summary: 'Retry Test' },
        mockFetch,
        { maxAttempts: 4, baseDelayMs: 5, sleepFn: async () => {} },
      );
      expect(result.ok).toBe(true);
      expect(result.data?.id).toBe('created-after-retry');
      expect(attempts).toBe(3);
    });

    it('self-heals manually deleted Google events (HTTP 404/410) by recreating and updating mapping', async () => {
      const prisma = createMockPrisma();
      seedConnectedUser(prisma, { id: 'stu-1', role: UserRole.STUDENT, email: 'stu@gmail.com' });
      const deadline = new Date(Date.now() + 3 * 86_400_000);
      prisma._state.assignments.push({
        id: 'asg-heal',
        studentId: 'sp-stu-1',
        title: 'Updated Title',
        status: AssignmentStatus.IN_PROGRESS,
        currentDeadlineAt: deadline,
        archivedAt: null,
        assignedBy: { role: UserRole.CURATOR },
      });
      prisma._state.syncedEvents.set(
        'conn-stu-1::ASSIGNMENT::asg-heal::PRIMARY',
        {
          id: 'sync-old',
          connectionId: 'conn-stu-1',
          entityType: CalendarSyncEntityType.ASSIGNMENT,
          entityId: 'asg-heal',
          eventPurpose: 'PRIMARY',
          googleCalendarId: 'primary',
          googleEventId: 'deleted-in-google',
          payloadHash: 'stale-hash',
          status: CalendarSyncStatus.SYNCED,
        },
      );

      const mockFetch = jest.fn(async (url: any, init?: any) => {
        if (init?.method === 'PATCH' && String(url).includes('deleted-in-google')) {
          return { ok: false, status: 404, text: async () => 'Not Found' } as any;
        }
        if (init?.method === 'POST') {
          return { ok: true, status: 200, json: async () => ({ id: 'recreated-g-id' }) } as any;
        }
        return { ok: true, status: 200, json: async () => ({}) } as any;
      }) as unknown as typeof fetch;

      const service = new GoogleCalendarService(prisma, makeConfig());
      const res = await service.syncUserEventsByUserId('stu-1', mockFetch, fastRetry);
      expect(res.created).toBe(1);
      expect(res.failed).toBe(0);
      const mapping = prisma._state.syncedEvents.get(
        'conn-stu-1::ASSIGNMENT::asg-heal::PRIMARY',
      );
      expect(mapping.googleEventId).toBe('recreated-g-id');
      expect(mapping.status).toBe(CalendarSyncStatus.SYNCED);
    });

    it('records PARTIAL_ERROR on persistent failure and recovers via reconcileStaleConnections', async () => {
      const prisma = createMockPrisma();
      seedConnectedUser(prisma, { id: 'stu-1', role: UserRole.STUDENT, email: 'stu@gmail.com' });
      const future = new Date(Date.now() + 4 * 86_400_000);
      prisma._state.assignments.push(
        {
          id: 'asg-ok',
          studentId: 'sp-stu-1',
          title: 'Good Essay',
          status: AssignmentStatus.IN_PROGRESS,
          currentDeadlineAt: future,
          archivedAt: null,
          assignedBy: { role: UserRole.CURATOR },
        },
        {
          id: 'asg-fail',
          studentId: 'sp-stu-1',
          title: 'Failing Essay',
          status: AssignmentStatus.IN_PROGRESS,
          currentDeadlineAt: future,
          archivedAt: null,
          assignedBy: { role: UserRole.CURATOR },
        },
      );

      let failSecond = true;
      const mockFetch = jest.fn(async (_url: any, init?: any) => {
        const body = init?.body ? JSON.parse(init.body) : {};
        if (failSecond && body.summary?.includes('Failing Essay')) {
          return { ok: false, status: 403, text: async () => 'Quota exceeded' } as any;
        }
        return { ok: true, status: 200, json: async () => ({ id: `ok-${body.summary}` }) } as any;
      }) as unknown as typeof fetch;

      const service = new GoogleCalendarService(prisma, makeConfig());
      const firstRun = await service.syncUserEventsByUserId('stu-1', mockFetch, fastRetry);
      expect(firstRun.created).toBe(1);
      expect(firstRun.failed).toBe(1);

      const status = await service.getConnectionStatus(
        makeActor({ id: 'stu-1', role: UserRole.STUDENT }),
      );
      expect(status.connectionStatus).toBe('PARTIAL_ERROR');
      expect(status.failedEventsCount).toBe(1);

      // Now API recovers and scheduled reconciliation restores synchronization
      failSecond = false;
      const reconciled = await service.reconcileStaleConnections(
        10,
        mockFetch,
        fastRetry,
      );
      expect(reconciled.processed).toBe(1);

      const statusAfter = await service.getConnectionStatus(
        makeActor({ id: 'stu-1', role: UserRole.STUDENT }),
      );
      expect(statusAfter.connectionStatus).toBe('CONNECTED');
      expect(statusAfter.failedEventsCount).toBe(0);
    });
  });

  // =========================================================================
  // 5. STAFF AUTHORIZED STUDENT ACADEMIC EVENTS SYNCHRONIZATION
  // =========================================================================
  describe('Staff Authorized Student Deadlines & Homework Synchronization', () => {
    it('syncs authorized student homework, exams, applications, deadlines, goals & milestones to Curator and Mentor with distinct titles, colors, and zero unauthorized leakage', async () => {
      const prisma = createMockPrisma();
      seedConnectedUser(prisma, { id: 'stu-1', role: UserRole.STUDENT, email: 'amina@gmail.com' });
      seedConnectedUser(prisma, { id: 'stu-2', role: UserRole.STUDENT, email: 'other@gmail.com' });
      seedConnectedUser(prisma, { id: 'cur-1', role: UserRole.CURATOR, email: 'cur1@gmail.com' });
      seedConnectedUser(prisma, { id: 'cur-2', role: UserRole.CURATOR, email: 'cur2@gmail.com' });
      seedConnectedUser(prisma, { id: 'men-1', role: UserRole.MENTOR, email: 'men1@gmail.com' });
      seedConnectedUser(prisma, { id: 'adm-1', role: UserRole.ADMIN, email: 'adm1@gmail.com' });

      prisma._state.users['stu-1'].fullName = 'Amina K.';
      prisma._state.users['stu-2'].fullName = 'Unauthorized Student';

      // Curator 1 and Mentor 1 are assigned to Student 1 ONLY (NOT Student 2). Curator 2 has no students.
      prisma._state.curatorAssignments.push({
        curatorId: 'cp-cur-1',
        studentId: 'sp-stu-1',
        isActive: true,
      });
      prisma._state.mentorAssignments.push({
        mentorId: 'mp-men-1',
        studentId: 'sp-stu-1',
        isActive: true,
      });

      const future = new Date(Date.now() + 5 * 86_400_000);
      prisma._state.assignments.push(
        {
          id: 'asg-amina',
          studentId: 'sp-stu-1',
          title: 'University Essay',
          status: AssignmentStatus.IN_PROGRESS,
          currentDeadlineAt: future,
          archivedAt: null,
          student: { id: 'sp-stu-1', user: { fullName: 'Amina K.' } },
        },
        {
          id: 'asg-other',
          studentId: 'sp-stu-2',
          title: 'Secret Other Homework',
          status: AssignmentStatus.ASSIGNED,
          currentDeadlineAt: future,
          archivedAt: null,
          student: { id: 'sp-stu-2', user: { fullName: 'Unauthorized Student' } },
        },
      );
      prisma._state.testScores.push({
        id: 'exam-amina',
        studentId: 'sp-stu-1',
        name: 'IELTS Prep',
        testType: 'IELTS',
        resultStatus: 'PLANNED',
        testDate: future,
        registrationDate: null,
        archivedAt: null,
        student: { id: 'sp-stu-1', user: { fullName: 'Amina K.' } },
      });
      prisma._state.applications.push({
        id: 'app-amina',
        studentId: 'sp-stu-1',
        deadlineAt: future,
        status: ApplicationStatus.APPLYING,
        archivedAt: null,
        university: { name: 'Stanford' },
        program: { name: 'CS' },
        student: { id: 'sp-stu-1', user: { fullName: 'Amina K.' } },
      });

      const createdByToken: Record<string, any[]> = {};
      let counter = 1;
      const mockFetch = jest.fn(async (_url: any, init?: any) => {
        const auth = init?.headers?.Authorization || '';
        createdByToken[auth] = createdByToken[auth] || [];
        if (init?.method === 'POST' && init?.body) {
          createdByToken[auth].push(JSON.parse(init.body));
        }
        return { ok: true, status: 200, json: async () => ({ id: `ev-${counter++}` }) } as any;
      }) as unknown as typeof fetch;

      const service = new GoogleCalendarService(prisma, makeConfig());

      // Curator 1 receives Amina's 3 academic events (Assignment + Exam + Application), NEVER Student 2's!
      const cur1Res = await service.syncUserEventsByUserId('cur-1', mockFetch, fastRetry);
      expect(cur1Res.created).toBe(3);
      const cur1Events = createdByToken['Bearer access-cur-1'];
      expect(JSON.stringify(cur1Events)).not.toContain('Secret Other Homework');

      const curAsgEv = cur1Events.find((e) => e.summary.includes('University Essay'));
      expect(curAsgEv.summary).toBe('Amina K. — University Essay');
      expect(curAsgEv.colorId).toBe('6'); // Orange for Student Assignments
      expect(curAsgEv.transparency).toBe('transparent'); // Holiday-style top banner (Free)
      expect(curAsgEv.extendedProperties.private.wiseEventPurpose).toBe('STUDENT_ACADEMIC');
      expect(curAsgEv.reminders.overrides.length).toBeGreaterThan(0);

      const curExamEv = cur1Events.find((e) => e.summary.includes('IELTS Prep'));
      expect(curExamEv.colorId).toBe('11'); // Red for Exams

      const curAppEv = cur1Events.find((e) => e.summary.includes('Stanford'));
      expect(curAppEv.colorId).toBe('10'); // Green/Teal for Application Deadlines

      // Mentor 1 receives independent Google events for Amina (3), never Student 2
      const men1Res = await service.syncUserEventsByUserId('men-1', mockFetch, fastRetry);
      expect(men1Res.created).toBe(3);

      // Curator 2 (no assigned students) receives ZERO
      expect((await service.syncUserEventsByUserId('cur-2', mockFetch, fastRetry)).created).toBe(0);

      // Admin has global platform visibility by default (sees ALL 4 student academic events across Amina & Student 2!)
      const admGlobalRes = await service.syncUserEventsByUserId('adm-1', mockFetch, fastRetry);
      expect(admGlobalRes.created).toBe(4);
      expect(
        createdByToken['Bearer access-adm-1'].some((e) =>
          e.summary.includes('University Essay'),
        ),
      ).toBe(true);
      expect(
        createdByToken['Bearer access-adm-1'].some((e) =>
          e.summary.includes('Secret Other Homework'),
        ),
      ).toBe(true);

      // Admin can optionally narrow to SELECTED student [sp-stu-1] + studentAssignments
      const admActor = makeActor({ id: 'adm-1', role: UserRole.ADMIN });
      const bgSpy = jest
        .spyOn(service, 'triggerNonBlockingSyncForUsers')
        .mockImplementation(() => {});
      await service.updateSettings(admActor, {
        enabledCategories: {
          studentAssignments: true,
          studentDeadlines: false,
          studentExams: false,
          studentApplications: false,
          studentGoalsMilestones: false,
        } as any,
        studentSyncConfig: { scope: 'SELECTED', selectedStudentIds: ['sp-stu-1'] },
      });
      bgSpy.mockRestore();
      const admRes = await service.syncUserEventsByUserId('adm-1', mockFetch, fastRetry);
      expect(admRes.cancelled).toBe(3);
      expect(admRes.unchanged).toBe(1);

      // Verify recipient resolver includes Curator 1, Mentor 1, and opted-in Admin 1
      const staffRecipients = await resolveConnectedStaffRecipientsForStudent(
        prisma,
        'sp-stu-1',
      );
      expect(staffRecipients.sort()).toEqual(['adm-1', 'cur-1', 'men-1']);

      // REASSIGN Student 1 from Curator 1 -> Curator 2
      prisma._state.curatorAssignments[0].isActive = false;
      prisma._state.curatorAssignments.push({
        curatorId: 'cp-cur-2',
        studentId: 'sp-stu-1',
        isActive: true,
      });

      const cur1AfterReassign = await service.syncUserEventsByUserId('cur-1', mockFetch, fastRetry);
      expect(cur1AfterReassign.cancelled).toBe(3); // Curator 1 loses Amina's future events!

      const cur2AfterReassign = await service.syncUserEventsByUserId('cur-2', mockFetch, fastRetry);
      expect(cur2AfterReassign.created).toBe(3); // Curator 2 receives Amina's events!

      // Mentor 1 remains completely untouched (0 created, 0 cancelled)
      const men1Steady = await service.syncUserEventsByUserId('men-1', mockFetch, fastRetry);
      expect(men1Steady.created).toBe(0);
      expect(men1Steady.cancelled).toBe(0);
    });

    it('blocks Students from setting studentSyncConfig, strips unauthorized studentIds for Curators, and allowlists Deadlines/Assignments/Meetings return paths', async () => {
      const prisma = createMockPrisma();
      seedConnectedUser(prisma, { id: 'stu-1', role: UserRole.STUDENT, email: 'stu@gmail.com' });
      seedConnectedUser(prisma, { id: 'cur-1', role: UserRole.CURATOR, email: 'cur1@gmail.com' });
      prisma._state.curatorAssignments.push({
        curatorId: 'cp-cur-1',
        studentId: 'sp-stu-1',
        isActive: true,
      });

      const service = new GoogleCalendarService(prisma, makeConfig());

      // Student cannot set studentSyncConfig
      await expect(
        service.updateSettings(makeActor({ id: 'stu-1', role: UserRole.STUDENT }), {
          studentSyncConfig: { scope: 'ALL_AUTHORIZED' },
        }),
      ).rejects.toThrow(BadRequestException);

      // Curator attempting to inject an unauthorized student ID gets it stripped server-side
      const curUpdated = await service.updateSettings(
        makeActor({ id: 'cur-1', role: UserRole.CURATOR }),
        {
          studentSyncConfig: {
            scope: 'SELECTED',
            selectedStudentIds: ['sp-stu-1', 'sp-unauthorized-999'],
          },
        },
      );
      expect(curUpdated.studentSyncConfig.selectedStudentIds).toEqual(['sp-stu-1']);

      // OAuth returnPath preserved for Deadlines, Assignments, and Meetings
      expect(
        service.getFrontendMeetingsRedirect(
          UserRole.CURATOR,
          'calendar=connected',
          'https://wise.edu',
          '/curator/deadlines',
        ),
      ).toBe('https://wise.edu/curator/deadlines?calendar=connected');
      expect(
        service.getFrontendMeetingsRedirect(
          UserRole.MENTOR,
          'calendar=connected',
          'https://wise.edu',
          '/mentor/assignments',
        ),
      ).toBe('https://wise.edu/mentor/assignments?calendar=connected');
      expect(
        service.getFrontendMeetingsRedirect(
          UserRole.STUDENT,
          'calendar=connected',
          'https://wise.edu',
          '/student/assignments',
        ),
      ).toBe('https://wise.edu/student/assignments?calendar=connected');
    });
  });

  // =========================================================================
  // 8. Sync bug-fix regression tests (scopes, token decryption, 403/400 parsing,
  //    honest skipped responses, zero-duration meeting guard, 365-day horizon)
  // =========================================================================
  describe('Sync reliability & diagnostics regression fixes', () => {
    it('rejects OAuth callback when Google user unchecks Calendar permission (missing calendar.events scope)', async () => {
      const prisma = createMockPrisma();
      const service = new GoogleCalendarService(prisma, makeConfig());
      const actor = makeActor({ id: 'stu-scope', role: UserRole.STUDENT });
      const { authUrl } = service.buildConnectUrl(
        actor,
        'https://wise.edu',
        '/student/deadlines',
      );
      const state = new URL(authUrl).searchParams.get('state')!;

      const mockFetch = jest.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          access_token: 'tok-email-only',
          refresh_token: 'ref-email-only',
          expires_in: 3600,
          scope: 'https://www.googleapis.com/auth/userinfo.email',
        }),
      })) as unknown as typeof fetch;

      const { redirectUrl } = await service.handleOAuthCallback(
        { code: 'abc', state },
        mockFetch,
      );
      expect(redirectUrl).toBe(
        'https://wise.edu/student/deadlines?calendar_error=missing_calendar_scope',
      );
      expect(prisma._state.connections['stu-scope']).toBeUndefined();
    });

    it('detects undecryptable stored tokens and missing scopes in getConnectionStatus as REAUTH_REQUIRED instead of falsely showing CONNECTED', async () => {
      const prisma = createMockPrisma();
      prisma._state.connections['stu-bad-token'] = {
        id: 'conn-bad',
        userId: 'stu-bad-token',
        googleEmail: 'bad@gmail.com',
        calendarId: 'primary',
        encryptedAccessToken: 'v1:corrupted:tag:payload',
        encryptedRefreshToken: 'v1:corrupted:tag:refresh',
        tokenExpiresAt: new Date(Date.now() + 3_600_000),
        scope: 'https://www.googleapis.com/auth/calendar.events',
        syncEnabled: true,
        revokedAt: null,
        lastSyncError: null,
        lastErrorCode: null,
      };
      prisma._state.connections['stu-bad-scope'] = {
        id: 'conn-scope',
        userId: 'stu-bad-scope',
        googleEmail: 'scope@gmail.com',
        calendarId: 'primary',
        encryptedAccessToken: encryptGoogleToken('valid-token'),
        encryptedRefreshToken: encryptGoogleToken('valid-refresh'),
        tokenExpiresAt: new Date(Date.now() + 3_600_000),
        scope: 'https://www.googleapis.com/auth/userinfo.email',
        syncEnabled: true,
        revokedAt: null,
        lastSyncError: null,
        lastErrorCode: null,
      };

      const service = new GoogleCalendarService(prisma, makeConfig());

      const badTokenStatus = await service.getConnectionStatus(
        makeActor({ id: 'stu-bad-token', role: UserRole.STUDENT }),
      );
      expect(badTokenStatus.connected).toBe(false);
      expect(badTokenStatus.reauthorizationRequired).toBe(true);
      expect(badTokenStatus.connectionStatus).toBe('REAUTH_REQUIRED');
      expect(badTokenStatus.lastErrorCode).toBe('TOKEN_DECRYPT_FAILED');
      // Verify tokens are NEVER leaked in status response
      expect((badTokenStatus as any).encryptedAccessToken).toBeUndefined();
      expect((badTokenStatus as any).encryptedRefreshToken).toBeUndefined();

      const badScopeStatus = await service.getConnectionStatus(
        makeActor({ id: 'stu-bad-scope', role: UserRole.STUDENT }),
      );
      expect(badScopeStatus.connected).toBe(false);
      expect(badScopeStatus.reauthorizationRequired).toBe(true);
      expect(badScopeStatus.connectionStatus).toBe('REAUTH_REQUIRED');
      expect(badScopeStatus.lastErrorCode).toBe('MISSING_CALENDAR_SCOPE');
    });

    it('parses Google 403 insufficientPermissions and transitions connection to REAUTH_REQUIRED, and parses 400 error details', async () => {
      const client = new GoogleCalendarClient();
      const fetch403 = jest.fn(async () => ({
        ok: false,
        status: 403,
        json: async () => ({
          error: {
            code: 403,
            message: 'Request had insufficient authentication scopes.',
            errors: [{ reason: 'insufficientPermissions' }],
          },
        }),
      })) as unknown as typeof fetch;

      const res403 = await client.createEvent(
        'tok',
        'primary',
        { summary: 'Test' },
        fetch403,
        { maxAttempts: 1 },
      );
      expect(res403.ok).toBe(false);
      expect(res403.authRevoked).toBe(true);
      expect(res403.errorCode).toBe('INSUFFICIENT_SCOPE');

      const fetch400 = jest.fn(async () => ({
        ok: false,
        status: 400,
        json: async () => ({
          error: {
            code: 400,
            message: 'The specified time range is empty.',
            errors: [{ reason: 'timeRangeEmpty' }],
          },
        }),
      })) as unknown as typeof fetch;

      const res400 = await client.createEvent(
        'tok',
        'primary',
        { summary: 'Test' },
        fetch400,
        { maxAttempts: 1 },
      );
      expect(res400.ok).toBe(false);
      expect(res400.authRevoked).toBe(false);
      expect(res400.errorCode).toBe('GOOGLE_TIMERANGEEMPTY');
      expect(res400.errorMessage).toContain('The specified time range is empty.');
    });

    it('returns honest skipReason/syncStatus when paused, normalizes zero-duration meetings, and syncs deadlines up to 365 days ahead', async () => {
      const prisma = createMockPrisma();
      seedConnectedUser(prisma, {
        id: 'stu-rel',
        role: UserRole.STUDENT,
        email: 'stu-rel@gmail.com',
      });
      // Pause sync first and verify manual Sync Now reports PAUSED honestly
      prisma._state.connections['stu-rel'].syncEnabled = false;

      const service = new GoogleCalendarService(prisma, makeConfig());
      const controller = new GoogleCalendarController(service);
      const actor = makeActor({ id: 'stu-rel', role: UserRole.STUDENT });

      const pausedRes = await controller.sync(actor);
      expect(pausedRes.skipped).toBe(true);
      expect(pausedRes.skipReason).toBe('PAUSED');
      expect(pausedRes.syncStatus).toBe('SYNC_SKIPPED');
      expect(pausedRes.lastError).toBeTruthy();

      // Re-enable sync and add a zero-duration meeting + a 240-day-out academic application deadline
      prisma._state.connections['stu-rel'].syncEnabled = true;
      const start = new Date(Date.now() + 2 * 86_400_000);
      prisma._state.meetings.push({
        id: 'mtg-zero',
        studentId: 'sp-stu-rel',
        curatorId: null,
        mentorId: null,
        createdById: 'stu-rel',
        title: 'Quick Check-in',
        scheduledStartAt: start,
        scheduledEndAt: start, // zero-duration edge case!
        durationMinutes: 30,
        status: MeetingStatus.SCHEDULED,
        archivedAt: null,
      });
      prisma._state.applications.push({
        id: 'app-240d',
        studentId: 'sp-stu-rel',
        university: { name: 'MIT' },
        program: { name: 'CS' },
        applicationType: 'REGULAR_DECISION',
        deadlineAt: new Date(Date.now() + 240 * 86_400_000),
        status: ApplicationStatus.APPLYING,
        archivedAt: null,
      });

      const postedPayloads: any[] = [];
      let idSeq = 0;
      const mockFetch = jest.fn(async (_url: any, init: any) => {
        if (init?.method === 'POST') {
          postedPayloads.push(JSON.parse(init.body));
          idSeq += 1;
          return { ok: true, status: 200, json: async () => ({ id: `g-${idSeq}` }) };
        }
        return { ok: true, status: 204, json: async () => ({}) };
      }) as unknown as typeof fetch;

      const res = await service.syncUserEvents(actor, mockFetch, {
        maxAttempts: 1,
        baseDelayMs: 1,
        sleepFn: async () => {},
      });
      expect(res.skipped).toBe(false);
      expect(res.syncStatus).toBe('SYNC_COMPLETED');
      expect(res.eligibleCount).toBe(2);
      expect(res.created).toBe(2);
      expect(res.unchanged).toBe(0);

      const mtgPayload = postedPayloads.find((p) => p.summary.includes('Quick Check-in'));
      expect(mtgPayload).toBeDefined();
      expect(new Date(mtgPayload.end.dateTime).getTime()).toBeGreaterThan(
        new Date(mtgPayload.start.dateTime).getTime(),
      );
      expect(postedPayloads.some((p) => p.summary.includes('MIT'))).toBe(true);

      // Re-running immediately with no changes reports unchanged=2, created=0
      const res2 = await service.syncUserEvents(actor, mockFetch, {
        maxAttempts: 1,
        baseDelayMs: 1,
        sleepFn: async () => {},
      });
      expect(res2.created).toBe(0);
      expect(res2.unchanged).toBe(2);
      expect(res2.syncStatus).toBe('SYNC_COMPLETED');
    });
  });

  // =========================================================================
  // 9. COMPLETE 4-ROLE SYNCHRONIZATION MATRIX (ADMIN / CURATOR / MENTOR / STUDENT)
  // =========================================================================
  describe('Exact 4-Role Synchronization Matrix & Centralized Recipient Resolver', () => {
    it('enforces exact global Admin, assigned-student Curator/Mentor, and self-only Student rules across all event types, plus Mentor reassignment', async () => {
      const prisma = createMockPrisma();
      seedConnectedUser(prisma, { id: 'adm-1', role: UserRole.ADMIN, email: 'adm@gmail.com' });
      seedConnectedUser(prisma, { id: 'cur-1', role: UserRole.CURATOR, email: 'cur1@gmail.com' });
      seedConnectedUser(prisma, { id: 'cur-2', role: UserRole.CURATOR, email: 'cur2@gmail.com' });
      seedConnectedUser(prisma, { id: 'men-1', role: UserRole.MENTOR, email: 'men1@gmail.com' });
      seedConnectedUser(prisma, { id: 'men-2', role: UserRole.MENTOR, email: 'men2@gmail.com' });
      seedConnectedUser(prisma, { id: 'stu-1', role: UserRole.STUDENT, email: 'stu1@gmail.com' });
      seedConnectedUser(prisma, { id: 'stu-2', role: UserRole.STUDENT, email: 'stu2@gmail.com' });

      prisma._state.users['stu-1'].fullName = 'Student One';
      prisma._state.users['stu-2'].fullName = 'Student Two';
      prisma._state.users['cur-1'].fullName = 'Curator One';
      prisma._state.users['men-1'].fullName = 'Mentor One';

      // Student 1 -> Curator 1 & Mentor 1; Student 2 -> Curator 2 & Mentor 2
      prisma._state.curatorAssignments.push(
        { curatorId: 'cp-cur-1', studentId: 'sp-stu-1', isActive: true },
        { curatorId: 'cp-cur-2', studentId: 'sp-stu-2', isActive: true },
      );
      prisma._state.mentorAssignments.push(
        { mentorId: 'mp-men-1', studentId: 'sp-stu-1', isActive: true },
        { mentorId: 'mp-men-2', studentId: 'sp-stu-2', isActive: true },
      );

      const future = new Date(Date.now() + 5 * 86_400_000);
      const futureEnd = new Date(future.getTime() + 30 * 60_000);

      // 1) Student Assignments (Stu 1 + Stu 2)
      prisma._state.assignments.push(
        {
          id: 'asg-s1',
          studentId: 'sp-stu-1',
          title: 'Stu1 Essay',
          status: AssignmentStatus.IN_PROGRESS,
          currentDeadlineAt: future,
          archivedAt: null,
          student: { id: 'sp-stu-1', user: { fullName: 'Student One' } },
        },
        {
          id: 'asg-s2',
          studentId: 'sp-stu-2',
          title: 'Stu2 Math',
          status: AssignmentStatus.IN_PROGRESS,
          currentDeadlineAt: future,
          archivedAt: null,
          student: { id: 'sp-stu-2', user: { fullName: 'Student Two' } },
        },
      );

      // 2) Deadlines section standalone deadlines (Stu 1 + Stu 2)
      prisma._state.deadlines.push(
        {
          id: 'dl-s1',
          studentId: 'sp-stu-1',
          assignmentId: null,
          title: 'Stu1 Transcript Upload',
          category: 'Documents',
          currentDueAt: future,
          isCompleted: false,
          archivedAt: null,
          student: { id: 'sp-stu-1', user: { fullName: 'Student One' } },
        },
        {
          id: 'dl-s2',
          studentId: 'sp-stu-2',
          assignmentId: null,
          title: 'Stu2 Passport Upload',
          category: 'Documents',
          currentDueAt: future,
          isCompleted: false,
          archivedAt: null,
          student: { id: 'sp-stu-2', user: { fullName: 'Student Two' } },
        },
      );

      // 3) Meetings:
      // - Meeting 1: Student 1 with Mentor 1 (Curator 1 is ALSO assigned to Student 1 -> Curator 1 sees it too!)
      // - Meeting 2: Student 2 with Curator 2 (Unrelated to Curator 1, Mentor 1, Student 1!)
      prisma._state.meetings.push(
        {
          id: 'mtg-s1-m1',
          studentId: 'sp-stu-1',
          curatorId: null,
          mentorId: 'mp-men-1',
          createdById: 'men-1',
          title: 'Stu1 Mentor Session',
          scheduledStartAt: future,
          scheduledEndAt: futureEnd,
          durationMinutes: 30,
          status: MeetingStatus.SCHEDULED,
          archivedAt: null,
          student: { user: { fullName: 'Student One' } },
          mentor: { user: { fullName: 'Mentor One' } },
          curator: null,
        },
        {
          id: 'mtg-s2-c2',
          studentId: 'sp-stu-2',
          curatorId: 'cp-cur-2',
          mentorId: null,
          createdById: 'cur-2',
          title: 'Stu2 Curator Session',
          scheduledStartAt: future,
          scheduledEndAt: futureEnd,
          durationMinutes: 30,
          status: MeetingStatus.SCHEDULED,
          archivedAt: null,
          student: { user: { fullName: 'Student Two' } },
          curator: { user: { fullName: 'Curator Two' } },
          mentor: null,
        },
      );

      // 4) Staff Personal Tasks (Admin, Curator 1, Curator 2, Mentor 1, Mentor 2)
      prisma._state.staffTasks.push(
        {
          id: 'pt-adm1',
          ownerUserId: 'adm-1',
          ownerUser: { id: 'adm-1', fullName: 'Admin One', role: UserRole.ADMIN },
          meetingId: null,
          title: 'Admin Personal Ops',
          priority: 'HIGH',
          status: StaffTaskStatus.PENDING,
          dueAt: future,
          archivedAt: null,
        },
        {
          id: 'pt-cur1',
          ownerUserId: 'cur-1',
          ownerUser: { id: 'cur-1', fullName: 'Curator One', role: UserRole.CURATOR },
          meetingId: null,
          title: 'Curator1 Personal Prep',
          priority: 'MEDIUM',
          status: StaffTaskStatus.PENDING,
          dueAt: future,
          archivedAt: null,
        },
        {
          id: 'pt-cur2',
          ownerUserId: 'cur-2',
          ownerUser: { id: 'cur-2', fullName: 'Curator Two', role: UserRole.CURATOR },
          meetingId: null,
          title: 'Curator2 Secret Prep',
          priority: 'MEDIUM',
          status: StaffTaskStatus.PENDING,
          dueAt: future,
          archivedAt: null,
        },
        {
          id: 'pt-men1',
          ownerUserId: 'men-1',
          ownerUser: { id: 'men-1', fullName: 'Mentor One', role: UserRole.MENTOR },
          meetingId: null,
          title: 'Mentor1 Personal Prep',
          priority: 'HIGH',
          status: StaffTaskStatus.PENDING,
          dueAt: future,
          archivedAt: null,
        },
        // 5) Private staff meeting follow-up (Curator 1 only + Admin global)
        {
          id: 'fu-cur1',
          ownerUserId: 'cur-1',
          ownerUser: { id: 'cur-1', fullName: 'Curator One', role: UserRole.CURATOR },
          meetingId: 'mtg-s1-m1',
          title: 'Curator1 Private Followup',
          priority: 'MEDIUM',
          status: StaffTaskStatus.PENDING,
          dueAt: future,
          archivedAt: null,
        },
      );

      // 6) Student Requests (Curator 1 + Mentor 1)
      prisma._state.studentRequests.push(
        {
          id: 'req-c1',
          studentId: 'sp-stu-1',
          curatorId: 'cp-cur-1',
          mentorId: null,
          targetRole: UserRole.CURATOR,
          title: 'Curator1 Review Request',
          status: StudentRequestStatus.PENDING_REVIEW,
          deadlineAt: future,
          archivedAt: null,
          student: { id: 'sp-stu-1', user: { fullName: 'Student One' } },
          curator: { user: { fullName: 'Curator One' } },
          mentor: null,
        },
        {
          id: 'req-m1',
          studentId: 'sp-stu-1',
          curatorId: null,
          mentorId: 'mp-men-1',
          targetRole: UserRole.MENTOR,
          title: 'Mentor1 Career Request',
          status: StudentRequestStatus.PENDING_REVIEW,
          deadlineAt: future,
          archivedAt: null,
          student: { id: 'sp-stu-1', user: { fullName: 'Student One' } },
          curator: null,
          mentor: { user: { fullName: 'Mentor One' } },
        },
      );

      const createdByToken: Record<string, string[]> = {};
      let seq = 1;
      const mockFetch = jest.fn(async (_url: any, init?: any) => {
        const auth = init?.headers?.Authorization || '';
        createdByToken[auth] = createdByToken[auth] || [];
        if (init?.method === 'POST' && init?.body) {
          createdByToken[auth].push(JSON.parse(init.body).summary);
        }
        return { ok: true, status: 200, json: async () => ({ id: `ev-${seq++}` }) } as any;
      }) as unknown as typeof fetch;

      const service = new GoogleCalendarService(prisma, makeConfig());

      // --- ADMIN (GLOBAL): sees EVERYTHING across all 13 records! ---
      const admRes = await service.syncUserEventsByUserId('adm-1', mockFetch, fastRetry);
      expect(admRes.created).toBe(13);
      const admSummaries = createdByToken['Bearer access-adm-1'].join(' | ');
      for (const expected of [
        'Stu1 Essay',
        'Stu2 Math',
        'Stu1 Transcript Upload',
        'Stu2 Passport Upload',
        'Stu1 Mentor Session',
        'Stu2 Curator Session',
        'Admin Personal Ops',
        'Curator1 Personal Prep',
        'Curator2 Secret Prep',
        'Mentor1 Personal Prep',
        'Curator1 Private Followup',
        'Curator1 Review Request',
        'Mentor1 Career Request',
      ]) {
        expect(admSummaries).toContain(expected);
      }

      // --- CURATOR 1: sees Stu 1 (assignment, deadline, meeting) + own task + own follow-up + own request = 6 ---
      const cur1Res = await service.syncUserEventsByUserId('cur-1', mockFetch, fastRetry);
      expect(cur1Res.created).toBe(6);
      const cur1Summaries = createdByToken['Bearer access-cur-1'].join(' | ');
      expect(cur1Summaries).toContain('Stu1 Essay');
      expect(cur1Summaries).toContain('Stu1 Transcript Upload');
      expect(cur1Summaries).toContain('Stu1 Mentor Session');
      expect(cur1Summaries).toContain('Curator1 Personal Prep');
      expect(cur1Summaries).toContain('Curator1 Private Followup');
      expect(cur1Summaries).toContain('Curator1 Review Request');
      // STRICT NEGATIVE CHECKS for Curator 1:
      for (const forbidden of [
        'Stu2 Math',
        'Stu2 Passport Upload',
        'Stu2 Curator Session',
        'Admin Personal Ops',
        'Curator2 Secret Prep',
        'Mentor1 Personal Prep',
        'Mentor1 Career Request',
      ]) {
        expect(cur1Summaries).not.toContain(forbidden);
      }

      // --- MENTOR 1: sees Stu 1 (assignment, deadline, meeting) + own task + own request = 5 ---
      const men1Res = await service.syncUserEventsByUserId('men-1', mockFetch, fastRetry);
      expect(men1Res.created).toBe(5);
      const men1Summaries = createdByToken['Bearer access-men-1'].join(' | ');
      expect(men1Summaries).toContain('Stu1 Essay');
      expect(men1Summaries).toContain('Stu1 Transcript Upload');
      expect(men1Summaries).toContain('Stu1 Mentor Session');
      expect(men1Summaries).toContain('Mentor1 Personal Prep');
      expect(men1Summaries).toContain('Mentor1 Career Request');
      // STRICT NEGATIVE CHECKS for Mentor 1:
      for (const forbidden of [
        'Stu2 Math',
        'Stu2 Passport Upload',
        'Stu2 Curator Session',
        'Admin Personal Ops',
        'Curator1 Personal Prep',
        'Curator2 Secret Prep',
        'Curator1 Private Followup',
        'Curator1 Review Request',
      ]) {
        expect(men1Summaries).not.toContain(forbidden);
      }

      // --- STUDENT 1: sees ONLY own assignment, own deadline, own meeting = 3 ---
      const stu1Res = await service.syncUserEventsByUserId('stu-1', mockFetch, fastRetry);
      expect(stu1Res.created).toBe(3);
      const stu1Summaries = createdByToken['Bearer access-stu-1'].join(' | ');
      expect(stu1Summaries).toContain('Stu1 Essay');
      expect(stu1Summaries).toContain('Stu1 Transcript Upload');
      expect(stu1Summaries).toContain('Stu1 Mentor Session');
      // STRICT NEGATIVE CHECKS for Student 1:
      for (const forbidden of [
        'Stu2 Math',
        'Stu2 Passport Upload',
        'Stu2 Curator Session',
        'Admin Personal Ops',
        'Curator1 Personal Prep',
        'Mentor1 Personal Prep',
        'Curator1 Private Followup',
        'Curator1 Review Request',
        'Mentor1 Career Request',
      ]) {
        expect(stu1Summaries).not.toContain(forbidden);
      }

      // --- CENTRALIZED RECIPIENT RESOLVER CHECKS ---
      expect(
        (
          await resolveCalendarEventRecipients(prisma, {
            kind: 'STUDENT_ACADEMIC',
            studentProfileId: 'sp-stu-1',
          })
        ).sort(),
      ).toEqual(['adm-1', 'cur-1', 'men-1', 'stu-1']);

      expect(
        (
          await resolveCalendarEventRecipients(prisma, {
            kind: 'MEETING',
            studentProfileId: 'sp-stu-1',
            mentorId: 'mp-men-1',
          })
        ).sort(),
      ).toEqual(['adm-1', 'cur-1', 'men-1', 'stu-1']);

      expect(
        (
          await resolveCalendarEventRecipients(prisma, {
            kind: 'STAFF_PERSONAL_TASK',
            ownerUserId: 'cur-1',
          })
        ).sort(),
      ).toEqual(['adm-1', 'cur-1']);

      expect(
        (
          await resolveCalendarEventRecipients(prisma, {
            kind: 'STAFF_MEETING_FOLLOW_UP',
            ownerUserId: 'cur-1',
          })
        ).sort(),
      ).toEqual(['adm-1', 'cur-1']);

      expect(
        (
          await resolveCalendarEventRecipients(prisma, {
            kind: 'STUDENT_REQUEST',
            curatorIds: ['cp-cur-1'],
          })
        ).sort(),
      ).toEqual(['adm-1', 'cur-1']);

      // --- MENTOR REASSIGNMENT: Student 1 moves from Mentor 1 -> Mentor 2 ---
      // Mentor 1 loses Student 1's assignment + deadline (keeps own Mentor 1 meeting where mentorId=mp-men-1, own task, own request)
      prisma._state.mentorAssignments[0].isActive = false;
      prisma._state.mentorAssignments.push({
        mentorId: 'mp-men-2',
        studentId: 'sp-stu-1',
        isActive: true,
      });

      const men1Reassigned = await service.syncUserEventsByUserId('men-1', mockFetch, fastRetry);
      expect(men1Reassigned.cancelled).toBe(2); // Stu1 Essay + Stu1 Transcript removed from Mentor 1

      const men2Reassigned = await service.syncUserEventsByUserId('men-2', mockFetch, fastRetry);
      expect(men2Reassigned.created).toBeGreaterThanOrEqual(3); // Mentor 2 receives Stu 1's Essay, Transcript, and Meeting!

      // Admin, Student 1, and Curator 1 remain completely preserved (0 cancelled, 0 duplicates)
      expect((await service.syncUserEventsByUserId('adm-1', mockFetch, fastRetry)).cancelled).toBe(0);
      expect((await service.syncUserEventsByUserId('stu-1', mockFetch, fastRetry)).cancelled).toBe(0);
      expect((await service.syncUserEventsByUserId('cur-1', mockFetch, fastRetry)).cancelled).toBe(0);
    });

    it('renders assignments, deadlines, tasks, requests, follow-ups, applications, and goals as all-day title banners (no time), keeps meetings timed, and assigns distinct colorIds per category', async () => {
      const prisma = createMockPrisma();
      seedConnectedUser(prisma, { id: 'adm-c', role: UserRole.ADMIN, email: 'admc@gmail.com' });
      seedConnectedUser(prisma, { id: 'stu-c', role: UserRole.STUDENT, email: 'stuc@gmail.com' });
      prisma._state.users['adm-c'].timezone = 'Asia/Bishkek';
      prisma._state.users['stu-c'].timezone = 'Asia/Bishkek';

      // Explicit non-midnight timestamp (18:00 UTC = 00:00 Bishkek / timed deadline)
      const timedDue = new Date(Date.now() + 3 * 86_400_000);
      timedDue.setUTCHours(18, 30, 0, 0);
      const meetingStart = new Date(Date.now() + 4 * 86_400_000);
      meetingStart.setUTCHours(10, 0, 0, 0);
      const meetingEnd = new Date(meetingStart.getTime() + 45 * 60_000);

      prisma._state.assignments.push({
        id: 'asg-allday',
        studentId: 'sp-stu-c',
        title: 'Essay Assignment',
        status: AssignmentStatus.IN_PROGRESS,
        currentDeadlineAt: timedDue,
        archivedAt: null,
        student: { id: 'sp-stu-c', user: { fullName: 'Amina' } },
      });
      prisma._state.deadlines.push({
        id: 'dl-allday',
        studentId: 'sp-stu-c',
        assignmentId: null,
        title: 'Transcript Deadline',
        category: 'Documents',
        currentDueAt: timedDue,
        isCompleted: false,
        archivedAt: null,
        student: { id: 'sp-stu-c', user: { fullName: 'Amina' } },
      });
      prisma._state.meetings.push({
        id: 'mtg-timed',
        studentId: 'sp-stu-c',
        curatorId: null,
        mentorId: null,
        createdById: 'adm-c',
        title: 'Weekly Call',
        scheduledStartAt: meetingStart,
        scheduledEndAt: meetingEnd,
        durationMinutes: 45,
        status: MeetingStatus.SCHEDULED,
        archivedAt: null,
        student: { user: { fullName: 'Amina' } },
      });
      prisma._state.staffTasks.push(
        {
          id: 'pt-allday',
          ownerUserId: 'adm-c',
          ownerUser: { id: 'adm-c', fullName: 'Admin', role: UserRole.ADMIN },
          meetingId: null,
          title: 'Admin Personal Task',
          priority: 'HIGH',
          status: StaffTaskStatus.PENDING,
          dueAt: timedDue,
          archivedAt: null,
        },
        {
          id: 'fu-allday',
          ownerUserId: 'adm-c',
          ownerUser: { id: 'adm-c', fullName: 'Admin', role: UserRole.ADMIN },
          meetingId: 'mtg-timed',
          title: 'Post-call Follow-up',
          priority: 'MEDIUM',
          status: StaffTaskStatus.PENDING,
          dueAt: timedDue,
          archivedAt: null,
        },
      );
      prisma._state.studentRequests.push({
        id: 'req-allday',
        studentId: 'sp-stu-c',
        curatorId: null,
        mentorId: null,
        targetRole: UserRole.CURATOR,
        title: 'Request Review',
        status: StudentRequestStatus.PENDING_REVIEW,
        deadlineAt: timedDue,
        archivedAt: null,
        student: { id: 'sp-stu-c', user: { fullName: 'Amina' } },
      });
      prisma._state.applications.push({
        id: 'app-allday',
        studentId: 'sp-stu-c',
        university: { name: 'Harvard' },
        applicationType: 'REGULAR_DECISION',
        deadlineAt: timedDue,
        status: ApplicationStatus.APPLYING,
        archivedAt: null,
        student: { id: 'sp-stu-c', user: { fullName: 'Amina' } },
      });
      prisma._state.goals.push({
        id: 'goal-allday',
        studentId: 'sp-stu-c',
        title: 'Finish IELTS 7.5',
        stage: 'PREPARATION',
        status: GoalStatus.IN_PROGRESS,
        targetDate: timedDue,
        archivedAt: null,
        student: { id: 'sp-stu-c', user: { fullName: 'Amina' } },
      });

      const posted: any[] = [];
      let seq = 1;
      const mockFetch = jest.fn(async (_url: any, init?: any) => {
        if (init?.method === 'POST' && init?.body) {
          posted.push(JSON.parse(init.body));
        }
        return { ok: true, status: 200, json: async () => ({ id: `ev-${seq++}` }) } as any;
      }) as unknown as typeof fetch;

      const service = new GoogleCalendarService(prisma, makeConfig());
      const res = await service.syncUserEventsByUserId('adm-c', mockFetch, fastRetry);
      expect(res.created).toBe(8);

      const bySummary = (needle: string) =>
        posted.find((e) => String(e.summary).includes(needle));

      // All assignments, deadlines, tasks, follow-ups, requests, applications, goals are ALL-DAY
      // holiday-style top banners (date only, no dateTime, transparency: 'transparent')
      for (const label of [
        'Essay Assignment',
        'Transcript Deadline',
        'Admin Personal Task',
        'Post-call Follow-up',
        'Request Review',
        'Harvard',
        'Finish IELTS 7.5',
      ]) {
        const ev = bySummary(label);
        expect(ev).toBeDefined();
        expect(ev.start.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(ev.end.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(ev.start.dateTime).toBeUndefined();
        expect(ev.end.dateTime).toBeUndefined();
        expect(ev.transparency).toBe('transparent');
      }

      // Meetings remain TIMED in the exact scheduled period and block time (opaque)
      const mtg = bySummary('Weekly Call');
      expect(mtg).toBeDefined();
      expect(mtg.start.dateTime).toBe(meetingStart.toISOString());
      expect(mtg.end.dateTime).toBe(meetingEnd.toISOString());
      expect(mtg.start.date).toBeUndefined();
      expect(mtg.transparency).toBe('opaque');

      // Distinct Google Calendar colorIds across all 8 event types
      const colors = [
        bySummary('Essay Assignment').colorId, // 6 Orange
        bySummary('Transcript Deadline').colorId, // 5 Yellow
        mtg.colorId, // 3 Purple
        bySummary('Admin Personal Task').colorId, // 9 Blue
        bySummary('Request Review').colorId, // 4 Pink
        bySummary('Post-call Follow-up').colorId, // 7 Cyan
        bySummary('Harvard').colorId, // 10 Green
        bySummary('Finish IELTS 7.5').colorId, // 2 Sage
      ];
      expect(new Set(colors).size).toBe(8);

      // Verify GoogleCalendarClient.patchEvent safely nulls dateTime/timeZone when converting timed -> all-day
      const client = new GoogleCalendarClient();
      let patchedBody: any = null;
      await client.patchEvent(
        'tok',
        'primary',
        'ev-1',
        {
          summary: 'Essay Assignment',
          start: { date: '2027-01-10' },
          end: { date: '2027-01-11' },
        },
        jest.fn(async (_u: any, init: any) => {
          patchedBody = JSON.parse(init.body);
          return { ok: true, status: 200, json: async () => ({ id: 'ev-1' }) };
        }) as unknown as typeof fetch,
        { maxAttempts: 1 },
      );
      expect(patchedBody.start).toEqual({
        date: '2027-01-10',
        dateTime: null,
        timeZone: null,
      });
      expect(patchedBody.end).toEqual({
        date: '2027-01-11',
        dateTime: null,
        timeZone: null,
      });
    });

    it('includes entity descriptions in Google Calendar events and automatically PATCHes when title, date, or description changes', async () => {
      const prisma = createMockPrisma();
      seedConnectedUser(prisma, { id: 'stu-desc', role: UserRole.STUDENT, email: 'studesc@gmail.com' });
      seedConnectedUser(prisma, { id: 'adm-desc', role: UserRole.ADMIN, email: 'admdesc@gmail.com' });

      const due1 = new Date(Date.now() + 3 * 86_400_000);
      const due2 = new Date(Date.now() + 6 * 86_400_000);
      prisma._state.assignments.push({
        id: 'asg-desc',
        studentId: 'sp-stu-desc',
        title: 'Motivation Letter',
        description: 'Write 650 words about leadership impact.',
        status: AssignmentStatus.IN_PROGRESS,
        currentDeadlineAt: due1,
        archivedAt: null,
        student: { id: 'sp-stu-desc', user: { fullName: 'Amina' } },
      });
      prisma._state.deadlines.push({
        id: 'dl-desc',
        studentId: 'sp-stu-desc',
        assignmentId: null,
        title: 'Official Transcript',
        category: 'Documents',
        notes: 'Must be stamped and translated into English.',
        currentDueAt: due1,
        isCompleted: false,
        archivedAt: null,
        student: { id: 'sp-stu-desc', user: { fullName: 'Amina' } },
      });

      const calls: Array<{ method: string; body: any }> = [];
      let seq = 1;
      const mockFetch = jest.fn(async (_url: any, init?: any) => {
        const body = init?.body ? JSON.parse(init.body) : null;
        calls.push({ method: init?.method || 'GET', body });
        return { ok: true, status: 200, json: async () => ({ id: `ev-${seq++}` }) } as any;
      }) as unknown as typeof fetch;

      const service = new GoogleCalendarService(prisma, makeConfig());

      // 1) Initial sync creates both events with full descriptions
      const createRes = await service.syncUserEventsByUserId('stu-desc', mockFetch, fastRetry);
      expect(createRes.created).toBe(2);
      expect(calls[0].body.description).toContain('Write 650 words about leadership impact.');
      expect(calls[1].body.description).toContain('Must be stamped and translated into English.');

      // 2) Edit ONLY the assignment description -> automatically PATCHes existing event
      calls.length = 0;
      prisma._state.assignments[0].description = 'Updated: 500 words + 2 academic examples.';
      const descUpdRes = await service.syncUserEventsByUserId('stu-desc', mockFetch, fastRetry);
      expect(descUpdRes.updated).toBe(1);
      expect(descUpdRes.created).toBe(0);
      expect(calls[0].method).toBe('PATCH');
      expect(calls[0].body.description).toContain('Updated: 500 words + 2 academic examples.');

      // 3) Edit assignment title AND date -> automatically PATCHes existing event with new title & date
      calls.length = 0;
      prisma._state.assignments[0].title = 'Personal Statement Final';
      prisma._state.assignments[0].currentDeadlineAt = due2;
      const titleDateRes = await service.syncUserEventsByUserId('stu-desc', mockFetch, fastRetry);
      expect(titleDateRes.updated).toBe(1);
      expect(titleDateRes.created).toBe(0);
      expect(calls[0].method).toBe('PATCH');
      expect(calls[0].body.summary).toBe('Personal Statement Final');
      expect(calls[0].body.start.date).toBe(due2.toISOString().slice(0, 10));
    });
  });
});
