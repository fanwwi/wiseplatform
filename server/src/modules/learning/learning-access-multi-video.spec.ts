import {
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import {
  LearningModuleAccessMode,
  LessonProgressStatus,
  UserRole,
} from '@prisma/client';
import { LearningService } from './learning.service';
import {
  LearningReportStatusFilter,
  VideoCompletionSource,
} from './dto/learning.dto';

describe('Learning Library — Granular Module Access Control & Multi-Video Lessons', () => {
  const adminActor = {
    id: 'user-admin',
    email: 'admin@wise.edu',
    role: UserRole.ADMIN,
    fullName: 'Admin User',
    locale: 'EN',
    timezone: 'UTC',
    studentProfileId: null,
    curatorProfileId: null,
  } as any;

  const curatorActor = {
    id: 'user-curator',
    email: 'curator@wise.edu',
    role: UserRole.CURATOR,
    fullName: 'Curator User',
    locale: 'EN',
    timezone: 'UTC',
    studentProfileId: null,
    curatorProfileId: 'cur-1',
  } as any;

  const makeStudent = (id: string, name: string) =>
    ({
      id: `user-${id}`,
      email: `${id}@wise.edu`,
      role: UserRole.STUDENT,
      fullName: name,
      locale: 'EN',
      timezone: 'UTC',
      studentProfileId: id,
      curatorProfileId: null,
    }) as any;

  const stuA = makeStudent('stu-a', 'Alice GroupA');
  const stuSubA1 = makeStudent('stu-sub-a1', 'Bob SubgroupA1');
  const stuSubA2 = makeStudent('stu-sub-a2', 'Cara SubgroupA2');
  const stuB = makeStudent('stu-b', 'Dan GroupB');
  const stuOther = makeStudent('stu-other', 'Eve Unassigned');

  const GROUPS = [
    { id: 'grp-a', name: 'Group A', color: 'BLUE', category: 'General', parentGroupId: null, archivedAt: null, parentGroup: null },
    { id: 'grp-b', name: 'Group B', color: 'GREEN', category: 'General', parentGroupId: null, archivedAt: null, parentGroup: null },
    { id: 'sub-a1', name: 'Subgroup A1', color: 'BLUE', category: 'General', parentGroupId: 'grp-a', archivedAt: null, parentGroup: { id: 'grp-a', name: 'Group A', archivedAt: null } },
    { id: 'sub-a2', name: 'Subgroup A2', color: 'BLUE', category: 'General', parentGroupId: 'grp-a', archivedAt: null, parentGroup: { id: 'grp-a', name: 'Group A', archivedAt: null } },
  ];

  function createHarness(opts?: {
    modules?: any[];
    memberships?: Record<string, any[]>;
    curatorAssignedStudents?: string[];
  }) {
    const membershipsByStudent: Record<string, any[]> = {
      'stu-a': [{ studentId: 'stu-a', groupId: 'grp-a', leftAt: null, group: GROUPS[0] }],
      'stu-sub-a1': [{ studentId: 'stu-sub-a1', groupId: 'sub-a1', leftAt: null, group: GROUPS[2] }],
      'stu-sub-a2': [{ studentId: 'stu-sub-a2', groupId: 'sub-a2', leftAt: null, group: GROUPS[3] }],
      'stu-b': [{ studentId: 'stu-b', groupId: 'grp-b', leftAt: null, group: GROUPS[1] }],
      'stu-other': [],
      ...(opts?.memberships ?? {}),
    };

    const modulesStore: any[] = opts?.modules ?? [
      {
        id: 'mod-everyone',
        title: 'Public Foundations',
        description: 'Open to all',
        sortOrder: 0,
        isActive: true,
        accessMode: LearningModuleAccessMode.ALL_STUDENTS,
        archivedAt: null,
        createdBy: null,
        groupAccess: [],
        studentAccess: [],
        stages: [
          {
            id: 'stage-pub',
            moduleId: 'mod-everyone',
            title: 'Stage Public',
            description: null,
            sortOrder: 0,
            archivedAt: null,
            lessons: [
              {
                id: 'lesson-multi',
                stageId: 'stage-pub',
                title: 'Introduction to React',
                description: '3-part multi-video lesson',
                externalVideoUrl: 'https://www.youtube.com/watch?v=videoPart01',
                durationMinutes: 30,
                sortOrder: 0,
                isActive: true,
                archivedAt: null,
                videos: [
                  {
                    id: 'vid-p1',
                    lessonId: 'lesson-multi',
                    title: 'Introduction',
                    description: 'Overview',
                    externalVideoUrl: 'https://www.youtube.com/watch?v=videoPart01',
                    durationMinutes: 10,
                    sortOrder: 0,
                  },
                  {
                    id: 'vid-p2',
                    lessonId: 'lesson-multi',
                    title: 'Components',
                    description: 'Building blocks',
                    externalVideoUrl: 'https://vimeo.com/12345678',
                    durationMinutes: 10,
                    sortOrder: 1,
                  },
                  {
                    id: 'vid-p3',
                    lessonId: 'lesson-multi',
                    title: 'Props and State',
                    description: 'Data flow',
                    externalVideoUrl: 'https://www.loom.com/share/abcdef123456',
                    durationMinutes: 10,
                    sortOrder: 2,
                  },
                ],
                quiz: {
                  id: 'quiz-multi',
                  lessonId: 'lesson-multi',
                  title: 'React Basics Quiz',
                  description: null,
                  passingScorePercent: 70,
                  maxAttempts: 3,
                  retryCooldownMinutes: 0,
                  isRequired: true,
                  questions: [
                    {
                      id: 'q1',
                      quizId: 'quiz-multi',
                      prompt: 'What is JSX?',
                      options: ['Syntax extension', 'Database'],
                      correctOptionIndex: 0,
                      explanation: 'JSX is a syntax extension.',
                      sortOrder: 0,
                    },
                  ],
                },
              },
              {
                id: 'lesson-next',
                stageId: 'stage-pub',
                title: 'Advanced Hooks',
                description: 'Unlocked after passing React quiz',
                externalVideoUrl: 'https://www.youtube.com/watch?v=hooksLesson',
                durationMinutes: 15,
                sortOrder: 1,
                isActive: true,
                archivedAt: null,
                videos: [
                  {
                    id: 'vid-next-1',
                    lessonId: 'lesson-next',
                    title: 'Hooks Part 1',
                    description: null,
                    externalVideoUrl: 'https://www.youtube.com/watch?v=hooksLesson',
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
      {
        id: 'mod-restricted',
        title: 'VIP Admissions Track',
        description: 'Restricted module',
        sortOrder: 1,
        isActive: true,
        accessMode: LearningModuleAccessMode.RESTRICTED,
        archivedAt: null,
        createdBy: null,
        groupAccess: [],
        studentAccess: [],
        stages: [
          {
            id: 'stage-vip',
            moduleId: 'mod-restricted',
            title: 'VIP Stage',
            description: null,
            sortOrder: 0,
            archivedAt: null,
            lessons: [
              {
                id: 'lesson-vip',
                stageId: 'stage-vip',
                title: 'VIP Essay Strategy',
                description: 'Restricted lesson',
                externalVideoUrl: 'https://www.youtube.com/watch?v=vipEssay123',
                durationMinutes: 12,
                sortOrder: 0,
                isActive: true,
                archivedAt: null,
                videos: [
                  {
                    id: 'vid-vip-1',
                    lessonId: 'lesson-vip',
                    title: 'VIP Part 1',
                    description: null,
                    externalVideoUrl: 'https://www.youtube.com/watch?v=vipEssay123',
                    durationMinutes: 12,
                    sortOrder: 0,
                  },
                ],
                quiz: {
                  id: 'quiz-vip',
                  lessonId: 'lesson-vip',
                  title: 'VIP Quiz',
                  description: null,
                  passingScorePercent: 70,
                  maxAttempts: null,
                  retryCooldownMinutes: 0,
                  isRequired: true,
                  questions: [
                    {
                      id: 'q-vip-1',
                      quizId: 'quiz-vip',
                      prompt: 'VIP Q1?',
                      options: ['Yes', 'No'],
                      correctOptionIndex: 0,
                      explanation: null,
                      sortOrder: 0,
                    },
                  ],
                },
              },
            ],
          },
        ],
      },
    ];

    const lessonProgressStore: any[] = [];
    const videoProgressStore: any[] = [];
    const quizAttemptStore: any[] = [];

    const studentProfiles = [
      { id: 'stu-a', archivedAt: null, user: { id: 'user-stu-a', fullName: 'Alice GroupA', email: 'stu-a@wise.edu' }, curatorAssignments: [{ curator: { user: { fullName: 'Curator User' } } }] },
      { id: 'stu-sub-a1', archivedAt: null, user: { id: 'user-stu-sub-a1', fullName: 'Bob SubgroupA1', email: 'stu-sub-a1@wise.edu' }, curatorAssignments: [{ curator: { user: { fullName: 'Curator User' } } }] },
      { id: 'stu-sub-a2', archivedAt: null, user: { id: 'user-stu-sub-a2', fullName: 'Cara SubgroupA2', email: 'stu-sub-a2@wise.edu' }, curatorAssignments: [{ curator: { user: { fullName: 'Curator User' } } }] },
      { id: 'stu-b', archivedAt: null, user: { id: 'user-stu-b', fullName: 'Dan GroupB', email: 'stu-b@wise.edu' }, curatorAssignments: [{ curator: { user: { fullName: 'Curator User' } } }] },
      { id: 'stu-other', archivedAt: null, user: { id: 'user-stu-other', fullName: 'Eve Unassigned', email: 'stu-other@wise.edu' }, curatorAssignments: [] },
    ];

    const assignedSet = new Set(
      opts?.curatorAssignedStudents ?? ['stu-a', 'stu-sub-a1', 'stu-sub-a2', 'stu-b'],
    );

    const findLessonInStore = (lessonId: string) => {
      for (const m of modulesStore) {
        for (const s of m.stages) {
          const l = s.lessons.find((x: any) => x.id === lessonId);
          if (l) return { m, s, l };
        }
      }
      return null;
    };

    const prisma: any = {
      studentGroup: {
        findMany: jest.fn().mockImplementation(({ where } = {}) => {
          if (where?.id?.in) {
            return GROUPS.filter((g) => where.id.in.includes(g.id));
          }
          if (where?.parentGroupId?.in) {
            return GROUPS.filter(
              (g) => g.parentGroupId && where.parentGroupId.in.includes(g.parentGroupId),
            );
          }
          return GROUPS;
        }),
      },
      studentGroupMembership: {
        findMany: jest.fn().mockImplementation(({ where } = {}) => {
          if (where?.studentId && typeof where.studentId === 'string') {
            return membershipsByStudent[where.studentId] ?? [];
          }
          if (where?.studentId?.in) {
            return where.studentId.in.flatMap((id: string) => membershipsByStudent[id] ?? []);
          }
          return Object.values(membershipsByStudent).flat();
        }),
      },
      studentProfile: {
        findMany: jest.fn().mockImplementation(({ where } = {}) => {
          let list = studentProfiles.map((sp) => ({
            ...sp,
            groupMemberships: membershipsByStudent[sp.id] ?? [],
          }));
          if (where?.id?.in) {
            list = list.filter((s) => where.id.in.includes(s.id));
          } else if (where?.id && typeof where.id === 'string') {
            list = list.filter((s) => s.id === where.id);
          }
          if (where?.curatorAssignments?.some?.curatorId === 'cur-1') {
            list = list.filter((s) => assignedSet.has(s.id));
          }
          return list;
        }),
      },
      curatorProfile: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'cur-1',
          status: 'ACTIVE',
          archivedAt: null,
        }),
      },
      learningModule: {
        findMany: jest.fn().mockImplementation(() => modulesStore),
        findUnique: jest.fn().mockImplementation(({ where }) =>
          modulesStore.find((m) => m.id === where.id) ?? null,
        ),
        count: jest.fn().mockImplementation(() => modulesStore.length),
        create: jest.fn().mockImplementation(({ data }) => {
          const created = {
            id: `mod-${modulesStore.length + 1}`,
            ...data,
            archivedAt: null,
            groupAccess: [],
            studentAccess: [],
            stages: [],
          };
          modulesStore.push(created);
          return created;
        }),
        update: jest.fn().mockImplementation(({ where, data }) => {
          const mod = modulesStore.find((m) => m.id === where.id);
          if (!mod) return null;
          Object.assign(
            mod,
            Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined)),
          );
          return mod;
        }),
      },
      learningModuleGroupAccess: {
        deleteMany: jest.fn().mockImplementation(({ where }) => {
          const mod = modulesStore.find((m) => m.id === where.moduleId);
          if (mod) mod.groupAccess = [];
          return { count: 1 };
        }),
        createMany: jest.fn().mockImplementation(({ data }) => {
          for (const row of data) {
            const mod = modulesStore.find((m) => m.id === row.moduleId);
            const grp = GROUPS.find((g) => g.id === row.groupId);
            if (mod && grp) {
              mod.groupAccess.push({ groupId: row.groupId, group: grp });
            }
          }
          return { count: data.length };
        }),
      },
      learningModuleStudentAccess: {
        deleteMany: jest.fn().mockImplementation(({ where }) => {
          const mod = modulesStore.find((m) => m.id === where.moduleId);
          if (mod) mod.studentAccess = [];
          return { count: 1 };
        }),
        createMany: jest.fn().mockImplementation(({ data }) => {
          for (const row of data) {
            const mod = modulesStore.find((m) => m.id === row.moduleId);
            const st = studentProfiles.find((s) => s.id === row.studentId);
            if (mod && st) {
              mod.studentAccess.push({
                studentId: row.studentId,
                student: { ...st, groupMemberships: membershipsByStudent[st.id] ?? [] },
              });
            }
          }
          return { count: data.length };
        }),
      },
      learningStage: {
        findUnique: jest.fn().mockImplementation(({ where }) => {
          for (const m of modulesStore) {
            const st = m.stages.find((s: any) => s.id === where.id);
            if (st) return st;
          }
          return null;
        }),
      },
      videoLesson: {
        findUnique: jest.fn().mockImplementation(({ where }) => {
          const found = findLessonInStore(where.id);
          if (!found) return null;
          return {
            ...found.l,
            stage: {
              ...found.s,
              module: found.m,
            },
          };
        }),
        count: jest.fn().mockResolvedValue(2),
        create: jest.fn().mockImplementation(({ data }) => {
          const created = {
            id: `lesson-new-${Date.now()}`,
            ...data,
            archivedAt: null,
            videos: [],
            quiz: null,
          };
          for (const m of modulesStore) {
            const st = m.stages.find((s: any) => s.id === data.stageId);
            if (st) st.lessons.push(created);
          }
          return created;
        }),
        update: jest.fn().mockImplementation(({ where, data }) => {
          const found = findLessonInStore(where.id);
          if (!found) return null;
          Object.assign(
            found.l,
            Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined)),
          );
          return found.l;
        }),
      },
      lessonVideo: {
        create: jest.fn().mockImplementation(({ data }) => {
          const found = findLessonInStore(data.lessonId);
          const created = {
            id: `vid-created-${Math.random().toString(36).slice(2, 8)}`,
            ...data,
          };
          if (found) found.l.videos.push(created);
          return created;
        }),
        update: jest.fn().mockImplementation(({ where, data }) => {
          for (const m of modulesStore) {
            for (const s of m.stages) {
              for (const l of s.lessons) {
                const v = l.videos.find((x: any) => x.id === where.id);
                if (v) {
                  Object.assign(v, data);
                  return v;
                }
              }
            }
          }
          return null;
        }),
        deleteMany: jest.fn().mockImplementation(({ where }) => {
          const found = findLessonInStore(where.lessonId);
          if (found && where.id?.in) {
            found.l.videos = found.l.videos.filter(
              (v: any) => !where.id.in.includes(v.id),
            );
          }
          return { count: 1 };
        }),
        findMany: jest.fn().mockImplementation(({ where }) => {
          const found = findLessonInStore(where.lessonId);
          return found
            ? [...found.l.videos].sort((a: any, b: any) => a.sortOrder - b.sortOrder)
            : [];
        }),
      },
      lessonQuiz: {
        findUnique: jest.fn().mockImplementation(({ where }) => {
          for (const m of modulesStore) {
            for (const s of m.stages) {
              for (const l of s.lessons) {
                if (l.quiz && l.quiz.id === where.id) {
                  return {
                    ...l.quiz,
                    lesson: {
                      ...l,
                      stage: {
                        ...s,
                        module: m,
                      },
                    },
                  };
                }
              }
            }
          }
          return null;
        }),
      },
      videoLessonProgress: {
        findMany: jest.fn().mockImplementation(({ where } = {}) =>
          lessonProgressStore.filter((p) => {
            if (where?.studentId) {
              if (typeof where.studentId === 'string' && p.studentId !== where.studentId) return false;
              if (where.studentId.in && !where.studentId.in.includes(p.studentId)) return false;
            }
            if (where?.lessonId?.in && !where.lessonId.in.includes(p.lessonId)) return false;
            return true;
          }),
        ),
        findUnique: jest.fn().mockImplementation(({ where }) =>
          lessonProgressStore.find(
            (p) =>
              p.lessonId === where.lessonId_studentId.lessonId &&
              p.studentId === where.lessonId_studentId.studentId,
          ) ?? null,
        ),
        upsert: jest.fn().mockImplementation(({ create, update, where }) => {
          const idx = lessonProgressStore.findIndex(
            (p) =>
              p.lessonId === where.lessonId_studentId.lessonId &&
              p.studentId === where.lessonId_studentId.studentId,
          );
          const now = new Date();
          if (idx >= 0) {
            lessonProgressStore[idx] = {
              ...lessonProgressStore[idx],
              ...update,
              updatedAt: now,
            };
            return lessonProgressStore[idx];
          }
          const created = {
            id: `lp-${lessonProgressStore.length + 1}`,
            ...create,
            updatedAt: now,
          };
          lessonProgressStore.push(created);
          return created;
        }),
      },
      lessonVideoProgress: {
        findMany: jest.fn().mockImplementation(({ where } = {}) =>
          videoProgressStore.filter((vp) => {
            if (where?.studentId) {
              if (typeof where.studentId === 'string' && vp.studentId !== where.studentId) return false;
              if (where.studentId.in && !where.studentId.in.includes(vp.studentId)) return false;
            }
            if (where?.lessonId) {
              if (typeof where.lessonId === 'string' && vp.lessonId !== where.lessonId) return false;
              if (where.lessonId.in && !where.lessonId.in.includes(vp.lessonId)) return false;
            }
            return true;
          }),
        ),
        upsert: jest.fn().mockImplementation(({ create, update, where }) => {
          const idx = videoProgressStore.findIndex(
            (vp) =>
              vp.videoId === where.videoId_studentId.videoId &&
              vp.studentId === where.videoId_studentId.studentId,
          );
          const now = new Date();
          if (idx >= 0) {
            videoProgressStore[idx] = {
              ...videoProgressStore[idx],
              ...update,
              updatedAt: now,
            };
            return videoProgressStore[idx];
          }
          const created = {
            id: `vp-${videoProgressStore.length + 1}`,
            ...create,
            updatedAt: now,
          };
          videoProgressStore.push(created);
          return created;
        }),
      },
      quizAttempt: {
        findMany: jest.fn().mockImplementation(({ where } = {}) =>
          quizAttemptStore.filter((a) => {
            if (where?.studentId) {
              if (typeof where.studentId === 'string' && a.studentId !== where.studentId) return false;
              if (where.studentId.in && !where.studentId.in.includes(a.studentId)) return false;
            }
            if (where?.quizId) {
              if (typeof where.quizId === 'string' && a.quizId !== where.quizId) return false;
              if (where.quizId.in && !where.quizId.in.includes(a.quizId)) return false;
            }
            return true;
          }),
        ),
        create: jest.fn().mockImplementation(({ data }) => {
          const created = { id: `att-${quizAttemptStore.length + 1}`, ...data };
          quizAttemptStore.unshift(created);
          return created;
        }),
      },
      activityLog: {
        create: jest.fn().mockResolvedValue({ id: 'log-1' }),
        findMany: jest.fn().mockResolvedValue([]),
      },
      $transaction: jest.fn().mockImplementation(async (fn) => fn(prisma)),
    };

    const ownership: any = {
      assertCanWriteStudent: jest.fn().mockResolvedValue(undefined),
      assertCanReadStudent: jest.fn().mockImplementation(async (actor, sid) => {
        if (actor.role === UserRole.CURATOR && !assignedSet.has(sid)) {
          throw new ForbiddenException('Not assigned');
        }
      }),
      getAssignedStudentIds: jest.fn().mockResolvedValue(Array.from(assignedSet)),
    };

    return {
      service: new LearningService(prisma, ownership),
      prisma,
      modulesStore,
      membershipsByStudent,
      lessonProgressStore,
      videoProgressStore,
      quizAttemptStore,
    };
  }

  // =========================================================================
  // 1. GRANULAR MODULE ACCESS CONTROL TESTS
  // =========================================================================

  describe('Granular Module Access Control', () => {
    it('never treats an empty RESTRICTED module as public and requires explicit accessMode on create', async () => {
      const { service } = createHarness();

      // Missing accessMode on create -> BadRequestException
      await expect(
        service.createModule(adminActor, {
          title: 'Invalid Module',
        } as any),
      ).rejects.toThrow(BadRequestException);

      // Empty RESTRICTED module -> visible to NO student
      const curA = await service.getCurriculum(stuA, {});
      expect(curA.modules.map((m: any) => m.id)).toEqual(['mod-everyone']);

      // Direct API access to restricted module/stages/lesson/progress/quiz -> 403 Forbidden
      await expect(service.getModuleById(stuA, 'mod-restricted')).rejects.toThrow(
        ForbiddenException,
      );
      await expect(service.getModuleStages(stuA, 'mod-restricted')).rejects.toThrow(
        ForbiddenException,
      );
      await expect(service.getLessonById(stuA, 'lesson-vip')).rejects.toThrow(
        ForbiddenException,
      );
      await expect(
        service.recordLessonProgress(stuA, 'lesson-vip', {
          videoId: 'vid-vip-1',
          markCompleted: true,
        }),
      ).rejects.toThrow(ForbiddenException);
      await expect(
        service.submitQuizAttempt(stuA, 'quiz-vip', { answers: [0] }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('grants access to main group members AND members of its subgroups when main group is selected', async () => {
      const { service } = createHarness();

      await service.updateModule(adminActor, 'mod-restricted', {
        accessMode: LearningModuleAccessMode.RESTRICTED,
        groupIds: ['grp-a'],
        subgroupIds: [],
        studentIds: [],
      });

      // Group A direct member + Subgroup A1 member -> ALLOWED
      expect((await service.getModuleById(stuA, 'mod-restricted')).id).toBe('mod-restricted');
      expect((await service.getModuleById(stuSubA1, 'mod-restricted')).id).toBe('mod-restricted');

      // Group B member + unassigned student -> DENIED
      await expect(service.getModuleById(stuB, 'mod-restricted')).rejects.toThrow(
        ForbiddenException,
      );
      await expect(service.getModuleById(stuOther, 'mod-restricted')).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('grants access strictly to selected subgroup without exposing to parent group or sibling subgroups', async () => {
      const { service } = createHarness();

      await service.updateModule(adminActor, 'mod-restricted', {
        accessMode: LearningModuleAccessMode.RESTRICTED,
        groupIds: [],
        subgroupIds: ['sub-a1'],
        studentIds: [],
      });

      expect((await service.getModuleById(stuSubA1, 'mod-restricted')).id).toBe('mod-restricted');
      await expect(service.getModuleById(stuA, 'mod-restricted')).rejects.toThrow(
        ForbiddenException,
      );
      await expect(service.getModuleById(stuSubA2, 'mod-restricted')).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('supports OR semantics across group + subgroup + individual student and recalculates on group change', async () => {
      const { service, membershipsByStudent } = createHarness();

      await service.updateModule(adminActor, 'mod-restricted', {
        accessMode: LearningModuleAccessMode.RESTRICTED,
        groupIds: ['grp-b'],
        subgroupIds: ['sub-a1'],
        studentIds: ['stu-other'],
      });

      // Group B -> allowed; Subgroup A1 -> allowed; Individual stu-other -> allowed
      expect((await service.getModuleById(stuB, 'mod-restricted')).id).toBe('mod-restricted');
      expect((await service.getModuleById(stuSubA1, 'mod-restricted')).id).toBe('mod-restricted');
      expect((await service.getModuleById(stuOther, 'mod-restricted')).id).toBe('mod-restricted');

      // Sibling Subgroup A2 -> denied
      await expect(service.getModuleById(stuSubA2, 'mod-restricted')).rejects.toThrow(
        ForbiddenException,
      );

      // Student moves from Subgroup A1 to Subgroup A2 -> immediately loses access
      membershipsByStudent['stu-sub-a1'] = [
        { studentId: 'stu-sub-a1', groupId: 'sub-a2', leftAt: null, group: GROUPS[3] },
      ];
      await expect(service.getModuleById(stuSubA1, 'mod-restricted')).rejects.toThrow(
        ForbiddenException,
      );

      // Individual student changes to Group A (not in allowed list) -> STILL retains individual access
      membershipsByStudent['stu-other'] = [
        { studentId: 'stu-other', groupId: 'grp-a', leftAt: null, group: GROUPS[0] },
      ];
      expect((await service.getModuleById(stuOther, 'mod-restricted')).id).toBe('mod-restricted');
    });

    it('preserves historical progress and quiz results on access revocation and restores them when re-granted', async () => {
      const { service, lessonProgressStore, quizAttemptStore } = createHarness();

      // Grant individual access to stu-other
      await service.updateModule(adminActor, 'mod-restricted', {
        accessMode: LearningModuleAccessMode.RESTRICTED,
        groupIds: [],
        subgroupIds: [],
        studentIds: ['stu-other'],
      });

      // Complete lesson-multi prerequisites first (so mod-restricted isn't sequentially blocked)
      // Actually let's restrict mod-everyone so stu-other only has mod-restricted
      await service.updateModule(adminActor, 'mod-everyone', {
        accessMode: LearningModuleAccessMode.RESTRICTED,
        groupIds: ['grp-a'],
        subgroupIds: [],
        studentIds: [],
      });

      // Student watches video & passes VIP quiz
      await service.recordLessonProgress(stuOther, 'lesson-vip', {
        videoId: 'vid-vip-1',
        watchedSeconds: 500,
        markCompleted: true,
      });
      const quizRes = await service.submitQuizAttempt(stuOther, 'quiz-vip', {
        answers: [0],
      });
      expect(quizRes.passed).toBe(true);

      // Revoke access
      await service.updateModule(adminActor, 'mod-restricted', {
        accessMode: LearningModuleAccessMode.RESTRICTED,
        groupIds: [],
        subgroupIds: [],
        studentIds: [],
      });

      // Module disappears from library & my-progress, direct access returns 403
      const curAfterRevoke = await service.getCurriculum(stuOther, {});
      expect(curAfterRevoke.modules).toHaveLength(0);
      const progAfterRevoke = await service.getMyProgress(stuOther);
      expect(progAfterRevoke.totalLessons).toBe(0);
      await expect(service.getLessonById(stuOther, 'lesson-vip')).rejects.toThrow(
        ForbiddenException,
      );

      // Historical DB records MUST remain untouched
      expect(lessonProgressStore.length).toBe(1);
      expect(quizAttemptStore.length).toBe(1);

      // Re-grant access (switching to Everyone) -> progress & passed quiz restored immediately!
      await service.updateModule(adminActor, 'mod-restricted', {
        accessMode: LearningModuleAccessMode.ALL_STUDENTS,
      });
      const restoredLesson: any = await service.getLessonById(stuOther, 'lesson-vip');
      expect(restoredLesson.progress.status).toBe(LessonProgressStatus.COMPLETED);
      expect(restoredLesson.quiz?.studentStats.hasPassed).toBe(true);
    });

    it('enforces Curator assigned-student boundaries on module access and preserves hidden Admin grants', async () => {
      const { service, modulesStore } = createHarness();

      // Admin grants staff access to Curator for mod-restricted so Curator can manage assigned students within it
      const modRestrictedRef = modulesStore.find((m) => m.id === 'mod-restricted');
      modRestrictedRef.staffAccess = [{ userId: curatorActor.id }];

      // Admin grants individual access to unassigned student 'stu-other' + assigned 'stu-a'
      await service.updateModule(adminActor, 'mod-restricted', {
        accessMode: LearningModuleAccessMode.RESTRICTED,
        groupIds: [],
        subgroupIds: [],
        studentIds: ['stu-a', 'stu-other'],
      });

      // Curator views curriculum: sees stu-a, does NOT see stu-other PII, gets hiddenStudentsCount = 1
      const curView: any = await service.getCurriculum(curatorActor, {});
      const restrictedForCur: any = curView.modules.find((m: any) => m.id === 'mod-restricted');
      expect(restrictedForCur.access.studentIds).toEqual(['stu-a']);
      expect(restrictedForCur.access.hiddenStudentsCount).toBe(1);

      // Curator tries to explicitly add another unassigned student -> 403 Forbidden
      await expect(
        service.createModule(curatorActor, {
          title: 'Curator Unauthorized Module',
          accessMode: LearningModuleAccessMode.RESTRICTED,
          studentIds: ['stu-other'],
        }),
      ).rejects.toThrow(ForbiddenException);

      // Curator updates mod-restricted to replace stu-a with stu-b -> hidden stu-other grant is preserved!
      await service.updateModule(curatorActor, 'mod-restricted', {
        accessMode: LearningModuleAccessMode.RESTRICTED,
        groupIds: [],
        subgroupIds: [],
        studentIds: ['stu-b'],
      });
      const updatedMod = modulesStore.find((m) => m.id === 'mod-restricted');
      expect(updatedMod.studentAccess.map((s: any) => s.studentId).sort()).toEqual([
        'stu-b',
        'stu-other',
      ]);

      // Curator reports are scoped to assigned students only (4 students, NOT stu-other)
      const report = await service.getReports(curatorActor, {
        moduleId: 'mod-restricted',
      });
      expect(report.summary.totalStudents).toBe(4);
      expect(report.summary.studentsWithAccess).toBe(1); // stu-b
      expect(report.summary.studentsWithoutAccess).toBe(3); // stu-a, stu-sub-a1, stu-sub-a2
      const noAccessFilter = await service.getReports(curatorActor, {
        moduleId: 'mod-restricted',
        status: LearningReportStatusFilter.NO_ACCESS,
      });
      expect(noAccessFilter.students).toHaveLength(3);
      expect(noAccessFilter.students.every((s: any) => !s.hasAccess)).toBe(true);
    });
  });

  // =========================================================================
  // 2. MULTIPLE SEQUENTIAL VIDEOS INSIDE ONE LESSON TESTS
  // =========================================================================

  describe('Multiple Sequential Videos Inside One Lesson', () => {
    it('creates single-video and multi-video lessons and rejects unsafe URLs in any video part', async () => {
      const { service } = createHarness();

      const single = await service.createLesson(adminActor, {
        stageId: 'stage-pub',
        title: 'Single Video Lesson',
        videos: [
          {
            title: 'Only Part',
            externalVideoUrl: 'https://www.youtube.com/watch?v=single1234',
          },
        ],
      });
      expect(single.videos).toHaveLength(1);
      expect(single.externalVideoUrl).toBe('https://www.youtube.com/watch?v=single1234');

      const multi = await service.createLesson(adminActor, {
        stageId: 'stage-pub',
        title: 'Multi Video Lesson',
        videos: [
          { title: 'Part A', externalVideoUrl: 'https://www.youtube.com/watch?v=partA12345' },
          { title: 'Part B', externalVideoUrl: 'https://vimeo.com/98765432' },
        ],
      });
      expect(multi.videos).toHaveLength(2);

      // Unsafe URL in second video part must be rejected
      await expect(
        service.createLesson(adminActor, {
          stageId: 'stage-pub',
          title: 'Bad Multi Lesson',
          videos: [
            { externalVideoUrl: 'https://www.youtube.com/watch?v=valid12345' },
            { externalVideoUrl: 'javascript:alert(1)' },
          ],
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('enforces sequential video progression, blocks quiz until all video parts are watched, and unlocks next lesson on quiz pass', async () => {
      const { service } = createHarness();

      // Opening the lesson does NOT mark any video watched; Part 2 & 3 are locked, quiz is locked with 0 questions exposed,
      // and permanent externalVideoUrl is never exposed to students
      const initial: any = await service.getLessonById(stuA, 'lesson-multi');
      expect(initial.videos).toHaveLength(3);
      expect(initial).not.toHaveProperty('externalVideoUrl');
      expect(initial.videos[0].isLocked).toBe(false);
      expect(initial.videos[0]).not.toHaveProperty('externalVideoUrl');
      expect(initial.videos[0].hasVideo).toBe(true);
      expect(initial.videos[1].isLocked).toBe(true);
      expect(initial.videos[1]).not.toHaveProperty('externalVideoUrl');
      expect(initial.videos[2].isLocked).toBe(true);
      expect(initial.videoProgress.completedParts).toBe(0);
      expect(initial.videoProgress.quizUnlocked).toBe(false);
      expect(initial.quiz?.isUnlocked).toBe(false);
      expect(initial.quiz?.questions).toEqual([]);

      // Attempting to skip Part 1 and complete Part 2 directly -> 403 Forbidden
      await expect(
        service.recordLessonProgress(stuA, 'lesson-multi', {
          videoId: 'vid-p2',
          markCompleted: true,
        }),
      ).rejects.toThrow(ForbiddenException);

      // Attempting to bulk-complete multi-video lesson without videoId -> 400 BadRequest
      await expect(
        service.recordLessonProgress(stuA, 'lesson-multi', {
          markCompleted: true,
        }),
      ).rejects.toThrow(BadRequestException);

      // Attempting to submit quiz before watching all videos -> 403 Forbidden
      await expect(
        service.submitQuizAttempt(stuA, 'quiz-multi', { answers: [0] }),
      ).rejects.toThrow(ForbiddenException);

      // Complete Part 1 -> Part 2 unlocks, lesson still IN_PROGRESS, quiz STILL locked
      const afterP1 = await service.recordLessonProgress(stuA, 'lesson-multi', {
        videoId: 'vid-p1',
        watchedSeconds: 600,
        markCompleted: true,
        completionSource: VideoCompletionSource.PLAYER_ENDED,
      });
      expect(afterP1.status).toBe(LessonProgressStatus.IN_PROGRESS);
      expect(afterP1.videoProgress.completedParts).toBe(1);
      expect(afterP1.videoProgress.quizUnlocked).toBe(false);
      await expect(
        service.submitQuizAttempt(stuA, 'quiz-multi', { answers: [0] }),
      ).rejects.toThrow(ForbiddenException);

      // Complete Part 2 -> Part 3 unlocks, quiz STILL locked
      await service.recordLessonProgress(stuA, 'lesson-multi', {
        videoId: 'vid-p2',
        watchedSeconds: 600,
        markCompleted: true,
        completionSource: VideoCompletionSource.STUDENT_CONFIRMED,
      });
      await expect(
        service.submitQuizAttempt(stuA, 'quiz-multi', { answers: [0] }),
      ).rejects.toThrow(ForbiddenException);

      // Complete Part 3 -> allVideosCompleted = true, quiz unlocks!
      const afterP3 = await service.recordLessonProgress(stuA, 'lesson-multi', {
        videoId: 'vid-p3',
        watchedSeconds: 600,
        markCompleted: true,
        completionSource: VideoCompletionSource.STUDENT_CONFIRMED,
      });
      expect(afterP3.videoProgress.allVideosCompleted).toBe(true);
      expect(afterP3.videoProgress.quizUnlocked).toBe(true);

      const unlockedDetail: any = await service.getLessonById(stuA, 'lesson-multi');
      expect(unlockedDetail.quiz?.isUnlocked).toBe(true);
      expect(unlockedDetail.quiz?.questions).toHaveLength(1);

      // Lesson 2 is still locked until quiz is passed
      await expect(service.getLessonById(stuA, 'lesson-next')).rejects.toThrow(
        ForbiddenException,
      );

      // Fail quiz -> Lesson 2 stays locked
      const failQuiz = await service.submitQuizAttempt(stuA, 'quiz-multi', {
        answers: [1],
      });
      expect(failQuiz.passed).toBe(false);
      await expect(service.getLessonById(stuA, 'lesson-next')).rejects.toThrow(
        ForbiddenException,
      );

      // Pass quiz -> Lesson 2 unlocks!
      const passQuiz = await service.submitQuizAttempt(stuA, 'quiz-multi', {
        answers: [0],
      });
      expect(passQuiz.passed).toBe(true);
      expect(passQuiz.unlockedNextLessonId).toBe('lesson-next');
      const lesson2 = await service.getLessonById(stuA, 'lesson-next');
      expect(lesson2.isLocked).toBe(false);
    });

    it('edits, adds, removes, and reorders video parts while preserving stable IDs, quiz records, and student progress', async () => {
      const { service, modulesStore, videoProgressStore, quizAttemptStore } =
        createHarness();

      // Student completes Part 1 & Part 2
      await service.recordLessonProgress(stuA, 'lesson-multi', {
        videoId: 'vid-p1',
        watchedSeconds: 600,
        markCompleted: true,
      });
      await service.recordLessonProgress(stuA, 'lesson-multi', {
        videoId: 'vid-p2',
        watchedSeconds: 600,
        markCompleted: true,
      });

      // Staff edits lesson: reorders Part 2 before Part 1, removes Part 3, adds new Part 4
      const updated = await service.updateLesson(adminActor, 'lesson-multi', {
        title: 'Introduction to React (Updated)',
        videos: [
          {
            id: 'vid-p2',
            title: 'Components First',
            description: 'Updated description',
            externalVideoUrl: 'https://vimeo.com/12345678',
          },
          {
            id: 'vid-p1',
            title: 'Introduction',
            externalVideoUrl: 'https://www.youtube.com/watch?v=videoPart01',
          },
          {
            title: 'Bonus Part',
            externalVideoUrl: 'https://www.youtube.com/watch?v=bonusPart99',
          },
        ],
      });

      expect(updated.videos).toHaveLength(3);
      expect(updated.videos[0].id).toBe('vid-p2');
      expect(updated.videos[1].id).toBe('vid-p1');
      expect(updated.externalVideoUrl).toBe('https://vimeo.com/12345678');

      // Quiz record is preserved untouched
      const lessonInStore = modulesStore[0].stages[0].lessons[0];
      expect(lessonInStore.quiz?.id).toBe('quiz-multi');

      // Student's prior progress on vid-p1 and vid-p2 is 100% preserved!
      expect(videoProgressStore).toHaveLength(2);
      const detailAfterEdit: any = await service.getLessonById(stuA, 'lesson-multi');
      expect(detailAfterEdit.videoProgress.completedParts).toBe(2);
      expect(detailAfterEdit.videoProgress.totalParts).toBe(3);
      // New Bonus Part (index 2) is unlocked because Parts 0 & 1 are already completed
      expect(detailAfterEdit.videos[2].isLocked).toBe(false);

      // Report reflects video parts progress accurately
      const report: any = await service.getReports(adminActor, {
        moduleId: 'mod-everyone',
        lessonId: 'lesson-multi',
      });
      const stuARow: any = report.students.find((s: any) => s.studentId === 'stu-a');
      expect(stuARow.lessonBreakdown[0].totalVideoParts).toBe(3);
      expect(stuARow.lessonBreakdown[0].completedVideoParts).toBe(2);
      expect(stuARow.lessonBreakdown[0].currentVideoPartNumber).toBe(3);
      expect(stuARow.lessonBreakdown[0].currentVideoPartTitle).toBe('Bonus Part');
      expect(stuARow.lessonBreakdown[0].status).toBe(LessonProgressStatus.IN_PROGRESS);
      expect(quizAttemptStore).toHaveLength(0);
    });
  });
});
