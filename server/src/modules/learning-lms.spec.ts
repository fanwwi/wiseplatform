import {
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import {
  LearningModuleAccessMode,
  LessonProgressStatus,
  UserRole,
} from '@prisma/client';
import { LearningService } from './learning/learning.service';

describe('Phase 5 — Video Lessons LMS & Quizzes (Feature 14)', () => {
  const studentActor = {
    id: 'user-stu-1',
    email: 'student1@wise.edu',
    role: UserRole.STUDENT,
    fullName: 'Student One',
    locale: 'EN',
    timezone: 'UTC',
    studentProfileId: 'stu-1',
    curatorProfileId: null,
  } as any;

  const adminActor = {
    id: 'user-admin-1',
    email: 'admin@wise.edu',
    role: UserRole.ADMIN,
    fullName: 'System Admin',
    locale: 'EN',
    timezone: 'UTC',
    studentProfileId: null,
    curatorProfileId: null,
  } as any;

  const curatorActor = {
    id: 'user-cur-1',
    email: 'curator1@wise.edu',
    role: UserRole.CURATOR,
    fullName: 'Curator One',
    locale: 'EN',
    timezone: 'UTC',
    studentProfileId: null,
    curatorProfileId: 'cur-1',
  } as any;

  function buildCurriculumTree(opts?: { lesson1Archived?: boolean }) {
    return [
      {
        id: 'mod-1',
        title: 'Foundations',
        description: null,
        sortOrder: 0,
        isActive: true,
        accessMode: LearningModuleAccessMode.ALL_STUDENTS,
        groupAccess: [],
        studentAccess: [],
        staffAccess: [{ userId: 'user-cur-1' }],
        archivedAt: null,
        createdBy: null,
        stages: [
          {
            id: 'stage-1',
            moduleId: 'mod-1',
            title: 'Stage 1',
            description: null,
            sortOrder: 0,
            archivedAt: null,
            lessons: [
              ...(opts?.lesson1Archived
                ? []
                : [
                    {
                      id: 'lesson-1',
                      stageId: 'stage-1',
                      title: 'Lesson 1',
                      description: 'Intro',
                      externalVideoUrl: 'https://www.youtube.com/watch?v=abc123',
                      durationMinutes: 10,
                      sortOrder: 0,
                      isActive: true,
                      archivedAt: null,
                      videos: [
                        {
                          id: 'vid-1',
                          lessonId: 'lesson-1',
                          title: 'Part 1',
                          description: null,
                          externalVideoUrl: 'https://www.youtube.com/watch?v=abc123',
                          durationMinutes: 10,
                          sortOrder: 0,
                        },
                      ],
                      quiz: {
                        id: 'quiz-1',
                        lessonId: 'lesson-1',
                        title: 'Quiz 1',
                        description: null,
                        passingScorePercent: 70,
                        maxAttempts: 3,
                        retryCooldownMinutes: 0,
                        isRequired: true,
                        questions: [
                          {
                            id: 'q-1',
                            quizId: 'quiz-1',
                            prompt: '2+2?',
                            options: ['3', '4'],
                            correctOptionIndex: 1,
                            explanation: 'It is 4.',
                            sortOrder: 0,
                          },
                          {
                            id: 'q-2',
                            quizId: 'quiz-1',
                            prompt: 'Capital of France?',
                            options: ['Paris', 'Rome'],
                            correctOptionIndex: 0,
                            explanation: 'Paris.',
                            sortOrder: 1,
                          },
                        ],
                      },
                    },
                  ]),
              {
                id: 'lesson-2',
                stageId: 'stage-1',
                title: 'Lesson 2',
                description: 'Next step',
                externalVideoUrl: 'https://vimeo.com/123456',
                durationMinutes: 12,
                sortOrder: 1,
                isActive: true,
                archivedAt: null,
                videos: [
                  {
                    id: 'vid-2',
                    lessonId: 'lesson-2',
                    title: 'Lesson 2 Part 1',
                    description: null,
                    externalVideoUrl: 'https://vimeo.com/123456',
                    durationMinutes: 12,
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
  }

  function createService(overrides?: {
    tree?: any[];
    progresses?: any[];
    videoProgresses?: any[];
    attempts?: any[];
    lessonLookup?: any;
    quizLookup?: any;
    studentsForReport?: any[];
  }) {
    const progressStore = [...(overrides?.progresses ?? [])];
    const videoProgressStore = [...(overrides?.videoProgresses ?? [])];
    const attemptStore = [...(overrides?.attempts ?? [])];
    const tree = overrides?.tree ?? buildCurriculumTree();

    const prisma: any = {
      studentGroupMembership: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      learningModule: {
        findMany: jest.fn().mockResolvedValue(tree),
        count: jest.fn().mockResolvedValue(1),
        create: jest.fn().mockImplementation(({ data }) => ({ id: 'mod-new', ...data })),
      },
      learningStage: {
        findUnique: jest.fn().mockResolvedValue({ id: 'stage-1' }),
      },
      videoLesson: {
        findUnique: jest.fn().mockImplementation(({ where }) => {
          if (overrides?.lessonLookup) return overrides.lessonLookup;
          for (const m of tree) {
            for (const s of m.stages) {
              const found = s.lessons.find((l: any) => l.id === where.id);
              if (found) {
                return {
                  ...found,
                  stage: {
                    id: s.id,
                    title: s.title,
                    archivedAt: null,
                    module: {
                      id: m.id,
                      title: m.title,
                      accessMode: m.accessMode,
                      groupAccess: m.groupAccess ?? [],
                      studentAccess: m.studentAccess ?? [],
                      archivedAt: null,
                      isActive: true,
                    },
                  },
                };
              }
            }
          }
          return null;
        }),
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn().mockImplementation(({ data }) => ({ id: 'les-new', ...data })),
      },
      lessonVideo: {
        create: jest.fn().mockImplementation(({ data }) => ({ id: 'vid-new', ...data })),
        findMany: jest.fn().mockResolvedValue([]),
      },
      lessonQuiz: {
        findUnique: jest.fn().mockImplementation(({ where }) => {
          if (overrides?.quizLookup) return overrides.quizLookup;
          const mod = tree[0];
          const lesson = mod?.stages[0]?.lessons[0];
          const q = lesson?.quiz;
          if (q && q.id === where.id) {
            return {
              ...q,
              lesson: {
                id: lesson.id,
                externalVideoUrl: lesson.externalVideoUrl,
                videos: lesson.videos,
                archivedAt: null,
                isActive: true,
                stage: {
                  archivedAt: null,
                  module: {
                    id: mod.id,
                    accessMode: mod.accessMode,
                    groupAccess: mod.groupAccess ?? [],
                    studentAccess: mod.studentAccess ?? [],
                    archivedAt: null,
                    isActive: true,
                  },
                },
              },
            };
          }
          return null;
        }),
      },
      lessonVideoProgress: {
        findMany: jest.fn().mockImplementation(({ where } = {}) =>
          videoProgressStore.filter(
            (vp) =>
              (!where?.studentId || vp.studentId === where.studentId) &&
              (!where?.lessonId || vp.lessonId === where.lessonId),
          ),
        ),
        upsert: jest.fn().mockImplementation(({ create, update, where }) => {
          const idx = videoProgressStore.findIndex(
            (vp) =>
              vp.videoId === where.videoId_studentId.videoId &&
              vp.studentId === where.videoId_studentId.studentId,
          );
          if (idx >= 0) {
            videoProgressStore[idx] = { ...videoProgressStore[idx], ...update };
            return videoProgressStore[idx];
          }
          const created = { id: `vp-${videoProgressStore.length + 1}`, ...create };
          videoProgressStore.push(created);
          return created;
        }),
      },
      videoLessonProgress: {
        findMany: jest.fn().mockImplementation(() => progressStore),
        findUnique: jest
          .fn()
          .mockImplementation(({ where }) =>
            progressStore.find(
              (p) => p.lessonId === where.lessonId_studentId.lessonId,
            ) ?? null,
          ),
        upsert: jest.fn().mockImplementation(({ create, update, where }) => {
          const idx = progressStore.findIndex(
            (p) => p.lessonId === where.lessonId_studentId.lessonId,
          );
          if (idx >= 0) {
            progressStore[idx] = { ...progressStore[idx], ...update };
            return progressStore[idx];
          }
          const created = { id: 'prog-new', ...create };
          progressStore.push(created);
          return created;
        }),
      },
      quizAttempt: {
        findMany: jest.fn().mockImplementation(() => attemptStore),
        create: jest.fn().mockImplementation(({ data }) => {
          const created = { id: `att-${attemptStore.length + 1}`, ...data };
          attemptStore.unshift(created);
          return created;
        }),
      },
      curatorProfile: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'cur-1',
          status: 'ACTIVE',
          archivedAt: null,
        }),
      },
      studentProfile: {
        findMany: jest.fn().mockResolvedValue(overrides?.studentsForReport ?? []),
      },
      activityLog: {
        create: jest.fn().mockResolvedValue({ id: 'log-1' }),
      },
      $transaction: jest.fn().mockImplementation(async (fn) => fn(prisma)),
    };

    const ownership: any = {
      assertCanWriteStudent: jest.fn().mockResolvedValue(undefined),
      assertCanReadStudent: jest.fn().mockResolvedValue(undefined),
      getAssignedStudentIds: jest.fn().mockResolvedValue(['stu-1', 'stu-2']),
    };

    return {
      service: new LearningService(prisma, ownership),
      prisma,
      progressStore,
      attemptStore,
    };
  }

  it('allows unlocked Lesson 1 while stripping correctOptionIndex and blocks direct API access to locked Lesson 2', async () => {
    const { service } = createService({
      videoProgresses: [
        {
          videoId: 'vid-1',
          lessonId: 'lesson-1',
          studentId: 'stu-1',
          status: LessonProgressStatus.COMPLETED,
          watchedSeconds: 600,
          completedAt: new Date(),
        },
      ],
    });

    const treeRes = await service.getCurriculum(studentActor, {});
    const lessons = treeRes.modules[0].stages[0].lessons;
    expect(lessons[0].isLocked).toBe(false);
    expect(lessons[0]).not.toHaveProperty('externalVideoUrl');
    expect(lessons[0].hasVideo).toBe(true);
    expect(lessons[0].videos[0]).not.toHaveProperty('externalVideoUrl');
    expect(lessons[0].quiz?.questions[0]).not.toHaveProperty(
      'correctOptionIndex',
    );
    expect(lessons[1].isLocked).toBe(true);
    expect(lessons[1]).not.toHaveProperty('externalVideoUrl');

    // Direct API access to locked lesson 2 must fail with 403 Forbidden
    await expect(
      service.getLessonById(studentActor, 'lesson-2'),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      service.recordLessonProgress(studentActor, 'lesson-2', {
        watchedSeconds: 30,
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('failed quiz does not unlock next lesson; passing quiz unlocks next lesson immediately', async () => {
    const { service } = createService();

    // Quiz is blocked until lesson video is watched
    await expect(
      service.submitQuizAttempt(studentActor, 'quiz-1', { answers: [1, 0] }),
    ).rejects.toThrow(ForbiddenException);

    // Complete video part 1
    await service.recordLessonProgress(studentActor, 'lesson-1', {
      videoId: 'vid-1',
      watchedSeconds: 600,
      markCompleted: true,
    });

    // Fail attempt (0/2 = 0% < 70%)
    const failResult = await service.submitQuizAttempt(studentActor, 'quiz-1', {
      answers: [0, 1],
    });
    expect(failResult.passed).toBe(false);
    expect(failResult.scorePercent).toBe(0);
    expect(failResult.unlockedNextLessonId).toBeNull();

    // Lesson 2 is STILL locked
    await expect(
      service.getLessonById(studentActor, 'lesson-2'),
    ).rejects.toThrow(ForbiddenException);

    // Passing attempt (2/2 = 100%)
    const passResult = await service.submitQuizAttempt(studentActor, 'quiz-1', {
      answers: [1, 0],
    });
    expect(passResult.passed).toBe(true);
    expect(passResult.scorePercent).toBe(100);
    expect(passResult.unlockedNextLessonId).toBe('lesson-2');

    // Lesson 2 is now unlocked via direct API call, without leaking raw permanent video URL!
    const lesson2 = await service.getLessonById(studentActor, 'lesson-2');
    expect(lesson2.isLocked).toBe(false);
    expect(lesson2).not.toHaveProperty('externalVideoUrl');
    const playback2 = await service.requestVideoPlayback(studentActor, 'lesson-2', {});
    expect(playback2.provider).toBe('vimeo');
    expect(playback2.embedUrl).toContain('https://player.vimeo.com/video/123456');
    expect(playback2.playbackToken).toBeTruthy();
  });

  it('enforces maxAttempts limit on retries and rejects unsafe video URLs', async () => {
    const { service } = createService({
      videoProgresses: [
        {
          videoId: 'vid-1',
          lessonId: 'lesson-1',
          studentId: 'stu-1',
          status: LessonProgressStatus.COMPLETED,
          watchedSeconds: 600,
          completedAt: new Date(),
        },
      ],
      attempts: [
        { id: 'a1', quizId: 'quiz-1', scorePercent: 0, submittedAt: new Date() },
        { id: 'a2', quizId: 'quiz-1', scorePercent: 50, submittedAt: new Date() },
        { id: 'a3', quizId: 'quiz-1', scorePercent: 50, submittedAt: new Date() },
      ],
    });

    await expect(
      service.submitQuizAttempt(studentActor, 'quiz-1', { answers: [1, 0] }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.createLesson(adminActor, {
        stageId: 'stage-1',
        title: 'Bad Video',
        externalVideoUrl: 'javascript:alert(1)',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('skips archived prerequisite lessons and generates accurate curator-scoped reports', async () => {
    const archivedTree = buildCurriculumTree({ lesson1Archived: true });
    const { service: unlockedService } = createService({ tree: archivedTree });

    const lesson2 = await unlockedService.getLessonById(
      studentActor,
      'lesson-2',
    );
    expect(lesson2.isLocked).toBe(false);

    const oldDate = new Date(Date.now() - 10 * 86_400_000);
    const { service: reportService, prisma } = createService({
      progresses: [
        {
          lessonId: 'lesson-1',
          studentId: 'stu-1',
          status: LessonProgressStatus.COMPLETED,
          watchedSeconds: 600,
          completedAt: oldDate,
          passedQuizAt: oldDate,
          updatedAt: oldDate,
        },
      ],
      attempts: [
        {
          quizId: 'quiz-1',
          studentId: 'stu-1',
          scorePercent: 100,
          passed: true,
          submittedAt: oldDate,
        },
      ],
      studentsForReport: [
        {
          id: 'stu-1',
          user: { id: 'u1', fullName: 'Alice Student', email: 'alice@wise.edu' },
          curatorAssignments: [
            { curator: { user: { fullName: 'Curator One' } } },
          ],
        },
        {
          id: 'stu-2',
          user: { id: 'u2', fullName: 'Bob Student', email: 'bob@wise.edu' },
          curatorAssignments: [
            { curator: { user: { fullName: 'Curator One' } } },
          ],
        },
      ],
    });

    const report = await reportService.getReports(curatorActor, {});
    expect(prisma.studentProfile.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          curatorAssignments: {
            some: { curatorId: 'cur-1', isActive: true },
          },
        }),
      }),
    );
    expect(report.summary.totalStudents).toBe(2);
    expect(report.summary.notStartedStudents).toBe(1);
    expect(report.students[0].completedLessons).toBe(1);
    expect(report.students[0].averageQuizScorePercent).toBe(100);
    expect(report.students[1].hasNotStarted).toBe(true);
    expect(report.students[1].isFallingBehind).toBe(true);
  });
});
