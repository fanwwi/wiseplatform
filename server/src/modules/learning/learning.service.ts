import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CuratorAssignmentRole,
  CuratorStatus,
  LessonProgressStatus,
  Prisma,
  StudentStatus,
  UserRole,
} from '@prisma/client';
import { SAFE_USER_SELECT } from '../../common/constants/prisma-selects';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { OwnershipService } from '../../common/services/ownership.service';
import { isSafeHttpUrl } from '../../common/validators/safe-url.validator';
import { PrismaService } from '../../prisma/prisma.service';
import {
  CreateLearningModuleDto,
  CreateLearningStageDto,
  CreateVideoLessonDto,
  LearningReportStatusFilter,
  LearningReportsQueryDto,
  ListModulesQueryDto,
  ReorderLearningItemsDto,
  SubmitQuizAttemptDto,
  UpdateLearningModuleDto,
  UpdateLearningStageDto,
  UpdateVideoLessonDto,
  UpsertLessonQuizDto,
  WatchLessonProgressDto,
} from './dto/learning.dto';

@Injectable()
export class LearningService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ownership: OwnershipService,
  ) {}

  private async assertCanManageCurriculum(actor: AuthenticatedUser) {
    if (actor.role === UserRole.ADMIN) return;
    if (actor.role === UserRole.CURATOR) {
      if (!actor.curatorProfileId) {
        throw new ForbiddenException('Curator profile is not linked.');
      }
      const curator = await this.prisma.curatorProfile.findUnique({
        where: { id: actor.curatorProfileId },
        select: { id: true, status: true, archivedAt: true },
      });
      if (
        !curator ||
        curator.archivedAt ||
        curator.status !== CuratorStatus.ACTIVE
      ) {
        throw new ForbiddenException(
          'Pending or archived curators cannot manage curriculum.',
        );
      }
      return;
    }
    throw new ForbiddenException(
      'Only administrators and active curators can manage video lessons and quizzes.',
    );
  }

  private assertValidExternalVideoUrl(url: string) {
    const trimmed = url.trim();
    if (!isSafeHttpUrl(trimmed)) {
      throw new BadRequestException(
        'externalVideoUrl must be a valid http:// or https:// link.',
      );
    }
    return trimmed;
  }

  private async loadFullTree(includeArchived: boolean) {
    const modules = await this.prisma.learningModule.findMany({
      where: includeArchived ? {} : { archivedAt: null, isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      include: {
        createdBy: { select: SAFE_USER_SELECT },
        stages: {
          where: includeArchived ? {} : { archivedAt: null },
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
          include: {
            lessons: {
              where: includeArchived ? {} : { archivedAt: null, isActive: true },
              orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
              include: {
                quiz: {
                  include: {
                    questions: {
                      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
                    },
                  },
                },
              },
            },
          },
        },
      },
    });
    return modules;
  }

  /**
   * Computes flattened active lesson sequence & sequential unlock states for a student.
   * Archived or inactive modules/stages/lessons are skipped so archiving a lesson never
   * deadlocks students on subsequent lessons.
   */
  private async getStudentLessonStateMap(studentId: string) {
    const activeTree = await this.loadFullTree(false);
    const activeLessons: Array<{
      id: string;
      stageId: string;
      moduleId: string;
      title: string;
      quiz: {
        id: string;
        isRequired: boolean;
        questionsCount: number;
      } | null;
    }> = [];

    for (const mod of activeTree) {
      for (const stage of mod.stages) {
        for (const lesson of stage.lessons) {
          activeLessons.push({
            id: lesson.id,
            stageId: stage.id,
            moduleId: mod.id,
            title: lesson.title,
            quiz: lesson.quiz
              ? {
                  id: lesson.quiz.id,
                  isRequired: lesson.quiz.isRequired,
                  questionsCount: lesson.quiz.questions.length,
                }
              : null,
          });
        }
      }
    }

    const [progresses, attempts] = await Promise.all([
      this.prisma.videoLessonProgress.findMany({
        where: { studentId },
      }),
      this.prisma.quizAttempt.findMany({
        where: { studentId },
        orderBy: [{ submittedAt: 'desc' }],
      }),
    ]);

    const progressMap = new Map(progresses.map((p) => [p.lessonId, p]));
    const attemptsByQuiz = new Map<string, typeof attempts>();
    for (const a of attempts) {
      const list = attemptsByQuiz.get(a.quizId) ?? [];
      list.push(a);
      attemptsByQuiz.set(a.quizId, list);
    }

    const lockMap = new Map<
      string,
      { isLocked: boolean; lockReason: string | null; sequenceIndex: number }
    >();

    let blockedByPrevLesson: { id: string; title: string } | null = null;
    for (let i = 0; i < activeLessons.length; i++) {
      const lesson = activeLessons[i];
      const prog = progressMap.get(lesson.id);
      const alreadyStartedOrCompleted =
        Boolean(prog?.completedAt) || Boolean(prog?.passedQuizAt);

      if (blockedByPrevLesson && !alreadyStartedOrCompleted) {
        lockMap.set(lesson.id, {
          isLocked: true,
          lockReason: `Complete the required quiz in "${blockedByPrevLesson.title}" to unlock this lesson.`,
          sequenceIndex: i,
        });
      } else {
        lockMap.set(lesson.id, {
          isLocked: false,
          lockReason: null,
          sequenceIndex: i,
        });
      }

      const requiresQuizPass =
        Boolean(lesson.quiz) &&
        Boolean(lesson.quiz?.isRequired) &&
        (lesson.quiz?.questionsCount ?? 0) > 0;

      if (requiresQuizPass && !prog?.passedQuizAt && !blockedByPrevLesson) {
        blockedByPrevLesson = { id: lesson.id, title: lesson.title };
      }
    }

    return {
      activeLessons,
      progressMap,
      attemptsByQuiz,
      lockMap,
    };
  }

  private sanitizeQuizForStudent(
    quiz: any,
    attemptsForQuiz: any[],
    isLocked: boolean,
  ) {
    if (!quiz) return null;
    const latestAttempt = attemptsForQuiz[0] ?? null;
    const bestScorePercent = attemptsForQuiz.reduce<number | null>(
      (max, a) => (max === null || a.scorePercent > max ? a.scorePercent : max),
      null,
    );
    const hasPassed = attemptsForQuiz.some((a) => a.passed);

    let cooldownEndsAt: string | null = null;
    if (quiz.retryCooldownMinutes > 0 && latestAttempt && !hasPassed) {
      const nextAllowedMs =
        new Date(latestAttempt.submittedAt).getTime() +
        quiz.retryCooldownMinutes * 60_000;
      if (nextAllowedMs > Date.now()) {
        cooldownEndsAt = new Date(nextAllowedMs).toISOString();
      }
    }

    const attemptsRemaining =
      quiz.maxAttempts != null
        ? Math.max(0, quiz.maxAttempts - attemptsForQuiz.length)
        : null;

    return {
      id: quiz.id,
      lessonId: quiz.lessonId,
      title: quiz.title,
      description: quiz.description,
      passingScorePercent: quiz.passingScorePercent,
      maxAttempts: quiz.maxAttempts,
      retryCooldownMinutes: quiz.retryCooldownMinutes,
      isRequired: quiz.isRequired,
      questionCount: quiz.questions.length,
      questions: isLocked
        ? []
        : quiz.questions.map((q: any) => ({
            id: q.id,
            prompt: q.prompt,
            options: Array.isArray(q.options) ? q.options : [],
            sortOrder: q.sortOrder,
          })),
      studentStats: {
        attemptsCount: attemptsForQuiz.length,
        attemptsRemaining,
        cooldownEndsAt,
        hasPassed,
        bestScorePercent,
        latestAttempt: latestAttempt
          ? {
              id: latestAttempt.id,
              scorePercent: latestAttempt.scorePercent,
              correctCount: latestAttempt.correctCount,
              totalQuestions: latestAttempt.totalQuestions,
              passed: latestAttempt.passed,
              attemptNumber: latestAttempt.attemptNumber,
              submittedAt: latestAttempt.submittedAt,
            }
          : null,
      },
    };
  }

  async getCurriculum(actor: AuthenticatedUser, query: ListModulesQueryDto) {
    const includeArchived =
      actor.role !== UserRole.STUDENT && Boolean(query.includeArchived);
    const modules = await this.loadFullTree(includeArchived);

    if (actor.role !== UserRole.STUDENT) {
      return {
        modules: modules.map((mod) => ({
          ...mod,
          stages: mod.stages.map((st) => ({
            ...st,
            lessons: st.lessons.map((l) => ({
              ...l,
              isLocked: false,
              lockReason: null,
            })),
          })),
        })),
      };
    }

    if (!actor.studentProfileId) {
      throw new ForbiddenException('Student profile is not linked.');
    }

    const { progressMap, attemptsByQuiz, lockMap } =
      await this.getStudentLessonStateMap(actor.studentProfileId);

    const mappedModules = modules.map((mod) => ({
      id: mod.id,
      title: mod.title,
      description: mod.description,
      sortOrder: mod.sortOrder,
      isActive: mod.isActive,
      stages: mod.stages.map((st) => ({
        id: st.id,
        moduleId: st.moduleId,
        title: st.title,
        description: st.description,
        sortOrder: st.sortOrder,
        lessons: st.lessons.map((lesson) => {
          const lockState = lockMap.get(lesson.id) ?? {
            isLocked: true,
            lockReason: 'Lesson is currently unavailable.',
            sequenceIndex: -1,
          };
          const prog = progressMap.get(lesson.id);
          const quizAttempts = lesson.quiz
            ? attemptsByQuiz.get(lesson.quiz.id) ?? []
            : [];
          return {
            id: lesson.id,
            stageId: lesson.stageId,
            title: lesson.title,
            description: lesson.description,
            externalVideoUrl: lockState.isLocked ? null : lesson.externalVideoUrl,
            durationMinutes: lesson.durationMinutes,
            sortOrder: lesson.sortOrder,
            isLocked: lockState.isLocked,
            lockReason: lockState.lockReason,
            sequenceIndex: lockState.sequenceIndex,
            progress: prog
              ? {
                  status: prog.status,
                  watchedSeconds: prog.watchedSeconds,
                  startedAt: prog.startedAt,
                  completedAt: prog.completedAt,
                  passedQuizAt: prog.passedQuizAt,
                  lastQuizScorePercent: prog.lastQuizScorePercent,
                }
              : {
                  status: LessonProgressStatus.NOT_STARTED,
                  watchedSeconds: 0,
                  startedAt: null,
                  completedAt: null,
                  passedQuizAt: null,
                  lastQuizScorePercent: null,
                },
            quiz: this.sanitizeQuizForStudent(
              lesson.quiz,
              quizAttempts,
              lockState.isLocked,
            ),
          };
        }),
      })),
    }));

    return { modules: mappedModules };
  }

  async getLessonById(actor: AuthenticatedUser, lessonId: string) {
    const lesson = await this.prisma.videoLesson.findUnique({
      where: { id: lessonId },
      include: {
        stage: {
          include: {
            module: true,
          },
        },
        quiz: {
          include: {
            questions: {
              orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
            },
          },
        },
      },
    });

    if (!lesson) {
      throw new NotFoundException('Video lesson not found.');
    }

    if (actor.role !== UserRole.STUDENT) {
      return {
        ...lesson,
        isLocked: false,
        lockReason: null,
      };
    }

    if (!actor.studentProfileId) {
      throw new ForbiddenException('Student profile is not linked.');
    }

    if (
      lesson.archivedAt ||
      !lesson.isActive ||
      lesson.stage.archivedAt ||
      lesson.stage.module.archivedAt ||
      !lesson.stage.module.isActive
    ) {
      throw new NotFoundException('Video lesson is not available.');
    }

    const { progressMap, attemptsByQuiz, lockMap } =
      await this.getStudentLessonStateMap(actor.studentProfileId);
    const lockState = lockMap.get(lesson.id);

    if (!lockState || lockState.isLocked) {
      throw new ForbiddenException(
        lockState?.lockReason ||
          'This lesson is locked until you pass the previous lesson quiz.',
      );
    }

    const prog = progressMap.get(lesson.id);
    const quizAttempts = lesson.quiz
      ? attemptsByQuiz.get(lesson.quiz.id) ?? []
      : [];

    return {
      id: lesson.id,
      stageId: lesson.stageId,
      title: lesson.title,
      description: lesson.description,
      externalVideoUrl: lesson.externalVideoUrl,
      durationMinutes: lesson.durationMinutes,
      sortOrder: lesson.sortOrder,
      stage: {
        id: lesson.stage.id,
        title: lesson.stage.title,
        module: {
          id: lesson.stage.module.id,
          title: lesson.stage.module.title,
        },
      },
      isLocked: false,
      lockReason: null,
      progress: prog ?? {
        status: LessonProgressStatus.NOT_STARTED,
        watchedSeconds: 0,
        startedAt: null,
        completedAt: null,
        passedQuizAt: null,
        lastQuizScorePercent: null,
      },
      quiz: this.sanitizeQuizForStudent(lesson.quiz, quizAttempts, false),
    };
  }

  // -------------------------------------------------------------------------
  // ADMIN / CURATOR AUTHORING
  // -------------------------------------------------------------------------

  async createModule(actor: AuthenticatedUser, dto: CreateLearningModuleDto) {
    await this.assertCanManageCurriculum(actor);

    const mod = await this.prisma.$transaction(async (tx) => {
      const sortOrder =
        dto.sortOrder ??
        ((await tx.learningModule.count()) + 1);
      const created = await tx.learningModule.create({
        data: {
          title: dto.title.trim(),
          description: dto.description?.trim() || null,
          sortOrder,
          isActive: dto.isActive ?? true,
          createdById: actor.id,
        },
      });
      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          category: 'learning',
          actionType: 'LEARNING_MODULE_CREATED',
          actionDescription: `${actor.fullName} created learning module "${created.title}"`,
          entityType: 'learning_module',
          entityId: created.id,
        },
      });
      return created;
    });
    return mod;
  }

  async updateModule(
    actor: AuthenticatedUser,
    moduleId: string,
    dto: UpdateLearningModuleDto,
  ) {
    await this.assertCanManageCurriculum(actor);
    const existing = await this.prisma.learningModule.findUnique({
      where: { id: moduleId },
    });
    if (!existing) throw new NotFoundException('Learning module not found.');

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.learningModule.update({
        where: { id: moduleId },
        data: {
          title: dto.title !== undefined ? dto.title.trim() : undefined,
          description:
            dto.description !== undefined
              ? dto.description?.trim() || null
              : undefined,
          sortOrder: dto.sortOrder,
          isActive: dto.isActive,
          archivedAt:
            dto.archived === true
              ? new Date()
              : dto.archived === false
                ? null
                : undefined,
        },
      });
      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          category: 'learning',
          actionType: 'LEARNING_MODULE_UPDATED',
          actionDescription: `${actor.fullName} updated learning module "${updated.title}"`,
          entityType: 'learning_module',
          entityId: updated.id,
        },
      });
      return updated;
    });
  }

  async reorderModules(actor: AuthenticatedUser, dto: ReorderLearningItemsDto) {
    await this.assertCanManageCurriculum(actor);
    await this.prisma.$transaction(async (tx) => {
      for (let i = 0; i < dto.orderedIds.length; i++) {
        await tx.learningModule.updateMany({
          where: { id: dto.orderedIds[i] },
          data: { sortOrder: i },
        });
      }
      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          category: 'learning',
          actionType: 'LEARNING_MODULES_REORDERED',
          actionDescription: `${actor.fullName} reordered ${dto.orderedIds.length} learning modules`,
          entityType: 'learning_module',
        },
      });
    });
    return { reordered: dto.orderedIds.length };
  }

  async createStage(actor: AuthenticatedUser, dto: CreateLearningStageDto) {
    await this.assertCanManageCurriculum(actor);
    const mod = await this.prisma.learningModule.findUnique({
      where: { id: dto.moduleId },
    });
    if (!mod) throw new NotFoundException('Parent learning module not found.');

    return this.prisma.$transaction(async (tx) => {
      const sortOrder =
        dto.sortOrder ??
        (await tx.learningStage.count({ where: { moduleId: dto.moduleId } }));
      const created = await tx.learningStage.create({
        data: {
          moduleId: dto.moduleId,
          title: dto.title.trim(),
          description: dto.description?.trim() || null,
          sortOrder,
        },
      });
      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          category: 'learning',
          actionType: 'LEARNING_STAGE_CREATED',
          actionDescription: `${actor.fullName} created stage "${created.title}"`,
          entityType: 'learning_stage',
          entityId: created.id,
        },
      });
      return created;
    });
  }

  async updateStage(
    actor: AuthenticatedUser,
    stageId: string,
    dto: UpdateLearningStageDto,
  ) {
    await this.assertCanManageCurriculum(actor);
    const existing = await this.prisma.learningStage.findUnique({
      where: { id: stageId },
    });
    if (!existing) throw new NotFoundException('Learning stage not found.');

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.learningStage.update({
        where: { id: stageId },
        data: {
          title: dto.title !== undefined ? dto.title.trim() : undefined,
          description:
            dto.description !== undefined
              ? dto.description?.trim() || null
              : undefined,
          sortOrder: dto.sortOrder,
          archivedAt:
            dto.archived === true
              ? new Date()
              : dto.archived === false
                ? null
                : undefined,
        },
      });
      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          category: 'learning',
          actionType: 'LEARNING_STAGE_UPDATED',
          actionDescription: `${actor.fullName} updated stage "${updated.title}"`,
          entityType: 'learning_stage',
          entityId: updated.id,
        },
      });
      return updated;
    });
  }

  async reorderStages(
    actor: AuthenticatedUser,
    moduleId: string,
    dto: ReorderLearningItemsDto,
  ) {
    await this.assertCanManageCurriculum(actor);
    await this.prisma.$transaction(async (tx) => {
      for (let i = 0; i < dto.orderedIds.length; i++) {
        await tx.learningStage.updateMany({
          where: { id: dto.orderedIds[i], moduleId },
          data: { sortOrder: i },
        });
      }
      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          category: 'learning',
          actionType: 'LEARNING_STAGES_REORDERED',
          actionDescription: `${actor.fullName} reordered stages in module ${moduleId}`,
          entityType: 'learning_module',
          entityId: moduleId,
        },
      });
    });
    return { reordered: dto.orderedIds.length };
  }

  async createLesson(actor: AuthenticatedUser, dto: CreateVideoLessonDto) {
    await this.assertCanManageCurriculum(actor);
    const stage = await this.prisma.learningStage.findUnique({
      where: { id: dto.stageId },
    });
    if (!stage) throw new NotFoundException('Learning stage not found.');

    const safeUrl = this.assertValidExternalVideoUrl(dto.externalVideoUrl);

    return this.prisma.$transaction(async (tx) => {
      const sortOrder =
        dto.sortOrder ??
        (await tx.videoLesson.count({ where: { stageId: dto.stageId } }));
      const created = await tx.videoLesson.create({
        data: {
          stageId: dto.stageId,
          createdById: actor.id,
          title: dto.title.trim(),
          description: dto.description?.trim() || null,
          externalVideoUrl: safeUrl,
          durationMinutes: dto.durationMinutes ?? null,
          sortOrder,
          isActive: dto.isActive ?? true,
        },
      });
      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          category: 'learning',
          actionType: 'VIDEO_LESSON_CREATED',
          actionDescription: `${actor.fullName} added video lesson "${created.title}"`,
          entityType: 'video_lesson',
          entityId: created.id,
        },
      });
      return created;
    });
  }

  async updateLesson(
    actor: AuthenticatedUser,
    lessonId: string,
    dto: UpdateVideoLessonDto,
  ) {
    await this.assertCanManageCurriculum(actor);
    const existing = await this.prisma.videoLesson.findUnique({
      where: { id: lessonId },
    });
    if (!existing) throw new NotFoundException('Video lesson not found.');

    const safeUrl =
      dto.externalVideoUrl !== undefined
        ? this.assertValidExternalVideoUrl(dto.externalVideoUrl)
        : undefined;

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.videoLesson.update({
        where: { id: lessonId },
        data: {
          title: dto.title !== undefined ? dto.title.trim() : undefined,
          description:
            dto.description !== undefined
              ? dto.description?.trim() || null
              : undefined,
          externalVideoUrl: safeUrl,
          durationMinutes: dto.durationMinutes,
          sortOrder: dto.sortOrder,
          isActive: dto.isActive,
          archivedAt:
            dto.archived === true
              ? new Date()
              : dto.archived === false
                ? null
                : undefined,
        },
      });
      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          category: 'learning',
          actionType: dto.archived ? 'VIDEO_LESSON_ARCHIVED' : 'VIDEO_LESSON_UPDATED',
          actionDescription: `${actor.fullName} updated video lesson "${updated.title}"`,
          entityType: 'video_lesson',
          entityId: updated.id,
        },
      });
      return updated;
    });
  }

  async reorderLessons(
    actor: AuthenticatedUser,
    stageId: string,
    dto: ReorderLearningItemsDto,
  ) {
    await this.assertCanManageCurriculum(actor);
    await this.prisma.$transaction(async (tx) => {
      for (let i = 0; i < dto.orderedIds.length; i++) {
        await tx.videoLesson.updateMany({
          where: { id: dto.orderedIds[i], stageId },
          data: { sortOrder: i },
        });
      }
      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          category: 'learning',
          actionType: 'VIDEO_LESSONS_REORDERED',
          actionDescription: `${actor.fullName} reordered lessons in stage ${stageId}`,
          entityType: 'learning_stage',
          entityId: stageId,
        },
      });
    });
    return { reordered: dto.orderedIds.length };
  }

  async upsertLessonQuiz(
    actor: AuthenticatedUser,
    lessonId: string,
    dto: UpsertLessonQuizDto,
  ) {
    await this.assertCanManageCurriculum(actor);
    const lesson = await this.prisma.videoLesson.findUnique({
      where: { id: lessonId },
      include: { quiz: true },
    });
    if (!lesson) throw new NotFoundException('Video lesson not found.');

    for (let i = 0; i < dto.questions.length; i++) {
      const q = dto.questions[i];
      const cleanOpts = q.options.map((o) => o.trim()).filter(Boolean);
      if (cleanOpts.length < 2) {
        throw new BadRequestException(
          `Question #${i + 1} must have at least 2 non-empty options.`,
        );
      }
      if (q.correctOptionIndex < 0 || q.correctOptionIndex >= cleanOpts.length) {
        throw new BadRequestException(
          `Question #${i + 1} has an out-of-range correctOptionIndex.`,
        );
      }
    }

    return this.prisma.$transaction(async (tx) => {
      const quiz = await tx.lessonQuiz.upsert({
        where: { lessonId },
        create: {
          lessonId,
          title: dto.title.trim(),
          description: dto.description?.trim() || null,
          passingScorePercent: dto.passingScorePercent ?? 70,
          maxAttempts: dto.maxAttempts ?? null,
          retryCooldownMinutes: dto.retryCooldownMinutes ?? 0,
          isRequired: dto.isRequired ?? true,
        },
        update: {
          title: dto.title.trim(),
          description:
            dto.description !== undefined
              ? dto.description?.trim() || null
              : undefined,
          passingScorePercent: dto.passingScorePercent ?? 70,
          maxAttempts: dto.maxAttempts ?? null,
          retryCooldownMinutes: dto.retryCooldownMinutes ?? 0,
          isRequired: dto.isRequired ?? true,
        },
      });

      // Replace questions cleanly while keeping existing QuizAttempt history & VideoLessonProgress.passedQuizAt intact
      await tx.quizQuestion.deleteMany({ where: { quizId: quiz.id } });
      await tx.quizQuestion.createMany({
        data: dto.questions.map((q, idx) => ({
          quizId: quiz.id,
          prompt: q.prompt.trim(),
          options: q.options.map((o) => o.trim()),
          correctOptionIndex: q.correctOptionIndex,
          explanation: q.explanation?.trim() || null,
          sortOrder: q.sortOrder ?? idx,
        })),
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          category: 'learning',
          actionType: 'LESSON_QUIZ_SAVED',
          actionDescription: `${actor.fullName} saved quiz "${quiz.title}" (${dto.questions.length} question(s)) for lesson "${lesson.title}"`,
          entityType: 'lesson_quiz',
          entityId: quiz.id,
        },
      });

      return tx.lessonQuiz.findUnique({
        where: { id: quiz.id },
        include: {
          questions: { orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] },
        },
      });
    });
  }

  // -------------------------------------------------------------------------
  // STUDENT PROGRESS & QUIZ ATTEMPTS
  // -------------------------------------------------------------------------

  async recordLessonProgress(
    actor: AuthenticatedUser,
    lessonId: string,
    dto: WatchLessonProgressDto,
  ) {
    if (actor.role !== UserRole.STUDENT || !actor.studentProfileId) {
      throw new ForbiddenException(
        'Only students can record lesson watch progress.',
      );
    }

    const lesson = await this.prisma.videoLesson.findUnique({
      where: { id: lessonId },
      include: {
        stage: { include: { module: true } },
        quiz: { include: { questions: true } },
      },
    });
    if (
      !lesson ||
      lesson.archivedAt ||
      !lesson.isActive ||
      lesson.stage.archivedAt ||
      lesson.stage.module.archivedAt ||
      !lesson.stage.module.isActive
    ) {
      throw new NotFoundException('Video lesson is not available.');
    }

    const studentId = actor.studentProfileId;
    const { lockMap } = await this.getStudentLessonStateMap(studentId);
    const lockState = lockMap.get(lessonId);
    if (!lockState || lockState.isLocked) {
      throw new ForbiddenException(
        lockState?.lockReason ||
          'This lesson is locked until you pass the previous lesson quiz.',
      );
    }

    const now = new Date();
    const existing = await this.prisma.videoLessonProgress.findUnique({
      where: {
        lessonId_studentId: { lessonId, studentId },
      },
    });

    const requiresQuiz =
      Boolean(lesson.quiz) &&
      Boolean(lesson.quiz?.isRequired) &&
      (lesson.quiz?.questions.length ?? 0) > 0;

    let nextStatus = existing?.status ?? LessonProgressStatus.NOT_STARTED;
    let completedAt = existing?.completedAt ?? null;
    if (nextStatus === LessonProgressStatus.NOT_STARTED) {
      nextStatus = LessonProgressStatus.IN_PROGRESS;
    }
    if (dto.markCompleted && !requiresQuiz) {
      nextStatus = LessonProgressStatus.COMPLETED;
      completedAt ??= now;
    }

    const watchedSeconds = Math.max(
      existing?.watchedSeconds ?? 0,
      dto.watchedSeconds ?? 0,
    );

    return this.prisma.videoLessonProgress.upsert({
      where: {
        lessonId_studentId: { lessonId, studentId },
      },
      create: {
        lessonId,
        studentId,
        status: nextStatus,
        watchedSeconds,
        startedAt: now,
        completedAt,
      },
      update: {
        status: nextStatus,
        watchedSeconds,
        startedAt: existing?.startedAt ?? now,
        completedAt,
      },
    });
  }

  async submitQuizAttempt(
    actor: AuthenticatedUser,
    quizId: string,
    dto: SubmitQuizAttemptDto,
  ) {
    if (actor.role !== UserRole.STUDENT || !actor.studentProfileId) {
      throw new ForbiddenException('Only students can submit quiz attempts.');
    }

    const studentId = actor.studentProfileId;
    const quiz = await this.prisma.lessonQuiz.findUnique({
      where: { id: quizId },
      include: {
        lesson: {
          include: {
            stage: { include: { module: true } },
          },
        },
        questions: {
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
        },
      },
    });

    if (
      !quiz ||
      quiz.lesson.archivedAt ||
      !quiz.lesson.isActive ||
      quiz.lesson.stage.archivedAt ||
      quiz.lesson.stage.module.archivedAt ||
      !quiz.lesson.stage.module.isActive
    ) {
      throw new NotFoundException('Lesson quiz not found or inactive.');
    }

    if (quiz.questions.length === 0) {
      throw new BadRequestException('This quiz does not have any questions yet.');
    }

    const { lockMap, activeLessons } =
      await this.getStudentLessonStateMap(studentId);
    const lockState = lockMap.get(quiz.lessonId);
    if (!lockState || lockState.isLocked) {
      throw new ForbiddenException(
        lockState?.lockReason ||
          'Cannot attempt a locked lesson quiz before completing earlier required quizzes.',
      );
    }

    if (dto.answers.length !== quiz.questions.length) {
      throw new BadRequestException(
        `Expected ${quiz.questions.length} answer(s), received ${dto.answers.length}.`,
      );
    }

    for (let i = 0; i < quiz.questions.length; i++) {
      const opts = Array.isArray(quiz.questions[i].options)
        ? (quiz.questions[i].options as unknown[])
        : [];
      if (dto.answers[i] < 0 || dto.answers[i] >= opts.length) {
        throw new BadRequestException(
          `Selected option index for question #${i + 1} is out of bounds.`,
        );
      }
    }

    const previousAttempts = await this.prisma.quizAttempt.findMany({
      where: { quizId, studentId },
      orderBy: [{ submittedAt: 'desc' }],
    });

    if (quiz.maxAttempts != null && previousAttempts.length >= quiz.maxAttempts) {
      throw new BadRequestException(
        `Maximum number of attempts (${quiz.maxAttempts}) reached for this quiz.`,
      );
    }

    if (quiz.retryCooldownMinutes > 0 && previousAttempts.length > 0) {
      const last = previousAttempts[0];
      const nextAllowed =
        new Date(last.submittedAt).getTime() +
        quiz.retryCooldownMinutes * 60_000;
      if (nextAllowed > Date.now()) {
        const minsLeft = Math.ceil((nextAllowed - Date.now()) / 60_000);
        throw new BadRequestException(
          `Please wait ${minsLeft} minute(s) before retrying this quiz.`,
        );
      }
    }

    let correctCount = 0;
    const questionFeedback = quiz.questions.map((q, idx) => {
      const selectedIndex = dto.answers[idx];
      const isCorrect = selectedIndex === q.correctOptionIndex;
      if (isCorrect) correctCount += 1;
      return {
        questionId: q.id,
        selectedIndex,
        isCorrect,
        explanation: q.explanation,
      };
    });

    const totalQuestions = quiz.questions.length;
    const scorePercent = Math.round((correctCount / totalQuestions) * 100);
    const passed = scorePercent >= quiz.passingScorePercent;
    const now = new Date();
    const attemptNumber = previousAttempts.length + 1;

    const attempt = await this.prisma.$transaction(async (tx) => {
      const created = await tx.quizAttempt.create({
        data: {
          quizId,
          studentId,
          answers: dto.answers,
          scorePercent,
          correctCount,
          totalQuestions,
          passed,
          attemptNumber,
          submittedAt: now,
        },
      });

      const existingProg = await tx.videoLessonProgress.findUnique({
        where: { lessonId_studentId: { lessonId: quiz.lessonId, studentId } },
      });

      const nextStatus =
        passed || existingProg?.status === LessonProgressStatus.COMPLETED
          ? LessonProgressStatus.COMPLETED
          : LessonProgressStatus.IN_PROGRESS;

      await tx.videoLessonProgress.upsert({
        where: { lessonId_studentId: { lessonId: quiz.lessonId, studentId } },
        create: {
          lessonId: quiz.lessonId,
          studentId,
          status: nextStatus,
          startedAt: now,
          completedAt: passed ? now : null,
          passedQuizAt: passed ? now : null,
          lastQuizScorePercent: scorePercent,
        },
        update: {
          status: nextStatus,
          startedAt: existingProg?.startedAt ?? now,
          completedAt: existingProg?.completedAt ?? (passed ? now : null),
          passedQuizAt: existingProg?.passedQuizAt ?? (passed ? now : null),
          lastQuizScorePercent: scorePercent,
        },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId,
          category: 'learning',
          actionType: passed ? 'LESSON_QUIZ_PASSED' : 'LESSON_QUIZ_FAILED',
          actionDescription: `${actor.fullName} scored ${scorePercent}% on quiz "${quiz.title}" (${passed ? 'Passed' : 'Failed'})`,
          entityType: 'lesson_quiz',
          entityId: quiz.id,
        },
      });

      return created;
    });

    const currentIdx = activeLessons.findIndex((l) => l.id === quiz.lessonId);
    const nextLesson =
      passed && currentIdx >= 0 && currentIdx + 1 < activeLessons.length
        ? activeLessons[currentIdx + 1]
        : null;

    return {
      attempt,
      passed,
      scorePercent,
      passingScorePercent: quiz.passingScorePercent,
      questionFeedback,
      attemptsRemaining:
        quiz.maxAttempts != null
          ? Math.max(0, quiz.maxAttempts - attemptNumber)
          : null,
      unlockedNextLessonId: nextLesson?.id ?? null,
      unlockedNextLessonTitle: nextLesson?.title ?? null,
    };
  }

  async resetStudentQuizAttempts(
    actor: AuthenticatedUser,
    studentId: string,
    quizId: string,
  ) {
    await this.ownership.assertCanWriteStudent(actor, studentId);
    const quiz = await this.prisma.lessonQuiz.findUnique({
      where: { id: quizId },
      select: { id: true, title: true },
    });
    if (!quiz) throw new NotFoundException('Quiz not found.');

    const deleted = await this.prisma.$transaction(async (tx) => {
      const res = await tx.quizAttempt.deleteMany({
        where: { quizId, studentId },
      });
      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId,
          category: 'learning',
          actionType: 'LESSON_QUIZ_ATTEMPTS_RESET',
          actionDescription: `${actor.fullName} reset ${res.count} attempt(s) for quiz "${quiz.title}"`,
          entityType: 'lesson_quiz',
          entityId: quizId,
        },
      });
      return res.count;
    });

    return { resetAttemptsCount: deleted };
  }

  async getMyProgress(actor: AuthenticatedUser) {
    if (actor.role !== UserRole.STUDENT || !actor.studentProfileId) {
      throw new ForbiddenException('Only students have personal lesson progress.');
    }

    const { activeLessons, progressMap, attemptsByQuiz, lockMap } =
      await this.getStudentLessonStateMap(actor.studentProfileId);

    const totalLessons = activeLessons.length;
    const completedLessons = activeLessons.filter(
      (l) => progressMap.get(l.id)?.status === LessonProgressStatus.COMPLETED,
    ).length;

    const attempts = Array.from(attemptsByQuiz.values()).flat();
    const quizLessons = activeLessons.filter(
      (l) => l.quiz && l.quiz.questionsCount > 0,
    );
    const passedQuizzes = quizLessons.filter((l) =>
      Boolean(progressMap.get(l.id)?.passedQuizAt),
    ).length;

    return {
      summary: {
        totalLessons,
        completedLessons,
        completionPercent:
          totalLessons > 0
            ? Math.round((completedLessons / totalLessons) * 100)
            : 0,
        totalQuizzes: quizLessons.length,
        passedQuizzes,
        totalQuizAttempts: attempts.length,
      },
      lessons: activeLessons.map((l) => {
        const prog = progressMap.get(l.id);
        const lock = lockMap.get(l.id);
        const qAttempts = l.quiz ? attemptsByQuiz.get(l.quiz.id) ?? [] : [];
        return {
          lessonId: l.id,
          title: l.title,
          isLocked: lock?.isLocked ?? false,
          status: prog?.status ?? LessonProgressStatus.NOT_STARTED,
          watchedSeconds: prog?.watchedSeconds ?? 0,
          completedAt: prog?.completedAt ?? null,
          passedQuizAt: prog?.passedQuizAt ?? null,
          lastQuizScorePercent: prog?.lastQuizScorePercent ?? null,
          attemptsCount: qAttempts.length,
        };
      }),
    };
  }

  // -------------------------------------------------------------------------
  // ADMIN / CURATOR PROGRESS & QUIZ REPORTS
  // -------------------------------------------------------------------------

  async getReports(actor: AuthenticatedUser, query: LearningReportsQueryDto) {
    if (actor.role === UserRole.STUDENT) {
      throw new ForbiddenException('Students cannot access cohort reports.');
    }

    const tree = await this.loadFullTree(false);
    const filteredModules = query.moduleId
      ? tree.filter((m) => m.id === query.moduleId)
      : tree;

    const lessonsFlat: Array<{
      id: string;
      title: string;
      moduleId: string;
      moduleTitle: string;
      stageTitle: string;
      quizId: string | null;
      quizTitle: string | null;
      passingScorePercent: number | null;
      isRequiredQuiz: boolean;
    }> = [];

    for (const m of filteredModules) {
      for (const s of m.stages) {
        if (query.stageId && s.id !== query.stageId) continue;
        for (const l of s.lessons) {
          if (query.lessonId && l.id !== query.lessonId) continue;
          lessonsFlat.push({
            id: l.id,
            title: l.title,
            moduleId: m.id,
            moduleTitle: m.title,
            stageTitle: s.title,
            quizId: l.quiz && l.quiz.questions.length > 0 ? l.quiz.id : null,
            quizTitle: l.quiz?.title ?? null,
            passingScorePercent: l.quiz?.passingScorePercent ?? null,
            isRequiredQuiz: Boolean(
              l.quiz && l.quiz.isRequired && l.quiz.questions.length > 0,
            ),
          });
        }
      }
    }

    // Scope active students
    const studentWhere: Prisma.StudentProfileWhereInput = {
      archivedAt: null,
      status: StudentStatus.ACTIVE,
    };

    if (actor.role === UserRole.CURATOR) {
      if (!actor.curatorProfileId) {
        return {
          summary: {
            totalStudents: 0,
            totalLessons: lessonsFlat.length,
            notStartedStudents: 0,
            fallingBehindStudents: 0,
            completedStudents: 0,
            averageCompletionPercent: 0,
          },
          students: [],
          lessons: [],
        };
      }
      studentWhere.curatorAssignments = {
        some: { curatorId: actor.curatorProfileId, isActive: true },
      };
    } else if (query.curatorId) {
      studentWhere.curatorAssignments = {
        some: { curatorId: query.curatorId, isActive: true },
      };
    }

    if (query.studentId) {
      studentWhere.id = query.studentId;
    }

    const students = await this.prisma.studentProfile.findMany({
      where: studentWhere,
      orderBy: [{ createdAt: 'desc' }],
      include: {
        user: { select: SAFE_USER_SELECT },
        curatorAssignments: {
          where: { isActive: true, assignmentRole: CuratorAssignmentRole.PRIMARY },
          take: 1,
          include: {
            curator: { include: { user: { select: SAFE_USER_SELECT } } },
          },
        },
      },
    });

    const studentIds = students.map((s) => s.id);
    const lessonIds = lessonsFlat.map((l) => l.id);
    const quizIds = lessonsFlat
      .map((l) => l.quizId)
      .filter((x): x is string => Boolean(x));

    const [progressRows, attemptRows] =
      studentIds.length > 0 && lessonIds.length > 0
        ? await Promise.all([
            this.prisma.videoLessonProgress.findMany({
              where: {
                studentId: { in: studentIds },
                lessonId: { in: lessonIds },
              },
            }),
            quizIds.length > 0
              ? this.prisma.quizAttempt.findMany({
                  where: {
                    studentId: { in: studentIds },
                    quizId: { in: quizIds },
                  },
                  orderBy: [{ submittedAt: 'desc' }],
                })
              : Promise.resolve([]),
          ])
        : [[], []];

    const progByKey = new Map<string, (typeof progressRows)[number]>();
    for (const p of progressRows) {
      progByKey.set(`${p.studentId}:${p.lessonId}`, p);
    }

    const attemptsByKey = new Map<string, (typeof attemptRows)>();
    for (const a of attemptRows) {
      const key = `${a.studentId}:${a.quizId}`;
      const list = attemptsByKey.get(key) ?? [];
      list.push(a);
      attemptsByKey.set(key, list);
    }

    const sevenDaysAgoMs = Date.now() - 7 * 86_400_000;
    const totalLessons = lessonsFlat.length;
    const totalQuizzes = lessonsFlat.filter((l) => Boolean(l.quizId)).length;

    let studentRows = students.map((st) => {
      let completedCount = 0;
      let inProgressCount = 0;
      let passedQuizzesCount = 0;
      let totalQuizAttempts = 0;
      const bestScores: number[] = [];
      let latestActivityMs: number | null = null;

      const lessonBreakdown = lessonsFlat.map((lesson) => {
        const prog = progByKey.get(`${st.id}:${lesson.id}`);
        const qAttempts = lesson.quizId
          ? attemptsByKey.get(`${st.id}:${lesson.quizId}`) ?? []
          : [];
        totalQuizAttempts += qAttempts.length;

        const bestScore = qAttempts.reduce<number | null>(
          (max, a) =>
            max === null || a.scorePercent > max ? a.scorePercent : max,
          null,
        );
        if (bestScore !== null) bestScores.push(bestScore);

        const passedQuiz =
          Boolean(prog?.passedQuizAt) || qAttempts.some((a) => a.passed);

        if (prog?.status === LessonProgressStatus.COMPLETED) {
          completedCount += 1;
        } else if (prog?.status === LessonProgressStatus.IN_PROGRESS) {
          inProgressCount += 1;
        }
        if (passedQuiz) passedQuizzesCount += 1;

        const candidateTs = prog?.updatedAt ?? qAttempts[0]?.submittedAt ?? null;
        if (candidateTs) {
          const ms = new Date(candidateTs).getTime();
          if (latestActivityMs === null || ms > latestActivityMs) {
            latestActivityMs = ms;
          }
        }

        return {
          lessonId: lesson.id,
          lessonTitle: lesson.title,
          moduleTitle: lesson.moduleTitle,
          stageTitle: lesson.stageTitle,
          status: prog?.status ?? LessonProgressStatus.NOT_STARTED,
          watchedSeconds: prog?.watchedSeconds ?? 0,
          completedAt: prog?.completedAt ?? null,
          passedQuizAt: prog?.passedQuizAt ?? null,
          attemptsCount: qAttempts.length,
          bestScorePercent: bestScore,
          latestScorePercent: qAttempts[0]?.scorePercent ?? null,
          passed: passedQuiz,
        };
      });

      const completionPercent =
        totalLessons > 0 ? Math.round((completedCount / totalLessons) * 100) : 0;

      const hasNotStarted =
        totalLessons > 0 &&
        completedCount === 0 &&
        inProgressCount === 0 &&
        totalQuizAttempts === 0;

      const isCompleted =
        totalLessons > 0 && completedCount >= totalLessons;

      const latestActivityAt =
        latestActivityMs !== null ? new Date(latestActivityMs) : null;
      const isFallingBehind =
        !isCompleted &&
        totalLessons > 0 &&
        (hasNotStarted ||
          (completionPercent < 50 &&
            (latestActivityMs === null || latestActivityMs < sevenDaysAgoMs)));

      const statusCategory = isCompleted
        ? LearningReportStatusFilter.COMPLETED
        : hasNotStarted
          ? LearningReportStatusFilter.NOT_STARTED
          : isFallingBehind
            ? LearningReportStatusFilter.FALLING_BEHIND
            : LearningReportStatusFilter.IN_PROGRESS;

      const avgQuizScorePercent =
        bestScores.length > 0
          ? Math.round(bestScores.reduce((a, b) => a + b, 0) / bestScores.length)
          : null;

      return {
        studentId: st.id,
        studentName: st.user.fullName,
        studentEmail: st.user.email,
        primaryCuratorName:
          st.curatorAssignments[0]?.curator?.user?.fullName ?? null,
        totalLessons,
        completedLessons: completedCount,
        inProgressLessons: inProgressCount,
        notStartedLessons: Math.max(
          0,
          totalLessons - completedCount - inProgressCount,
        ),
        completionPercent,
        totalQuizzes,
        passedQuizzes: passedQuizzesCount,
        totalQuizAttempts,
        averageQuizScorePercent: avgQuizScorePercent,
        latestActivityAt,
        hasNotStarted,
        isFallingBehind,
        statusCategory,
        lessonBreakdown,
      };
    });

    if (query.status) {
      studentRows = studentRows.filter((r) => r.statusCategory === query.status);
    }

    const lessonStats = lessonsFlat.map((lesson) => {
      let startedCount = 0;
      let completedCount = 0;
      let attemptsCount = 0;
      let passedCount = 0;
      const scores: number[] = [];

      for (const st of students) {
        const prog = progByKey.get(`${st.id}:${lesson.id}`);
        if (prog && prog.status !== LessonProgressStatus.NOT_STARTED) {
          startedCount += 1;
        }
        if (prog?.status === LessonProgressStatus.COMPLETED) {
          completedCount += 1;
        }
        if (lesson.quizId) {
          const qAttempts = attemptsByKey.get(`${st.id}:${lesson.quizId}`) ?? [];
          attemptsCount += qAttempts.length;
          if (qAttempts.some((a) => a.passed) || prog?.passedQuizAt) {
            passedCount += 1;
          }
          const best = qAttempts.reduce<number | null>(
            (m, a) => (m === null || a.scorePercent > m ? a.scorePercent : m),
            null,
          );
          if (best !== null) scores.push(best);
        }
      }

      return {
        lessonId: lesson.id,
        title: lesson.title,
        moduleTitle: lesson.moduleTitle,
        stageTitle: lesson.stageTitle,
        hasQuiz: Boolean(lesson.quizId),
        quizTitle: lesson.quizTitle,
        startedCount,
        completedCount,
        attemptsCount,
        passedCount,
        passRatePercent:
          students.length > 0 && lesson.quizId
            ? Math.round((passedCount / students.length) * 100)
            : null,
        averageScorePercent:
          scores.length > 0
            ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length)
            : null,
      };
    });

    const totalStudents = studentRows.length;
    const avgCompletion =
      totalStudents > 0
        ? Math.round(
            studentRows.reduce((acc, s) => acc + s.completionPercent, 0) /
              totalStudents,
          )
        : 0;

    return {
      summary: {
        totalStudents,
        totalLessons,
        notStartedStudents: studentRows.filter((s) => s.hasNotStarted).length,
        fallingBehindStudents: studentRows.filter((s) => s.isFallingBehind)
          .length,
        completedStudents: studentRows.filter(
          (s) => s.statusCategory === LearningReportStatusFilter.COMPLETED,
        ).length,
        averageCompletionPercent: avgCompletion,
      },
      students: studentRows,
      lessons: lessonStats,
    };
  }
}
