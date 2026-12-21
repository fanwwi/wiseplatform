import { ConfigService } from '@nestjs/config';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import {
  AssignmentStatus,
  CalendarSyncStatus,
  MeetingStatus,
  UserRole,
} from '@prisma/client';
import { isAssignmentOverdue } from '../common/utils/overdue.util';
import { GoogleOAuthCallbackQueryDto } from './google-calendar/dto/google-calendar.dto';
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
      expect(pdfRes.filename).toMatch(/^wise-student-alice-student-.*\.pdf$/);
      const pdfStr = pdfRes.buffer.toString('latin1');
      expect(pdfStr.startsWith('%PDF-1.4')).toBe(true);
      expect(pdfStr).toContain('WISE ADMISSIONS PLATFORM');
      expect(pdfStr).toContain('Student Progress');
      expect(pdfStr).toContain('Alice Student');
    });

    it('supports individual student/curator reports for Admin and enforces Curator/Student IDOR protection', async () => {
      const baseService = createStatsService() as any;
      baseService.prisma.studentProfile.findUnique = jest.fn().mockResolvedValue({
        id: 'stu-1',
        status: 'ACTIVE',
        targetCountry: 'USA',
        major: 'CS',
        citizenships: ['Kazakhstan'],
        programStartDate: new Date('2026-01-15'),
        programEndDate: new Date('2027-06-01'),
        cachedProgressPercent: 80,
        user: { fullName: 'Alice Student', email: 'alice@wise.edu', lastSeenAt: new Date() },
        admissionCycle: { id: 'cyc-1', name: '2027-2028', status: 'ACTIVE' },
        academicProfile: { gpa: '3.9', gradingScale: '4.0' },
        curatorAssignments: [
          { curator: { id: 'cur-1', user: { fullName: 'Curator One', email: 'c@wise.edu' } } },
        ],
      });
      baseService.prisma.curatorProfile.findUnique = jest.fn().mockResolvedValue({
        id: 'cur-1',
        status: 'ACTIVE',
        capacity: 20,
        specialization: 'STEM',
        region: 'US',
        user: { id: 'u-cur-1', fullName: 'Curator One', email: 'c@wise.edu', lastSeenAt: new Date() },
      });
      baseService.prisma.curatorStudentAssignment.findFirst = jest
        .fn()
        .mockImplementation(({ where }) =>
          where.studentId === 'stu-1' ? { id: 'link-1' } : null,
        );

      const adminActor: any = { id: 'u-admin', role: UserRole.ADMIN, fullName: 'Admin' };
      const adminStudentStats = await baseService.getStatistics(adminActor, {
        studentId: 'stu-1',
      });
      expect(adminStudentStats.scope).toBe('STUDENT');
      expect(adminStudentStats.student?.profile?.fullName).toBe('Alice Student');

      const adminStudentPdf = await baseService.exportStatisticsPdf(adminActor, {
        studentId: 'stu-1',
      });
      expect(adminStudentPdf.filename).toMatch(/^wise-student-alice-student-/);
      expect(adminStudentPdf.buffer.toString('latin1')).toContain('Alice Student');

      const adminCuratorStats = await baseService.getStatistics(adminActor, {
        curatorId: 'cur-1',
      });
      expect(adminCuratorStats.scope).toBe('CURATOR');
      expect(adminCuratorStats.curator?.profile?.fullName).toBe('Curator One');

      const curatorActor: any = {
        id: 'u-cur-1',
        role: UserRole.CURATOR,
        fullName: 'Curator One',
        curatorProfileId: 'cur-1',
      };
      const curOwnedStudent = await baseService.getStatistics(curatorActor, {
        studentId: 'stu-1',
      });
      expect(curOwnedStudent.scope).toBe('STUDENT');
      await expect(
        baseService.getStatistics(curatorActor, { studentId: 'stu-unassigned-999' }),
      ).rejects.toThrow(/not authorized/i);

      const studentActor: any = {
        id: 'u-stu-1',
        role: UserRole.STUDENT,
        fullName: 'Alice Student',
        studentProfileId: 'stu-1',
      };
      await expect(
        baseService.getStatistics(studentActor, { studentId: 'stu-other-2' }),
      ).rejects.toThrow(/only access their own/i);
      await expect(
        baseService.getStatistics(studentActor, { curatorId: 'cur-1' }),
      ).rejects.toThrow(/only access their own/i);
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

    it('handles multi-origin FRONTEND_ORIGIN, rejects open redirects, and accepts real Google callback params (scope/authuser/prompt/hd/iss)', async () => {
      const dto = plainToInstance(GoogleOAuthCallbackQueryDto, {
        code: '4/0AcvDMr-real-code',
        state: 'signed.state',
        scope:
          'email https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/userinfo.email openid',
        authuser: '0',
        prompt: 'consent',
        hd: 'wise.edu',
        iss: 'https://accounts.google.com',
      });
      const dtoErrors = validateSync(dto, {
        whitelist: true,
        forbidNonWhitelisted: true,
      });
      expect(dtoErrors).toHaveLength(0);

      const prisma: any = {
        googleCalendarConnection: {
          findUnique: jest.fn().mockResolvedValue(null),
          upsert: jest.fn().mockResolvedValue({ id: 'conn-multi' }),
          update: jest.fn().mockResolvedValue({ id: 'conn-multi' }),
        },
        calendarEventSync: { findMany: jest.fn().mockResolvedValue([]) },
        user: { findUnique: jest.fn().mockResolvedValue(null) },
        activityLog: { create: jest.fn().mockResolvedValue({ id: 'log-multi' }) },
        $transaction: jest.fn().mockImplementation(async (fn) => fn(prisma)),
      };
      const configMap: Record<string, string> = {
        GOOGLE_CLIENT_ID: 'client-id-multi',
        GOOGLE_CLIENT_SECRET: 'client-secret-multi',
        GOOGLE_REDIRECT_URI:
          'https://api.wise.edu/api/v1/integrations/google-calendar/callback',
        FRONTEND_ORIGIN: 'https://app.wise.edu, http://localhost:3000',
      };
      const config = {
        get: (k: string) => configMap[k],
      } as unknown as ConfigService;

      const service = new GoogleCalendarService(prisma, config);
      const actor: any = {
        id: 'u-cur-1',
        role: UserRole.CURATOR,
        fullName: 'Curator Multi',
      };

      // Allowed secondary origin preserved cleanly (never comma-concatenated)
      const { authUrl: localAuthUrl } = service.buildConnectUrl(
        actor,
        'http://localhost:3000/curator/meetings',
      );
      const localState = new URL(localAuthUrl).searchParams.get('state')!;
      const mockFetch: any = jest.fn().mockImplementation(async (url: string) => {
        if (url.includes('oauth2.googleapis.com/token')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              access_token: 'acc-1',
              refresh_token: 'ref-1',
              expires_in: 3600,
            }),
          };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({ email: 'curator@gmail.com' }),
        };
      });

      const localCb = await service.handleOAuthCallback(
        { code: 'code-ok', state: localState },
        mockFetch,
      );
      expect(localCb.redirectUrl).toBe(
        'http://localhost:3000/curator/meetings?calendar=connected',
      );

      // Disallowed attacker origin falls back to first allowed origin
      const { authUrl: evilAuthUrl } = service.buildConnectUrl(
        actor,
        'https://evil.attacker.example/phish',
      );
      const evilState = new URL(evilAuthUrl).searchParams.get('state')!;
      const evilCb = await service.handleOAuthCallback(
        { error: 'access_denied', state: evilState },
        mockFetch,
      );
      expect(evilCb.redirectUrl).toBe(
        'https://app.wise.edu/curator/meetings?calendar_error=access_denied',
      );
    });

    it('marks connection revoked when Google Calendar API returns 401 during sync and treats REQUIRES_CHECK as not overdue', async () => {
      const past = new Date(Date.now() - 86_400_000);
      expect(isAssignmentOverdue(AssignmentStatus.REQUIRES_CHECK, past)).toBe(false);
      expect(isAssignmentOverdue(AssignmentStatus.UNDER_REVIEW, past)).toBe(false);
      expect(isAssignmentOverdue(AssignmentStatus.ASSIGNED, past)).toBe(true);

      let connectionRow: any = {
        id: 'conn-401',
        userId: 'u-stu-401',
        googleEmail: 'student@gmail.com',
        encryptedAccessToken: encryptGoogleToken('stale-access-token'),
        encryptedRefreshToken: encryptGoogleToken('refresh-token'),
        tokenExpiresAt: new Date(Date.now() + 3600_000),
        syncEnabled: true,
        revokedAt: null,
        lastSyncError: null,
      };
      const prisma: any = {
        googleCalendarConnection: {
          findUnique: jest.fn().mockImplementation(() => connectionRow),
          update: jest.fn().mockImplementation(({ data }) => {
            connectionRow = { ...connectionRow, ...data };
            return connectionRow;
          }),
        },
        calendarEventSync: { findMany: jest.fn().mockResolvedValue([]) },
        user: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'u-stu-401',
            role: UserRole.STUDENT,
            timezone: 'UTC',
            studentProfile: { id: 'stu-401' },
            curatorProfile: null,
          }),
        },
        meeting: {
          findMany: jest.fn().mockResolvedValue([
            {
              id: 'mtg-401',
              title: 'Check-in',
              topic: null,
              notes: null,
              meetingUrl: null,
              scheduledStartAt: new Date(Date.now() + 86_400_000),
              scheduledEndAt: new Date(Date.now() + 86_400_000 + 1800_000),
              status: MeetingStatus.SCHEDULED,
              archivedAt: null,
              curator: { user: { fullName: 'Curator' } },
              student: { user: { fullName: 'Student' } },
            },
          ]),
        },
        deadline: { findMany: jest.fn().mockResolvedValue([]) },
        studentAssignment: { findMany: jest.fn().mockResolvedValue([]) },
      };
      const config = {
        get: (k: string) =>
          ({
            GOOGLE_CLIENT_ID: 'cid',
            GOOGLE_CLIENT_SECRET: 'csec',
            FRONTEND_ORIGIN: 'http://localhost:3000',
          })[k],
      } as unknown as ConfigService;

      const service = new GoogleCalendarService(prisma, config);
      const unauthorizedFetch: any = jest.fn().mockResolvedValue({
        ok: false,
        status: 401,
        json: async () => ({ error: { code: 401, message: 'Invalid Credentials' } }),
      });

      const res = await service.syncUserEventsByUserId('u-stu-401', unauthorizedFetch);
      expect(res.lastError).toContain('reconnect');
      expect(connectionRow.syncEnabled).toBe(false);
      expect(connectionRow.revokedAt).toBeInstanceOf(Date);
    });
  });
});
