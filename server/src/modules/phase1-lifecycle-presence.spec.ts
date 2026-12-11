import {
  ConflictException,
  ExecutionContext,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import {
  AdmissionCycleStatus,
  CuratorAssignmentRole,
  CuratorStatus,
  UserRole,
} from '@prisma/client';
import { RolesGuard } from '../common/guards/roles.guard';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { OwnershipService } from '../common/services/ownership.service';
import { AuthService } from './auth/auth.service';
import { CuratorsService } from './curators/curators.service';
import { PresenceService } from './presence/presence.service';
import { UniversitiesService } from './universities/universities.service';

const adminActor: AuthenticatedUser = {
  id: 'admin-1',
  email: 'admin@wise.test',
  role: UserRole.ADMIN,
  fullName: 'Admin User',
  timezone: 'UTC',
  curatorProfileId: null,
  studentProfileId: null,
};

const pendingCuratorActor: AuthenticatedUser = {
  id: 'cur-user-1',
  email: 'pending@wise.test',
  role: UserRole.CURATOR,
  fullName: 'Pending Curator',
  timezone: 'UTC',
  curatorProfileId: 'cur-prof-1',
  curatorStatus: CuratorStatus.PENDING,
  studentProfileId: null,
};

const activeCuratorActor: AuthenticatedUser = {
  id: 'cur-user-1',
  email: 'active@wise.test',
  role: UserRole.CURATOR,
  fullName: 'Active Curator',
  timezone: 'UTC',
  curatorProfileId: 'cur-prof-1',
  curatorStatus: CuratorStatus.ACTIVE,
  studentProfileId: null,
};

const studentActor: AuthenticatedUser = {
  id: 'stu-user-1',
  email: 'student@wise.test',
  role: UserRole.STUDENT,
  fullName: 'Student User',
  timezone: 'UTC',
  curatorProfileId: null,
  studentProfileId: 'stu-prof-1',
};

describe('Phase 1 — Curator Activation, Profile Editing, Cycles, Sessions & Presence', () => {
  describe('Curator Pending Activation & RolesGuard', () => {
    it('creates newly onboarded curator with PENDING status regardless of input status', async () => {
      let capturedCuratorData: Record<string, unknown> | null = null;
      const prismaMock = {
        $transaction: jest.fn(async (cb) =>
          cb({
            user: {
              findUnique: jest.fn().mockResolvedValue(null),
              create: jest.fn().mockResolvedValue({
                id: 'cur-user-1',
                email: 'newcur@wise.test',
                fullName: 'New Curator',
                role: UserRole.CURATOR,
                isActive: true,
              }),
            },
            curatorProfile: {
              create: jest.fn(async ({ data }) => {
                capturedCuratorData = data;
                return {
                  id: 'cur-prof-1',
                  ...data,
                  user: {
                    id: 'cur-user-1',
                    email: 'newcur@wise.test',
                    fullName: 'New Curator',
                    role: UserRole.CURATOR,
                    isActive: true,
                  },
                };
              }),
            },
            activityLog: { create: jest.fn().mockResolvedValue({}) },
          }),
        ),
      };

      const authMock = {
        hashPassword: jest.fn().mockResolvedValue('hashed'),
      };

      const service = new CuratorsService(
        prismaMock as never,
        new OwnershipService(prismaMock as never),
        authMock as never,
      );

      const res = await service.createCurator(adminActor, {
        email: 'newcur@wise.test',
        fullName: 'New Curator',
        status: CuratorStatus.ACTIVE, // Attempted override must be ignored
      });

      expect(capturedCuratorData).toBeTruthy();
      expect((capturedCuratorData as unknown as Record<string, unknown>).status).toBe(
        CuratorStatus.PENDING,
      );
      expect(res.status).toBe(CuratorStatus.PENDING);
    });

    it('blocks PENDING curator on normal curator routes via RolesGuard unless @AllowPendingCurator is set', () => {
      const reflector = new Reflector();
      const guard = new RolesGuard(reflector);

      const makeCtx = (user: AuthenticatedUser, allowPending: boolean) => {
        jest
          .spyOn(reflector, 'getAllAndOverride')
          .mockImplementation((key: unknown) => {
            if (key === 'roles') return [UserRole.CURATOR];
            if (key === 'allowPendingCurator') return allowPending;
            return undefined;
          });
        return {
          getHandler: () => ({}),
          getClass: () => ({}),
          switchToHttp: () => ({
            getRequest: () => ({ user }),
          }),
        } as unknown as ExecutionContext;
      };

      expect(() => guard.canActivate(makeCtx(pendingCuratorActor, false))).toThrow(
        ForbiddenException,
      );
      expect(guard.canActivate(makeCtx(pendingCuratorActor, true))).toBe(true);
      expect(guard.canActivate(makeCtx(activeCuratorActor, false))).toBe(true);
    });

    it('activates PENDING curator atomically, rejects repeated activation with 409, and rejects non-curator actors', async () => {
      let currentStatus: CuratorStatus = CuratorStatus.PENDING;
      const prismaMock = {
        $transaction: jest.fn(async (cb) =>
          cb({
            curatorProfile: {
              updateMany: jest.fn(async ({ where }) => {
                if (currentStatus === where.status) {
                  currentStatus = CuratorStatus.ACTIVE;
                  return { count: 1 };
                }
                return { count: 0 };
              }),
              findUnique: jest.fn().mockResolvedValue({
                id: 'cur-prof-1',
                status: CuratorStatus.ACTIVE,
                user: { id: 'cur-user-1', email: 'c@wise.test', fullName: 'Curator' },
              }),
            },
            user: { update: jest.fn().mockResolvedValue({}) },
            activityLog: { create: jest.fn().mockResolvedValue({}) },
          }),
        ),
        user: { findMany: jest.fn().mockResolvedValue([]) },
      };

      const service = new CuratorsService(
        prismaMock as never,
        new OwnershipService(prismaMock as never),
        {} as never,
      );

      await expect(service.activateSelf(studentActor)).rejects.toThrow(
        ForbiddenException,
      );

      const first = await service.activateSelf(pendingCuratorActor);
      expect(first?.status).toBe(CuratorStatus.ACTIVE);

      // Repeated activation must be rejected cleanly with ConflictException
      await expect(service.activateSelf(pendingCuratorActor)).rejects.toThrow(
        ConflictException,
      );
    });

    it('prevents assigning students to a PENDING curator and blocks curator self-edits to email/status/capacity', async () => {
      const prismaMock = {
        $transaction: jest.fn(async (cb) =>
          cb({
            curatorProfile: {
              findUnique: jest.fn().mockResolvedValue({
                id: 'cur-prof-1',
                status: CuratorStatus.PENDING,
                archivedAt: null,
                user: { fullName: 'Pending Cur', isActive: true },
              }),
            },
          }),
        ),
      };

      const service = new CuratorsService(
        prismaMock as never,
        new OwnershipService(prismaMock as never),
        {} as never,
      );

      await expect(
        service.assignStudents(adminActor, 'cur-prof-1', {
          studentIds: ['11111111-1111-4111-8111-111111111111'],
          assignmentRole: CuratorAssignmentRole.PRIMARY,
        }),
      ).rejects.toThrow(ConflictException);

      await expect(
        service.updateCurator(activeCuratorActor, 'cur-prof-1', {
          email: 'hacked@wise.test',
        }),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        service.updateCurator(activeCuratorActor, 'cur-prof-1', {
          status: CuratorStatus.INACTIVE,
        }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('Sessions Rotation & Presence Tracking', () => {
    it('rotates refresh tokens (creating replacement before linking FK) and rejects expired max session lifetime', async () => {
      const config = new ConfigService({
        JWT_ACCESS_SECRET: 'a'.repeat(40),
        JWT_REFRESH_SECRET: 'b'.repeat(40),
        JWT_ACCESS_EXPIRES_IN: '30m',
        JWT_REFRESH_EXPIRES_IN: '30d',
        SESSION_MAX_LIFETIME: '90d',
      });
      const jwtService = new JwtService();
      const rawRefresh = await jwtService.signAsync(
        { sub: 'u1', tokenId: 't1', familyId: 'f1', type: 'refresh' },
        { secret: 'b'.repeat(40), expiresIn: '30d' },
      );

      const ops: string[] = [];
      const prismaMock = {
        refreshToken: {
          findUnique: jest.fn().mockResolvedValue({
            id: 't1',
            userId: 'u1',
            familyId: 'f1',
            revokedAt: null,
            expiresAt: new Date(Date.now() + 1000 * 60 * 60),
            sessionStartedAt: new Date(Date.now() - 1000 * 60 * 60),
            user: {
              id: 'u1',
              email: 'u1@wise.test',
              role: UserRole.STUDENT,
              fullName: 'User One',
              timezone: 'UTC',
              isActive: true,
              archivedAt: null,
              passwordHash: 'hash',
              studentProfile: { id: 'sp-1', status: 'ACTIVE', archivedAt: null },
              curatorProfile: null,
            },
          }),
          updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        },
        $transaction: jest.fn(async (cb) =>
          cb({
            refreshToken: {
              updateMany: jest.fn(async () => {
                ops.push('claim');
                return { count: 1 };
              }),
              create: jest.fn(async () => {
                ops.push('create');
                return {};
              }),
              update: jest.fn(async () => {
                ops.push('link');
                return {};
              }),
            },
          }),
        ),
      };

      const authService = new AuthService(
        prismaMock as never,
        jwtService,
        config,
      );

      const rotated = await authService.refreshTokens(rawRefresh, {});
      expect(rotated.tokens.accessToken).toBeTruthy();
      expect(rotated.tokens.refreshToken).toBeTruthy();
      expect(ops).toEqual(['claim', 'create', 'link']);

      // Now simulate session exceeding SESSION_MAX_LIFETIME
      prismaMock.refreshToken.findUnique.mockResolvedValueOnce({
        id: 't2',
        userId: 'u1',
        familyId: 'f1',
        revokedAt: null,
        expiresAt: new Date(Date.now() + 1000 * 60 * 60),
        sessionStartedAt: new Date(Date.now() - 91 * 24 * 60 * 60 * 1000),
        user: { id: 'u1', isActive: true, archivedAt: null, passwordHash: 'h' },
      });

      await expect(authService.refreshTokens(rawRefresh, {})).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('tracks throttled presence, expires stale online timestamps, clears on offline, and blocks unauthorized access', async () => {
      const config = new ConfigService({
        PRESENCE_ONLINE_TIMEOUT_SECONDS: 180,
        PRESENCE_RECENT_TIMEOUT_SECONDS: 900,
        PRESENCE_DB_SYNC_INTERVAL_SECONDS: 60,
      });
      const userUpdate = jest.fn().mockResolvedValue({});
      const prismaMock = {
        user: { update: userUpdate },
      };

      const ownership = {
        getAssignedStudentIds: jest.fn().mockResolvedValue(['stu-prof-1']),
      };

      const presence = new PresenceService(
        prismaMock as never,
        config,
        ownership as never,
      );

      await presence.recordHeartbeat('u1');
      await presence.recordHeartbeat('u1');
      // Throttled: second heartbeat within 60s should NOT hit DB again
      expect(userUpdate).toHaveBeenCalledTimes(1);

      const nowSnap = presence.computePresence('u1', null);
      expect(nowSnap.status).toBe('ONLINE');
      expect(nowSnap.isOnline).toBe(true);

      // Stale timestamp beyond 180s transitions to RECENT or OFFLINE
      const staleFiveMin = presence.computePresence(
        'u-stale',
        new Date(Date.now() - 5 * 60 * 1000),
      );
      expect(staleFiveMin.status).toBe('RECENT');
      expect(staleFiveMin.isOnline).toBe(false);

      const staleTwoHours = presence.computePresence(
        'u-old',
        new Date(Date.now() - 2 * 60 * 60 * 1000),
      );
      expect(staleTwoHours.status).toBe('OFFLINE');
      expect(staleTwoHours.isOnline).toBe(false);

      // Logout clears online status
      await presence.markOffline('u1');
      const afterLogout = presence.computePresence('u1', null);
      expect(afterLogout.isOnline).toBe(false);

      // Unauthorized presence queries
      await expect(
        presence.getAuthorizedStudentsPresence(studentActor),
      ).rejects.toThrow(ForbiddenException);
      await expect(
        presence.getAuthorizedCuratorsPresence(activeCuratorActor),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('Admission Cycle Management', () => {
    it('prevents deleting linked cycles and allows deleting unused cycles', async () => {
      const findUnique = jest
        .fn()
        .mockResolvedValueOnce({
          id: 'cyc-used',
          name: '2027-2028',
          status: AdmissionCycleStatus.ACTIVE,
          _count: { students: 2, applications: 1, systemSettings: 0 },
        })
        .mockResolvedValueOnce({
          id: 'cyc-free',
          name: '2029-2030',
          status: AdmissionCycleStatus.ACTIVE,
          _count: { students: 0, applications: 0, systemSettings: 0 },
        });
      const prismaMock = {
        $transaction: jest.fn(async (cb) =>
          cb({
            admissionCycle: {
              findUnique,
              delete: jest.fn().mockResolvedValue({ id: 'cyc-free' }),
            },
            activityLog: { create: jest.fn().mockResolvedValue({}) },
          }),
        ),
      };

      const service = new UniversitiesService(prismaMock as never);
      await expect(
        service.deleteAdmissionCycle(adminActor, 'cyc-used'),
      ).rejects.toThrow(ConflictException);

      const deleted = await service.deleteAdmissionCycle(adminActor, 'cyc-free');
      expect(deleted).toEqual({ deleted: true, id: 'cyc-free' });
    });
  });
});
