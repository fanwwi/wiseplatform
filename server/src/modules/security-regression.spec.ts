import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import {
  AudienceType,
  CuratorStatus,
  Prisma,
  RequirementStatus,
  ResourceVisibility,
  StudentStatus,
  UserRole,
} from '@prisma/client';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { OwnershipService } from '../common/services/ownership.service';
import { SecurityRateLimiter } from '../common/security/security-rate-limiter.service';
import { hashPasswordArgon2id } from '../common/utils/password-hash.util';
import { BackgroundEventService } from '../redis/background-event.service';
import { ActivityLogsService } from './activity-logs/activity-logs.service';
import { ApplicationsService } from './applications/applications.service';
import { ArchiveService } from './archive/archive.service';
import { AssignmentsService } from './assignments/assignments.service';
import { AuthService } from './auth/auth.service';
import { DeadlinesService } from './deadlines/deadlines.service';
import { DocumentsService } from './documents/documents.service';
import { IssuesService } from './issues/issues.service';
import { NotificationsService } from './notifications/notifications.service';
import { ResourcesService } from './resources/resources.service';
import { SettingsService } from './settings/settings.service';
import { AcademicProfileService } from './students/academic-profile.service';
import { StudentsService } from './students/students.service';
import { UniversitiesService } from './universities/universities.service';

const adminActor: AuthenticatedUser = {
  id: 'admin-user-1',
  email: 'admin@wise.test',
  role: UserRole.ADMIN,
  fullName: 'Platform Admin',
  timezone: 'UTC',
  curatorProfileId: null,
  studentProfileId: null,
};

const curatorActor: AuthenticatedUser = {
  id: 'curator-user-1',
  email: 'curator@wise.test',
  role: UserRole.CURATOR,
  fullName: 'Curator One',
  timezone: 'UTC',
  curatorProfileId: 'curator-prof-1',
  studentProfileId: null,
};

const studentActor: AuthenticatedUser = {
  id: 'student-user-1',
  email: 'student@wise.test',
  role: UserRole.STUDENT,
  fullName: 'Student One',
  timezone: 'UTC',
  curatorProfileId: null,
  studentProfileId: 'student-prof-1',
};

describe('Service-Layer Security Regression Suite (Mocked DB / No PostgreSQL Mutation)', () => {
  describe('Authentication, Enumeration, Throttling, Password Change & Logout', () => {
    it('returns identical generic UnauthorizedException on unknown email, wrong password, inactive curator, and archived student + logs LOGIN_FAILED', async () => {
      const validHash = await hashPasswordArgon2id('CorrectPass123!');
      const activityCreate = jest.fn().mockResolvedValue({});
      const prismaMock = {
        user: {
          findUnique: jest.fn(),
        },
        activityLog: { create: activityCreate },
      };
      const limiter = new SecurityRateLimiter();
      const authService = new AuthService(
        prismaMock as any,
        new JwtService({}),
        new ConfigService({ JWT_ACCESS_SECRET: 'a'.repeat(32), JWT_REFRESH_SECRET: 'b'.repeat(32) }),
        limiter,
      );

      // Unknown email
      prismaMock.user.findUnique.mockResolvedValueOnce(null);
      await expect(
        authService.login({ email: 'nobody@wise.test', password: 'WrongPassword1!' }, { ipAddress: '1.1.1.1' }),
      ).rejects.toThrow(new UnauthorizedException('Invalid email or password.'));

      // Inactive curator (note: previously leaked curator deactivation status!)
      prismaMock.user.findUnique.mockResolvedValueOnce({
        id: 'cur-u',
        email: 'cur@wise.test',
        passwordHash: validHash,
        isActive: true,
        archivedAt: null,
        role: UserRole.CURATOR,
        curatorProfile: { id: 'cp-1', status: CuratorStatus.INACTIVE, archivedAt: null },
        studentProfile: null,
      });
      await expect(
        authService.login({ email: 'cur@wise.test', password: 'WrongPassword1!' }, { ipAddress: '1.1.1.1' }),
      ).rejects.toThrow(new UnauthorizedException('Invalid email or password.'));

      // Archived student (even with correct password, must never leak archived state pre-auth)
      prismaMock.user.findUnique.mockResolvedValueOnce({
        id: 'stu-u',
        email: 'arch@wise.test',
        passwordHash: validHash,
        isActive: true,
        archivedAt: null,
        role: UserRole.STUDENT,
        curatorProfile: null,
        studentProfile: { id: 'sp-1', status: StudentStatus.ARCHIVED, archivedAt: new Date() },
      });
      await expect(
        authService.login({ email: 'arch@wise.test', password: 'CorrectPass123!' }, { ipAddress: '1.1.1.1' }),
      ).rejects.toThrow(new UnauthorizedException('Invalid email or password.'));

      // Audit logs never contain raw submitted passwords
      expect(activityCreate).toHaveBeenCalledTimes(3);
      for (const call of activityCreate.mock.calls) {
        const serialized = JSON.stringify(call[0]);
        expect(serialized).toContain('LOGIN_FAILED');
        expect(serialized).not.toContain('WrongPassword1!');
        expect(serialized).not.toContain('CorrectPass123!');
      }

      // Per-account throttle triggers HTTP 429 on repeated failures across distributed IPs
      for (let i = 0; i < 10; i++) {
        prismaMock.user.findUnique.mockResolvedValueOnce(null);
        await expect(
          authService.login({ email: 'victim@wise.test', password: 'BadPass123!' }, { ipAddress: `10.0.0.${i}` }),
        ).rejects.toThrow(UnauthorizedException);
      }
      prismaMock.user.findUnique.mockResolvedValueOnce(null);
      try {
        await authService.login({ email: 'victim@wise.test', password: 'BadPass123!' }, { ipAddress: '10.0.0.99' });
        fail('Expected 429 Too Many Requests');
      } catch (err) {
        expect(err).toBeInstanceOf(HttpException);
        expect((err as HttpException).getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
      }

      limiter.onModuleDestroy();
    }, 15000);

    it('revokes all active refresh token families on Bearer logout without refresh cookie', async () => {
      const updateMany = jest.fn().mockResolvedValue({ count: 2 });
      const authService = new AuthService(
        { refreshToken: { updateMany } } as any,
        new JwtService({}),
        new ConfigService({}),
      );

      await authService.logout(undefined, 'user-123');
      expect(updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId: 'user-123', revokedAt: null },
          data: expect.objectContaining({ revokedReason: 'USER_LOGOUT_ALL' }),
        }),
      );
    });

    it('changePassword clears encryptedGeneratedPassword and revokes prior refresh families', async () => {
      const currentHash = await hashPasswordArgon2id('OldPassword123');
      const txMock = {
        refreshToken: { updateMany: jest.fn().mockResolvedValue({ count: 1 }), create: jest.fn().mockResolvedValue({}) },
        user: { update: jest.fn().mockResolvedValue({}) },
        activityLog: { create: jest.fn().mockResolvedValue({}) },
      };
      const prismaMock = {
        user: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'u1',
            email: 'u1@wise.test',
            role: UserRole.STUDENT,
            fullName: 'Stu',
            timezone: 'UTC',
            passwordHash: currentHash,
            isActive: true,
            archivedAt: null,
            curatorProfile: null,
            studentProfile: { id: 'sp-1' },
          }),
        },
        $transaction: jest.fn(async (fn) => fn(txMock)),
      };
      const authService = new AuthService(
        prismaMock as any,
        new JwtService({}),
        new ConfigService({
          JWT_ACCESS_SECRET: 'a'.repeat(32),
          JWT_REFRESH_SECRET: 'b'.repeat(32),
        }),
      );

      await authService.changePassword(
        'u1',
        { currentPassword: 'OldPassword123', newPassword: 'NewStrongPass99' },
        { ipAddress: '127.0.0.1' },
      );

      expect(txMock.user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'u1' },
          data: expect.objectContaining({ encryptedGeneratedPassword: null }),
        }),
      );
      expect(txMock.refreshToken.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ revokedReason: 'PASSWORD_CHANGED' }),
        }),
      );
    });
  });

  describe('RBAC, Catalog Isolation, Groups, Hard-Delete Locks & Template Visibility', () => {
    it('blocks Students and Curators from creating entries directly in admin University catalog', async () => {
      const uniService = new UniversitiesService({} as any);
      await expect(
        uniService.createUniversity(studentActor, { name: 'Fake Univ', country: 'US' }),
      ).rejects.toThrow(ForbiddenException);
      await expect(
        uniService.createUniversity(curatorActor, { name: 'Fake Univ', country: 'US' }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('blocks Curators from permanently deleting students, deadlines, or archived items', async () => {
      const studentsService = new StudentsService({} as any, {} as any, {} as any);
      const deadlinesService = new DeadlinesService({} as any, {} as any, {} as any);
      const archiveService = new ArchiveService({} as any, studentsService, {} as any);

      await expect(studentsService.deleteStudent(curatorActor, 'stu-1')).rejects.toThrow(ForbiddenException);
      await expect(deadlinesService.deletePermanent(curatorActor, 'dl-1')).rejects.toThrow(ForbiddenException);
      await expect(archiveService.deleteItemPermanently(curatorActor, 'deadlines', 'dl-1')).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('blocks Admin permanent deadline delete if deadline is not archived first', async () => {
      const prismaMock = {
        deadline: { findUnique: jest.fn().mockResolvedValue({ id: 'dl-1', archivedAt: null }) },
      };
      const deadlinesService = new DeadlinesService(prismaMock as any, {} as any, {} as any);
      await expect(deadlinesService.deletePermanent(adminActor, 'dl-1')).rejects.toThrow(BadRequestException);
    });

    it('blocks Curators with 0 Primary students from creating groups and blocks editing Admin/foreign groups', async () => {
      const prismaMock = {
        curatorStudentAssignment: { count: jest.fn().mockResolvedValue(0) },
        studentGroup: { findFirst: jest.fn().mockResolvedValue({ id: 'grp-admin', name: 'Cohort' }) },
        activityLog: { findFirst: jest.fn().mockResolvedValue({ actorUserId: 'admin-user-1' }) },
      };
      const ownershipMock = new OwnershipService(prismaMock as any);
      const studentsService = new StudentsService(prismaMock as any, ownershipMock, {} as any);

      await expect(studentsService.createGroup(curatorActor, { name: 'ZeroPrimaryGroup' })).rejects.toThrow(
        ForbiddenException,
      );

      prismaMock.curatorStudentAssignment.count.mockResolvedValue(2);
      await expect(
        studentsService.updateGroup(curatorActor, 'grp-admin', { name: 'Hijacked' }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('prevents AssignmentsService.findTemplates(?visibility=DRAFT) from exposing other curators draft templates', async () => {
      const findMany = jest.fn().mockResolvedValue([]);
      const count = jest.fn().mockResolvedValue(0);
      const assignmentsService = new AssignmentsService(
        { assignmentTemplate: { findMany, count } } as any,
        {} as any,
        {} as any,
      );

      await assignmentsService.findTemplates(curatorActor, {
        visibility: ResourceVisibility.DRAFT,
      } as any);

      const passedWhere = findMany.mock.calls[0][0].where;
      expect(JSON.stringify(passedWhere)).toContain('"visibility":"DRAFT"');
      expect(JSON.stringify(passedWhere)).toContain(`"createdById":"${curatorActor.id}"`);
    });
  });

  describe('Resources Stale Bookmarks, Scoping & Applications Controls', () => {
    it('SEC-02: getBookmarks strictly intersects buildStudentVisibilityWhere (blocks removed group bookmarks)', async () => {
      const findManyBookmarks = jest.fn().mockResolvedValue([]);
      const prismaMock = {
        studentGroupMembership: { findMany: jest.fn().mockResolvedValue([]) },
        studentResourceBookmark: { findMany: findManyBookmarks },
      };
      const ownershipMock = new OwnershipService(prismaMock as any);
      const resourcesService = new ResourcesService(prismaMock as any, ownershipMock, {} as any);

      await resourcesService.getBookmarks(studentActor);
      const queryWhere = findManyBookmarks.mock.calls[0][0].where;
      expect(queryWhere.resource).toBeDefined();
      expect(queryWhere.resource.OR).toEqual(
        expect.arrayContaining([
          { audienceType: AudienceType.ALL_STUDENTS },
          { audienceType: AudienceType.INDIVIDUAL_STUDENT, targetStudentId: studentActor.studentProfileId },
        ]),
      );
      expect(queryWhere.resource.OR.some((c: any) => c.audienceType === AudienceType.GROUP)).toBe(false);
    });

    it('SEC-02: blocks Curators from publishing ALL_STUDENTS or accessing unassigned individual student resources', async () => {
      const prismaMock = {
        resourceCategory: { findFirst: jest.fn().mockResolvedValue({ id: 'cat-1' }) },
        curatorStudentAssignment: {
          count: jest.fn().mockResolvedValue(1),
          findMany: jest.fn().mockResolvedValue([{ studentId: 'other-stu', assignmentRole: 'PRIMARY' }]),
        },
        studentGroupMembership: { findMany: jest.fn().mockResolvedValue([]) },
        resource: {
          findFirst: jest.fn().mockResolvedValue({
            id: 'res-1',
            visibility: ResourceVisibility.PUBLISHED,
            audienceType: AudienceType.INDIVIDUAL_STUDENT,
            targetStudentId: 'unassigned-stu',
            createdById: 'other-curator',
          }),
        },
      };
      const ownershipMock = new OwnershipService(prismaMock as any);
      const resourcesService = new ResourcesService(prismaMock as any, ownershipMock, {} as any);

      await expect(
        resourcesService.create(curatorActor, {
          categoryId: 'cat-1',
          title: 'Global',
          resourceType: 'ARTICLE',
          audienceType: AudienceType.ALL_STUDENTS,
        } as any),
      ).rejects.toThrow(ForbiddenException);

      await expect(resourcesService.findOne(curatorActor, 'res-1')).rejects.toThrow(ForbiddenException);
    });

    it('SEC-10: blocks Students from modifying staff internalNotes or setting WAIVED status while allowing self-service university management', async () => {
      const prismaMock = {
        universityApplication: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'app-1',
            studentId: studentActor.studentProfileId,
            archivedAt: null,
            readinessStatus: 'NOT_READY',
          }),
        },
        applicationRequirement: {
          findFirst: jest.fn().mockResolvedValue({
            id: 'req-1',
            applicationId: 'app-1',
            status: RequirementStatus.PENDING,
          }),
        },
      };
      const ownershipMock = { assertCanWriteStudent: jest.fn().mockResolvedValue(undefined) };
      const appsService = new ApplicationsService(prismaMock as any, ownershipMock as any);

      await expect(
        appsService.updateApplication(studentActor, 'app-1', { internalNotes: 'Hidden staff note' }),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        appsService.updateRequirement(studentActor, 'app-1', 'req-1', { status: RequirementStatus.WAIVED }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('Issues Privacy, ActivityLogs, Group Metadata & Verified Profile Protection', () => {
    it('SEC-11 & SEC-16: blocks Student from shared issues endpoint & restricts Curator activity logs to active assignments', async () => {
      const issuesService = new IssuesService({} as any, {} as any, {} as any);
      await expect(
        issuesService.findSharedByStudent(studentActor, studentActor.studentProfileId!),
      ).rejects.toThrow(ForbiddenException);

      const findManyLogs = jest.fn().mockResolvedValue([]);
      const ownershipMock = {
        getAssignedStudentIds: jest.fn().mockResolvedValue(['stu-active']),
        getAccessibleStudentIds: jest.fn().mockResolvedValue(['stu-active']),
      };
      const activityService = new ActivityLogsService(
        { activityLog: { findMany: findManyLogs } } as any,
        ownershipMock as any,
      );

      await activityService.findRecent(curatorActor, 20);
      expect(ownershipMock.getAccessibleStudentIds).toHaveBeenCalledWith(curatorActor, false);
      expect(findManyLogs.mock.calls[0][0].where).toEqual({
        OR: [
          { actorUserId: curatorActor.id, studentId: null },
          { studentId: { in: ['stu-active'] } },
        ],
        actionType: {
          notIn: [
            'INTERNAL_NOTE_CREATED',
            'CURATOR_DELETED',
            'CREDENTIALS_VIEWED',
            'LOGIN_FAILED',
          ],
        },
      });
    });

    it('SEC-12 & SEC-13: scopes reference groups for Curators and protects verified GPA/test metrics from Student overwrite', async () => {
      const findManyGroups = jest.fn().mockResolvedValue([]);
      const prismaSettingsMock = {
        activityLog: { findMany: jest.fn().mockResolvedValue([]) },
        systemSetting: { findUnique: jest.fn().mockResolvedValue(null) },
        admissionCycle: { findMany: jest.fn().mockResolvedValue([]) },
        studentGroup: { findMany: findManyGroups },
        assignmentCategory: { findMany: jest.fn().mockResolvedValue([]) },
        resourceCategory: { findMany: jest.fn().mockResolvedValue([]) },
      };
      const ownershipSettingsMock = {
        getAssignedStudentIds: jest.fn().mockResolvedValue([]),
        getAccessibleStudentIds: jest.fn().mockResolvedValue([]),
      };
      const settingsService = new SettingsService(
        prismaSettingsMock as any,
        new ConfigService({}),
        { getProviderName: () => 'memory' } as any,
        { getProviderName: () => 'local', isConfigured: () => false } as any,
        ownershipSettingsMock as any,
      );

      await settingsService.getReferenceData(curatorActor);
      expect(findManyGroups.mock.calls[0][0].where).toEqual({ id: { in: [] } });

      // Student profile verified GPA protection
      const studentsService = new StudentsService({} as any, { assertCanWriteStudent: jest.fn() } as any, {} as any);
      await expect(
        studentsService.updateStudent(studentActor, studentActor.studentProfileId!, { gpa: '4.0' }),
      ).rejects.toThrow(ForbiddenException);

      const txAcademicMock = {
        studentProfile: { findUnique: jest.fn().mockResolvedValue({ id: studentActor.studentProfileId }) },
        academicRecord: { count: jest.fn().mockResolvedValue(1) },
      };
      const academicService = new AcademicProfileService(
        { $transaction: jest.fn(async (fn) => fn(txAcademicMock)) } as any,
        { assertCanWriteStudent: jest.fn() } as any,
      );
      await expect(
        academicService.updateAcademicProfile(studentActor, studentActor.studentProfileId!, { gpa: '4.0' }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('Documents S3 Verification & Scheduler Multi-Worker Idempotency', () => {
    it('SEC-06: DocumentsService.create rejects missing or oversized S3 object via HeadObject', async () => {
      const storageMock = {
        isConfigured: () => true,
        getProviderName: () => 's3',
        headObject: jest.fn().mockResolvedValue({ exists: false }),
      };
      const docsService = new DocumentsService(
        {} as any,
        { assertCanWriteStudent: jest.fn() } as any,
        storageMock as any,
      );

      await expect(
        docsService.create(studentActor, {
          title: 'Transcript',
          originalFileName: 'transcript.pdf',
          mimeType: 'application/pdf',
          fileSizeBytes: 1024,
          storageKey: `private/students/${studentActor.studentProfileId}/documents/fake.pdf`,
        }),
      ).rejects.toThrow(BadRequestException);
      expect(storageMock.headObject).toHaveBeenCalled();
    });

    it('SEC-17: runDeadlineReminders skips when advisory lock is held and BackgroundEventService deduplicates & retries failures cleanly', async () => {
      const prismaNotifMock = {
        $queryRaw: jest.fn().mockResolvedValue([{ acquired: false }]),
      };
      const notifService = new NotificationsService(
        prismaNotifMock as any,
        {} as any,
        new ConfigService({}),
        {} as any,
        {} as any,
      );
      const lockedResult = await notifService.runDeadlineReminders();
      expect(lockedResult).toEqual({
        skippedByLock: true,
        sent3Day: 0,
        sent24Hour: 0,
        sent3Hour: 0,
        sentMeetingReminders: 0,
        sentOverdue: 0,
      });

      // BackgroundEventService skips completed duplicate via createMany({ skipDuplicates: true })
      // without triggering P2002, and atomically retries failed jobs
      const processedCreateMany = jest.fn();
      const processedUpdateMany = jest.fn();
      const processedUpdate = jest.fn().mockResolvedValue({});
      const bgService = new BackgroundEventService({
        processedBackgroundEvent: {
          createMany: processedCreateMany,
          updateMany: processedUpdateMany,
          update: processedUpdate,
        },
      } as any);

      // Case 1: already COMPLETED/PROCESSING -> skip duplicate cleanly (no P2002)
      processedCreateMany.mockResolvedValueOnce({ count: 0 });
      processedUpdateMany.mockResolvedValueOnce({ count: 0 });
      const handler = jest.fn().mockResolvedValue('sent');
      const skippedRes = await bgService.runOnce(
        { idempotencyKey: 'dl:1:24h', queueName: 'notifications', jobName: 'REMINDER' },
        handler,
      );
      expect(skippedRes).toEqual({ skipped: true });
      expect(handler).not.toHaveBeenCalled();
      expect(processedCreateMany).toHaveBeenCalledWith(
        expect.objectContaining({ skipDuplicates: true }),
      );

      // Case 2: previously FAILED -> reclaims row and retries handler
      processedCreateMany.mockResolvedValueOnce({ count: 0 });
      processedUpdateMany.mockResolvedValueOnce({ count: 1 });
      const retriedRes = await bgService.runOnce(
        { idempotencyKey: 'dl:1:24h', queueName: 'notifications', jobName: 'REMINDER' },
        handler,
      );
      expect(retriedRes).toEqual({ skipped: false, result: 'sent' });
      expect(handler).toHaveBeenCalledTimes(1);
      expect(processedUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { idempotencyKey: 'dl:1:24h' },
          data: expect.objectContaining({ status: 'COMPLETED' }),
        }),
      );
    });
  });
});
