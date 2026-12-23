import { ForbiddenException } from '@nestjs/common';
import {
  AssignmentStatus,
  CuratorAssignmentRole,
  CuratorStatus,
  LearningModuleAccessMode,
  LessonAccessMode,
  LessonProgressStatus,
  MentorStatus,
  PriorityLevel,
  StudentStatus,
  UserRole,
} from '@prisma/client';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { OwnershipService } from '../../common/services/ownership.service';
import { LearningAccessCacheService } from '../../redis/learning-access-cache.service';
import { AssignmentsService } from '../assignments/assignments.service';
import { LearningService } from './learning.service';

describe('WISE — Assignment Description Editing & Staff Learning Library Access', () => {
  const adminActor: AuthenticatedUser = {
    id: 'user-admin',
    email: 'admin@wise.edu',
    role: UserRole.ADMIN,
    fullName: 'WISE Admin',
    timezone: 'UTC',
    studentProfileId: null,
    curatorProfileId: null,
    mentorProfileId: null,
  };

  const curatorActor: AuthenticatedUser = {
    id: 'user-curator-1',
    email: 'curator1@wise.edu',
    role: UserRole.CURATOR,
    fullName: 'Curator A',
    timezone: 'UTC',
    studentProfileId: null,
    curatorProfileId: 'cur-1',
    mentorProfileId: null,
  };

  const mentorActor: AuthenticatedUser = {
    id: 'user-mentor-1',
    email: 'mentor1@wise.edu',
    role: UserRole.MENTOR,
    fullName: 'Mentor A',
    timezone: 'UTC',
    studentProfileId: null,
    curatorProfileId: null,
    mentorProfileId: 'men-1',
  };

  const studentActor: AuthenticatedUser = {
    id: 'user-stu-1',
    email: 'student1@wise.edu',
    role: UserRole.STUDENT,
    fullName: 'Student One',
    timezone: 'UTC',
    studentProfileId: 'stu-1',
    curatorProfileId: null,
    mentorProfileId: null,
  };

  // =========================================================================
  // PART 1: ASSIGNMENT DESCRIPTION EDITING (ADMIN, CURATOR, MENTOR, STUDENT)
  // =========================================================================
  describe('1. Assignment description editing & ownership permissions', () => {
    function createAssignmentHarness() {
      const store = new Map<string, any>();

      const makeRow = (overrides: Record<string, any>) => ({
        id: overrides.id,
        studentId: 'stu-1',
        curatorId: overrides.curatorId ?? null,
        mentorId: overrides.mentorId ?? null,
        assignedById: overrides.assignedById,
        creatorRole: overrides.creatorRole,
        responsibleReviewerId: overrides.responsibleReviewerId ?? overrides.assignedById,
        title: overrides.title ?? 'Essay Draft 1',
        description: overrides.description ?? 'Initial description',
        instructions: null,
        personalInstruction: null,
        submissionRequirements: null,
        externalLinks: [],
        priority: PriorityLevel.MEDIUM,
        status: AssignmentStatus.ASSIGNED,
        initialDeadlineAt: new Date('2026-12-30T23:59:59.000Z'),
        currentDeadlineAt: new Date('2026-12-30T23:59:59.000Z'),
        actualSubmittedAt: null,
        rescheduleCount: 0,
        revisionCount: 0,
        missedDeadlineCount: 0,
        allowResubmission: true,
        sortOrder: 0,
        archivedAt: null,
        createdAt: new Date('2026-12-20T10:00:00.000Z'),
        updatedAt: new Date('2026-12-20T10:00:00.000Z'),
        student: {
          id: 'stu-1',
          userId: 'user-stu-1',
          status: StudentStatus.ACTIVE,
          user: { id: 'user-stu-1', fullName: 'Student One', email: 'student1@wise.edu', role: UserRole.STUDENT },
          curatorAssignments: [],
          mentorAssignments: [],
        },
        assignedBy: {
          id: overrides.assignedById,
          fullName: overrides.assignedByName ?? 'Owner',
          email: 'owner@wise.edu',
          role: overrides.creatorRole,
        },
        responsibleReviewer: {
          id: overrides.responsibleReviewerId ?? overrides.assignedById,
          fullName: overrides.assignedByName ?? 'Owner',
          email: 'owner@wise.edu',
          role: overrides.creatorRole,
        },
        deadlineRecord: null,
        deadlineHistory: [],
        submissions: [],
        reviews: [],
        reviewComments: [],
        checklistItems: [],
      });

      store.set(
        'asg-curator',
        makeRow({
          id: 'asg-curator',
          curatorId: 'cur-1',
          assignedById: 'user-curator-1',
          creatorRole: UserRole.CURATOR,
          assignedByName: 'Curator A',
          description: 'Curator original description',
        }),
      );

      store.set(
        'asg-mentor',
        makeRow({
          id: 'asg-mentor',
          mentorId: 'men-1',
          assignedById: 'user-mentor-1',
          creatorRole: UserRole.MENTOR,
          assignedByName: 'Mentor A',
          description: null, // Empty initially — must allow adding later
        }),
      );

      const prisma: any = {
        curatorStudentAssignment: {
          findFirst: jest.fn().mockResolvedValue({
            curatorId: 'cur-1',
            studentId: 'stu-1',
            assignmentRole: CuratorAssignmentRole.PRIMARY,
            isActive: true,
          }),
          findMany: jest.fn().mockResolvedValue([
            {
              curatorId: 'cur-1',
              studentId: 'stu-1',
              assignmentRole: CuratorAssignmentRole.PRIMARY,
              isActive: true,
            },
          ]),
        },
        mentorStudentAssignment: {
          findFirst: jest.fn().mockResolvedValue({
            mentorId: 'men-1',
            studentId: 'stu-1',
            isActive: true,
          }),
          findMany: jest.fn().mockResolvedValue([
            {
              mentorId: 'men-1',
              studentId: 'stu-1',
              isActive: true,
            },
          ]),
        },
        studentAssignment: {
          findUnique: jest.fn().mockImplementation(({ where }) =>
            Promise.resolve(store.get(where.id) ?? null),
          ),
          findUniqueOrThrow: jest.fn().mockImplementation(({ where }) => {
            const row = store.get(where.id);
            if (!row) throw new Error('Not found');
            return Promise.resolve({ ...row });
          }),
          findMany: jest.fn().mockImplementation(() =>
            Promise.resolve(Array.from(store.values())),
          ),
          update: jest.fn().mockImplementation(({ where, data }) => {
            const row = store.get(where.id);
            const next = { ...row };
            for (const [k, v] of Object.entries(data)) {
              if (v !== undefined) next[k] = v;
            }
            store.set(where.id, next);
            return Promise.resolve({ ...next });
          }),
        },
        activityLog: {
          create: jest.fn().mockResolvedValue({ id: 'log-1' }),
        },
        $transaction: jest.fn().mockImplementation(async (fn) => fn(prisma)),
      };

      const ownership = new OwnershipService(prisma);
      const notifications: any = {
        notify: jest.fn().mockResolvedValue(undefined),
      };
      const service = new AssignmentsService(prisma, ownership, notifications);

      return { service, store };
    }

    it('allows Admin, owning Curator, and owning Mentor to edit multiline descriptions, preserves description on other edits, blocks cross-role edits, and shows updated description to Student', async () => {
      const { service } = createAssignmentHarness();

      // 1. Curator edits their own assignment description with multiline formatting
      const multilineDesc = 'Step 1: Outline your essay.\nStep 2: Add 2 specific examples.\n\nWord limit: 650.';
      const curatorEdited = await service.updateAssignment(curatorActor, 'asg-curator', {
        description: multilineDesc,
      });
      expect(curatorEdited.description).toBe(multilineDesc);

      // 2. Editing title/priority without passing description preserves existing description
      const titleEdited = await service.updateAssignment(curatorActor, 'asg-curator', {
        title: 'Essay Draft 1 (Revised)',
        priority: PriorityLevel.HIGH,
      });
      expect(titleEdited.title).toBe('Essay Draft 1 (Revised)');
      expect(titleEdited.description).toBe(multilineDesc);

      // 3. Curator CANNOT edit Mentor-owned assignment
      await expect(
        service.updateAssignment(curatorActor, 'asg-mentor', {
          description: 'Unauthorized curator edit',
        }),
      ).rejects.toThrow(ForbiddenException);

      // 4. Mentor adds a description to their previously empty assignment
      const mentorAdded = await service.updateAssignment(mentorActor, 'asg-mentor', {
        description: 'Mentor instructions:\n- Prepare SAT mock section 1\n- Log timing',
      });
      expect(mentorAdded.description).toBe(
        'Mentor instructions:\n- Prepare SAT mock section 1\n- Log timing',
      );

      // 5. Mentor CANNOT edit Curator-owned assignment
      await expect(
        service.updateAssignment(mentorActor, 'asg-curator', {
          description: 'Unauthorized mentor edit',
        }),
      ).rejects.toThrow(ForbiddenException);

      // 6. Admin can edit descriptions of ALL assignments (both Curator-owned and Mentor-owned)
      const adminEdited = await service.updateAssignment(adminActor, 'asg-curator', {
        description: 'Admin updated multiline\ndescription',
      });
      expect(adminEdited.description).toBe('Admin updated multiline\ndescription');

      // 7. Student sees the exact updated descriptions in their assignment view
      const studentDetail = await service.findById(studentActor, 'asg-curator');
      expect(studentDetail.description).toBe('Admin updated multiline\ndescription');

      const studentList = await service.findByStudent(studentActor, 'stu-1');
      const mentorTaskForStudent = studentList.find((a) => a.id === 'asg-mentor');
      expect(mentorTaskForStudent?.description).toBe(
        'Mentor instructions:\n- Prepare SAT mock section 1\n- Log timing',
      );
    });
  });

  // =========================================================================
  // PART 2 & 3: STAFF LEARNING LIBRARY ACCESS CONTROL & CACHE INVALIDATION
  // =========================================================================
  describe('2. Staff Learning Library access (Curators & Mentors) & Student preservation', () => {
    function createLearningHarness() {
      const moduleStaffAccess: Array<{ moduleId: string; userId: string; user: any }> = [];
      const stageStaffAccess: Array<{ stageId: string; userId: string; user: any }> = [];
      const lessonStaffAccess: Array<{ lessonId: string; userId: string; user: any }> = [];

      const staffUsers: Record<string, any> = {
        'user-curator-1': {
          id: 'user-curator-1',
          fullName: 'Curator A',
          email: 'curator1@wise.edu',
          role: UserRole.CURATOR,
          archivedAt: null,
        },
        'user-mentor-1': {
          id: 'user-mentor-1',
          fullName: 'Mentor A',
          email: 'mentor1@wise.edu',
          role: UserRole.MENTOR,
          archivedAt: null,
        },
      };

      const studentProgressStore = [
        {
          id: 'prog-1',
          lessonId: 'les-a1',
          studentId: 'stu-1',
          status: LessonProgressStatus.COMPLETED,
          watchedSeconds: 600,
          startedAt: new Date(),
          completedAt: new Date(),
          passedQuizAt: null,
          lastQuizScorePercent: null,
        },
      ];

      const buildRawModules = () => [
        {
          id: 'mod-a',
          title: 'Module A: Admissions Core',
          description: 'Core admissions',
          sortOrder: 0,
          isActive: true,
          accessMode: LearningModuleAccessMode.ALL_STUDENTS,
          archivedAt: null,
          createdById: 'user-admin',
          createdBy: { id: 'user-admin', fullName: 'WISE Admin', email: 'admin@wise.edu' },
          groupAccess: [],
          studentAccess: [],
          staffAccess: moduleStaffAccess.filter((x) => x.moduleId === 'mod-a'),
          stages: [
            {
              id: 'stg-a1',
              moduleId: 'mod-a',
              title: 'Stage A1',
              description: null,
              sortOrder: 0,
              archivedAt: null,
              staffAccess: stageStaffAccess.filter((x) => x.stageId === 'stg-a1'),
              lessons: [
                {
                  id: 'les-a1',
                  stageId: 'stg-a1',
                  title: 'Lesson A1',
                  description: 'First lesson',
                  externalVideoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
                  durationMinutes: 10,
                  sortOrder: 0,
                  isActive: true,
                  accessMode: LessonAccessMode.INHERIT_MODULE,
                  archivedAt: null,
                  groupAccess: [],
                  studentAccess: [],
                  staffAccess: lessonStaffAccess.filter((x) => x.lessonId === 'les-a1'),
                  videos: [
                    {
                      id: 'vid-a1',
                      lessonId: 'les-a1',
                      title: 'Part 1',
                      description: null,
                      externalVideoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
                      durationMinutes: 10,
                      sortOrder: 0,
                    },
                  ],
                  quiz: null,
                },
              ],
            },
          ],
        },
        {
          id: 'mod-b',
          title: 'Module B: Mentor Technical Track',
          description: 'Mentor track',
          sortOrder: 1,
          isActive: true,
          accessMode: LearningModuleAccessMode.RESTRICTED,
          archivedAt: null,
          createdById: 'user-admin',
          createdBy: { id: 'user-admin', fullName: 'WISE Admin', email: 'admin@wise.edu' },
          groupAccess: [],
          studentAccess: [],
          staffAccess: moduleStaffAccess.filter((x) => x.moduleId === 'mod-b'),
          stages: [
            {
              id: 'stg-b1',
              moduleId: 'mod-b',
              title: 'Stage B1',
              description: null,
              sortOrder: 0,
              archivedAt: null,
              staffAccess: stageStaffAccess.filter((x) => x.stageId === 'stg-b1'),
              lessons: [
                {
                  id: 'les-b1',
                  stageId: 'stg-b1',
                  title: 'Lesson B1',
                  description: 'Mentor lesson 1',
                  externalVideoUrl: 'https://vimeo.com/123456789',
                  durationMinutes: 12,
                  sortOrder: 0,
                  isActive: true,
                  accessMode: LessonAccessMode.INHERIT_MODULE,
                  archivedAt: null,
                  groupAccess: [],
                  studentAccess: [],
                  staffAccess: lessonStaffAccess.filter((x) => x.lessonId === 'les-b1'),
                  videos: [
                    {
                      id: 'vid-b1',
                      lessonId: 'les-b1',
                      title: 'Part 1',
                      description: null,
                      externalVideoUrl: 'https://vimeo.com/123456789',
                      durationMinutes: 12,
                      sortOrder: 0,
                    },
                  ],
                  quiz: null,
                },
                {
                  id: 'les-b2',
                  stageId: 'stg-b1',
                  title: 'Lesson B2',
                  description: 'Mentor lesson 2',
                  externalVideoUrl: 'https://vimeo.com/987654321',
                  durationMinutes: 15,
                  sortOrder: 1,
                  isActive: true,
                  accessMode: LessonAccessMode.INHERIT_MODULE,
                  archivedAt: null,
                  groupAccess: [],
                  studentAccess: [],
                  staffAccess: lessonStaffAccess.filter((x) => x.lessonId === 'les-b2'),
                  videos: [
                    {
                      id: 'vid-b2',
                      lessonId: 'les-b2',
                      title: 'Part 1',
                      description: null,
                      externalVideoUrl: 'https://vimeo.com/987654321',
                      durationMinutes: 15,
                      sortOrder: 0,
                    },
                  ],
                  quiz: null,
                },
              ],
            },
          ],
        },
      ];

      const findModule = (id: string) =>
        buildRawModules().find((m) => m.id === id) ?? null;

      const findStage = (id: string) => {
        for (const m of buildRawModules()) {
          const st = m.stages.find((s) => s.id === id);
          if (st) return { ...st, module: m };
        }
        return null;
      };

      const findLesson = (id: string) => {
        for (const m of buildRawModules()) {
          for (const st of m.stages) {
            const l = st.lessons.find((x) => x.id === id);
            if (l) return { ...l, stage: { ...st, module: m } };
          }
        }
        return null;
      };

      const prisma: any = {
        user: {
          findMany: jest.fn().mockImplementation(({ where }) => {
            const ids = where?.id?.in ?? [];
            return Promise.resolve(
              ids
                .map((id: string) => staffUsers[id])
                .filter((u: any) => Boolean(u && !u.archivedAt)),
            );
          }),
        },
        curatorProfile: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'cur-1',
            userId: 'user-curator-1',
            status: CuratorStatus.ACTIVE,
            archivedAt: null,
          }),
          findMany: jest.fn().mockResolvedValue([
            {
              id: 'cur-1',
              userId: 'user-curator-1',
              status: CuratorStatus.ACTIVE,
              specialization: 'US',
              region: 'Central Asia',
              user: staffUsers['user-curator-1'],
            },
          ]),
        },
        mentorProfile: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'men-1',
            userId: 'user-mentor-1',
            status: MentorStatus.ACTIVE,
            archivedAt: null,
          }),
          findMany: jest.fn().mockResolvedValue([
            {
              id: 'men-1',
              userId: 'user-mentor-1',
              status: MentorStatus.ACTIVE,
              specialization: 'STEM',
              region: 'EU',
              user: staffUsers['user-mentor-1'],
            },
          ]),
        },
        studentGroupMembership: {
          findMany: jest.fn().mockResolvedValue([]),
        },
        learningModule: {
          findMany: jest.fn().mockImplementation(() => Promise.resolve(buildRawModules())),
          findUnique: jest.fn().mockImplementation(({ where }) =>
            Promise.resolve(findModule(where.id)),
          ),
          count: jest.fn().mockResolvedValue(0),
        },
        learningStage: {
          findUnique: jest.fn().mockImplementation(({ where }) =>
            Promise.resolve(findStage(where.id)),
          ),
        },
        videoLesson: {
          findUnique: jest.fn().mockImplementation(({ where }) =>
            Promise.resolve(findLesson(where.id)),
          ),
        },
        learningModuleStaffAccess: {
          deleteMany: jest.fn().mockImplementation(({ where }) => {
            for (let i = moduleStaffAccess.length - 1; i >= 0; i--) {
              if (moduleStaffAccess[i].moduleId === where.moduleId) {
                moduleStaffAccess.splice(i, 1);
              }
            }
            return Promise.resolve({ count: 1 });
          }),
          createMany: jest.fn().mockImplementation(({ data }) => {
            for (const row of data) {
              moduleStaffAccess.push({
                moduleId: row.moduleId,
                userId: row.userId,
                user: staffUsers[row.userId],
              });
            }
            return Promise.resolve({ count: data.length });
          }),
        },
        learningStageStaffAccess: {
          deleteMany: jest.fn().mockImplementation(({ where }) => {
            for (let i = stageStaffAccess.length - 1; i >= 0; i--) {
              if (stageStaffAccess[i].stageId === where.stageId) {
                stageStaffAccess.splice(i, 1);
              }
            }
            return Promise.resolve({ count: 1 });
          }),
          createMany: jest.fn().mockImplementation(({ data }) => {
            for (const row of data) {
              stageStaffAccess.push({
                stageId: row.stageId,
                userId: row.userId,
                user: staffUsers[row.userId],
              });
            }
            return Promise.resolve({ count: data.length });
          }),
        },
        videoLessonStaffAccess: {
          deleteMany: jest.fn().mockImplementation(({ where }) => {
            for (let i = lessonStaffAccess.length - 1; i >= 0; i--) {
              if (lessonStaffAccess[i].lessonId === where.lessonId) {
                lessonStaffAccess.splice(i, 1);
              }
            }
            return Promise.resolve({ count: 1 });
          }),
          createMany: jest.fn().mockImplementation(({ data }) => {
            for (const row of data) {
              lessonStaffAccess.push({
                lessonId: row.lessonId,
                userId: row.userId,
                user: staffUsers[row.userId],
              });
            }
            return Promise.resolve({ count: data.length });
          }),
        },
        videoLessonProgress: {
          findMany: jest.fn().mockImplementation(() => Promise.resolve(studentProgressStore)),
        },
        lessonVideoProgress: {
          findMany: jest.fn().mockResolvedValue([]),
        },
        quizAttempt: {
          findMany: jest.fn().mockResolvedValue([]),
        },
        activityLog: {
          create: jest.fn().mockResolvedValue({ id: 'log-1' }),
          findMany: jest.fn().mockResolvedValue([]),
        },
        $transaction: jest.fn().mockImplementation(async (fn) => fn(prisma)),
      };

      const ownership: any = {
        getAssignedStudentIds: jest.fn().mockResolvedValue(['stu-1']),
        getMentorAssignedStudentIds: jest.fn().mockResolvedValue(['stu-1']),
        assertCanReadStudent: jest.fn().mockResolvedValue(undefined),
        assertCanWriteStudent: jest.fn().mockResolvedValue(undefined),
      };

      const accessCache = new LearningAccessCacheService();
      const service = new LearningService(prisma, ownership, undefined, accessCache);

      return { service, accessCache, studentProgressStore };
    }

    it('enforces explicit staff access for Curators and Mentors, supports module/lesson granularity, revokes with immediate cache invalidation, and preserves student access & progress', async () => {
      const { service, accessCache, studentProgressStore } = createLearningHarness();

      try {
        // Initially neither Curator nor Mentor has any granted modules -> empty curriculum!
        const curEmpty = await service.getCurriculum(curatorActor, {});
        const menEmpty = await service.getCurriculum(mentorActor, {});
        expect(curEmpty.modules).toHaveLength(0);
        expect(menEmpty.modules).toHaveLength(0);

        // Direct API requests must be blocked with 403 Forbidden
        await expect(service.getModuleById(curatorActor, 'mod-a')).rejects.toThrow(
          ForbiddenException,
        );
        await expect(service.getLessonById(curatorActor, 'les-a1')).rejects.toThrow(
          ForbiddenException,
        );
        await expect(
          service.requestVideoPlayback(curatorActor, 'les-a1', {}),
        ).rejects.toThrow(ForbiddenException);
        await expect(service.getModuleById(mentorActor, 'mod-b')).rejects.toThrow(
          ForbiddenException,
        );

        // Non-admin cannot access or modify staff learning access endpoints
        await expect(
          service.getStaffLearningAccessOverview(curatorActor),
        ).rejects.toThrow(ForbiddenException);
        await expect(
          service.updateModuleStaffAccess(mentorActor, 'mod-b', {
            staffUserIds: ['user-mentor-1'],
          }),
        ).rejects.toThrow(ForbiddenException);

        // Admin inspects overview: sees available Curators, Mentors, and Modules
        const overview = await service.getStaffLearningAccessOverview(adminActor);
        expect(overview.curators.map((c: any) => c.userId)).toEqual(['user-curator-1']);
        expect(overview.mentors.map((m: any) => m.userId)).toEqual(['user-mentor-1']);
        expect(overview.modules).toHaveLength(2);

        // 5 & 6. Admin grants Module A to Curator A
        await service.updateModuleStaffAccess(adminActor, 'mod-a', {
          staffUserIds: ['user-curator-1'],
        });

        const curAfterGrant = await service.getCurriculum(curatorActor, {});
        expect(curAfterGrant.modules.map((m: any) => m.id)).toEqual(['mod-a']);
        const curLessonA1 = await service.getLessonById(curatorActor, 'les-a1');
        expect(curLessonA1.id).toBe('les-a1');
        const curPlaybackA1 = await service.requestVideoPlayback(
          curatorActor,
          'les-a1',
          {},
        );
        expect(curPlaybackA1.lessonId).toBe('les-a1');

        // Curator STILL cannot access Module B
        await expect(service.getModuleById(curatorActor, 'mod-b')).rejects.toThrow(
          ForbiddenException,
        );
        await expect(service.getLessonById(curatorActor, 'les-b1')).rejects.toThrow(
          ForbiddenException,
        );

        // 7 & 8. Admin grants Module B to Mentor A
        await service.updateModuleStaffAccess(adminActor, 'mod-b', {
          staffUserIds: ['user-mentor-1'],
        });

        const menAfterGrant = await service.getCurriculum(mentorActor, {});
        expect(menAfterGrant.modules.map((m: any) => m.id)).toEqual(['mod-b']);
        const menPlaybackB1 = await service.requestVideoPlayback(
          mentorActor,
          'les-b1',
          {},
        );
        expect(menPlaybackB1.lessonId).toBe('les-b1');

        // Mentor STILL cannot access Module A
        await expect(service.getModuleById(mentorActor, 'mod-a')).rejects.toThrow(
          ForbiddenException,
        );
        await expect(
          service.requestVideoPlayback(mentorActor, 'les-a1', {}),
        ).rejects.toThrow(ForbiddenException);

        // Granular lesson-level access: Admin grants ONLY Lesson B2 (not whole Module B) to Curator A
        await service.updateLessonStaffAccess(adminActor, 'les-b2', {
          staffUserIds: ['user-curator-1'],
        });
        const curGranular = await service.getCurriculum(curatorActor, {});
        const modBForCur = curGranular.modules.find((m: any) => m.id === 'mod-b');
        expect(modBForCur).toBeDefined();
        expect(modBForCur!.stages[0].lessons.map((l: any) => l.id)).toEqual(['les-b2']);
        await expect(service.getLessonById(curatorActor, 'les-b1')).rejects.toThrow(
          ForbiddenException,
        );
        const curLesB2 = await service.getLessonById(curatorActor, 'les-b2');
        expect(curLesB2.id).toBe('les-b2');

        // 9 & 10. Admin revokes Curator A's access to Module A & Lesson B2 -> immediately disappears & cache invalidated!
        await service.updateModuleStaffAccess(adminActor, 'mod-a', {
          staffUserIds: [],
        });
        await service.updateLessonStaffAccess(adminActor, 'les-b2', {
          staffUserIds: [],
        });

        const curAfterRevoke = await service.getCurriculum(curatorActor, {});
        expect(curAfterRevoke.modules).toHaveLength(0);
        await expect(service.getModuleById(curatorActor, 'mod-a')).rejects.toThrow(
          ForbiddenException,
        );
        await expect(
          service.requestVideoPlayback(curatorActor, 'les-a1', {}),
        ).rejects.toThrow(ForbiddenException);

        // 11. Existing student access and learning progress remain 100% intact!
        const stuCurriculum = await service.getCurriculum(studentActor, {});
        expect(stuCurriculum.modules.map((m: any) => m.id)).toEqual(['mod-a']);
        expect(studentProgressStore).toHaveLength(1);
        expect(studentProgressStore[0].status).toBe(LessonProgressStatus.COMPLETED);
      } finally {
        accessCache.onModuleDestroy();
      }
    });
  });
});
