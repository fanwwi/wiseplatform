import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import {
  CuratorAssignmentRole,
  CuratorStatus,
  NotificationEventType,
  StudentStatus,
  TestType,
  UserRole,
} from '@prisma/client';
import { AssignmentsService } from './assignments/assignments.service';
import { GoalsService } from './goals/goals.service';
import { NotificationsService } from './notifications/notifications.service';
import { AcademicProfileService } from './students/academic-profile.service';
import { StudentsService } from './students/students.service';

describe('Phase 2 — Student Fields, Inactivity Reminders, Test Links & Curator Filters', () => {
  describe('Student inactivity reminders (NotificationsService.runStudentInactivityReminders)', () => {
    function makeNotificationHarness(assignments: any[]) {
      const processedEvents = new Set<string>();
      const sentNotifications: any[] = [];
      const updatedAssignments: any[] = [];

      const prisma: any = {
        $queryRaw: jest.fn(async () => [{ acquired: true }]),
        curatorStudentAssignment: {
          findMany: jest.fn(async () => assignments),
          update: jest.fn(async ({ where, data }: any) => {
            updatedAssignments.push({ where, data });
            const item = assignments.find((a) => a.id === where.id);
            if (item) Object.assign(item, data);
            return item;
          }),
        },
        user: {
          findMany: jest.fn(async () => [{ id: 'user-admin-1' }]),
          findUnique: jest.fn(async ({ where }: any) => ({
            id: where.id,
            email: `${where.id}@wise.edu`,
            fullName: where.id === 'user-admin-1' ? 'Platform Admin' : `Curator ${where.id}`,
            isActive: true,
            archivedAt: null,
            notificationPreference: {
              inAppEnabled: true,
              emailEnabled: false,
              overdueAlerts: true,
            },
          })),
        },
        notification: {
          create: jest.fn(async ({ data }: any) => {
            const created = { id: `notif-${sentNotifications.length + 1}`, ...data };
            sentNotifications.push(created);
            return created;
          }),
        },
      };

      const configService: any = {
        get: jest.fn((_key: string, fallback: any) => fallback),
      };
      const mailService: any = { sendNotificationEmail: jest.fn() };
      const backgroundEventService: any = {
        runOnce: jest.fn(async (opts: { idempotencyKey: string }, fn: () => Promise<any>) => {
          if (processedEvents.has(opts.idempotencyKey)) {
            return { skipped: true, result: null };
          }
          processedEvents.add(opts.idempotencyKey);
          const result = await fn();
          return { skipped: false, result };
        }),
      };
      const ownershipService: any = {};

      const service = new NotificationsService(
        prisma,
        mailService,
        configService,
        backgroundEventService,
        ownershipService,
      );

      return { service, sentNotifications, updatedAssignments, processedEvents };
    }

    it('does not send reminder within the 2-day threshold', async () => {
      const oneDayAgo = new Date(Date.now() - 1 * 24 * 60 * 60 * 1000);
      const { service, sentNotifications } = makeNotificationHarness([
        {
          id: 'assign-1',
          assignedAt: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000),
          lastInactivityReminderAt: null,
          student: {
            id: 'stu-1',
            lastCuratorActivityAt: oneDayAgo,
            user: { fullName: 'Amina Bekova' },
          },
          curator: { id: 'cur-1', userId: 'user-cur-1', user: { fullName: 'Curator One' } },
        },
      ]);

      const res = await service.runStudentInactivityReminders();
      expect(res.sentReminders).toBe(0);
      expect(res.sentAdminReminders).toBe(0);
      expect(sentNotifications).toHaveLength(0);
    });

    it('sends reminders to both curator and admin after >2 days, deduplicates repeat runs, stops after work, and handles reassignment', async () => {
      const fiveDaysAgo = new Date(Date.now() - 5 * 24 * 60 * 60 * 1000);
      const assignments = [
        {
          id: 'assign-1',
          assignedAt: fiveDaysAgo,
          lastInactivityReminderAt: null,
          student: {
            id: 'stu-1',
            lastCuratorActivityAt: fiveDaysAgo,
            user: { fullName: 'Timur Aliev' },
          },
          curator: { id: 'cur-1', userId: 'user-cur-1', user: { fullName: 'Curator One' } },
        },
      ];
      const { service, sentNotifications } = makeNotificationHarness(assignments);

      // 1st run -> sends reminder to curator and admin
      const first = await service.runStudentInactivityReminders();
      expect(first.sentReminders).toBe(1);
      expect(first.sentAdminReminders).toBe(1);
      expect(sentNotifications).toHaveLength(2);
      expect(sentNotifications[0]).toMatchObject({
        recipientUserId: 'user-cur-1',
        eventType: NotificationEventType.STUDENT_INACTIVITY_REMINDER,
        relatedEntityId: 'stu-1',
        targetHref: '/curator/students/stu-1',
      });
      expect(sentNotifications[1]).toMatchObject({
        recipientUserId: 'user-admin-1',
        eventType: NotificationEventType.STUDENT_INACTIVITY_REMINDER,
        relatedEntityId: 'stu-1',
        targetHref: '/admin/students/stu-1',
      });
      expect(sentNotifications[1].adminHref).toContain('/admin/notifications?compose=1');
      expect(sentNotifications[1].adminHref).toContain('curatorId=cur-1');

      // 2nd immediate run -> deduplicated by cooldown & dedupeKey
      const second = await service.runStudentInactivityReminders();
      expect(second.sentReminders).toBe(0);
      expect(second.sentAdminReminders).toBe(0);
      expect(sentNotifications).toHaveLength(2);

      // Curator performs meaningful work -> stops reminders
      assignments[0].student.lastCuratorActivityAt = new Date();
      const afterWork = await service.runStudentInactivityReminders();
      expect(afterWork.sentReminders).toBe(0);

      // Reassigned 4 days ago to a new curator (even if old activity was 10 days ago -> uses assignedAt)
      assignments[0] = {
        id: 'assign-2',
        assignedAt: new Date(Date.now() - 4 * 24 * 60 * 60 * 1000),
        lastInactivityReminderAt: null,
        student: {
          id: 'stu-1',
          lastCuratorActivityAt: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000),
          user: { fullName: 'Timur Aliev' },
        },
        curator: { id: 'cur-2', userId: 'user-cur-2', user: { fullName: 'Curator Two' } },
      };
      const reassigned = await service.runStudentInactivityReminders();
      expect(reassigned.sentReminders).toBe(1);
      expect(reassigned.sentAdminReminders).toBe(1);
      expect(sentNotifications[2].recipientUserId).toBe('user-cur-2');
      expect(sentNotifications[3].recipientUserId).toBe('user-admin-1');
    });
  });

  describe('Student protected fields (citizenship, parentPhone, start/end dates)', () => {
    function makeStudentsHarness() {
      const existingStudent = {
        id: 'stu-1',
        userId: 'user-stu-1',
        phone: '+996700000111',
        parentPhone: '+996700999888',
        citizenships: ['Kyrgyzstan'],
        programStartDate: new Date('2026-09-01T00:00:00.000Z'),
        programEndDate: new Date('2027-06-30T00:00:00.000Z'),
        archivedAt: null,
        admissionCycleId: 'cyc-1',
        groupId: null,
        goals: [],
        curatorAssignments: [
          {
            isActive: true,
            assignmentRole: CuratorAssignmentRole.PRIMARY,
            curatorId: 'cur-1',
            curator: { userId: 'user-cur-1' },
          },
        ],
        user: { id: 'user-stu-1', fullName: 'Amina', email: 'a@wise.edu' },
      };

      const prisma: any = {
        studentProfile: {
          findUnique: jest.fn(async () => existingStudent),
          update: jest.fn(async ({ data }: any) => ({ ...existingStudent, ...data })),
          count: jest.fn(async () => 1),
          findMany: jest.fn(async () => [existingStudent]),
        },
        user: {
          update: jest.fn(async () => existingStudent.user),
        },
        activityLog: {
          create: jest.fn(async () => ({})),
        },
        $transaction: jest.fn(async (cb: (tx: any) => Promise<any>) => cb(prisma)),
      };
      const ownershipService: any = {
        assertCanWriteStudent: jest.fn(async () => undefined),
        assertCanReadStudent: jest.fn(async () => ({ role: 'PRIMARY' })),
      };
      const notificationsService: any = { dispatch: jest.fn() };
      const workTracker: any = {
        recordWorkInTx: jest.fn(async () => undefined),
      };

      const service = new StudentsService(
        prisma,
        ownershipService,
        notificationsService,
        undefined,
        undefined,
        workTracker,
      );
      return { service, prisma, workTracker };
    }

    it('blocks students from editing start/end dates, citizenships, or parentPhone', async () => {
      const { service } = makeStudentsHarness();
      const studentActor: any = {
        id: 'user-stu-1',
        role: UserRole.STUDENT,
        studentProfileId: 'stu-1',
        fullName: 'Amina',
      };

      await expect(
        service.updateStudent(studentActor, 'stu-1', { parentPhone: '+996555000000' }),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        service.updateStudent(studentActor, 'stu-1', {
          programStartDate: '2026-08-01',
        }),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        service.updateStudent(studentActor, 'stu-1', {
          citizenships: ['Kazakhstan'],
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('validates endDate >= startDate and omits parentPhone from list responses', async () => {
      const { service, prisma } = makeStudentsHarness();
      const adminActor: any = {
        id: 'user-admin',
        role: UserRole.ADMIN,
        fullName: 'Admin',
      };

      await expect(
        service.updateStudent(adminActor, 'stu-1', {
          programStartDate: '2027-09-01',
          programEndDate: '2027-01-01',
        }),
      ).rejects.toThrow(BadRequestException);

      await service.updateStudent(adminActor, 'stu-1', {
        citizenships: ['Kyrgyzstan', 'Kazakhstan'],
        parentPhone: '+996777123456',
        programStartDate: '2026-09-15',
        programEndDate: '2027-08-01',
      });
      expect(prisma.studentProfile.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            citizenships: ['Kyrgyzstan', 'Kazakhstan'],
            parentPhone: '+996777123456',
          }),
        }),
      );

      const listRes = await service.findVisibleStudents(adminActor, {} as any);
      expect(listRes.data[0].parentPhone).toBeUndefined();
      expect(listRes.data[0].citizenships).toEqual(['Kyrgyzstan']);
    });
  });

  describe('TestScore report links & document ownership', () => {
    it('rejects documentId owned by a different student and saves valid score attachments', async () => {
      const prisma: any = {
        document: {
          findFirst: jest.fn(async ({ where }: any) =>
            where.id === 'doc-owned' && where.studentId === 'stu-1'
              ? { id: 'doc-owned' }
              : null,
          ),
        },
        testScore: {
          create: jest.fn(async ({ data }: any) => ({ id: 'ts-1', ...data })),
        },
        activityLog: { create: jest.fn(async () => ({})) },
        studentProfile: { update: jest.fn(async () => ({})) },
        $transaction: jest.fn(async (cb: (tx: any) => Promise<any>) => cb(prisma)),
      };
      const ownershipService: any = {
        assertCanWriteStudent: jest.fn(async () => undefined),
      };
      const svc = new AcademicProfileService(prisma, ownershipService);
      const curatorActor: any = {
        id: 'user-cur-1',
        role: UserRole.CURATOR,
        curatorProfileId: 'cur-1',
        fullName: 'Curator One',
      };

      await expect(
        svc.addTestScore(curatorActor, 'stu-1', {
          testType: TestType.SAT,
          name: 'SAT',
          score: '1510',
          documentId: 'doc-other-student',
        } as any),
      ).rejects.toThrow(NotFoundException);

      const created = await svc.addTestScore(curatorActor, 'stu-1', {
        testType: TestType.SAT,
        name: 'SAT',
        score: '1510',
        reportUrl: 'https://collegeboard.org/scores/123',
        documentId: 'doc-owned',
      } as any);
      expect(created.reportUrl).toBe('https://collegeboard.org/scores/123');
      expect(created.documentId).toBe('doc-owned');
      expect(prisma.studentProfile.update).toHaveBeenCalledWith({
        where: { id: 'stu-1' },
        data: { lastCuratorActivityAt: expect.any(Date) },
      });
    });
  });

  describe('Admin curator filtering on Assignments & Goals', () => {
    it('applies curatorId and curatorSearch filters to ADMIN queries in AssignmentsService and GoalsService', async () => {
      const assignmentFindMany = jest.fn(async () => []);
      const assignmentCount = jest.fn(async () => 0);
      const assignmentGroupBy = jest.fn(async () => []);
      const goalFindMany = jest.fn(async () => []);
      const goalCount = jest.fn(async () => 0);

      const prisma: any = {
        studentAssignment: {
          findMany: assignmentFindMany,
          count: assignmentCount,
          groupBy: assignmentGroupBy,
        },
        goal: {
          findMany: goalFindMany,
          count: goalCount,
        },
      };
      const ownership: any = {
        getCuratorAssignmentMap: jest.fn(async () => new Map([['stu-1', CuratorAssignmentRole.PRIMARY]])),
        getAssignedStudentIds: jest.fn(async () => ['stu-1']),
        getAccessibleStudentIds: jest.fn(async () => ['stu-1']),
        getAccessibleStudentAssignmentScope: jest.fn(async (actor: any, opts?: any) => ({
          userId: actor.id,
          role: actor.role,
          curatorProfileId: actor.curatorProfileId ?? null,
          mentorProfileId: actor.mentorProfileId ?? null,
          studentProfileId: actor.studentProfileId ?? null,
          assignedStudentIds: [],
          writableStudentIds: [],
          curatorRoleMap: new Map(),
          mentorAssignedSet: new Set(),
          assignmentWhere: opts?.studentId ? { studentId: opts.studentId } : {},
          isEmpty: false,
        })),
      };
      const notifs: any = { dispatch: jest.fn() };

      const assignmentsService = new AssignmentsService(prisma, ownership, notifs);
      const goalsService = new GoalsService(prisma, ownership, notifs);

      const adminActor: any = { id: 'admin-1', role: UserRole.ADMIN };
      const curatorActor: any = {
        id: 'user-cur-1',
        role: UserRole.CURATOR,
        curatorProfileId: 'cur-1',
      };

      await assignmentsService.findAll(adminActor, {
        curatorId: 'cur-99',
        curatorSearch: 'Alina',
      } as any);
      expect(assignmentFindMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            AND: expect.arrayContaining([
              expect.objectContaining({
                OR: expect.arrayContaining([
                  { curatorId: 'cur-99' },
                  {
                    creatorRole: UserRole.CURATOR,
                    assignedBy: { curatorProfile: { id: 'cur-99' } },
                  },
                ]),
              }),
              expect.objectContaining({
                OR: expect.arrayContaining([
                  {
                    curator: {
                      user: expect.objectContaining({ OR: expect.any(Array) }),
                    },
                  },
                  {
                    creatorRole: UserRole.CURATOR,
                    assignedBy: expect.objectContaining({ OR: expect.any(Array) }),
                  },
                ]),
              }),
            ]),
          }),
        }),
      );

      await assignmentsService.findAll(adminActor, {
        mentorId: 'men-42',
        mentorSearch: 'Marco',
      } as any);
      expect(assignmentFindMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            AND: expect.arrayContaining([
              expect.objectContaining({
                OR: expect.arrayContaining([
                  { mentorId: 'men-42' },
                  {
                    creatorRole: UserRole.MENTOR,
                    assignedBy: { mentorProfile: { id: 'men-42' } },
                  },
                ]),
              }),
            ]),
          }),
        }),
      );

      await goalsService.findAll(adminActor, {
        curatorId: 'cur-99',
        curatorSearch: 'Alina',
      } as any);
      expect(goalFindMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            AND: expect.arrayContaining([
              expect.objectContaining({
                OR: expect.arrayContaining([
                  { curatorId: 'cur-99' },
                  {
                    student: {
                      curatorAssignments: {
                        some: expect.objectContaining({
                          isActive: true,
                          curatorId: 'cur-99',
                        }),
                      },
                    },
                  },
                ]),
              }),
            ]),
          }),
        }),
      );

      // Curator actor cannot query another curator's students via curatorId param
      await expect(
        goalsService.findAll(curatorActor, {
          curatorId: 'cur-99',
        } as any),
      ).rejects.toThrow(ForbiddenException);

      // Without another curatorId, curator only sees their own assigned students
      await goalsService.findAll(curatorActor, {} as any);
      expect(goalFindMany).toHaveBeenLastCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            studentId: { in: ['stu-1'] },
          }),
        }),
      );
    });
  });
});
