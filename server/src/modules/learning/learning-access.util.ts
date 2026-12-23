import {
  LearningAccessOverrideType,
  LearningModuleAccessMode,
  LessonAccessMode,
  LessonProgressStatus,
} from '@prisma/client';

export type ModuleAccessMatchReason =
  | 'ALL_STUDENTS'
  | 'GROUP'
  | 'SUBGROUP'
  | 'INDIVIDUAL'
  | 'INDIVIDUAL_DENY'
  | 'NONE';

export interface StudentMembershipContext {
  studentId: string;
  directGroupIds: Set<string>;
  parentGroupIds: Set<string>;
}

export interface AccessGroupRule {
  groupId: string;
  group?: {
    id?: string;
    name?: string;
    parentGroupId?: string | null;
    archivedAt?: Date | null;
    parentGroup?: { id?: string; name?: string; archivedAt?: Date | null } | null;
  } | null;
}

export interface AccessStudentRule {
  studentId: string;
  accessType?: LearningAccessOverrideType | null;
}

export interface AccessStaffRule {
  userId: string;
}

export interface StaffAccessRuleSource {
  staffAccess?: AccessStaffRule[];
}

export function evaluateModuleAccessForStaff(
  userId: string,
  mod: StaffAccessRuleSource,
): { hasAccess: boolean } {
  const rules = Array.isArray(mod?.staffAccess) ? mod.staffAccess : [];
  return {
    hasAccess: rules.some((r) => r.userId === userId),
  };
}

export function evaluateStageAccessForStaff(
  userId: string,
  stage: StaffAccessRuleSource,
  mod: StaffAccessRuleSource,
): { hasAccess: boolean; inheritedFromModule: boolean } {
  if (evaluateModuleAccessForStaff(userId, mod).hasAccess) {
    return { hasAccess: true, inheritedFromModule: true };
  }
  const stageRules = Array.isArray(stage?.staffAccess) ? stage.staffAccess : [];
  return {
    hasAccess: stageRules.some((r) => r.userId === userId),
    inheritedFromModule: false,
  };
}

export function evaluateLessonAccessForStaff(
  userId: string,
  lesson: StaffAccessRuleSource,
  stage: StaffAccessRuleSource,
  mod: StaffAccessRuleSource,
): { hasAccess: boolean; inheritedFrom: 'MODULE' | 'STAGE' | null } {
  if (evaluateModuleAccessForStaff(userId, mod).hasAccess) {
    return { hasAccess: true, inheritedFrom: 'MODULE' };
  }
  const stageRules = Array.isArray(stage?.staffAccess) ? stage.staffAccess : [];
  if (stageRules.some((r) => r.userId === userId)) {
    return { hasAccess: true, inheritedFrom: 'STAGE' };
  }
  const lessonRules = Array.isArray(lesson?.staffAccess)
    ? lesson.staffAccess
    : [];
  return {
    hasAccess: lessonRules.some((r) => r.userId === userId),
    inheritedFrom: null,
  };
}

export function filterCurriculumTreeForStaff<
  TMod extends StaffAccessRuleSource & {
    stages?: Array<
      StaffAccessRuleSource & {
        lessons?: Array<StaffAccessRuleSource>;
      }
    >;
  },
>(userId: string, modules: TMod[]): TMod[] {
  const authorizedModules: TMod[] = [];

  for (const mod of modules) {
    const modGranted = evaluateModuleAccessForStaff(userId, mod).hasAccess;
    const rawStages = Array.isArray(mod.stages) ? mod.stages : [];

    if (modGranted) {
      authorizedModules.push(mod);
      continue;
    }

    const filteredStages: typeof rawStages = [];
    for (const stage of rawStages) {
      const stageGranted = evaluateStageAccessForStaff(
        userId,
        stage,
        mod,
      ).hasAccess;
      const rawLessons = Array.isArray(stage.lessons) ? stage.lessons : [];

      if (stageGranted) {
        filteredStages.push(stage);
        continue;
      }

      const authorizedLessons = rawLessons.filter(
        (lesson) =>
          evaluateLessonAccessForStaff(userId, lesson, stage, mod).hasAccess,
      );
      if (authorizedLessons.length > 0) {
        filteredStages.push({
          ...stage,
          lessons: authorizedLessons,
        });
      }
    }

    if (filteredStages.length > 0) {
      authorizedModules.push({
        ...mod,
        stages: filteredStages,
      });
    }
  }

  return authorizedModules;
}

export interface ModuleAccessRuleSource {
  accessMode?: LearningModuleAccessMode | null;
  groupAccess?: AccessGroupRule[];
  studentAccess?: AccessStudentRule[];
}

export interface LessonAccessRuleSource {
  accessMode?: LessonAccessMode | null;
  groupAccess?: AccessGroupRule[];
  studentAccess?: AccessStudentRule[];
}

export interface NormalizedLessonVideo {
  id: string;
  lessonId: string;
  title: string | null;
  description: string | null;
  externalVideoUrl: string;
  durationMinutes: number | null;
  sortOrder: number;
  isVirtual?: boolean;
}

export function buildStudentMembershipContext(
  studentId: string,
  memberships: Array<{
    groupId: string;
    leftAt?: Date | null;
    group?: {
      archivedAt?: Date | null;
      parentGroupId?: string | null;
      parentGroup?: { archivedAt?: Date | null } | null;
    } | null;
  }>,
): StudentMembershipContext {
  const directGroupIds = new Set<string>();
  const parentGroupIds = new Set<string>();

  for (const m of memberships) {
    if (m.leftAt) continue;
    if (m.group?.archivedAt) continue;
    directGroupIds.add(m.groupId);
    if (m.group?.parentGroupId && !m.group?.parentGroup?.archivedAt) {
      parentGroupIds.add(m.group.parentGroupId);
    }
  }

  return { studentId, directGroupIds, parentGroupIds };
}

export function getMatchedGroupAccessRules(
  studentCtx: StudentMembershipContext,
  groupRules?: AccessGroupRule[],
): Array<{
  groupId: string;
  groupName: string;
  isSubgroup: boolean;
  parentGroupName: string | null;
}> {
  const rules = Array.isArray(groupRules) ? groupRules : [];
  const matched: Array<{
    groupId: string;
    groupName: string;
    isSubgroup: boolean;
    parentGroupName: string | null;
  }> = [];

  for (const ga of rules) {
    if (ga.group?.archivedAt) continue;
    const isSubgroup = Boolean(ga.group?.parentGroupId);
    const isMatch = isSubgroup
      ? studentCtx.directGroupIds.has(ga.groupId)
      : studentCtx.directGroupIds.has(ga.groupId) ||
        studentCtx.parentGroupIds.has(ga.groupId);
    if (isMatch) {
      matched.push({
        groupId: ga.groupId,
        groupName: ga.group?.name ?? '',
        isSubgroup,
        parentGroupName: ga.group?.parentGroup?.name ?? null,
      });
    }
  }
  return matched;
}

export function evaluateModuleAccessForStudent(
  studentCtx: StudentMembershipContext,
  mod: ModuleAccessRuleSource,
): { hasAccess: boolean; matchedVia: ModuleAccessMatchReason } {
  // Individual override takes highest precedence (explicit DENY blocks even ALL_STUDENTS/GROUP; ALLOW opens even RESTRICTED)
  const studentRules = Array.isArray(mod.studentAccess) ? mod.studentAccess : [];
  const studentRule = studentRules.find(
    (sa) => sa.studentId === studentCtx.studentId,
  );
  if (studentRule) {
    if (studentRule.accessType === LearningAccessOverrideType.DENY) {
      return { hasAccess: false, matchedVia: 'INDIVIDUAL_DENY' };
    }
    return { hasAccess: true, matchedVia: 'INDIVIDUAL' };
  }

  if (mod.accessMode === LearningModuleAccessMode.ALL_STUDENTS) {
    return { hasAccess: true, matchedVia: 'ALL_STUDENTS' };
  }

  // Fail closed: anything other than explicit ALL_STUDENTS requires a matching rule.
  if (mod.accessMode !== LearningModuleAccessMode.RESTRICTED) {
    return { hasAccess: false, matchedVia: 'NONE' };
  }

  // Group and subgroup access rules (OR semantics)
  const groupRules = Array.isArray(mod.groupAccess) ? mod.groupAccess : [];

  for (const ga of groupRules) {
    if (ga.group?.archivedAt) continue;
    const isSubgroup = Boolean(ga.group?.parentGroupId);
    if (!isSubgroup) {
      // Main group access grants access to direct members AND members of its subgroups
      if (
        studentCtx.directGroupIds.has(ga.groupId) ||
        studentCtx.parentGroupIds.has(ga.groupId)
      ) {
        return { hasAccess: true, matchedVia: 'GROUP' };
      }
    }
  }

  for (const ga of groupRules) {
    if (ga.group?.archivedAt) continue;
    const isSubgroup = Boolean(ga.group?.parentGroupId);
    if (isSubgroup && studentCtx.directGroupIds.has(ga.groupId)) {
      return { hasAccess: true, matchedVia: 'SUBGROUP' };
    }
  }

  return { hasAccess: false, matchedVia: 'NONE' };
}

export function evaluateLessonAccessForStudent(
  studentCtx: StudentMembershipContext,
  lesson: LessonAccessRuleSource,
  mod: ModuleAccessRuleSource,
): {
  hasAccess: boolean;
  matchedVia: ModuleAccessMatchReason;
  inheritedFromModule: boolean;
} {
  // 1. Individual lesson override always wins (ALLOW opens lesson even if module restricted; DENY blocks even if module open)
  const lessonStudentRules = Array.isArray(lesson.studentAccess)
    ? lesson.studentAccess
    : [];
  const lessonStudentRule = lessonStudentRules.find(
    (sa) => sa.studentId === studentCtx.studentId,
  );
  if (lessonStudentRule) {
    if (lessonStudentRule.accessType === LearningAccessOverrideType.DENY) {
      return {
        hasAccess: false,
        matchedVia: 'INDIVIDUAL_DENY',
        inheritedFromModule: false,
      };
    }
    return {
      hasAccess: true,
      matchedVia: 'INDIVIDUAL',
      inheritedFromModule: false,
    };
  }

  const moduleEval = evaluateModuleAccessForStudent(studentCtx, mod);
  const lessonMode = lesson.accessMode ?? LessonAccessMode.INHERIT_MODULE;
  const lessonGroupRules = Array.isArray(lesson.groupAccess)
    ? lesson.groupAccess
    : [];

  const checkLessonGroups = (): {
    hasAccess: boolean;
    matchedVia: ModuleAccessMatchReason;
  } => {
    for (const ga of lessonGroupRules) {
      if (ga.group?.archivedAt) continue;
      if (!ga.group?.parentGroupId) {
        if (
          studentCtx.directGroupIds.has(ga.groupId) ||
          studentCtx.parentGroupIds.has(ga.groupId)
        ) {
          return { hasAccess: true, matchedVia: 'GROUP' };
        }
      }
    }
    for (const ga of lessonGroupRules) {
      if (ga.group?.archivedAt) continue;
      if (ga.group?.parentGroupId && studentCtx.directGroupIds.has(ga.groupId)) {
        return { hasAccess: true, matchedVia: 'SUBGROUP' };
      }
    }
    return { hasAccess: false, matchedVia: 'NONE' };
  };

  if (lessonMode === LessonAccessMode.ALL_STUDENTS) {
    if (moduleEval.matchedVia === 'INDIVIDUAL_DENY') {
      return {
        hasAccess: false,
        matchedVia: 'INDIVIDUAL_DENY',
        inheritedFromModule: true,
      };
    }
    return {
      hasAccess: true,
      matchedVia: 'ALL_STUDENTS',
      inheritedFromModule: false,
    };
  }

  if (lessonMode === LessonAccessMode.RESTRICTED) {
    const groupRes = checkLessonGroups();
    return {
      hasAccess: groupRes.hasAccess,
      matchedVia: groupRes.matchedVia,
      inheritedFromModule: false,
    };
  }

  // INHERIT_MODULE (default): inherit module access, OR allow if lesson itself was explicitly granted to student's group
  if (moduleEval.hasAccess) {
    return {
      hasAccess: true,
      matchedVia: moduleEval.matchedVia,
      inheritedFromModule: true,
    };
  }

  if (moduleEval.matchedVia !== 'INDIVIDUAL_DENY' && lessonGroupRules.length > 0) {
    const groupRes = checkLessonGroups();
    if (groupRes.hasAccess) {
      return {
        hasAccess: true,
        matchedVia: groupRes.matchedVia,
        inheritedFromModule: false,
      };
    }
  }

  return {
    hasAccess: false,
    matchedVia: moduleEval.matchedVia,
    inheritedFromModule: true,
  };
}

export function normalizeLessonVideos(lesson: {
  id: string;
  externalVideoUrl?: string | null;
  durationMinutes?: number | null;
  videos?: Array<{
    id: string;
    lessonId?: string;
    title?: string | null;
    description?: string | null;
    externalVideoUrl: string;
    durationMinutes?: number | null;
    sortOrder?: number;
  }> | null;
}): NormalizedLessonVideo[] {
  if (Array.isArray(lesson.videos) && lesson.videos.length > 0) {
    return [...lesson.videos]
      .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
      .map((v, idx) => ({
        id: v.id,
        lessonId: v.lessonId ?? lesson.id,
        title: v.title ?? null,
        description: v.description ?? null,
        externalVideoUrl: v.externalVideoUrl,
        durationMinutes: v.durationMinutes ?? null,
        sortOrder: v.sortOrder ?? idx,
      }));
  }

  if (lesson.externalVideoUrl) {
    return [
      {
        id: lesson.id,
        lessonId: lesson.id,
        title: null,
        description: null,
        externalVideoUrl: lesson.externalVideoUrl,
        durationMinutes: lesson.durationMinutes ?? null,
        sortOrder: 0,
        isVirtual: true,
      },
    ];
  }

  return [];
}

export function computeLessonVideoProgressState(
  lesson: {
    id: string;
    externalVideoUrl?: string | null;
    durationMinutes?: number | null;
    videos?: Array<{
      id: string;
      lessonId?: string;
      title?: string | null;
      description?: string | null;
      externalVideoUrl: string;
      durationMinutes?: number | null;
      sortOrder?: number;
    }> | null;
  },
  videoProgressByVideoId: Map<
    string,
    {
      status: LessonProgressStatus;
      watchedSeconds: number;
      startedAt: Date | null;
      completedAt: Date | null;
      completionSource?: string | null;
    }
  >,
  lessonProg: {
    status?: LessonProgressStatus;
    watchedSeconds?: number;
    startedAt?: Date | null;
    completedAt?: Date | null;
    passedQuizAt?: Date | null;
  } | null,
  lessonIsLocked: boolean,
) {
  const parts = normalizeLessonVideos(lesson);
  const totalParts = parts.length;
  let completedParts = 0;
  let allPriorCompleted = true;
  let firstIncompleteIdx = -1;

  const partStates = parts.map((part, idx) => {
    const vp = videoProgressByVideoId.get(part.id);
    const legacySingleCompleted =
      !vp &&
      totalParts === 1 &&
      Boolean(
        lessonProg?.status === LessonProgressStatus.COMPLETED ||
          lessonProg?.completedAt ||
          lessonProg?.passedQuizAt,
      );

    const status: LessonProgressStatus = vp
      ? vp.status
      : legacySingleCompleted
        ? LessonProgressStatus.COMPLETED
        : LessonProgressStatus.NOT_STARTED;

    const isPartCompleted =
      status === LessonProgressStatus.COMPLETED || Boolean(vp?.completedAt);

    if (isPartCompleted) {
      completedParts += 1;
    } else if (firstIncompleteIdx === -1) {
      firstIncompleteIdx = idx;
    }

    const isPartLocked =
      lessonIsLocked || (!allPriorCompleted && !isPartCompleted && idx > 0);

    if (!isPartCompleted) {
      allPriorCompleted = false;
    }

    return {
      id: part.id,
      lessonId: part.lessonId,
      title: part.title,
      description: part.description,
      hasVideo: Boolean(part.externalVideoUrl),
      durationMinutes: part.durationMinutes,
      sortOrder: idx,
      isLocked: isPartLocked,
      lockReason: isPartLocked
        ? lessonIsLocked
          ? 'Lesson is locked.'
          : `Complete Video Part ${idx} to unlock this video.`
        : null,
      progress: {
        status,
        watchedSeconds: vp?.watchedSeconds ?? 0,
        startedAt: vp?.startedAt ?? null,
        completedAt:
          vp?.completedAt ??
          (legacySingleCompleted
            ? lessonProg?.completedAt ?? lessonProg?.passedQuizAt ?? null
            : null),
        completionSource:
          vp?.completionSource ??
          (legacySingleCompleted ? 'MIGRATED_LEGACY_PROGRESS' : null),
      },
    };
  });

  const allVideosCompleted = totalParts === 0 || completedParts >= totalParts;
  const currentPartIndex =
    totalParts === 0
      ? 0
      : firstIncompleteIdx >= 0
        ? firstIncompleteIdx
        : totalParts - 1;
  const currentPart = parts[currentPartIndex] ?? null;
  const quizUnlocked =
    !lessonIsLocked &&
    (allVideosCompleted || Boolean(lessonProg?.passedQuizAt));

  return {
    videos: partStates,
    videoProgress: {
      totalParts,
      completedParts,
      currentPartIndex,
      currentPartNumber: totalParts > 0 ? currentPartIndex + 1 : 0,
      currentVideoId: currentPart?.id ?? null,
      currentVideoTitle:
        currentPart?.title ||
        (totalParts > 0 ? `Video ${currentPartIndex + 1}` : null),
      allVideosCompleted,
      quizUnlocked,
    },
  };
}
