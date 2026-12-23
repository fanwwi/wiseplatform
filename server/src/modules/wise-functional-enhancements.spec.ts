import { ForbiddenException } from '@nestjs/common';
import {
  AssignmentStatus,
  CuratorAssignmentRole,
  CuratorStatus,
  LearningAccessOverrideType,
  LearningModuleAccessMode,
  LessonAccessMode,
  PriorityLevel,
  ResourceVisibility,
  StudentStatus,
  UserRole,
} from '@prisma/client';
import { AssignmentsService } from './assignments/assignments.service';
import { StudentLearningAccessAction } from './learning/dto/learning.dto';
import {
  buildStudentMembershipContext,
  evaluateLessonAccessForStudent,
  evaluateModuleAccessForStudent,
} from './learning/learning-access.util';
import { LearningService } from './learning/learning.service';
import { StudentsService } from './students/students.service';

describe('WISE Functional Enhancements — Color Tags, Privacy, Access Control, Archiving/Deletion & Unified Task Bank', () => {
  describe('1. Student Color Tags & Backend Private Data Enforcement', () => {
    function makeStudentsHarness() {
      const existingStudent: any = {
        id: 'stu-1',
        userId: 'user-stu-1',
        phone: '+996700000111',
        parentPhone: '+996700999888',
        colorTag: 'RED',
        attentionReason: 'Needs essay check',
        lastCuratorActivityAt: new Date('2026-12-10T10:00:00.000Z'),
        citizenships: ['Kyrgyzstan'],
        archivedAt: null,
        status: StudentStatus.ACTIVE,
        goals: [],
        universityApplications: [
          {
            id: 'app-1',
            notes: 'Public app note',
            internalNotes: 'Private staff app note',
          },
        ],
        documents: [],
        curatorAssignments: [
          {
            isActive: true,
            assignmentRole: CuratorAssignmentRole.PRIMARY,
            curatorId: 'cur-1',
            curator: { userId: 'user-cur-1', user: { id: 'user-cur-1', fullName: 'Curator' } },
          },
        ],
        groupMemberships: [],
        user: { id: 'user-stu-1', fullName: 'Amina', email: 'a@wise.edu' },
      };

      const prisma: any = {
        studentProfile: {
          findUnique: jest.fn(async () => existingStudent),
          update: jest.fn(async ({ data }: any) => {
            Object.assign(existingStudent, data);
            return existingStudent;
          }),
          count: jest.fn(async () => 1),
          findMany: jest.fn(async () => [existingStudent]),
        },
        user: { update: jest.fn(async () => existingStudent.user) },
        activityLog: { create: jest.fn(async () => ({})) },
        $transaction: jest.fn(async (cb: (tx: any) => Promise<any>) => cb(prisma)),
      };
      const ownershipService: any = {
        assertCanWriteStudent: jest.fn(async () => undefined),
        assertCanReadStudent: jest.fn(async () => undefined),
      };
      const notificationsService: any = { dispatch: jest.fn() };
      const service = new StudentsService(prisma, ownershipService, notificationsService);
      return { service, prisma, existingStudent };
    }

    it('saves, updates, clears, and filters student colorTag for Admin/Curator', async () => {
      const { service, prisma } = makeStudentsHarness();
      const adminActor: any = { id: 'admin-1', role: UserRole.ADMIN, fullName: 'Admin' };

      const updated = await service.updateStudent(adminActor, 'stu-1', {
        colorTag: 'GREEN',
      });
      expect(updated.colorTag).toBe('GREEN');
      expect(prisma.studentProfile.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ colorTag: 'GREEN' }),
        }),
      );

      await service.findVisibleStudents(adminActor, { colorTag: 'GREEN' } as any);
      expect(prisma.studentProfile.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ colorTag: 'GREEN' }),
        }),
      );

      const cleared = await service.updateStudent(adminActor, 'stu-1', {
        colorTag: null,
      });
      expect(cleared.colorTag).toBeNull();
    });

    it('strictly strips parentPhone, colorTag, attentionReason, lastCuratorActivityAt, and internalNotes for STUDENT role and blocks edits', async () => {
      const { service } = makeStudentsHarness();
      const studentActor: any = {
        id: 'user-stu-1',
        role: UserRole.STUDENT,
        studentProfileId: 'stu-1',
        fullName: 'Amina',
      };
      const adminActor: any = {
        id: 'admin-1',
        role: UserRole.ADMIN,
        fullName: 'Admin',
      };

      const studentView = await service.findOneById(studentActor, 'stu-1');
      expect(studentView.parentPhone).toBeUndefined();
      expect(studentView.colorTag).toBeUndefined();
      expect(studentView.attentionReason).toBeNull();
      expect(studentView.lastCuratorActivityAt).toBeUndefined();
      expect(studentView.universityApplications[0].internalNotes).toBeNull();

      const adminView = await service.findOneById(adminActor, 'stu-1');
      expect(adminView.parentPhone).toBe('+996700999888');
      expect(adminView.colorTag).toBe('RED');
      expect(adminView.attentionReason).toBe('Needs essay check');

      await expect(
        service.updateStudent(studentActor, 'stu-1', { colorTag: 'BLUE' }),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        service.updateStudent(studentActor, 'stu-1', { parentPhone: '+996555000111' }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('2. Module & Video Lesson Access Control (Group, Individual ALLOW/DENY, Direct API Enforcement)', () => {
    it('evaluates individual DENY > ALLOW > ALL_STUDENTS / GROUP / SUBGROUP rules cleanly', () => {
      const ctxGroup1 = buildStudentMembershipContext('stu-1', [
        { groupId: 'grp-1', group: { parentGroupId: null, archivedAt: null } },
      ]);
      const ctxGroup2 = buildStudentMembershipContext('stu-2', [
        { groupId: 'grp-2', group: { parentGroupId: null, archivedAt: null } },
      ]);

      const restrictedMod = {
        accessMode: LearningModuleAccessMode.RESTRICTED,
        groupAccess: [{ groupId: 'grp-1', group: { id: 'grp-1', name: 'Curriculum Group 1', parentGroupId: null, archivedAt: null } }],
        studentAccess: [
          { studentId: 'stu-2', accessType: LearningAccessOverrideType.ALLOW },
        ],
      };

      // Group 1 sees module via GROUP; Group 2 student sees it via INDIVIDUAL ALLOW
      expect(evaluateModuleAccessForStudent(ctxGroup1, restrictedMod)).toEqual({
        hasAccess: true,
        matchedVia: 'GROUP',
      });
      expect(evaluateModuleAccessForStudent(ctxGroup2, restrictedMod)).toEqual({
        hasAccess: true,
        matchedVia: 'INDIVIDUAL',
      });

      // Individual DENY blocks access even on ALL_STUDENTS module
      const allStudentsMod = {
        accessMode: LearningModuleAccessMode.ALL_STUDENTS,
        groupAccess: [],
        studentAccess: [
          { studentId: 'stu-1', accessType: LearningAccessOverrideType.DENY },
        ],
      };
      expect(evaluateModuleAccessForStudent(ctxGroup1, allStudentsMod)).toEqual({
        hasAccess: false,
        matchedVia: 'INDIVIDUAL_DENY',
      });

      // Lesson-level DENY blocks a specific video lesson inside an open module
      const deniedLesson = {
        accessMode: LessonAccessMode.INHERIT_MODULE,
        groupAccess: [],
        studentAccess: [
          { studentId: 'stu-1', accessType: LearningAccessOverrideType.DENY },
        ],
      };
      expect(
        evaluateLessonAccessForStudent(ctxGroup1, deniedLesson, restrictedMod),
      ).toMatchObject({ hasAccess: false, matchedVia: 'INDIVIDUAL_DENY' });

      // Lesson-level ALLOW opens a specific video lesson inside a restricted module where student has no module access
      const closedMod = {
        accessMode: LearningModuleAccessMode.RESTRICTED,
        groupAccess: [],
        studentAccess: [],
      };
      const openedLesson = {
        accessMode: LessonAccessMode.INHERIT_MODULE,
        groupAccess: [],
        studentAccess: [
          { studentId: 'stu-2', accessType: LearningAccessOverrideType.ALLOW },
        ],
      };
      expect(
        evaluateLessonAccessForStudent(ctxGroup2, openedLesson, closedMod),
      ).toMatchObject({ hasAccess: true, matchedVia: 'INDIVIDUAL' });
    });

    it('blocks student direct API access to a closed lesson, syncs student/group overrides, and enforces archive/restore/delete', async () => {
      const modulesStore: any[] = [
        {
          id: 'mod-1',
          title: 'Admissions 101',
          description: 'Core module',
          sortOrder: 0,
          isActive: true,
          accessMode: LearningModuleAccessMode.ALL_STUDENTS,
          archivedAt: null,
          groupAccess: [],
          studentAccess: [],
          stages: [
            {
              id: 'stage-1',
              moduleId: 'mod-1',
              title: 'Stage 1',
              sortOrder: 0,
              archivedAt: null,
              lessons: [
                {
                  id: 'les-1',
                  stageId: 'stage-1',
                  title: 'Lesson 1',
                  externalVideoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
                  isActive: true,
                  accessMode: LessonAccessMode.INHERIT_MODULE,
                  archivedAt: null,
                  groupAccess: [],
                  studentAccess: [
                    { studentId: 'stu-1', accessType: LearningAccessOverrideType.DENY },
                  ],
                  videos: [
                    {
                      id: 'vid-1',
                      lessonId: 'les-1',
                      externalVideoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
                      sortOrder: 0,
                    },
                  ],
                  quiz: { id: 'quiz-1', questions: [] },
                },
              ],
            },
          ],
        },
      ];

      const prisma: any = {
        learningModule: {
          findMany: jest.fn(async ({ where }: any = {}) => {
            if (where?.archivedAt?.not === null) {
              return modulesStore.filter((m) => m.archivedAt !== null);
            }
            if (where?.archivedAt === null) {
              return modulesStore.filter((m) => m.archivedAt === null);
            }
            return modulesStore;
          }),
          findUnique: jest.fn(async ({ where }: any) =>
            modulesStore.find((m) => m.id === where.id) ?? null,
          ),
          count: jest.fn(async ({ where }: any = {}) =>
            where?.archivedAt?.not === null
              ? modulesStore.filter((m) => m.archivedAt !== null).length
              : modulesStore.length,
          ),
          update: jest.fn(async ({ where, data }: any) => {
            const mod = modulesStore.find((m) => m.id === where.id);
            if (!mod) return null;
            Object.assign(mod, data);
            return mod;
          }),
          delete: jest.fn(async ({ where }: any) => {
            const idx = modulesStore.findIndex((m) => m.id === where.id);
            if (idx >= 0) return modulesStore.splice(idx, 1)[0];
            return null;
          }),
        },
        videoLesson: {
          findUnique: jest.fn(async ({ where }: any) => {
            for (const m of modulesStore) {
              for (const st of m.stages) {
                const found = st.lessons.find((l: any) => l.id === where.id);
                if (found) return { ...found, stage: { ...st, module: m } };
              }
            }
            return null;
          }),
        },
        videoLessonProgress: {
          findMany: jest.fn(async () => []),
          count: jest.fn(async () => 2),
        },
        lessonVideoProgress: {
          findMany: jest.fn(async () => []),
          count: jest.fn(async () => 3),
        },
        quizAttempt: {
          findMany: jest.fn(async () => []),
          count: jest.fn(async () => 1),
        },
        studentGroupMembership: {
          findMany: jest.fn(async () => []),
        },
        studentProfile: {
          findUnique: jest.fn(async () => ({
            id: 'stu-1',
            archivedAt: null,
            user: { id: 'u-1', fullName: 'Student 1', email: 's1@wise.edu' },
            groupMemberships: [],
          })),
        },
        curatorProfile: {
          findUnique: jest.fn(async () => ({
            id: 'cur-1',
            status: CuratorStatus.ACTIVE,
            archivedAt: null,
          })),
        },
        videoLessonStudentAccess: {
          upsert: jest.fn(async ({ where, create, update }: any) => {
            const lesson = modulesStore[0].stages[0].lessons[0];
            const existing = lesson.studentAccess.find(
              (sa: any) => sa.studentId === where.lessonId_studentId.studentId,
            );
            if (existing) Object.assign(existing, update);
            else lesson.studentAccess.push(create);
            return create;
          }),
          deleteMany: jest.fn(async ({ where }: any) => {
            const lesson = modulesStore[0].stages[0].lessons[0];
            lesson.studentAccess = lesson.studentAccess.filter(
              (sa: any) => sa.studentId !== where.studentId,
            );
            return { count: 1 };
          }),
        },
        activityLog: { create: jest.fn(async () => ({})), findMany: jest.fn(async () => []) },
        $transaction: jest.fn(async (cb: (tx: any) => Promise<any>) => cb(prisma)),
      };

      const ownership: any = {
        assertCanReadStudent: jest.fn(async () => undefined),
        assertCanWriteStudent: jest.fn(async () => undefined),
        getActiveCuratorAssignmentRole: jest.fn(async () => CuratorAssignmentRole.PRIMARY),
        getAssignedStudentIds: jest.fn(async () => ['stu-1']),
      };

      const service = new LearningService(prisma, ownership);
      const studentActor: any = { id: 'u-1', role: UserRole.STUDENT, studentProfileId: 'stu-1' };
      const adminActor: any = { id: 'u-admin', role: UserRole.ADMIN, fullName: 'Admin' };
      const curatorActor: any = {
        id: 'u-cur',
        role: UserRole.CURATOR,
        curatorProfileId: 'cur-1',
        fullName: 'Curator',
      };

      // Direct API request to closed video lesson MUST throw 403
      await expect(service.getLessonById(studentActor, 'les-1')).rejects.toThrow(
        ForbiddenException,
      );

      // Re-opening lesson individually via student profile access endpoint restores direct access
      const updatedAccess = await service.setStudentLessonAccess(
        adminActor,
        'stu-1',
        'les-1',
        { action: StudentLearningAccessAction.ALLOW },
      );
      expect(updatedAccess.modules[0].stages[0].lessons[0].hasAccess).toBe(true);
      const openedLesson = await service.getLessonById(studentActor, 'les-1');
      expect(openedLesson.id).toBe('les-1');

      // Archiving moves module to archivedOnly view and preserves stages/lessons; restore brings it back
      await service.updateModule(adminActor, 'mod-1', { archived: true });
      const archivedView = await service.getCurriculum(adminActor, { archivedOnly: true });
      expect(archivedView.modules).toHaveLength(1);
      expect(archivedView.archivedModulesCount).toBe(1);

      modulesStore[0].staffAccess = [{ userId: curatorActor.id }];
      await service.restoreModule(curatorActor, 'mod-1');
      expect(modulesStore[0].archivedAt).toBeNull();

      // Delete impact returns exact related record counts
      const impact = await service.getModuleDeleteImpact(adminActor, 'mod-1');
      expect(impact).toMatchObject({
        stagesCount: 1,
        lessonsCount: 1,
        videosCount: 1,
        quizzesCount: 1,
        quizAttemptsCount: 1,
        studentProgressCount: 5,
      });

      // Curator CANNOT permanently delete a module (Admin only)
      await expect(service.deleteModule(curatorActor, 'mod-1')).rejects.toThrow(
        ForbiddenException,
      );

      // Admin CAN permanently delete the module
      const deleted = await service.deleteModule(adminActor, 'mod-1');
      expect(deleted.deleted).toBe(true);
      expect(modulesStore).toHaveLength(0);
    });
  });

  describe('3. Unified Task Bank & Inline Milestone Creation in Assignments', () => {
    it('instantiates from Task Bank without mutating template, creates inline Milestone, and links Deadline.goalId', async () => {
      const originalTemplate = {
        id: 'tpl-1',
        title: 'Common App Essay Outline',
        description: 'Draft your narrative structure',
        instructions: 'Include hook, arc, reflection',
        submissionFormat: 'Google Docs link',
        categoryId: 'cat-1',
        priority: PriorityLevel.HIGH,
        checklist: ['Choose topic', 'Write 3 bullets'],
        visibility: ResourceVisibility.PUBLISHED,
        archivedAt: null,
        versions: [{ id: 'ver-1' }],
      };

      const createdMilestones: any[] = [];
      const createdAssignments: any[] = [];
      const createdDeadlines: any[] = [];

      const prisma: any = {
        studentProfile: {
          findUnique: jest.fn(async () => ({
            id: 'stu-1',
            userId: 'u-stu-1',
            status: StudentStatus.ACTIVE,
            archivedAt: null,
            curatorAssignments: [{ curatorId: 'cur-1' }],
          })),
          update: jest.fn(async () => ({})),
        },
        goal: {
          findFirst: jest.fn(async () => ({
            id: 'goal-1',
            studentId: 'stu-1',
            status: 'IN_PROGRESS',
            archivedAt: null,
          })),
          findUnique: jest.fn(async () => ({
            id: 'goal-1',
            studentId: 'stu-1',
            status: 'IN_PROGRESS',
            archivedAt: null,
          })),
          findMany: jest.fn(async () => []),
          update: jest.fn(async () => ({})),
        },
        assignmentTemplate: {
          findUnique: jest.fn(async () => originalTemplate),
        },
        goalMilestone: {
          count: jest.fn(async () => 1),
          create: jest.fn(async ({ data }: any) => {
            const ms = { id: 'ms-new-1', ...data };
            createdMilestones.push(ms);
            return ms;
          }),
          findMany: jest.fn(async () => []),
        },
        studentAssignment: {
          create: jest.fn(async ({ data }: any) => {
            const row = { id: 'asg-1', ...data };
            createdAssignments.push(row);
            return row;
          }),
          findUniqueOrThrow: jest.fn(async () => ({
            id: 'asg-1',
            ...createdAssignments[0],
            student: { userId: 'u-stu-1' },
          })),
        },
        deadline: {
          create: jest.fn(async ({ data }: any) => {
            createdDeadlines.push(data);
            return data;
          }),
        },
        notification: { create: jest.fn(async () => ({})) },
        activityLog: { create: jest.fn(async () => ({})) },
        $transaction: jest.fn(async (cb: (tx: any) => Promise<any>) => cb(prisma)),
      };

      const ownership: any = {
        assertCanWriteStudent: jest.fn(async () => undefined),
      };
      const notifications: any = { dispatch: jest.fn() };
      const service = new AssignmentsService(prisma, ownership, notifications);
      const curatorActor: any = {
        id: 'u-cur-1',
        role: UserRole.CURATOR,
        curatorProfileId: 'cur-1',
        fullName: 'Curator',
      };

      await service.createForStudent(curatorActor, 'stu-1', {
        templateId: 'tpl-1',
        deadlineAt: '2027-01-15T00:00:00.000Z',
        newMilestone: {
          goalId: 'goal-1',
          title: 'Milestone 2: Personal Statement',
        },
      });

      // Inline milestone was created under goal-1
      expect(createdMilestones).toHaveLength(1);
      expect(createdMilestones[0]).toMatchObject({
        goalId: 'goal-1',
        title: 'Milestone 2: Personal Statement',
      });

      // Assignment inherited Task Bank fields & linked to newly created milestone
      expect(createdAssignments[0]).toMatchObject({
        templateId: 'tpl-1',
        templateVersionId: 'ver-1',
        goalId: 'goal-1',
        milestoneId: 'ms-new-1',
        title: 'Common App Essay Outline',
        description: 'Draft your narrative structure',
        instructions: 'Include hook, arc, reflection',
        categoryId: 'cat-1',
        priority: PriorityLevel.HIGH,
        status: AssignmentStatus.ASSIGNED,
      });

      // Deadline linked to goalId
      expect(createdDeadlines[0].goalId).toBe('goal-1');

      // Original Task Bank template was NEVER mutated
      expect(originalTemplate.title).toBe('Common App Essay Outline');
    });
  });
});
