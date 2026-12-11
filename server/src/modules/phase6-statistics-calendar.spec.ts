import { ConfigService } from '@nestjs/config';
import {
  CalendarSyncStatus,
  MeetingStatus,
  UserRole,
} from '@prisma/client';
import {
  decryptGoogleToken,
  encryptGoogleToken,
  signOAuthState,
  verifyOAuthState,
} from './google-calendar/google-calendar.crypto';
import { GoogleCalendarService } from './google-calendar/google-calendar.service';
import { StatisticsService } from './statistics/statistics.service';

describe('Phase 6 — Statistics, PDF Exports & Google Calendar (Features 13 & 21)', () => {
  describe('StatisticsService & WisePdfBuilder', () => {
    function createStatsService() {
      const prisma: any = {
        studentAssignment: {
          groupBy: jest.fn().mockResolvedValue([
            { status: 'APPROVED', _count: { _all: 4 } },
            { status: 'REQUIRES_CHECK', _count: { _all: 2 } },
            { status: 'ASSIGNED', _count: { _all: 3 } },
            { status: 'REVISION_REQUIRED', _count: { _all: 1 } },
          ]),
          count: jest.fn().mockResolvedValue(1),
        },
        goal: {
          findMany: jest.fn().mockResolvedValue([
            { status: 'IN_PROGRESS', progressPercent: 60 },
            { status: 'COMPLETED', progressPercent: 100 },
          ]),
          groupBy: jest.fn().mockResolvedValue([
            { studentId: 'stu-1', _avg: { progressPercent: 80 }, _count: { _all: 2 } },
          ]),
          count: jest.fn().mockResolvedValue(2),
          aggregate: jest.fn().mockResolvedValue({ _avg: { progressPercent: 80 } }),
        },
        goalMilestone: {
          groupBy: jest.fn().mockResolvedValue([
            { status: 'APPROVED', _count: { _all: 3 } },
            { status: 'IN_PROGRESS', _count: { _all: 2 } },
          ]),
        },
        meeting: {
          groupBy: jest.fn().mockResolvedValue([
            { status: 'COMPLETED', _count: { _all: 2 } },
            { status: 'SCHEDULED', _count: { _all: 1 } },
          ]),
          count: jest.fn().mockResolvedValue(1),
        },
        deadline: {
          count: jest
            .fn()
            .mockResolvedValueOnce(5)
            .mockResolvedValueOnce(3)
            .mockResolvedValueOnce(1),
        },
        universityApplication: {
          groupBy: jest.fn().mockResolvedValue([
            { status: 'ACCEPTED', _count: { _all: 1 } },
            { status: 'APPLYING', _count: { _all: 2 } },
            { admissionCycleId: 'cyc-1', _count: { _all: 3 } },
          ]),
        },
        videoLessonProgress: {
          count: jest.fn().mockResolvedValue(2),
        },
        videoLesson: {
          count: jest.fn().mockResolvedValue(5),
        },
        curatorStudentAssignment: {
          findMany: jest.fn().mockResolvedValue([
            {
              studentId: 'stu-1',
              assignmentRole: 'PRIMARY',
              assignedAt: new Date(),
              student: {
                id: 'stu-1',
                lastCuratorActivityAt: new Date(),
                user: {
                  id: 'u-stu-1',
                  fullName: 'Student One',
                  email: 's1@wise.edu',
                  lastSeenAt: new Date(),
                },
              },
            },
          ]),
          groupBy: jest.fn().mockResolvedValue([
            { curatorId: 'cur-1', _count: { _all: 1 } },
          ]),
        },
        studentProfile: {
          groupBy: jest.fn().mockResolvedValue([
            { status: 'ACTIVE', _count: { _all: 12 } },
            { admissionCycleId: 'cyc-1', _count: { _all: 12 } },
          ]),
        },
        curatorProfile: {
          groupBy: jest.fn().mockResolvedValue([
            { status: 'ACTIVE', _count: { _all: 3 } },
            { status: 'PENDING', _count: { _all: 1 } },
          ]),
          findMany: jest.fn().mockResolvedValue([
            {
              id: 'cur-1',
              status: 'ACTIVE',
              user: { id: 'u-cur-1', fullName: 'Curator One', email: 'c1@wise.edu' },
            },
          ]),
        },
        assignmentSubmission: {
          count: jest.fn().mockResolvedValue(9),
        },
        admissionCycle: {
          findMany: jest.fn().mockResolvedValue([
            { id: 'cyc-1', name: '2027-2028', isActive: true, archivedAt: null },
          ]),
        },
      };

      const presence: any = {
        computePresenceMap: jest.fn().mockResolvedValue(
          new Map([
            ['u-stu-1', { status: 'ONLINE', isOnline: true, lastSeenAt: new Date().toISOString() }],
          ]),
        ),
      };

      return new StatisticsService(prisma, presence);
    }

    it('computes real DB student statistics and generates a valid WISE PDF', async () => {
      const service = createStatsService();
      const studentActor: any = {
        id: 'u-stu-1',
        role: UserRole.STUDENT,
        fullName: 'Alice Student',
        studentProfileId: 'stu-1',
      };

      const stats = await service.getStatistics(studentActor, {});
      expect(stats.role).toBe(UserRole.STUDENT);
      expect(stats.student?.assignments.totalAssigned).toBe(10);
      expect(stats.student?.assignments.approved).toBe(4);
      expect(stats.student?.assignments.awaitingReview).toBe(2);
      expect(stats.student?.goalsAndMilestones.averageGoalProgressPercent).toBe(80);
      expect(stats.student?.applications.accepted).toBe(1);

      const pdfRes = await service.exportStatisticsPdf(studentActor, {});
      expect(pdfRes.filename).toMatch(/^wise-student-statistics-.*\.pdf$/);
      const pdfStr = pdfRes.buffer.toString('latin1');
      expect(pdfStr.startsWith('%PDF-1.4')).toBe(true);
      expect(pdfStr).toContain('WISE ADMISSIONS PLATFORM');
      expect(pdfStr).toContain('Student Progress');
      expect(pdfStr).toContain('Alice Student');
    });

    it('computes role-scoped curator & admin statistics and PDF exports', async () => {
      const curatorService = createStatsService();
      const curatorStats = await curatorService.getStatistics(
        {
          id: 'u-cur-1',
          role: UserRole.CURATOR,
          fullName: 'Curator One',
          curatorProfileId: 'cur-1',
        } as any,
        {},
      );
      expect(curatorStats.curator?.students.totalAssigned).toBe(1);
      expect(curatorStats.curator?.students.onlineStudents).toBe(1);
      expect(curatorStats.curator?.assignments.requiresCheck).toBe(2);

      const adminService = createStatsService();
      const adminPdf = await adminService.exportStatisticsPdf(
        { id: 'u-admin', role: UserRole.ADMIN, fullName: 'Platform Admin' } as any,
        {},
      );
      const pdfStr = adminPdf.buffer.toString('latin1');
      expect(pdfStr).toContain('Platform Operations');
      expect(pdfStr).toContain('2027-2028');
    });
  });

  describe('GoogleCalendarService & OAuth Crypto', () => {
    it('encrypts/decrypts OAuth tokens and rejects tampered OAuth state', () => {
      const cipher = encryptGoogleToken('refresh-token-secret-xyz');
      expect(cipher).not.toContain('refresh-token-secret-xyz');
      expect(decryptGoogleToken(cipher)).toBe('refresh-token-secret-xyz');

      const state = signOAuthState('user-1', UserRole.STUDENT);
      const parsed = verifyOAuthState(state);
      expect(parsed?.userId).toBe('user-1');
      expect(verifyOAuthState(`${state}tampered`)).toBeNull();
    });

    it('connects Google OAuth, prevents duplicate events, updates, cancels, handles revoked tokens, and disconnects', async () => {
      let connectionRow: any = null;
      const syncRows: any[] = [];

      const meetingRows: any[] = [
        {
          id: '11111111-1111-4111-8111-111111111111',
          title: 'Essay Review',
          topic: 'Common App',
          notes: null,
          meetingUrl: null,
          scheduledStartAt: new Date(Date.now() + 86_400_000),
          scheduledEndAt: new Date(Date.now() + 86_400_000 + 1800_000),
          status: MeetingStatus.SCHEDULED,
          archivedAt: null,
          curator: { user: { fullName: 'Curator One' } },
          student: { user: { fullName: 'Student One' } },
        },
      ];

      const prisma: any = {
        googleCalendarConnection: {
          findUnique: jest.fn().mockImplementation(({ where }) => {
            if (!connectionRow) return null;
            if (where.userId && connectionRow.userId === where.userId) return connectionRow;
            if (where.id && connectionRow.id === where.id) return connectionRow;
            return null;
          }),
          upsert: jest.fn().mockImplementation(({ create, update }) => {
            connectionRow = connectionRow
              ? { ...connectionRow, ...update }
              : { id: 'conn-1', ...create };
            return connectionRow;
          }),
          update: jest.fn().mockImplementation(({ data }) => {
            connectionRow = { ...connectionRow, ...data };
            return connectionRow;
          }),
          delete: jest.fn().mockImplementation(() => {
            connectionRow = null;
            syncRows.length = 0;
            return { id: 'conn-1' };
          }),
        },
        calendarEventSync: {
          findMany: jest.fn().mockImplementation(() => syncRows),
          create: jest.fn().mockImplementation(({ data }) => {
            const row = { id: `sync-${syncRows.length + 1}`, ...data };
            syncRows.push(row);
            return row;
          }),
          update: jest.fn().mockImplementation(({ where, data }) => {
            const idx = syncRows.findIndex((r) => r.id === where.id);
            if (idx >= 0) {
              syncRows[idx] = { ...syncRows[idx], ...data };
              return syncRows[idx];
            }
            return null;
          }),
        },
        user: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'u-stu-1',
            role: UserRole.STUDENT,
            timezone: 'UTC',
            studentProfile: { id: 'stu-1' },
            curatorProfile: null,
          }),
        },
        meeting: {
          findMany: jest.fn().mockImplementation(() => meetingRows),
        },
        deadline: { findMany: jest.fn().mockResolvedValue([]) },
        studentAssignment: { findMany: jest.fn().mockResolvedValue([]) },
        activityLog: { create: jest.fn().mockResolvedValue({ id: 'log-1' }) },
        $transaction: jest.fn().mockImplementation(async (fn) => fn(prisma)),
      };

      const configMap: Record<string, string> = {
        GOOGLE_CLIENT_ID: 'client-id-123',
        GOOGLE_CLIENT_SECRET: 'client-secret-456',
        GOOGLE_REDIRECT_URI: 'http://localhost:4000/api/v1/integrations/google-calendar/callback',
        FRONTEND_ORIGIN: 'http://localhost:3000',
      };
      const config = {
        get: (k: string) => configMap[k],
      } as unknown as ConfigService;

      const service = new GoogleCalendarService(prisma, config);
      const actor: any = {
        id: 'u-stu-1',
        role: UserRole.STUDENT,
        fullName: 'Student One',
        studentProfileId: 'stu-1',
      };

      const { authUrl } = service.buildConnectUrl(actor);
      const stateParam = new URL(authUrl).searchParams.get('state')!;
      expect(authUrl).toContain('accounts.google.com/o/oauth2/v2/auth');

      let googleCreateCalls = 0;
      let googlePatchCalls = 0;
      let googleDeleteCalls = 0;

      const mockFetch: any = jest.fn().mockImplementation(async (url: string, init?: any) => {
        if (url.includes('oauth2.googleapis.com/token')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              access_token: 'access-tok-1',
              refresh_token: 'refresh-tok-1',
              expires_in: 3600,
              scope: 'https://www.googleapis.com/auth/calendar.events',
            }),
          };
        }
        if (url.includes('oauth2/v2/userinfo')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({ email: 'personal.gmail@gmail.com' }),
          };
        }
        if (url.includes('calendars/primary/events') && init?.method === 'POST') {
          googleCreateCalls += 1;
          return {
            ok: true,
            status: 200,
            json: async () => ({ id: 'gcal-evt-99' }),
          };
        }
        if (url.includes('calendars/primary/events/gcal-evt-99') && init?.method === 'PATCH') {
          googlePatchCalls += 1;
          return { ok: true, status: 200, json: async () => ({ id: 'gcal-evt-99' }) };
        }
        if (url.includes('calendars/primary/events/gcal-evt-99') && init?.method === 'DELETE') {
          googleDeleteCalls += 1;
          return { ok: true, status: 204, json: async () => ({}) };
        }
        return { ok: true, status: 200, json: async () => ({}) };
      });

      const cbRes = await service.handleOAuthCallback(
        { code: 'auth-code-1', state: stateParam },
        mockFetch,
      );
      expect(cbRes.redirectUrl).toBe('http://localhost:3000/student/meetings?calendar=connected');
      expect(connectionRow.googleEmail).toBe('personal.gmail@gmail.com');
      expect(connectionRow.encryptedRefreshToken).not.toContain('refresh-tok-1');

      // Even when callback triggered background sync + explicit repeated sync calls, event is created only ONCE (zero duplicates)
      await service.syncUserEvents(actor, mockFetch);
      await service.syncUserEvents(actor, mockFetch);
      expect(googleCreateCalls).toBe(1);
      expect(syncRows.length).toBe(1);

      // Update WISE meeting -> PATCH Google Calendar event
      meetingRows[0].title = 'Updated Essay Review';
      const sync3 = await service.syncUserEvents(actor, mockFetch);
      expect(sync3.updated).toBe(1);
      expect(googlePatchCalls).toBe(1);

      // Cancel WISE meeting -> DELETE Google Calendar event
      meetingRows[0].status = MeetingStatus.CANCELLED;
      const sync4 = await service.syncUserEvents(actor, mockFetch);
      expect(sync4.cancelled).toBe(1);
      expect(googleDeleteCalls).toBe(1);
      expect(syncRows[0].status).toBe(CalendarSyncStatus.CANCELLED);

      // Simulate expired access token + revoked refresh token from Google -> fails gracefully
      connectionRow.tokenExpiresAt = new Date(Date.now() - 10_000);
      const revokedFetch: any = jest.fn().mockResolvedValue({
        ok: false,
        status: 400,
        json: async () => ({ error: 'invalid_grant' }),
      });
      const tokenAfterRevoke = await service.ensureValidAccessToken(
        connectionRow.id,
        revokedFetch,
      );
      expect(tokenAfterRevoke).toBeNull();
      expect(connectionRow.syncEnabled).toBe(false);
      expect(connectionRow.revokedAt).toBeInstanceOf(Date);

      // Disconnect works cleanly
      const disc = await service.disconnect(actor, mockFetch);
      expect(disc.disconnected).toBe(true);
      expect(connectionRow).toBeNull();
    });
  });
});
