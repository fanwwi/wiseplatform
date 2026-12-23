import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  CuratorAssignmentRole,
  CuratorStatus,
  LearningAccessOverrideType,
  LearningModuleAccessMode,
  LessonAccessMode,
  LessonProgressStatus,
  MentorStatus,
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
  CachedPlaybackAuthzDecision,
  LearningAccessCacheService,
} from '../../redis/learning-access-cache.service';
import {
  BulkStaffAccessMode,
  BulkStaffModuleAccessDto,
  CreateLearningModuleDto,
  CreateLearningStageDto,
  CreateVideoLessonDto,
  CreateVideoSubtitleDto,
  LearningReportStatusFilter,
  LearningReportsQueryDto,
  LessonVideoInputDto,
  ListModulesQueryDto,
  ListSubtitlesQueryDto,
  ReorderLearningItemsDto,
  RequestVideoPlaybackDto,
  SetStaffMemberModuleAccessDto,
  SetStudentLearningAccessDto,
  StudentLearningAccessAction,
  SubmitQuizAttemptDto,
  UpdateGroupLearningAccessDto,
  UpdateLearningModuleDto,
  UpdateLearningStageDto,
  UpdateStaffLearningAccessDto,
  UpdateVideoLessonDto,
  UpdateVideoSubtitleDto,
  UploadVideoSubtitleDto,
  UpsertLessonQuizDto,
  VideoCompletionSource,
  WatchLessonProgressDto,
} from './dto/learning.dto';
import {
  normalizeSubtitleLanguageCode,
  parseAndNormalizeSubtitles,
  resolveSubtitleLanguageLabel,
} from './subtitles.util';
import {
  LessonAccessRuleSource,
  ModuleAccessRuleSource,
  StudentMembershipContext,
  buildStudentMembershipContext,
  computeLessonVideoProgressState,
  evaluateLessonAccessForStaff,
  evaluateLessonAccessForStudent,
  evaluateModuleAccessForStaff,
  evaluateModuleAccessForStudent,
  evaluateStageAccessForStaff,
  filterCurriculumTreeForStaff,
  getMatchedGroupAccessRules,
  normalizeLessonVideos,
} from './learning-access.util';
import { VideoProviderRegistry } from './video-providers/video-provider.registry';
import { PlaybackSessionResponse } from './video-providers/video-provider.types';

const STAFF_ACCESS_INCLUDE = {
  staffAccess: {
    include: {
      user: { select: SAFE_USER_SELECT },
    },
  },
} as const;

const MODULE_ACCESS_INCLUDE = {
  ...STAFF_ACCESS_INCLUDE,
  groupAccess: {
    include: {
      group: {
        select: {
          id: true,
          name: true,
          color: true,
          category: true,
          parentGroupId: true,
          archivedAt: true,
          parentGroup: {
            select: { id: true, name: true, archivedAt: true },
          },
        },
      },
    },
  },
  studentAccess: {
    include: {
      student: {
        select: {
          id: true,
          archivedAt: true,
          user: { select: SAFE_USER_SELECT },
          groupMemberships: {
            where: { leftAt: null },
            select: {
              group: {
                select: {
                  id: true,
                  name: true,
                  parentGroupId: true,
                  archivedAt: true,
                  parentGroup: { select: { id: true, name: true } },
                },
              },
            },
          },
        },
      },
    },
  },
} as const;

const LESSON_ACCESS_INCLUDE = MODULE_ACCESS_INCLUDE;

@Injectable()
export class LearningService {
  private readonly providers: VideoProviderRegistry;

  constructor(
    private readonly prisma: PrismaService,
    private readonly ownership: OwnershipService,
    @Optional() videoProviders?: VideoProviderRegistry,
    @Optional() private readonly accessCache?: LearningAccessCacheService,
  ) {
    this.providers = videoProviders ?? new VideoProviderRegistry();
  }

  private isRestrictedStaff(actor: AuthenticatedUser): boolean {
    return actor.role === UserRole.CURATOR || actor.role === UserRole.MENTOR;
  }

  private assertStaffCanAccessModule(actor: AuthenticatedUser, mod: any) {
    if (!this.isRestrictedStaff(actor)) return;
    if (!evaluateModuleAccessForStaff(actor.id, mod).hasAccess) {
      throw new ForbiddenException(
        'You do not have access to this learning module.',
      );
    }
  }

  private assertStaffCanAccessStage(
    actor: AuthenticatedUser,
    stage: any,
    mod: any,
  ) {
    if (!this.isRestrictedStaff(actor)) return;
    if (!evaluateStageAccessForStaff(actor.id, stage, mod).hasAccess) {
      throw new ForbiddenException(
        'You do not have access to this learning stage.',
      );
    }
  }

  private assertStaffCanAccessLesson(
    actor: AuthenticatedUser,
    lesson: any,
    stage: any,
    mod: any,
  ) {
    if (!this.isRestrictedStaff(actor)) return;
    if (!evaluateLessonAccessForStaff(actor.id, lesson, stage, mod).hasAccess) {
      throw new ForbiddenException(
        'You do not have access to this video lesson.',
      );
    }
  }

  private formatStaffAccess(staffAccessRows: any[] | undefined | null) {
    const rows = Array.isArray(staffAccessRows) ? staffAccessRows : [];
    const curators: Array<{ userId: string; fullName: string; email: string }> =
      [];
    const mentors: Array<{ userId: string; fullName: string; email: string }> =
      [];
    const userIds: string[] = [];

    for (const row of rows) {
      if (!row?.userId) continue;
      if (row.user?.archivedAt) continue;
      userIds.push(row.userId);
      if (row.user?.role === UserRole.CURATOR) {
        curators.push({
          userId: row.userId,
          fullName: row.user.fullName ?? '',
          email: row.user.email ?? '',
        });
      } else if (row.user?.role === UserRole.MENTOR) {
        mentors.push({
          userId: row.userId,
          fullName: row.user.fullName ?? '',
          email: row.user.email ?? '',
        });
      }
    }

    return {
      userIds: Array.from(new Set(userIds)),
      curators,
      mentors,
    };
  }

  private async resolveAndValidateStaffUserIds(dto: {
    staffUserIds?: string[];
    curatorUserIds?: string[];
    mentorUserIds?: string[];
  }): Promise<string[]> {
    const merged = Array.from(
      new Set([
        ...(dto.staffUserIds ?? []),
        ...(dto.curatorUserIds ?? []),
        ...(dto.mentorUserIds ?? []),
      ]),
    );
    if (merged.length === 0) return [];

    if (this.prisma.user?.findMany) {
      const users = await this.prisma.user.findMany({
        where: {
          id: { in: merged },
          archivedAt: null,
          isActive: true,
          role: { in: [UserRole.CURATOR, UserRole.MENTOR] },
        },
        select: { id: true, role: true },
      });
      const validIds = new Set(users.map((u) => u.id));
      for (const uid of merged) {
        if (!validIds.has(uid)) {
          throw new BadRequestException(
            `Staff user "${uid}" not found, inactive, archived, or is not a Curator or Mentor.`,
          );
        }
      }
    }

    return merged;
  }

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
    if (actor.role === UserRole.MENTOR) {
      if (!actor.mentorProfileId) {
        throw new ForbiddenException('Mentor profile is not linked.');
      }
      const mentor = await this.prisma.mentorProfile.findUnique({
        where: { id: actor.mentorProfileId },
        select: { id: true, status: true, archivedAt: true },
      });
      if (
        !mentor ||
        mentor.archivedAt ||
        mentor.status !== MentorStatus.ACTIVE
      ) {
        throw new ForbiddenException(
          'Pending or archived mentors cannot manage curriculum.',
        );
      }
      return;
    }
    throw new ForbiddenException(
      'Only administrators, active curators, and active mentors can manage video lessons and quizzes.',
    );
  }

  private assertValidExternalVideoUrl(url: string) {
    const trimmed = String(url ?? '').trim();
    if (!isSafeHttpUrl(trimmed)) {
      throw new BadRequestException(
        'externalVideoUrl must be a valid http:// or https:// link.',
      );
    }
    return trimmed;
  }

  private normalizeInputVideos(
    videos?: LessonVideoInputDto[],
    fallbackUrl?: string,
    fallbackDurationMinutes?: number | null,
  ) {
    if (Array.isArray(videos) && videos.length > 0) {
      return videos.map((v, idx) => ({
        id: v.id,
        title: v.title?.trim() || null,
        description: v.description?.trim() || null,
        externalVideoUrl: this.assertValidExternalVideoUrl(v.externalVideoUrl),
        durationMinutes:
          v.durationMinutes !== undefined ? v.durationMinutes : null,
        sortOrder: idx,
      }));
    }

    if (fallbackUrl) {
      return [
        {
          id: undefined,
          title: null,
          description: null,
          externalVideoUrl: this.assertValidExternalVideoUrl(fallbackUrl),
          durationMinutes: fallbackDurationMinutes ?? null,
          sortOrder: 0,
        },
      ];
    }

    throw new BadRequestException(
      'At least one valid external video URL is required for a lesson.',
    );
  }

  private async getStudentMembershipContext(
    studentId: string,
  ): Promise<StudentMembershipContext> {
    if (!this.prisma.studentGroupMembership?.findMany) {
      return buildStudentMembershipContext(studentId, []);
    }
    const memberships = await this.prisma.studentGroupMembership.findMany({
      where: {
        studentId,
        leftAt: null,
        group: { archivedAt: null },
      },
      select: {
        groupId: true,
        leftAt: true,
        group: {
          select: {
            archivedAt: true,
            parentGroupId: true,
            parentGroup: { select: { archivedAt: true } },
          },
        },
      },
    });
    return buildStudentMembershipContext(studentId, memberships);
  }

  private async getCuratorAccessibleScope(actor: AuthenticatedUser) {
    if (actor.role === UserRole.CURATOR && actor.curatorProfileId) {
      const assignedList = this.ownership?.getAssignedStudentIds
        ? await this.ownership.getAssignedStudentIds(actor.curatorProfileId, false)
        : [];
      return this.buildStaffGroupScope(actor, assignedList);
    }
    if (actor.role === UserRole.MENTOR && actor.mentorProfileId) {
      const assignedList = this.ownership?.getMentorAssignedStudentIds
        ? await this.ownership.getMentorAssignedStudentIds(actor.mentorProfileId)
        : [];
      return this.buildStaffGroupScope(actor, assignedList);
    }
    return {
      assignedStudentIds: null as Set<string> | null,
      accessibleGroupIds: null as Set<string> | null,
    };
  }

  private async buildStaffGroupScope(
    actor: AuthenticatedUser,
    assignedList: string[],
  ) {
    const assignedStudentIds = new Set(assignedList);

    const [memberGroups, createdLogs] = await Promise.all([
      assignedList.length > 0 && this.prisma.studentGroupMembership?.findMany
        ? this.prisma.studentGroupMembership.findMany({
            where: {
              studentId: { in: assignedList },
              leftAt: null,
              group: { archivedAt: null },
            },
            select: {
              groupId: true,
              group: { select: { parentGroupId: true } },
            },
          })
        : Promise.resolve([]),
      this.prisma.activityLog?.findMany
        ? this.prisma.activityLog.findMany({
            where: {
              actorUserId: actor.id,
              category: 'group',
              actionType: 'STUDENT_GROUP_CREATED',
              entityType: 'student_group',
              entityId: { not: null },
            },
            select: { entityId: true },
          })
        : Promise.resolve([]),
    ]);

    const groupIds = new Set<string>();
    for (const m of memberGroups) {
      groupIds.add(m.groupId);
      if (m.group?.parentGroupId) groupIds.add(m.group.parentGroupId);
    }
    for (const log of createdLogs) {
      if (log.entityId) groupIds.add(log.entityId);
    }

    if (groupIds.size > 0 && this.prisma.studentGroup?.findMany) {
      const childSubgroups = await this.prisma.studentGroup.findMany({
        where: { archivedAt: null, parentGroupId: { in: Array.from(groupIds) } },
        select: { id: true },
      });
      for (const sub of childSubgroups) groupIds.add(sub.id);
    }

    return { assignedStudentIds, accessibleGroupIds: groupIds };
  }

  private formatModuleAccessForStaff(
    mod: any,
    curatorAssignedStudentIds: Set<string> | null,
  ) {
    const groupAccessList = Array.isArray(mod.groupAccess)
      ? mod.groupAccess.filter((ga: any) => !ga.group?.archivedAt)
      : [];
    const studentAccessList = Array.isArray(mod.studentAccess)
      ? mod.studentAccess.filter((sa: any) => !sa.student?.archivedAt)
      : [];

    const groups = groupAccessList
      .filter((ga: any) => !ga.group?.parentGroupId)
      .map((ga: any) => ({
        id: ga.groupId,
        name: ga.group?.name ?? '',
        color: ga.group?.color ?? 'BLUE',
        category: ga.group?.category ?? 'General',
      }));

    const subgroups = groupAccessList
      .filter((ga: any) => Boolean(ga.group?.parentGroupId))
      .map((ga: any) => ({
        id: ga.groupId,
        name: ga.group?.name ?? '',
        color: ga.group?.color ?? 'BLUE',
        category: ga.group?.category ?? 'General',
        parentGroupId: ga.group?.parentGroupId ?? null,
        parentGroupName: ga.group?.parentGroup?.name ?? '',
      }));

    let hiddenStudentsCount = 0;
    let hiddenDeniedStudentsCount = 0;
    const visibleStudents: Array<{
      id: string;
      fullName: string;
      email: string;
      groupNames: string[];
    }> = [];
    const visibleDeniedStudents: Array<{
      id: string;
      fullName: string;
      email: string;
      groupNames: string[];
    }> = [];

    for (const sa of studentAccessList) {
      const isDeny = sa.accessType === LearningAccessOverrideType.DENY;
      if (
        curatorAssignedStudentIds !== null &&
        !curatorAssignedStudentIds.has(sa.studentId)
      ) {
        if (isDeny) {
          hiddenDeniedStudentsCount += 1;
        } else {
          hiddenStudentsCount += 1;
        }
        continue;
      }
      const groupNames = Array.isArray(sa.student?.groupMemberships)
        ? sa.student.groupMemberships
            .filter((m: any) => m.group && !m.group.archivedAt)
            .map((m: any) =>
              m.group.parentGroup?.name
                ? `${m.group.parentGroup.name} — ${m.group.name}`
                : m.group.name,
            )
        : [];
      const mapped = {
        id: sa.studentId,
        fullName: sa.student?.user?.fullName ?? '',
        email: sa.student?.user?.email ?? '',
        groupNames,
      };
      if (isDeny) {
        visibleDeniedStudents.push(mapped);
      } else {
        visibleStudents.push(mapped);
      }
    }

    return {
      mode: mod.accessMode ?? LearningModuleAccessMode.RESTRICTED,
      groupIds: groups.map((g: any) => g.id),
      subgroupIds: subgroups.map((s: any) => s.id),
      studentIds: visibleStudents.map((s) => s.id),
      deniedStudentIds: visibleDeniedStudents.map((s) => s.id),
      groups,
      subgroups,
      students: visibleStudents,
      deniedStudents: visibleDeniedStudents,
      hiddenStudentsCount,
      hiddenDeniedStudentsCount,
    };
  }

  private formatLessonAccessForStaff(
    lesson: any,
    curatorAssignedStudentIds: Set<string> | null,
  ) {
    const formatted = this.formatModuleAccessForStaff(
      {
        ...lesson,
        accessMode: lesson.accessMode ?? LessonAccessMode.INHERIT_MODULE,
      },
      curatorAssignedStudentIds,
    );
    return {
      ...formatted,
      mode: lesson.accessMode ?? LessonAccessMode.INHERIT_MODULE,
    };
  }

  private async validateAndResolveAccessTargets(
    actor: AuthenticatedUser,
    input: {
      accessMode: LearningModuleAccessMode | LessonAccessMode;
      groupIds?: string[];
      subgroupIds?: string[];
      studentIds?: string[];
      deniedStudentIds?: string[];
    },
    existing?: {
      groupIds: string[];
      subgroupIds: string[];
      studentIds: string[];
      deniedStudentIds?: string[];
    },
  ) {
    const isAllStudents = String(input.accessMode) === 'ALL_STUDENTS';

    let rawDeniedStudentIds = Array.from(
      new Set(input.deniedStudentIds ?? existing?.deniedStudentIds ?? []),
    );
    const existingDeniedSet = new Set(existing?.deniedStudentIds ?? []);

    let rawGroupIds = isAllStudents
      ? []
      : Array.from(new Set(input.groupIds ?? existing?.groupIds ?? []));
    let rawSubgroupIds = isAllStudents
      ? []
      : Array.from(new Set(input.subgroupIds ?? existing?.subgroupIds ?? []));
    let rawStudentIds = isAllStudents
      ? []
      : Array.from(new Set(input.studentIds ?? existing?.studentIds ?? []));

    // Ensure no student is simultaneously in allow and deny lists (deny removed if explicitly allowed, or allow removed if denied)
    if (input.deniedStudentIds !== undefined) {
      const denySet = new Set(rawDeniedStudentIds);
      rawStudentIds = rawStudentIds.filter((id) => !denySet.has(id));
    } else if (input.studentIds !== undefined) {
      const allowSet = new Set(rawStudentIds);
      rawDeniedStudentIds = rawDeniedStudentIds.filter((id) => !allowSet.has(id));
    }

    const existingGroupSet = new Set([
      ...(existing?.groupIds ?? []),
      ...(existing?.subgroupIds ?? []),
    ]);
    const existingStudentSet = new Set(existing?.studentIds ?? []);

    if (actor.role === UserRole.CURATOR || actor.role === UserRole.MENTOR) {
      const { assignedStudentIds, accessibleGroupIds } =
        await this.getCuratorAccessibleScope(actor);

      // Validate that curator only adds students assigned to them
      for (const sid of rawStudentIds) {
        if (
          !existingStudentSet.has(sid) &&
          (!assignedStudentIds || !assignedStudentIds.has(sid))
        ) {
          throw new ForbiddenException(
            'Curators can only grant individual module access to their assigned students.',
          );
        }
      }

      for (const sid of rawDeniedStudentIds) {
        if (
          !existingDeniedSet.has(sid) &&
          (!assignedStudentIds || !assignedStudentIds.has(sid))
        ) {
          throw new ForbiddenException(
            'Curators can only manage individual access overrides for their assigned students.',
          );
        }
      }

      // Preserve pre-existing unassigned students that were hidden from curator UI
      if (existing && assignedStudentIds) {
        if (!isAllStudents) {
          for (const prevSid of existing.studentIds) {
            if (!assignedStudentIds.has(prevSid) && !rawStudentIds.includes(prevSid)) {
              rawStudentIds.push(prevSid);
            }
          }
        }
        for (const prevDeniedSid of existing.deniedStudentIds ?? []) {
          if (
            !assignedStudentIds.has(prevDeniedSid) &&
            !rawDeniedStudentIds.includes(prevDeniedSid)
          ) {
            rawDeniedStudentIds.push(prevDeniedSid);
          }
        }
      }

      // Validate that curator only adds groups/subgroups within their scope
      for (const gid of [...rawGroupIds, ...rawSubgroupIds]) {
        if (
          !existingGroupSet.has(gid) &&
          (!accessibleGroupIds || !accessibleGroupIds.has(gid))
        ) {
          throw new ForbiddenException(
            'Curators can only grant module access to groups or subgroups within their scope.',
          );
        }
      }
    }

    const combinedGroupIds = Array.from(
      new Set([...rawGroupIds, ...rawSubgroupIds]),
    );
    if (combinedGroupIds.length > 0 && this.prisma.studentGroup?.findMany) {
      const foundGroups = await this.prisma.studentGroup.findMany({
        where: { id: { in: combinedGroupIds }, archivedAt: null },
        select: { id: true, parentGroupId: true },
      });
      const foundById = new Map(foundGroups.map((g) => [g.id, g]));

      for (const gid of rawGroupIds) {
        const g = foundById.get(gid);
        if (!g) {
          throw new BadRequestException(`Student group "${gid}" not found or archived.`);
        }
        if (g.parentGroupId) {
          throw new BadRequestException(
            `Group "${gid}" is a subgroup; pass it in subgroupIds instead.`,
          );
        }
      }

      for (const sgid of rawSubgroupIds) {
        const sg = foundById.get(sgid);
        if (!sg) {
          throw new BadRequestException(`Subgroup "${sgid}" not found or archived.`);
        }
        if (!sg.parentGroupId) {
          throw new BadRequestException(
            `Group "${sgid}" is a main group; pass it in groupIds instead.`,
          );
        }
      }
    }

    const allReferencedStudents = Array.from(
      new Set([...rawStudentIds, ...rawDeniedStudentIds]),
    );
    if (allReferencedStudents.length > 0 && this.prisma.studentProfile?.findMany) {
      const foundStudents = await this.prisma.studentProfile.findMany({
        where: { id: { in: allReferencedStudents }, archivedAt: null },
        select: { id: true },
      });
      const foundSet = new Set(foundStudents.map((s) => s.id));
      for (const sid of allReferencedStudents) {
        if (!foundSet.has(sid)) {
          throw new BadRequestException(`Student "${sid}" not found or archived.`);
        }
      }
    }

    return {
      allGroupIds: combinedGroupIds,
      studentIds: rawStudentIds,
      deniedStudentIds: rawDeniedStudentIds,
    };
  }

  private async loadFullTree(
    includeArchived: boolean,
    options?: { archivedOnly?: boolean; forStaff?: boolean },
  ) {
    const archivedOnly = Boolean(options?.archivedOnly);
    const forStaff = Boolean(options?.forStaff);

    const moduleWhere: Prisma.LearningModuleWhereInput = archivedOnly
      ? { archivedAt: { not: null } }
      : includeArchived
        ? {}
        : forStaff
          ? { archivedAt: null }
          : { archivedAt: null, isActive: true };

    const stageWhere: Prisma.LearningStageWhereInput =
      archivedOnly || includeArchived ? {} : { archivedAt: null };

    const lessonWhere: Prisma.VideoLessonWhereInput =
      archivedOnly || includeArchived
        ? {}
        : forStaff
          ? { archivedAt: null }
          : { archivedAt: null, isActive: true };

    const modules = await this.prisma.learningModule.findMany({
      where: moduleWhere,
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      include: {
        createdBy: { select: SAFE_USER_SELECT },
        ...MODULE_ACCESS_INCLUDE,
        stages: {
          where: stageWhere,
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
          include: {
            ...STAFF_ACCESS_INCLUDE,
            lessons: {
              where: lessonWhere,
              orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
              include: {
                ...LESSON_ACCESS_INCLUDE,
                videos: {
                  orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
                },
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
   * Computes flattened active lesson sequence, accessible modules, video-part progress,
   * and sequential unlock states for a student.
   * Restricted modules and closed lessons are excluded BEFORE computing sequential unlocking
   * so restricted/closed items never leak or block accessible lessons.
   */
  private async getStudentLessonStateMap(studentId: string) {
    const [activeTree, studentCtx] = await Promise.all([
      this.loadFullTree(false, { forStaff: false }),
      this.getStudentMembershipContext(studentId),
    ]);

    const accessibleModules: any[] = [];
    for (const mod of activeTree) {
      const modAccess = evaluateModuleAccessForStudent(
        studentCtx,
        mod as unknown as ModuleAccessRuleSource,
      );

      const filteredStages: any[] = [];
      let hasAnyAccessibleLesson = false;

      for (const stage of mod.stages ?? []) {
        const accessibleStageLessons = (stage.lessons ?? []).filter((lesson: any) =>
          evaluateLessonAccessForStudent(
            studentCtx,
            lesson as unknown as LessonAccessRuleSource,
            mod as unknown as ModuleAccessRuleSource,
          ).hasAccess,
        );
        if (accessibleStageLessons.length > 0) {
          hasAnyAccessibleLesson = true;
          filteredStages.push({
            ...stage,
            lessons: accessibleStageLessons,
          });
        } else if (modAccess.hasAccess) {
          filteredStages.push({
            ...stage,
            lessons: [],
          });
        }
      }

      if (modAccess.hasAccess || hasAnyAccessibleLesson) {
        accessibleModules.push({
          ...mod,
          stages: filteredStages,
        });
      }
    }

    const activeLessons: Array<{
      id: string;
      stageId: string;
      moduleId: string;
      title: string;
      externalVideoUrl: string | null;
      durationMinutes: number | null;
      videos: any[];
      quiz: {
        id: string;
        isRequired: boolean;
        questionsCount: number;
      } | null;
    }> = [];

    for (const mod of accessibleModules) {
      for (const stage of mod.stages) {
        for (const lesson of stage.lessons) {
          activeLessons.push({
            id: lesson.id,
            stageId: stage.id,
            moduleId: mod.id,
            title: lesson.title,
            externalVideoUrl: lesson.externalVideoUrl,
            durationMinutes: lesson.durationMinutes,
            videos: normalizeLessonVideos(lesson),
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

    const [progresses, videoProgresses, attempts] = await Promise.all([
      this.prisma.videoLessonProgress.findMany({
        where: { studentId },
      }),
      this.prisma.lessonVideoProgress?.findMany
        ? this.prisma.lessonVideoProgress.findMany({
            where: { studentId },
          })
        : Promise.resolve([]),
      this.prisma.quizAttempt.findMany({
        where: { studentId },
        orderBy: [{ submittedAt: 'desc' }],
      }),
    ]);

    const progressMap = new Map(progresses.map((p) => [p.lessonId, p]));
    const videoProgressMap = new Map(videoProgresses.map((vp) => [vp.videoId, vp]));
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
      studentCtx,
      accessibleModules,
      activeLessons,
      progressMap,
      videoProgressMap,
      attemptsByQuiz,
      lockMap,
    };
  }

  private sanitizeQuizForStudent(
    quiz: any,
    attemptsForQuiz: any[],
    isLocked: boolean,
    quizUnlocked = true,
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

    const canAccessQuestions = !isLocked && quizUnlocked;

    return {
      id: quiz.id,
      lessonId: quiz.lessonId,
      title: quiz.title,
      description: quiz.description,
      passingScorePercent: quiz.passingScorePercent,
      maxAttempts: quiz.maxAttempts,
      retryCooldownMinutes: quiz.retryCooldownMinutes,
      isRequired: quiz.isRequired,
      isUnlocked: canAccessQuestions,
      unlockReason: canAccessQuestions
        ? null
        : isLocked
          ? 'Lesson is locked.'
          : 'Complete all video parts in this lesson to unlock the quiz.',
      questionCount: quiz.questions.length,
      questions: canAccessQuestions
        ? quiz.questions.map((q: any) => ({
            id: q.id,
            prompt: q.prompt,
            options: Array.isArray(q.options) ? q.options : [],
            sortOrder: q.sortOrder,
          }))
        : [],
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

  private mapModuleForStaff(
    mod: any,
    curatorAssignedStudentIds: Set<string> | null,
    includeStaffAccess = false,
  ) {
    return {
      id: mod.id,
      title: mod.title,
      description: mod.description,
      sortOrder: mod.sortOrder,
      isActive: mod.isActive,
      accessMode: mod.accessMode ?? LearningModuleAccessMode.RESTRICTED,
      access: this.formatModuleAccessForStaff(mod, curatorAssignedStudentIds),
      ...(includeStaffAccess
        ? { staffAccess: this.formatStaffAccess(mod.staffAccess) }
        : {}),
      archivedAt: mod.archivedAt,
      createdById: mod.createdById,
      createdBy: mod.createdBy,
      createdAt: mod.createdAt,
      updatedAt: mod.updatedAt,
      stages: (mod.stages ?? []).map((st: any) => ({
        ...st,
        ...(includeStaffAccess
          ? { staffAccess: this.formatStaffAccess(st.staffAccess) }
          : { staffAccess: undefined }),
        lessons: (st.lessons ?? []).map((l: any) => {
          const videos = normalizeLessonVideos(l).map((v) => ({
            ...v,
            security: this.providers.inspectVideoSecurity(v.externalVideoUrl),
          }));
          const {
            studentAccess: _rawStudentAccess,
            groupAccess: _rawGroupAccess,
            staffAccess: _rawStaffAccess,
            ...safeLesson
          } = l;
          return {
            ...safeLesson,
            accessMode: l.accessMode ?? LessonAccessMode.INHERIT_MODULE,
            access: this.formatLessonAccessForStaff(l, curatorAssignedStudentIds),
            ...(includeStaffAccess
              ? { staffAccess: this.formatStaffAccess(_rawStaffAccess) }
              : {}),
            videos,
            videoCount: videos.length,
            isLocked: false,
            lockReason: null,
          };
        }),
      })),
    };
  }

  private mapModuleForStudent(
    mod: any,
    state: {
      progressMap: Map<string, any>;
      videoProgressMap: Map<string, any>;
      attemptsByQuiz: Map<string, any[]>;
      lockMap: Map<
        string,
        { isLocked: boolean; lockReason: string | null; sequenceIndex: number }
      >;
    },
  ) {
    return {
      id: mod.id,
      title: mod.title,
      description: mod.description,
      sortOrder: mod.sortOrder,
      isActive: mod.isActive,
      stages: (mod.stages ?? []).map((st: any) => ({
        id: st.id,
        moduleId: st.moduleId,
        title: st.title,
        description: st.description,
        sortOrder: st.sortOrder,
        lessons: (st.lessons ?? []).map((lesson: any) => {
          const lockState = state.lockMap.get(lesson.id) ?? {
            isLocked: true,
            lockReason: 'Lesson is currently unavailable.',
            sequenceIndex: -1,
          };
          const prog = state.progressMap.get(lesson.id) ?? null;
          const quizAttempts = lesson.quiz
            ? state.attemptsByQuiz.get(lesson.quiz.id) ?? []
            : [];
          const { videos, videoProgress } = computeLessonVideoProgressState(
            lesson,
            state.videoProgressMap,
            prog,
            lockState.isLocked,
          );

          return {
            id: lesson.id,
            stageId: lesson.stageId,
            title: lesson.title,
            description: lesson.description,
            hasVideo: videos.length > 0,
            playbackProtected: true,
            durationMinutes: lesson.durationMinutes,
            sortOrder: lesson.sortOrder,
            isLocked: lockState.isLocked,
            lockReason: lockState.lockReason,
            sequenceIndex: lockState.sequenceIndex,
            videos,
            videoCount: videos.length,
            videoProgress,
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
              videoProgress.quizUnlocked,
            ),
          };
        }),
      })),
    };
  }

  async getCurriculum(actor: AuthenticatedUser, query: ListModulesQueryDto) {
    const includeArchived =
      actor.role === UserRole.ADMIN && Boolean(query.includeArchived);
    const archivedOnly =
      actor.role === UserRole.ADMIN && Boolean(query.archivedOnly);

    if (actor.role === UserRole.ADMIN) {
      const [modules, archivedModulesCount] = await Promise.all([
        this.loadFullTree(includeArchived, { archivedOnly, forStaff: true }),
        this.prisma.learningModule?.count
          ? this.prisma.learningModule.count({
              where: { archivedAt: { not: null } },
            })
          : Promise.resolve(0),
      ]);
      return {
        archivedModulesCount,
        modules: modules.map((mod) =>
          this.mapModuleForStaff(mod, null, true),
        ),
      };
    }

    if (this.isRestrictedStaff(actor)) {
      const [allModules, scope] = await Promise.all([
        this.loadFullTree(false, { archivedOnly: false, forStaff: false }),
        this.getCuratorAccessibleScope(actor),
      ]);
      const authorizedModules = filterCurriculumTreeForStaff(
        actor.id,
        allModules,
      );
      return {
        archivedModulesCount: 0,
        modules: authorizedModules.map((mod) =>
          this.mapModuleForStaff(mod, scope.assignedStudentIds, false),
        ),
      };
    }

    if (!actor.studentProfileId) {
      throw new ForbiddenException('Student profile is not linked.');
    }

    const state = await this.getStudentLessonStateMap(actor.studentProfileId);

    return {
      modules: state.accessibleModules.map((mod) =>
        this.mapModuleForStudent(mod, state),
      ),
    };
  }

  async getModuleById(actor: AuthenticatedUser, moduleId: string) {
    const isAdmin = actor.role === UserRole.ADMIN;
    const mod = await this.prisma.learningModule.findUnique({
      where: { id: moduleId },
      include: {
        createdBy: { select: SAFE_USER_SELECT },
        ...MODULE_ACCESS_INCLUDE,
        stages: {
          where: isAdmin ? {} : { archivedAt: null },
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
          include: {
            ...STAFF_ACCESS_INCLUDE,
            lessons: {
              where: isAdmin ? {} : { archivedAt: null, isActive: true },
              orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
              include: {
                ...LESSON_ACCESS_INCLUDE,
                videos: {
                  orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
                },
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

    if (!mod) {
      throw new NotFoundException('Learning module not found.');
    }

    if (isAdmin) {
      return this.mapModuleForStaff(mod, null, true);
    }

    if (this.isRestrictedStaff(actor)) {
      if (mod.archivedAt || !mod.isActive) {
        throw new NotFoundException('Learning module is not available.');
      }
      const authorized = filterCurriculumTreeForStaff(actor.id, [mod]);
      if (authorized.length === 0) {
        throw new ForbiddenException(
          'You do not have access to this learning module.',
        );
      }
      const scope = await this.getCuratorAccessibleScope(actor);
      return this.mapModuleForStaff(
        authorized[0],
        scope.assignedStudentIds,
        false,
      );
    }

    if (!actor.studentProfileId) {
      throw new ForbiddenException('Student profile is not linked.');
    }

    if (mod.archivedAt || !mod.isActive) {
      throw new NotFoundException('Learning module is not available.');
    }

    const studentCtx = await this.getStudentMembershipContext(
      actor.studentProfileId,
    );
    const accessCheck = evaluateModuleAccessForStudent(
      studentCtx,
      mod as unknown as ModuleAccessRuleSource,
    );
    const filteredStages: any[] = [];
    let hasAnyAccessibleLesson = false;
    for (const stage of mod.stages ?? []) {
      const accessibleLessons = (stage.lessons ?? []).filter((lesson: any) =>
        evaluateLessonAccessForStudent(
          studentCtx,
          lesson as unknown as LessonAccessRuleSource,
          mod as unknown as ModuleAccessRuleSource,
        ).hasAccess,
      );
      if (accessibleLessons.length > 0) {
        hasAnyAccessibleLesson = true;
        filteredStages.push({ ...stage, lessons: accessibleLessons });
      } else if (accessCheck.hasAccess) {
        filteredStages.push({ ...stage, lessons: [] });
      }
    }

    if (!accessCheck.hasAccess && !hasAnyAccessibleLesson) {
      throw new ForbiddenException(
        'You do not have access to this learning module.',
      );
    }

    const state = await this.getStudentLessonStateMap(actor.studentProfileId);
    return this.mapModuleForStudent({ ...mod, stages: filteredStages }, state);
  }

  async getModuleStages(actor: AuthenticatedUser, moduleId: string) {
    const mod = await this.getModuleById(actor, moduleId);
    return {
      moduleId: mod.id,
      moduleTitle: mod.title,
      stages: mod.stages,
    };
  }

  async getLessonById(actor: AuthenticatedUser, lessonId: string) {
    const lesson = await this.prisma.videoLesson.findUnique({
      where: { id: lessonId },
      include: {
        ...LESSON_ACCESS_INCLUDE,
        videos: {
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
        },
        stage: {
          include: {
            ...STAFF_ACCESS_INCLUDE,
            module: {
              include: {
                ...MODULE_ACCESS_INCLUDE,
              },
            },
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

    if (actor.role === UserRole.ADMIN) {
      const videos = normalizeLessonVideos(lesson).map((v) => ({
        ...v,
        security: this.providers.inspectVideoSecurity(v.externalVideoUrl),
      }));
      return {
        ...lesson,
        accessMode: (lesson as any).accessMode ?? LessonAccessMode.INHERIT_MODULE,
        access: this.formatLessonAccessForStaff(lesson, null),
        staffAccess: this.formatStaffAccess((lesson as any).staffAccess),
        videos,
        videoCount: videos.length,
        isLocked: false,
        lockReason: null,
      };
    }

    if (this.isRestrictedStaff(actor)) {
      if (
        lesson.archivedAt ||
        !lesson.isActive ||
        lesson.stage.archivedAt ||
        lesson.stage.module.archivedAt ||
        !lesson.stage.module.isActive
      ) {
        throw new NotFoundException('Video lesson is not available.');
      }
      this.assertStaffCanAccessLesson(
        actor,
        lesson,
        lesson.stage,
        lesson.stage.module,
      );
      const scope = await this.getCuratorAccessibleScope(actor);
      const videos = normalizeLessonVideos(lesson).map((v) => ({
        ...v,
        security: this.providers.inspectVideoSecurity(v.externalVideoUrl),
      }));
      const {
        studentAccess: _rawLessonStudentAccess,
        groupAccess: _rawLessonGroupAccess,
        staffAccess: _rawLessonStaffAccess,
        stage: rawStage,
        ...safeLesson
      } = lesson as any;
      const {
        staffAccess: _rawStageStaffAccess,
        module: rawStageModule,
        ...safeStage
      } = rawStage ?? {};
      const {
        studentAccess: _rawModStudentAccess,
        groupAccess: _rawModGroupAccess,
        staffAccess: _rawModStaffAccess,
        ...safeMod
      } = rawStageModule ?? {};
      return {
        ...safeLesson,
        stage: rawStage
          ? {
              ...safeStage,
              module: rawStageModule ? safeMod : undefined,
            }
          : undefined,
        accessMode: (lesson as any).accessMode ?? LessonAccessMode.INHERIT_MODULE,
        access: this.formatLessonAccessForStaff(lesson, scope.assignedStudentIds),
        videos,
        videoCount: videos.length,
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

    const state = await this.getStudentLessonStateMap(actor.studentProfileId);
    const accessCheck = evaluateLessonAccessForStudent(
      state.studentCtx,
      lesson as unknown as LessonAccessRuleSource,
      lesson.stage.module as unknown as ModuleAccessRuleSource,
    );
    if (!accessCheck.hasAccess) {
      throw new ForbiddenException(
        'You do not have access to this learning module or video lesson.',
      );
    }

    const lockState = state.lockMap.get(lesson.id);
    if (!lockState || lockState.isLocked) {
      throw new ForbiddenException(
        lockState?.lockReason ||
          'This lesson is locked until you pass the previous lesson quiz.',
      );
    }

    const prog = state.progressMap.get(lesson.id) ?? null;
    const quizAttempts = lesson.quiz
      ? state.attemptsByQuiz.get(lesson.quiz.id) ?? []
      : [];
    const { videos, videoProgress } = computeLessonVideoProgressState(
      lesson,
      state.videoProgressMap,
      prog,
      false,
    );

    return {
      id: lesson.id,
      stageId: lesson.stageId,
      title: lesson.title,
      description: lesson.description,
      hasVideo: videos.length > 0,
      playbackProtected: true,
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
      videos,
      videoCount: videos.length,
      videoProgress,
      progress: prog ?? {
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
        false,
        videoProgress.quizUnlocked,
      ),
    };
  }

  /**
   * Authorizes video playback on the backend and issues a short-lived signed playback session.
   *
   * Security guarantees:
   * - Never returns permanent original video URLs (`externalVideoUrl`) to students.
   * - Enforces authentication, role, active student status, module/lesson group & individual
   *   access rules, sequential lesson unlock, and sequential multi-video unlock.
   * - Caches authorization decisions in Redis (with O(1) epoch invalidation on any access change
   *   or revocation) so repeat playback starts are fast while revoked access is blocked immediately.
   * - Preserves full ADMIN and active CURATOR preview capabilities.
   */
  async requestVideoPlayback(
    actor: AuthenticatedUser,
    lessonId: string,
    dto: RequestVideoPlaybackDto = {},
    requestOrigin?: string | null,
  ): Promise<PlaybackSessionResponse> {
    if (actor.role === UserRole.ADMIN) {
      const lesson = await this.prisma.videoLesson.findUnique({
        where: { id: lessonId },
        include: {
          videos: {
            orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
          },
        },
      });
      if (!lesson) {
        throw new NotFoundException('Video lesson not found.');
      }

      const parts = normalizeLessonVideos(lesson);
      if (parts.length === 0) {
        throw new NotFoundException('No video is configured for this lesson.');
      }

      const targetPart = dto.videoId
        ? parts.find((p) => p.id === dto.videoId)
        : parts[0];
      if (!targetPart) {
        throw new BadRequestException(
          'The specified videoId does not belong to this lesson.',
        );
      }

      const playbackSession = this.providers.createPlaybackSession({
        actor,
        lessonId: lesson.id,
        videoId: targetPart.id,
        sourceUrl: targetPart.externalVideoUrl,
        requestOrigin,
      });
      const subtitles = await this.fetchSubtitlesSummaryForPlayback(
        lesson.id,
        targetPart.id,
      );
      return {
        ...playbackSession,
        subtitles,
      };
    }

    if (this.isRestrictedStaff(actor)) {
      await this.assertCanManageCurriculum(actor);

      const staffCacheKey = `staff:${actor.id}`;
      const videoKey = dto.videoId ?? 'default';
      const cachedLookup = this.accessCache
        ? await this.accessCache.getDecision(staffCacheKey, lessonId, videoKey)
        : null;

      if (cachedLookup?.decision) {
        const cached = cachedLookup.decision;
        if (!cached.authorized) {
          if (cached.statusCode === 404) {
            throw new NotFoundException(
              cached.reason || 'Video lesson is not available.',
            );
          }
          throw new ForbiddenException(
            cached.reason ||
              'You do not have access to this learning module or video lesson.',
          );
        }
        if (cached.sourceUrl && cached.videoId) {
          const playbackSession = this.providers.createPlaybackSession({
            actor,
            lessonId: cached.lessonId,
            videoId: cached.videoId,
            sourceUrl: cached.sourceUrl,
            requestOrigin,
          });
          const subtitles = await this.fetchSubtitlesSummaryForPlayback(
            cached.lessonId,
            cached.videoId,
          );
          return {
            ...playbackSession,
            subtitles,
          };
        }
      }

      const epochSnapshot = cachedLookup?.epoch ?? null;
      const cacheStaffDeny = async (
        statusCode: 403 | 404,
        reason: string,
      ): Promise<never> => {
        if (this.accessCache && epochSnapshot) {
          await this.accessCache.setDecision(
            staffCacheKey,
            lessonId,
            videoKey,
            {
              authorized: false,
              statusCode,
              reason,
              lessonId,
              cachedAt: Date.now(),
            },
            epochSnapshot,
          );
        }
        if (statusCode === 404) throw new NotFoundException(reason);
        throw new ForbiddenException(reason);
      };

      const lesson = await this.prisma.videoLesson.findUnique({
        where: { id: lessonId },
        include: {
          ...STAFF_ACCESS_INCLUDE,
          videos: {
            orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
          },
          stage: {
            include: {
              ...STAFF_ACCESS_INCLUDE,
              module: {
                include: {
                  ...STAFF_ACCESS_INCLUDE,
                },
              },
            },
          },
        },
      });
      if (
        !lesson ||
        lesson.archivedAt ||
        !lesson.isActive ||
        lesson.stage?.archivedAt ||
        lesson.stage?.module?.archivedAt ||
        lesson.stage?.module?.isActive === false
      ) {
        await cacheStaffDeny(404, 'Video lesson is not available.');
      }

      const staffEval = evaluateLessonAccessForStaff(
        actor.id,
        lesson as any,
        (lesson as any).stage,
        (lesson as any).stage?.module,
      );
      if (!staffEval.hasAccess) {
        await cacheStaffDeny(
          403,
          'You do not have access to this learning module or video lesson.',
        );
      }

      const parts = normalizeLessonVideos(lesson!);
      if (parts.length === 0) {
        await cacheStaffDeny(404, 'No video is configured for this lesson.');
      }

      const targetPart = dto.videoId
        ? parts.find((p) => p.id === dto.videoId)
        : parts[0];
      if (!targetPart) {
        throw new BadRequestException(
          'The specified videoId does not belong to this lesson.',
        );
      }

      if (this.accessCache && epochSnapshot) {
        await this.accessCache.setDecision(
          staffCacheKey,
          lesson!.id,
          videoKey,
          {
            authorized: true,
            lessonId: lesson!.id,
            moduleId: (lesson as any).stage?.module?.id,
            videoId: targetPart.id,
            sourceUrl: targetPart.externalVideoUrl,
            cachedAt: Date.now(),
          },
          epochSnapshot,
        );
      }

      const playbackSession = this.providers.createPlaybackSession({
        actor,
        lessonId: lesson!.id,
        videoId: targetPart.id,
        sourceUrl: targetPart.externalVideoUrl,
        requestOrigin,
      });
      const subtitles = await this.fetchSubtitlesSummaryForPlayback(
        lesson!.id,
        targetPart.id,
      );
      return {
        ...playbackSession,
        subtitles,
      };
    }

    if (actor.role !== UserRole.STUDENT || !actor.studentProfileId) {
      throw new ForbiddenException('Student profile is not linked.');
    }

    const studentId = actor.studentProfileId;
    const videoKey = dto.videoId ?? 'default';

    // 1. Check Redis/epoch-versioned authorization cache first (instant hit on repeat start, 0 DB queries)
    const cachedLookup = this.accessCache
      ? await this.accessCache.getDecision(studentId, lessonId, videoKey)
      : null;

    if (cachedLookup?.decision) {
      const cached = cachedLookup.decision;
      if (!cached.authorized) {
        if (cached.statusCode === 404) {
          throw new NotFoundException(
            cached.reason || 'Video lesson is not available.',
          );
        }
        throw new ForbiddenException(
          cached.reason ||
            'You do not have access to this learning module or video lesson.',
        );
      }
      if (cached.sourceUrl && cached.videoId) {
        const playbackSession = this.providers.createPlaybackSession({
          actor,
          lessonId: cached.lessonId,
          videoId: cached.videoId,
          sourceUrl: cached.sourceUrl,
          requestOrigin,
        });
        const subtitles = await this.fetchSubtitlesSummaryForPlayback(
          cached.lessonId,
          cached.videoId,
        );
        return {
          ...playbackSession,
          subtitles,
        };
      }
    }

    const epochSnapshot = cachedLookup?.epoch ?? null;

    const cacheAndDeny = async (
      statusCode: 403 | 404,
      reason: string,
    ): Promise<never> => {
      if (this.accessCache && epochSnapshot) {
        const decision: CachedPlaybackAuthzDecision = {
          authorized: false,
          statusCode,
          reason,
          lessonId,
          cachedAt: Date.now(),
        };
        await this.accessCache.setDecision(
          studentId,
          lessonId,
          videoKey,
          decision,
          epochSnapshot,
        );
      }
      if (statusCode === 404) {
        throw new NotFoundException(reason);
      }
      throw new ForbiddenException(reason);
    };

    // 2. Verify active student status when studentProfile lookup is available
    if (this.prisma.studentProfile?.findUnique) {
      const studentProfile = await this.prisma.studentProfile.findUnique({
        where: { id: studentId },
        select: { id: true, status: true, archivedAt: true },
      });
      if (
        studentProfile === null ||
        (studentProfile &&
          (studentProfile.archivedAt ||
            studentProfile.status !== StudentStatus.ACTIVE))
      ) {
        await cacheAndDeny(
          403,
          'Active student account is required to watch video lessons.',
        );
      }
    }

    // 3. Load lesson, parent module/stage, and access rules
    const lesson = await this.prisma.videoLesson.findUnique({
      where: { id: lessonId },
      include: {
        ...LESSON_ACCESS_INCLUDE,
        videos: {
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
        },
        stage: {
          include: {
            module: {
              include: {
                ...MODULE_ACCESS_INCLUDE,
              },
            },
          },
        },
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
      await cacheAndDeny(404, 'Video lesson is not available.');
    }

    // 4. Verify module & lesson access (group, subgroup, individual ALLOW/DENY) and sequential unlock
    const state = await this.getStudentLessonStateMap(studentId);
    const accessCheck = evaluateLessonAccessForStudent(
      state.studentCtx,
      lesson! as unknown as LessonAccessRuleSource,
      lesson!.stage.module as unknown as ModuleAccessRuleSource,
    );
    if (!accessCheck.hasAccess) {
      await cacheAndDeny(
        403,
        'You do not have access to this learning module or video lesson.',
      );
    }

    const lockState = state.lockMap.get(lesson!.id);
    if (!lockState || lockState.isLocked) {
      await cacheAndDeny(
        403,
        lockState?.lockReason ||
          'This lesson is locked until you pass the previous lesson quiz.',
      );
    }

    // 5. Verify requested video part exists and is sequentially unlocked
    const rawParts = normalizeLessonVideos(lesson!);
    if (rawParts.length === 0) {
      await cacheAndDeny(404, 'No video is configured for this lesson.');
    }

    const prog = state.progressMap.get(lesson!.id) ?? null;
    const { videos: partStates } = computeLessonVideoProgressState(
      lesson!,
      state.videoProgressMap,
      prog,
      false,
    );

    const targetPartState = dto.videoId
      ? partStates.find((v) => v.id === dto.videoId)
      : partStates.find((v) => !v.isLocked) ?? partStates[0];

    if (!targetPartState) {
      throw new BadRequestException(
        'The specified videoId does not belong to this lesson.',
      );
    }

    if (targetPartState.isLocked) {
      await cacheAndDeny(
        403,
        targetPartState.lockReason ||
          'Complete the previous video part to unlock this video.',
      );
    }

    const rawPart = rawParts.find((p) => p.id === targetPartState.id);
    if (!rawPart?.externalVideoUrl) {
      await cacheAndDeny(404, 'No video source is available for this part.');
    }

    // 6. Store race-safe cached authorization decision in Redis/memory
    if (this.accessCache && epochSnapshot) {
      const decision: CachedPlaybackAuthzDecision = {
        authorized: true,
        lessonId: lesson!.id,
        moduleId: lesson!.stage.module.id,
        videoId: rawPart!.id,
        sourceUrl: rawPart!.externalVideoUrl,
        cachedAt: Date.now(),
      };
      await this.accessCache.setDecision(
        studentId,
        lesson!.id,
        videoKey,
        decision,
        epochSnapshot,
      );
    }

    // 7. Issue short-lived signed playback session (never includes raw permanent URL)
    const playbackSession = this.providers.createPlaybackSession({
      actor,
      lessonId: lesson!.id,
      videoId: rawPart!.id,
      sourceUrl: rawPart!.externalVideoUrl,
      requestOrigin,
    });
    const subtitles = await this.fetchSubtitlesSummaryForPlayback(
      lesson!.id,
      rawPart!.id,
    );
    return {
      ...playbackSession,
      subtitles,
    };
  }

  // -------------------------------------------------------------------------
  // ADMIN / CURATOR AUTHORING
  // -------------------------------------------------------------------------

  async createModule(actor: AuthenticatedUser, dto: CreateLearningModuleDto) {
    await this.assertCanManageCurriculum(actor);

    if (!dto.accessMode) {
      throw new BadRequestException(
        'Explicit access configuration (accessMode) is required when creating a module.',
      );
    }

    const resolvedAccess = await this.validateAndResolveAccessTargets(actor, {
      accessMode: dto.accessMode,
      groupIds: dto.groupIds ?? [],
      subgroupIds: dto.subgroupIds ?? [],
      studentIds: dto.studentIds ?? [],
      deniedStudentIds: dto.deniedStudentIds ?? [],
    });

    const staffUserIdsToGrant =
      actor.role === UserRole.ADMIN && dto.staffUserIds !== undefined
        ? await this.resolveAndValidateStaffUserIds({
            staffUserIds: dto.staffUserIds,
          })
        : this.isRestrictedStaff(actor)
          ? [actor.id]
          : [];

    const mod = await this.prisma.$transaction(async (tx) => {
      const sortOrder =
        dto.sortOrder ?? (await tx.learningModule.count()) + 1;
      const created = await tx.learningModule.create({
        data: {
          title: dto.title.trim(),
          description: dto.description?.trim() || null,
          sortOrder,
          isActive: dto.isActive ?? true,
          accessMode: dto.accessMode,
          createdById: actor.id,
        },
      });

      if (
        dto.accessMode === LearningModuleAccessMode.RESTRICTED &&
        resolvedAccess.allGroupIds.length > 0 &&
        tx.learningModuleGroupAccess?.createMany
      ) {
        await tx.learningModuleGroupAccess.createMany({
          data: resolvedAccess.allGroupIds.map((groupId) => ({
            moduleId: created.id,
            groupId,
          })),
          skipDuplicates: true,
        });
      }

      const studentRowsToCreate = [
        ...(dto.accessMode === LearningModuleAccessMode.RESTRICTED
          ? resolvedAccess.studentIds.map((studentId) => ({
              moduleId: created.id,
              studentId,
              accessType: LearningAccessOverrideType.ALLOW,
            }))
          : []),
        ...resolvedAccess.deniedStudentIds.map((studentId) => ({
          moduleId: created.id,
          studentId,
          accessType: LearningAccessOverrideType.DENY,
        })),
      ];

      if (
        studentRowsToCreate.length > 0 &&
        tx.learningModuleStudentAccess?.createMany
      ) {
        await tx.learningModuleStudentAccess.createMany({
          data: studentRowsToCreate,
          skipDuplicates: true,
        });
      }

      if (
        staffUserIdsToGrant.length > 0 &&
        tx.learningModuleStaffAccess?.createMany
      ) {
        await tx.learningModuleStaffAccess.createMany({
          data: staffUserIdsToGrant.map((userId) => ({
            moduleId: created.id,
            userId,
            grantedById: actor.id,
          })),
          skipDuplicates: true,
        });
      }

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          category: 'learning',
          actionType: 'LEARNING_MODULE_CREATED',
          actionDescription: `${actor.fullName} created learning module "${created.title}" (${dto.accessMode})`,
          entityType: 'learning_module',
          entityId: created.id,
          metadata: {
            accessMode: dto.accessMode,
            groupAccessCount: resolvedAccess.allGroupIds.length,
            studentAccessCount: resolvedAccess.studentIds.length,
          },
        },
      });

      if (tx.learningModule.findUnique) {
        const reloaded = await tx.learningModule.findUnique({
          where: { id: created.id },
          include: {
            createdBy: { select: SAFE_USER_SELECT },
            ...MODULE_ACCESS_INCLUDE,
          },
        });
        if (reloaded) return reloaded;
      }

      return created;
    });

    await this.accessCache?.invalidateGlobalAccess();
    const scope = await this.getCuratorAccessibleScope(actor);
    return {
      ...mod,
      access: this.formatModuleAccessForStaff(mod, scope.assignedStudentIds),
    };
  }

  async updateModule(
    actor: AuthenticatedUser,
    moduleId: string,
    dto: UpdateLearningModuleDto,
  ) {
    await this.assertCanManageCurriculum(actor);
    const existing = await this.prisma.learningModule.findUnique({
      where: { id: moduleId },
      include: {
        ...MODULE_ACCESS_INCLUDE,
      },
    });
    if (!existing) throw new NotFoundException('Learning module not found.');
    this.assertStaffCanAccessModule(actor, existing);

    const staffAccessProvided =
      actor.role === UserRole.ADMIN && dto.staffUserIds !== undefined;
    const resolvedStaffUserIds = staffAccessProvided
      ? await this.resolveAndValidateStaffUserIds({
          staffUserIds: dto.staffUserIds,
        })
      : null;

    const accessFieldsProvided =
      dto.accessMode !== undefined ||
      dto.groupIds !== undefined ||
      dto.subgroupIds !== undefined ||
      dto.studentIds !== undefined ||
      dto.deniedStudentIds !== undefined;

    let nextAccessMode = existing.accessMode;
    let resolvedAccess: {
      allGroupIds: string[];
      studentIds: string[];
      deniedStudentIds: string[];
    } | null = null;

    if (accessFieldsProvided) {
      nextAccessMode = dto.accessMode ?? existing.accessMode;
      const existingMainGroupIds = (existing.groupAccess ?? [])
        .filter((ga: any) => !ga.group?.parentGroupId)
        .map((ga: any) => ga.groupId);
      const existingSubgroupIds = (existing.groupAccess ?? [])
        .filter((ga: any) => Boolean(ga.group?.parentGroupId))
        .map((ga: any) => ga.groupId);
      const existingStudentIds = (existing.studentAccess ?? [])
        .filter((sa: any) => sa.accessType !== LearningAccessOverrideType.DENY)
        .map((sa: any) => sa.studentId);
      const existingDeniedStudentIds = (existing.studentAccess ?? [])
        .filter((sa: any) => sa.accessType === LearningAccessOverrideType.DENY)
        .map((sa: any) => sa.studentId);

      resolvedAccess = await this.validateAndResolveAccessTargets(
        actor,
        {
          accessMode: nextAccessMode,
          groupIds: dto.groupIds,
          subgroupIds: dto.subgroupIds,
          studentIds: dto.studentIds,
          deniedStudentIds: dto.deniedStudentIds,
        },
        {
          groupIds: existingMainGroupIds,
          subgroupIds: existingSubgroupIds,
          studentIds: existingStudentIds,
          deniedStudentIds: existingDeniedStudentIds,
        },
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.learningModule.update({
        where: { id: moduleId },
        data: {
          title: dto.title !== undefined ? dto.title.trim() : undefined,
          description:
            dto.description !== undefined
              ? dto.description?.trim() || null
              : undefined,
          sortOrder: dto.sortOrder,
          isActive: dto.isActive,
          accessMode: accessFieldsProvided ? nextAccessMode : undefined,
          archivedAt:
            dto.archived === true
              ? new Date()
              : dto.archived === false
                ? null
                : undefined,
        },
      });

      if (accessFieldsProvided && resolvedAccess) {
        if (tx.learningModuleGroupAccess?.deleteMany) {
          await tx.learningModuleGroupAccess.deleteMany({
            where: { moduleId },
          });
        }
        if (tx.learningModuleStudentAccess?.deleteMany) {
          await tx.learningModuleStudentAccess.deleteMany({
            where: { moduleId },
          });
        }

        if (
          nextAccessMode === LearningModuleAccessMode.RESTRICTED &&
          resolvedAccess.allGroupIds.length > 0 &&
          tx.learningModuleGroupAccess?.createMany
        ) {
          await tx.learningModuleGroupAccess.createMany({
            data: resolvedAccess.allGroupIds.map((groupId) => ({
              moduleId,
              groupId,
            })),
            skipDuplicates: true,
          });
        }

        const studentRowsToCreate = [
          ...(nextAccessMode === LearningModuleAccessMode.RESTRICTED
            ? resolvedAccess.studentIds.map((studentId) => ({
                moduleId,
                studentId,
                accessType: LearningAccessOverrideType.ALLOW,
              }))
            : []),
          ...resolvedAccess.deniedStudentIds.map((studentId) => ({
            moduleId,
            studentId,
            accessType: LearningAccessOverrideType.DENY,
          })),
        ];

        if (
          studentRowsToCreate.length > 0 &&
          tx.learningModuleStudentAccess?.createMany
        ) {
          await tx.learningModuleStudentAccess.createMany({
            data: studentRowsToCreate,
            skipDuplicates: true,
          });
        }
      }

      if (staffAccessProvided && resolvedStaffUserIds !== null) {
        if (tx.learningModuleStaffAccess?.deleteMany) {
          await tx.learningModuleStaffAccess.deleteMany({
            where: { moduleId },
          });
        }
        if (
          resolvedStaffUserIds.length > 0 &&
          tx.learningModuleStaffAccess?.createMany
        ) {
          await tx.learningModuleStaffAccess.createMany({
            data: resolvedStaffUserIds.map((userId) => ({
              moduleId,
              userId,
              grantedById: actor.id,
            })),
            skipDuplicates: true,
          });
        }
      }

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          category: 'learning',
          actionType: accessFieldsProvided
            ? 'LEARNING_MODULE_ACCESS_UPDATED'
            : 'LEARNING_MODULE_UPDATED',
          actionDescription: `${actor.fullName} updated learning module "${saved.title}"`,
          entityType: 'learning_module',
          entityId: saved.id,
          metadata: accessFieldsProvided
            ? {
                accessMode: nextAccessMode,
                groupAccessCount: resolvedAccess?.allGroupIds.length ?? 0,
                studentAccessCount: resolvedAccess?.studentIds.length ?? 0,
              }
            : undefined,
        },
      });

      if (tx.learningModule.findUnique) {
        const reloaded = await tx.learningModule.findUnique({
          where: { id: moduleId },
          include: {
            createdBy: { select: SAFE_USER_SELECT },
            ...MODULE_ACCESS_INCLUDE,
          },
        });
        if (reloaded) return reloaded;
      }

      return saved;
    });

    await this.accessCache?.invalidateGlobalAccess();
    const scope = await this.getCuratorAccessibleScope(actor);
    return {
      ...updated,
      access: this.formatModuleAccessForStaff(updated, scope.assignedStudentIds),
    };
  }

  async restoreModule(actor: AuthenticatedUser, moduleId: string) {
    await this.assertCanManageCurriculum(actor);
    const existing = await this.prisma.learningModule.findUnique({
      where: { id: moduleId },
      include: { ...MODULE_ACCESS_INCLUDE },
    });
    if (!existing) throw new NotFoundException('Learning module not found.');
    this.assertStaffCanAccessModule(actor, existing);

    const restored = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.learningModule.update({
        where: { id: moduleId },
        data: { archivedAt: null },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          category: 'learning',
          actionType: 'LEARNING_MODULE_RESTORED',
          actionDescription: `${actor.fullName} restored archived learning module "${saved.title}"`,
          entityType: 'learning_module',
          entityId: saved.id,
        },
      });

      if (tx.learningModule.findUnique) {
        const reloaded = await tx.learningModule.findUnique({
          where: { id: moduleId },
          include: {
            createdBy: { select: SAFE_USER_SELECT },
            ...MODULE_ACCESS_INCLUDE,
          },
        });
        if (reloaded) return reloaded;
      }

      return saved;
    });

    await this.accessCache?.invalidateGlobalAccess();
    const scope = await this.getCuratorAccessibleScope(actor);
    return {
      ...restored,
      access: this.formatModuleAccessForStaff(restored, scope.assignedStudentIds),
    };
  }

  async getModuleDeleteImpact(actor: AuthenticatedUser, moduleId: string) {
    await this.assertCanManageCurriculum(actor);
    const mod = await this.prisma.learningModule.findUnique({
      where: { id: moduleId },
      include: {
        ...STAFF_ACCESS_INCLUDE,
        groupAccess: { select: { id: true } },
        studentAccess: { select: { id: true } },
        stages: {
          include: {
            lessons: {
              include: {
                videos: { select: { id: true } },
                quiz: { select: { id: true } },
                groupAccess: { select: { id: true } },
                studentAccess: { select: { id: true } },
              },
            },
          },
        },
      },
    });
    if (!mod) throw new NotFoundException('Learning module not found.');
    if (this.isRestrictedStaff(actor)) {
      this.assertStaffCanAccessModule(actor, mod);
    }

    const stages = mod.stages ?? [];
    const lessons = stages.flatMap((st: any) => st.lessons ?? []);
    const lessonIds = lessons.map((l: any) => l.id);
    const quizIds = lessons
      .map((l: any) => l.quiz?.id)
      .filter((id: any): id is string => Boolean(id));
    const videosCount = lessons.reduce(
      (acc: number, l: any) => acc + normalizeLessonVideos(l).length,
      0,
    );

    const [lessonProgressCount, videoProgressCount, quizAttemptsCount] =
      await Promise.all([
        lessonIds.length > 0 && this.prisma.videoLessonProgress?.count
          ? this.prisma.videoLessonProgress.count({
              where: { lessonId: { in: lessonIds } },
            })
          : Promise.resolve(0),
        lessonIds.length > 0 && this.prisma.lessonVideoProgress?.count
          ? this.prisma.lessonVideoProgress.count({
              where: { lessonId: { in: lessonIds } },
            })
          : Promise.resolve(0),
        quizIds.length > 0 && this.prisma.quizAttempt?.count
          ? this.prisma.quizAttempt.count({
              where: { quizId: { in: quizIds } },
            })
          : Promise.resolve(0),
      ]);

    const lessonGroupAccessCount = lessons.reduce(
      (acc: number, l: any) => acc + (l.groupAccess?.length ?? 0),
      0,
    );
    const lessonStudentAccessCount = lessons.reduce(
      (acc: number, l: any) => acc + (l.studentAccess?.length ?? 0),
      0,
    );

    return {
      moduleId: mod.id,
      title: mod.title,
      isArchived: Boolean(mod.archivedAt),
      stagesCount: stages.length,
      lessonsCount: lessons.length,
      videosCount,
      quizzesCount: quizIds.length,
      quizAttemptsCount,
      studentProgressCount: lessonProgressCount + videoProgressCount,
      groupAccessCount: (mod.groupAccess?.length ?? 0) + lessonGroupAccessCount,
      studentAccessCount:
        (mod.studentAccess?.length ?? 0) + lessonStudentAccessCount,
    };
  }

  async deleteModule(actor: AuthenticatedUser, moduleId: string) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException(
        'Only administrators can permanently delete learning modules.',
      );
    }

    const impact = await this.getModuleDeleteImpact(actor, moduleId);

    await this.prisma.$transaction(async (tx) => {
      // Schema cascades LearningStage -> VideoLesson -> LessonVideo / LessonQuiz / QuizQuestion / QuizAttempt / Progress / Access
      await tx.learningModule.delete({
        where: { id: moduleId },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          category: 'learning',
          actionType: 'LEARNING_MODULE_DELETED',
          actionDescription: `${actor.fullName} permanently deleted learning module "${impact.title}"`,
          entityType: 'learning_module',
          entityId: moduleId,
          metadata: impact as unknown as Prisma.InputJsonValue,
        },
      });
    });

    await this.accessCache?.invalidateGlobalAccess();
    return {
      deleted: true,
      id: moduleId,
      impact,
    };
  }

  async reorderModules(actor: AuthenticatedUser, dto: ReorderLearningItemsDto) {
    await this.assertCanManageCurriculum(actor);
    if (this.isRestrictedStaff(actor)) {
      const targetMods = await this.prisma.learningModule.findMany({
        where: { id: { in: dto.orderedIds } },
        include: { ...STAFF_ACCESS_INCLUDE },
      });
      if (targetMods.length !== new Set(dto.orderedIds).size) {
        throw new NotFoundException('One or more learning modules were not found.');
      }
      for (const mod of targetMods) {
        this.assertStaffCanAccessModule(actor, mod);
      }
    }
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
    await this.accessCache?.invalidateGlobalAccess();
    return { reordered: dto.orderedIds.length };
  }

  async createStage(actor: AuthenticatedUser, dto: CreateLearningStageDto) {
    await this.assertCanManageCurriculum(actor);
    const mod = await this.prisma.learningModule.findUnique({
      where: { id: dto.moduleId },
      include: { ...STAFF_ACCESS_INCLUDE },
    });
    if (!mod) throw new NotFoundException('Parent learning module not found.');
    this.assertStaffCanAccessModule(actor, mod);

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
    }).then(async (created) => {
      await this.accessCache?.invalidateGlobalAccess();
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
      include: {
        ...STAFF_ACCESS_INCLUDE,
        module: { include: { ...STAFF_ACCESS_INCLUDE } },
      },
    });
    if (!existing) throw new NotFoundException('Learning stage not found.');
    this.assertStaffCanAccessStage(actor, existing, (existing as any).module);

    const stageStaffProvided =
      actor.role === UserRole.ADMIN && dto.staffUserIds !== undefined;
    const resolvedStageStaffIds = stageStaffProvided
      ? await this.resolveAndValidateStaffUserIds({
          staffUserIds: dto.staffUserIds,
        })
      : null;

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
      if (stageStaffProvided && resolvedStageStaffIds !== null) {
        if (tx.learningStageStaffAccess?.deleteMany) {
          await tx.learningStageStaffAccess.deleteMany({ where: { stageId } });
        }
        if (
          resolvedStageStaffIds.length > 0 &&
          tx.learningStageStaffAccess?.createMany
        ) {
          await tx.learningStageStaffAccess.createMany({
            data: resolvedStageStaffIds.map((userId) => ({
              stageId,
              userId,
              grantedById: actor.id,
            })),
            skipDuplicates: true,
          });
        }
      }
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
    }).then(async (updated) => {
      await this.accessCache?.invalidateGlobalAccess();
      return updated;
    });
  }

  async reorderStages(
    actor: AuthenticatedUser,
    moduleId: string,
    dto: ReorderLearningItemsDto,
  ) {
    await this.assertCanManageCurriculum(actor);
    if (this.isRestrictedStaff(actor)) {
      const mod = await this.prisma.learningModule.findUnique({
        where: { id: moduleId },
        include: { ...STAFF_ACCESS_INCLUDE },
      });
      if (!mod || mod.archivedAt) {
        throw new NotFoundException('Learning module not found.');
      }
      this.assertStaffCanAccessModule(actor, mod);
    }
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
    await this.accessCache?.invalidateGlobalAccess();
    return { reordered: dto.orderedIds.length };
  }

  async createLesson(actor: AuthenticatedUser, dto: CreateVideoLessonDto) {
    await this.assertCanManageCurriculum(actor);
    const stage = await this.prisma.learningStage.findUnique({
      where: { id: dto.stageId },
      include: {
        ...STAFF_ACCESS_INCLUDE,
        module: { include: { ...STAFF_ACCESS_INCLUDE } },
      },
    });
    if (!stage) throw new NotFoundException('Learning stage not found.');
    this.assertStaffCanAccessStage(actor, stage, (stage as any).module);

    const normalizedVideos = this.normalizeInputVideos(
      dto.videos,
      dto.externalVideoUrl,
      dto.durationMinutes,
    );
    const totalDuration =
      dto.durationMinutes ??
      (normalizedVideos.some((v) => v.durationMinutes != null)
        ? normalizedVideos.reduce((acc, v) => acc + (v.durationMinutes ?? 0), 0)
        : null);

    const lessonAccessMode = dto.accessMode ?? LessonAccessMode.INHERIT_MODULE;
    const lessonAccessProvided =
      dto.accessMode !== undefined ||
      dto.groupIds !== undefined ||
      dto.subgroupIds !== undefined ||
      dto.studentIds !== undefined ||
      dto.deniedStudentIds !== undefined;

    const resolvedLessonAccess = lessonAccessProvided
      ? await this.validateAndResolveAccessTargets(actor, {
          accessMode: lessonAccessMode,
          groupIds: dto.groupIds ?? [],
          subgroupIds: dto.subgroupIds ?? [],
          studentIds: dto.studentIds ?? [],
          deniedStudentIds: dto.deniedStudentIds ?? [],
        })
      : null;

    const createLessonStaffIds =
      actor.role === UserRole.ADMIN && dto.staffUserIds !== undefined
        ? await this.resolveAndValidateStaffUserIds({
            staffUserIds: dto.staffUserIds,
          })
        : [];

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
          externalVideoUrl: normalizedVideos[0].externalVideoUrl,
          durationMinutes: totalDuration,
          sortOrder,
          isActive: dto.isActive ?? true,
          ...(dto.accessMode !== undefined ? { accessMode: dto.accessMode } : {}),
        },
      });

      if (resolvedLessonAccess) {
        if (
          resolvedLessonAccess.allGroupIds.length > 0 &&
          tx.videoLessonGroupAccess?.createMany
        ) {
          await tx.videoLessonGroupAccess.createMany({
            data: resolvedLessonAccess.allGroupIds.map((groupId) => ({
              lessonId: created.id,
              groupId,
            })),
            skipDuplicates: true,
          });
        }
        const studentRows = [
          ...resolvedLessonAccess.studentIds.map((studentId) => ({
            lessonId: created.id,
            studentId,
            accessType: LearningAccessOverrideType.ALLOW,
          })),
          ...resolvedLessonAccess.deniedStudentIds.map((studentId) => ({
            lessonId: created.id,
            studentId,
            accessType: LearningAccessOverrideType.DENY,
          })),
        ];
        if (studentRows.length > 0 && tx.videoLessonStudentAccess?.createMany) {
          await tx.videoLessonStudentAccess.createMany({
            data: studentRows,
            skipDuplicates: true,
          });
        }
      }

      if (
        createLessonStaffIds.length > 0 &&
        tx.videoLessonStaffAccess?.createMany
      ) {
        await tx.videoLessonStaffAccess.createMany({
          data: createLessonStaffIds.map((userId) => ({
            lessonId: created.id,
            userId,
            grantedById: actor.id,
          })),
          skipDuplicates: true,
        });
      }

      const createdVideos: any[] = [];
      if (tx.lessonVideo?.create) {
        for (let i = 0; i < normalizedVideos.length; i++) {
          const item = normalizedVideos[i];
          const v = await tx.lessonVideo.create({
            data: {
              lessonId: created.id,
              title: item.title,
              description: item.description,
              externalVideoUrl: item.externalVideoUrl,
              durationMinutes: item.durationMinutes,
              sortOrder: i,
            },
          });
          createdVideos.push(v);
        }
      }

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          category: 'learning',
          actionType: 'VIDEO_LESSON_CREATED',
          actionDescription: `${actor.fullName} added video lesson "${created.title}" (${normalizedVideos.length} video part(s))`,
          entityType: 'video_lesson',
          entityId: created.id,
        },
      });

      return {
        ...created,
        videos:
          createdVideos.length > 0
            ? createdVideos
            : normalizedVideos.map((v, idx) => ({
                ...v,
                id: v.id ?? `${created.id}-v-${idx}`,
                lessonId: created.id,
              })),
      };
    }).then(async (res) => {
      await this.accessCache?.invalidateGlobalAccess();
      return res;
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
      include: {
        ...LESSON_ACCESS_INCLUDE,
        stage: {
          include: {
            ...STAFF_ACCESS_INCLUDE,
            module: { include: { ...STAFF_ACCESS_INCLUDE } },
          },
        },
        videos: {
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
        },
      },
    });
    if (!existing) throw new NotFoundException('Video lesson not found.');
    this.assertStaffCanAccessLesson(
      actor,
      existing,
      (existing as any).stage,
      (existing as any).stage?.module,
    );

    const lessonStaffProvided =
      actor.role === UserRole.ADMIN && dto.staffUserIds !== undefined;
    const resolvedLessonStaffIds = lessonStaffProvided
      ? await this.resolveAndValidateStaffUserIds({
          staffUserIds: dto.staffUserIds,
        })
      : null;

    const lessonAccessProvided =
      dto.accessMode !== undefined ||
      dto.groupIds !== undefined ||
      dto.subgroupIds !== undefined ||
      dto.studentIds !== undefined ||
      dto.deniedStudentIds !== undefined;

    const nextLessonAccessMode =
      dto.accessMode ??
      ((existing as any).accessMode as LessonAccessMode | undefined) ??
      LessonAccessMode.INHERIT_MODULE;

    let resolvedLessonAccess: {
      allGroupIds: string[];
      studentIds: string[];
      deniedStudentIds: string[];
    } | null = null;

    if (lessonAccessProvided) {
      const existingMainGroupIds = ((existing as any).groupAccess ?? [])
        .filter((ga: any) => !ga.group?.parentGroupId)
        .map((ga: any) => ga.groupId);
      const existingSubgroupIds = ((existing as any).groupAccess ?? [])
        .filter((ga: any) => Boolean(ga.group?.parentGroupId))
        .map((ga: any) => ga.groupId);
      const existingStudentIds = ((existing as any).studentAccess ?? [])
        .filter((sa: any) => sa.accessType !== LearningAccessOverrideType.DENY)
        .map((sa: any) => sa.studentId);
      const existingDeniedStudentIds = ((existing as any).studentAccess ?? [])
        .filter((sa: any) => sa.accessType === LearningAccessOverrideType.DENY)
        .map((sa: any) => sa.studentId);

      resolvedLessonAccess = await this.validateAndResolveAccessTargets(
        actor,
        {
          accessMode: nextLessonAccessMode,
          groupIds: dto.groupIds,
          subgroupIds: dto.subgroupIds,
          studentIds: dto.studentIds,
          deniedStudentIds: dto.deniedStudentIds,
        },
        {
          groupIds: existingMainGroupIds,
          subgroupIds: existingSubgroupIds,
          studentIds: existingStudentIds,
          deniedStudentIds: existingDeniedStudentIds,
        },
      );
    }

    const hasVideosArray = Array.isArray(dto.videos);
    let normalizedVideos: ReturnType<LearningService['normalizeInputVideos']> | null =
      null;
    let primaryVideoUrl: string | undefined;

    if (hasVideosArray) {
      normalizedVideos = this.normalizeInputVideos(dto.videos);
      primaryVideoUrl = normalizedVideos[0].externalVideoUrl;
    } else if (dto.externalVideoUrl !== undefined) {
      primaryVideoUrl = this.assertValidExternalVideoUrl(dto.externalVideoUrl);
    }

    const totalDuration =
      dto.durationMinutes !== undefined
        ? dto.durationMinutes
        : normalizedVideos &&
            normalizedVideos.some((v) => v.durationMinutes != null)
          ? normalizedVideos.reduce(
              (acc, v) => acc + (v.durationMinutes ?? 0),
              0,
            )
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
          externalVideoUrl: primaryVideoUrl,
          durationMinutes: totalDuration,
          sortOrder: dto.sortOrder,
          isActive: dto.isActive,
          ...(lessonAccessProvided ? { accessMode: nextLessonAccessMode } : {}),
          archivedAt:
            dto.archived === true
              ? new Date()
              : dto.archived === false
                ? null
                : undefined,
        },
      });

      if (lessonAccessProvided && resolvedLessonAccess) {
        if (tx.videoLessonGroupAccess?.deleteMany) {
          await tx.videoLessonGroupAccess.deleteMany({ where: { lessonId } });
        }
        if (tx.videoLessonStudentAccess?.deleteMany) {
          await tx.videoLessonStudentAccess.deleteMany({ where: { lessonId } });
        }

        if (
          nextLessonAccessMode !== LessonAccessMode.ALL_STUDENTS &&
          resolvedLessonAccess.allGroupIds.length > 0 &&
          tx.videoLessonGroupAccess?.createMany
        ) {
          await tx.videoLessonGroupAccess.createMany({
            data: resolvedLessonAccess.allGroupIds.map((groupId) => ({
              lessonId,
              groupId,
            })),
            skipDuplicates: true,
          });
        }

        const studentRows = [
          ...(nextLessonAccessMode !== LessonAccessMode.ALL_STUDENTS
            ? resolvedLessonAccess.studentIds.map((studentId) => ({
                lessonId,
                studentId,
                accessType: LearningAccessOverrideType.ALLOW,
              }))
            : []),
          ...resolvedLessonAccess.deniedStudentIds.map((studentId) => ({
            lessonId,
            studentId,
            accessType: LearningAccessOverrideType.DENY,
          })),
        ];

        if (studentRows.length > 0 && tx.videoLessonStudentAccess?.createMany) {
          await tx.videoLessonStudentAccess.createMany({
            data: studentRows,
            skipDuplicates: true,
          });
        }
      }

      if (lessonStaffProvided && resolvedLessonStaffIds !== null) {
        if (tx.videoLessonStaffAccess?.deleteMany) {
          await tx.videoLessonStaffAccess.deleteMany({ where: { lessonId } });
        }
        if (
          resolvedLessonStaffIds.length > 0 &&
          tx.videoLessonStaffAccess?.createMany
        ) {
          await tx.videoLessonStaffAccess.createMany({
            data: resolvedLessonStaffIds.map((userId) => ({
              lessonId,
              userId,
              grantedById: actor.id,
            })),
            skipDuplicates: true,
          });
        }
      }

      const existingVideos = Array.isArray(existing.videos) ? existing.videos : [];
      const existingById = new Map(existingVideos.map((v) => [v.id, v]));

      if (normalizedVideos && tx.lessonVideo) {
        const keptIds = new Set<string>();
        for (let i = 0; i < normalizedVideos.length; i++) {
          const item = normalizedVideos[i];
          if (item.id && existingById.has(item.id)) {
            keptIds.add(item.id);
            await tx.lessonVideo.update({
              where: { id: item.id },
              data: {
                title: item.title,
                description: item.description,
                externalVideoUrl: item.externalVideoUrl,
                durationMinutes: item.durationMinutes,
                sortOrder: i,
              },
            });
          } else {
            const createdPart = await tx.lessonVideo.create({
              data: {
                lessonId,
                title: item.title,
                description: item.description,
                externalVideoUrl: item.externalVideoUrl,
                durationMinutes: item.durationMinutes,
                sortOrder: i,
              },
            });
            keptIds.add(createdPart.id);
          }
        }

        const removedIds = existingVideos
          .filter((v) => !keptIds.has(v.id))
          .map((v) => v.id);
        if (removedIds.length > 0 && tx.lessonVideo.deleteMany) {
          await tx.lessonVideo.deleteMany({
            where: { lessonId, id: { in: removedIds } },
          });
        }
      } else if (primaryVideoUrl && tx.lessonVideo) {
        // Legacy single-URL edit: update first video part in place (or create if missing)
        if (existingVideos.length > 0 && tx.lessonVideo.update) {
          await tx.lessonVideo.update({
            where: { id: existingVideos[0].id },
            data: { externalVideoUrl: primaryVideoUrl },
          });
        } else if (tx.lessonVideo.create) {
          await tx.lessonVideo.create({
            data: {
              lessonId,
              title: null,
              description: null,
              externalVideoUrl: primaryVideoUrl,
              durationMinutes: updated.durationMinutes,
              sortOrder: 0,
            },
          });
        }
      }

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          category: 'learning',
          actionType: dto.archived
            ? 'VIDEO_LESSON_ARCHIVED'
            : 'VIDEO_LESSON_UPDATED',
          actionDescription: `${actor.fullName} updated video lesson "${updated.title}"`,
          entityType: 'video_lesson',
          entityId: updated.id,
        },
      });

      const finalVideos = tx.lessonVideo?.findMany
        ? await tx.lessonVideo.findMany({
            where: { lessonId },
            orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
          })
        : existingVideos;

      return {
        ...updated,
        videos: finalVideos,
      };
    }).then(async (res) => {
      await this.accessCache?.invalidateGlobalAccess();
      return res;
    });
  }

  async reorderLessons(
    actor: AuthenticatedUser,
    stageId: string,
    dto: ReorderLearningItemsDto,
  ) {
    await this.assertCanManageCurriculum(actor);
    if (this.isRestrictedStaff(actor)) {
      const stage = await this.prisma.learningStage.findUnique({
        where: { id: stageId },
        include: {
          ...STAFF_ACCESS_INCLUDE,
          module: { include: { ...STAFF_ACCESS_INCLUDE } },
        },
      });
      if (!stage || stage.archivedAt) {
        throw new NotFoundException('Learning stage not found.');
      }
      this.assertStaffCanAccessStage(actor, stage, (stage as any).module);
    }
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
    await this.accessCache?.invalidateGlobalAccess();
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
      include: {
        quiz: true,
        ...STAFF_ACCESS_INCLUDE,
        stage: {
          include: {
            ...STAFF_ACCESS_INCLUDE,
            module: { include: { ...STAFF_ACCESS_INCLUDE } },
          },
        },
      },
    });
    if (!lesson) throw new NotFoundException('Video lesson not found.');
    this.assertStaffCanAccessLesson(
      actor,
      lesson,
      (lesson as any).stage,
      (lesson as any).stage?.module,
    );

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
    }).then(async (res) => {
      await this.accessCache?.invalidateGlobalAccess();
      return res;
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
        ...LESSON_ACCESS_INCLUDE,
        videos: {
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
        },
        stage: {
          include: {
            module: {
              include: {
                ...MODULE_ACCESS_INCLUDE,
              },
            },
          },
        },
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
    const state = await this.getStudentLessonStateMap(studentId);
    const accessCheck = evaluateLessonAccessForStudent(
      state.studentCtx,
      lesson as unknown as LessonAccessRuleSource,
      lesson.stage.module as unknown as ModuleAccessRuleSource,
    );
    if (!accessCheck.hasAccess) {
      throw new ForbiddenException(
        'You do not have access to this learning module or video lesson.',
      );
    }

    const lockState = state.lockMap.get(lessonId);
    if (!lockState || lockState.isLocked) {
      throw new ForbiddenException(
        lockState?.lockReason ||
          'This lesson is locked until you pass the previous lesson quiz.',
      );
    }

    const parts = normalizeLessonVideos(lesson);
    const existingLessonProg = await this.prisma.videoLessonProgress.findUnique({
      where: {
        lessonId_studentId: { lessonId, studentId },
      },
    });

    const existingVideoProgs =
      parts.length > 0 && this.prisma.lessonVideoProgress?.findMany
        ? await this.prisma.lessonVideoProgress.findMany({
            where: { lessonId, studentId },
          })
        : [];
    const vpById = new Map(existingVideoProgs.map((vp) => [vp.videoId, vp]));

    let targetPart = parts[0] ?? null;
    if (parts.length > 0) {
      if (dto.videoId) {
        const found = parts.find((p) => p.id === dto.videoId);
        if (!found) {
          throw new BadRequestException(
            'The specified videoId does not belong to this lesson.',
          );
        }
        targetPart = found;
      } else if (parts.length > 1 && dto.markCompleted) {
        throw new BadRequestException(
          'videoId is required when completing a part of a multi-video lesson.',
        );
      } else if (parts.length > 1) {
        // Record watch progress against the current (first incomplete) video part
        const firstIncomplete = parts.find(
          (p) => vpById.get(p.id)?.status !== LessonProgressStatus.COMPLETED,
        );
        targetPart = firstIncomplete ?? parts[parts.length - 1];
      }
    }

    const now = new Date();
    let updatedPartProgress: any = null;

    if (targetPart) {
      const targetIndex = parts.findIndex((p) => p.id === targetPart!.id);
      const existingPartProg = vpById.get(targetPart.id);
      const alreadyCompletedTarget =
        existingPartProg?.status === LessonProgressStatus.COMPLETED ||
        Boolean(existingPartProg?.completedAt);

      // Enforce sequential video progression: cannot start or complete Part N before Part 1..N-1 are completed
      if (targetIndex > 0 && !alreadyCompletedTarget) {
        for (let i = 0; i < targetIndex; i++) {
          const prevPart = parts[i];
          const prevProg = vpById.get(prevPart.id);
          const prevCompleted =
            prevProg?.status === LessonProgressStatus.COMPLETED ||
            Boolean(prevProg?.completedAt);
          if (!prevCompleted) {
            throw new ForbiddenException(
              `Complete Video Part ${i + 1} before proceeding to Video Part ${targetIndex + 1}.`,
            );
          }
        }
      }

      const nextPartStatus = alreadyCompletedTarget
        ? LessonProgressStatus.COMPLETED
        : dto.markCompleted
          ? LessonProgressStatus.COMPLETED
          : LessonProgressStatus.IN_PROGRESS;
      const nextPartCompletedAt =
        existingPartProg?.completedAt ??
        (nextPartStatus === LessonProgressStatus.COMPLETED ? now : null);
      const nextPartWatched = Math.max(
        existingPartProg?.watchedSeconds ?? 0,
        dto.watchedSeconds ?? 0,
      );
      const nextCompletionSource =
        existingPartProg?.completionSource ??
        (nextPartStatus === LessonProgressStatus.COMPLETED
          ? dto.completionSource ?? VideoCompletionSource.STUDENT_CONFIRMED
          : null);

      if (!targetPart.isVirtual && this.prisma.lessonVideoProgress?.upsert) {
        updatedPartProgress = await this.prisma.lessonVideoProgress.upsert({
          where: {
            videoId_studentId: { videoId: targetPart.id, studentId },
          },
          create: {
            videoId: targetPart.id,
            lessonId,
            studentId,
            status: nextPartStatus,
            watchedSeconds: nextPartWatched,
            startedAt: now,
            completedAt: nextPartCompletedAt,
            completionSource: nextCompletionSource,
          },
          update: {
            status: nextPartStatus,
            watchedSeconds: nextPartWatched,
            startedAt: existingPartProg?.startedAt ?? now,
            completedAt: nextPartCompletedAt,
            completionSource: nextCompletionSource,
          },
        });
        vpById.set(targetPart.id, updatedPartProgress);
      } else {
        vpById.set(targetPart.id, {
          id: `virtual-${targetPart.id}`,
          videoId: targetPart.id,
          lessonId,
          studentId,
          status: nextPartStatus,
          watchedSeconds: nextPartWatched,
          startedAt: existingPartProg?.startedAt ?? now,
          completedAt: nextPartCompletedAt,
          completionSource: nextCompletionSource,
          createdAt: now,
          updatedAt: now,
        });
      }
    }

    const videoState = computeLessonVideoProgressState(
      lesson,
      vpById,
      existingLessonProg,
      false,
    );

    const requiresQuiz =
      Boolean(lesson.quiz) &&
      Boolean(lesson.quiz?.isRequired) &&
      (lesson.quiz?.questions.length ?? 0) > 0;

    let nextLessonStatus =
      existingLessonProg?.status ?? LessonProgressStatus.NOT_STARTED;
    let lessonCompletedAt = existingLessonProg?.completedAt ?? null;

    if (nextLessonStatus === LessonProgressStatus.NOT_STARTED) {
      nextLessonStatus = LessonProgressStatus.IN_PROGRESS;
    }

    // Lesson is only COMPLETED without a required quiz when ALL video parts are completed
    if (videoState.videoProgress.allVideosCompleted && !requiresQuiz) {
      nextLessonStatus = LessonProgressStatus.COMPLETED;
      lessonCompletedAt ??= now;
    }

    const summedPartSeconds = Array.from(vpById.values()).reduce(
      (sum, vp) => sum + (vp.watchedSeconds ?? 0),
      0,
    );
    const watchedSeconds = Math.max(
      existingLessonProg?.watchedSeconds ?? 0,
      dto.watchedSeconds ?? 0,
      summedPartSeconds,
    );

    const savedLessonProg = await this.prisma.videoLessonProgress.upsert({
      where: {
        lessonId_studentId: { lessonId, studentId },
      },
      create: {
        lessonId,
        studentId,
        status: nextLessonStatus,
        watchedSeconds,
        startedAt: now,
        completedAt: lessonCompletedAt,
      },
      update: {
        status: nextLessonStatus,
        watchedSeconds,
        startedAt: existingLessonProg?.startedAt ?? now,
        completedAt: lessonCompletedAt,
      },
    });

    await this.accessCache?.invalidateStudentAccess(studentId);

    return {
      ...savedLessonProg,
      partProgress: updatedPartProgress,
      videoProgress: videoState.videoProgress,
      videos: videoState.videos,
    };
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
            ...LESSON_ACCESS_INCLUDE,
            videos: {
              orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
            },
            stage: {
              include: {
                module: {
                  include: {
                    ...MODULE_ACCESS_INCLUDE,
                  },
                },
              },
            },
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

    const state = await this.getStudentLessonStateMap(studentId);
    const accessCheck = evaluateLessonAccessForStudent(
      state.studentCtx,
      quiz.lesson as unknown as LessonAccessRuleSource,
      quiz.lesson.stage.module as unknown as ModuleAccessRuleSource,
    );
    if (!accessCheck.hasAccess) {
      throw new ForbiddenException(
        'You do not have access to this learning module or video lesson.',
      );
    }

    const lockState = state.lockMap.get(quiz.lessonId);
    if (!lockState || lockState.isLocked) {
      throw new ForbiddenException(
        lockState?.lockReason ||
          'Cannot attempt a locked lesson quiz before completing earlier required quizzes.',
      );
    }

    // Enforce backend video completion requirement before quiz submission
    const existingLessonProg = state.progressMap.get(quiz.lessonId) ?? null;
    const { videoProgress } = computeLessonVideoProgressState(
      quiz.lesson,
      state.videoProgressMap,
      existingLessonProg,
      false,
    );
    if (!videoProgress.quizUnlocked) {
      throw new ForbiddenException(
        `Complete all ${videoProgress.totalParts} video part(s) in this lesson before attempting the quiz (${videoProgress.completedParts}/${videoProgress.totalParts} completed).`,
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

    const currentIdx = state.activeLessons.findIndex(
      (l) => l.id === quiz.lessonId,
    );
    const nextLesson =
      passed && currentIdx >= 0 && currentIdx + 1 < state.activeLessons.length
        ? state.activeLessons[currentIdx + 1]
        : null;

    await this.accessCache?.invalidateStudentAccess(studentId);

    return {
      attempt,
      passed,
      scorePercent,
      correctCount,
      totalQuestions,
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

    await this.accessCache?.invalidateStudentAccess(studentId);
    return { resetAttemptsCount: deleted };
  }

  async getMyProgress(actor: AuthenticatedUser) {
    if (actor.role !== UserRole.STUDENT || !actor.studentProfileId) {
      throw new ForbiddenException('Only students have personal lesson progress.');
    }

    const { activeLessons, progressMap, videoProgressMap, attemptsByQuiz, lockMap } =
      await this.getStudentLessonStateMap(actor.studentProfileId);

    const totalLessons = activeLessons.length;
    const completedLessons = activeLessons.filter(
      (l) => progressMap.get(l.id)?.status === LessonProgressStatus.COMPLETED,
    ).length;

    const accessibleQuizIds = new Set(
      activeLessons
        .filter((l) => l.quiz && l.quiz.questionsCount > 0)
        .map((l) => l.quiz!.id),
    );
    const attempts = Array.from(attemptsByQuiz.entries())
      .filter(([qId]) => accessibleQuizIds.has(qId))
      .flatMap(([, list]) => list);

    const quizLessons = activeLessons.filter(
      (l) => l.quiz && l.quiz.questionsCount > 0,
    );
    const passedQuizzes = quizLessons.filter((l) =>
      Boolean(progressMap.get(l.id)?.passedQuizAt),
    ).length;

    const completionPercent =
      totalLessons > 0 ? Math.round((completedLessons / totalLessons) * 100) : 0;

    return {
      // Keep top-level fields compatible with existing frontend progress strip & nested summary
      totalLessons,
      completedLessons,
      completionPercent,
      totalQuizzes: quizLessons.length,
      passedQuizzes,
      totalQuizAttempts: attempts.length,
      summary: {
        totalLessons,
        completedLessons,
        completionPercent,
        totalQuizzes: quizLessons.length,
        passedQuizzes,
        totalQuizAttempts: attempts.length,
      },
      lessons: activeLessons.map((l) => {
        const prog = progressMap.get(l.id) ?? null;
        const lock = lockMap.get(l.id);
        const qAttempts = l.quiz ? attemptsByQuiz.get(l.quiz.id) ?? [] : [];
        const { videoProgress } = computeLessonVideoProgressState(
          l,
          videoProgressMap,
          prog,
          Boolean(lock?.isLocked),
        );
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
          totalVideoParts: videoProgress.totalParts,
          completedVideoParts: videoProgress.completedParts,
          allVideosCompleted: videoProgress.allVideosCompleted,
          quizUnlocked: videoProgress.quizUnlocked,
        };
      }),
    };
  }

  // -------------------------------------------------------------------------
  // ADMIN / CURATOR PROGRESS, ACCESS & MULTI-VIDEO REPORTS
  // -------------------------------------------------------------------------

  async getReports(actor: AuthenticatedUser, query: LearningReportsQueryDto) {
    if (actor.role === UserRole.STUDENT) {
      throw new ForbiddenException('Students cannot access cohort reports.');
    }

    if (
      (actor.role === UserRole.CURATOR || actor.role === UserRole.MENTOR) &&
      query.studentId
    ) {
      await this.ownership.assertCanReadStudent(actor, query.studentId);
    }

    const rawTree = await this.loadFullTree(false);
    const tree = this.isRestrictedStaff(actor)
      ? filterCurriculumTreeForStaff(actor.id, rawTree)
      : rawTree;
    if (
      this.isRestrictedStaff(actor) &&
      query.moduleId &&
      !tree.some((m) => m.id === query.moduleId)
    ) {
      throw new ForbiddenException(
        'You do not have access to this learning module.',
      );
    }
    const filteredModules = query.moduleId
      ? tree.filter((m) => m.id === query.moduleId)
      : tree;

    const moduleById = new Map(filteredModules.map((m) => [m.id, m]));

    const lessonsFlat: Array<{
      id: string;
      title: string;
      moduleId: string;
      moduleTitle: string;
      stageId: string;
      stageTitle: string;
      lessonRaw: any;
      moduleRaw: any;
      videos: ReturnType<typeof normalizeLessonVideos>;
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
            stageId: s.id,
            stageTitle: s.title,
            lessonRaw: l,
            moduleRaw: m,
            videos: normalizeLessonVideos(l),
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
            studentsWithAccess: 0,
            studentsWithoutAccess: 0,
            startedStudents: 0,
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
    } else if (actor.role === UserRole.MENTOR) {
      if (!actor.mentorProfileId) {
        return {
          summary: {
            totalStudents: 0,
            studentsWithAccess: 0,
            studentsWithoutAccess: 0,
            startedStudents: 0,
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
      studentWhere.mentorAssignments = {
        some: { mentorId: actor.mentorProfileId, isActive: true },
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
        groupMemberships: {
          where: { leftAt: null },
          select: {
            groupId: true,
            leftAt: true,
            group: {
              select: {
                id: true,
                name: true,
                parentGroupId: true,
                archivedAt: true,
                parentGroup: { select: { id: true, name: true, archivedAt: true } },
              },
            },
          },
        },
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

    const [progressRows, videoProgressRows, attemptRows] =
      studentIds.length > 0 && lessonIds.length > 0
        ? await Promise.all([
            this.prisma.videoLessonProgress.findMany({
              where: {
                studentId: { in: studentIds },
                lessonId: { in: lessonIds },
              },
            }),
            this.prisma.lessonVideoProgress?.findMany
              ? this.prisma.lessonVideoProgress.findMany({
                  where: {
                    studentId: { in: studentIds },
                    lessonId: { in: lessonIds },
                  },
                })
              : Promise.resolve([]),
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
        : [[], [], []];

    const progByKey = new Map<string, (typeof progressRows)[number]>();
    for (const p of progressRows) {
      progByKey.set(`${p.studentId}:${p.lessonId}`, p);
    }

    const videoProgByStudent = new Map<string, Map<string, any>>();
    for (const vp of videoProgressRows) {
      let map = videoProgByStudent.get(vp.studentId);
      if (!map) {
        map = new Map();
        videoProgByStudent.set(vp.studentId, map);
      }
      map.set(vp.videoId, vp);
    }

    const attemptsByKey = new Map<string, (typeof attemptRows)>();
    for (const a of attemptRows) {
      const key = `${a.studentId}:${a.quizId}`;
      const list = attemptsByKey.get(key) ?? [];
      list.push(a);
      attemptsByKey.set(key, list);
    }

    const sevenDaysAgoMs = Date.now() - 7 * 86_400_000;
    const totalFilteredModules = filteredModules.length;

    const studentAccessMap = new Map<string, Map<string, { hasAccess: boolean; matchedVia: string }>>();
    const studentLessonAccessMap = new Map<string, Map<string, { hasAccess: boolean; matchedVia: string }>>();

    let studentRows = students.map((st: any) => {
      const studentCtx = buildStudentMembershipContext(
        st.id,
        Array.isArray(st.groupMemberships) ? st.groupMemberships : [],
      );
      const perModAccess = new Map<string, { hasAccess: boolean; matchedVia: string }>();
      const perLessonAccess = new Map<string, { hasAccess: boolean; matchedVia: string }>();
      const moduleAccessSummary = filteredModules.map((m) => {
        const res = evaluateModuleAccessForStudent(
          studentCtx,
          m as unknown as ModuleAccessRuleSource,
        );
        perModAccess.set(m.id, res);
        return {
          moduleId: m.id,
          moduleTitle: m.title,
          hasAccess: res.hasAccess,
          matchedVia: res.matchedVia,
        };
      });
      studentAccessMap.set(st.id, perModAccess);
      studentLessonAccessMap.set(st.id, perLessonAccess);

      const accessibleModulesCount = moduleAccessSummary.filter(
        (m) => m.hasAccess,
      ).length;

      const studentVpMap = videoProgByStudent.get(st.id) ?? new Map();

      let accessibleLessonsCount = 0;
      let accessibleQuizzesCount = 0;
      let completedCount = 0;
      let inProgressCount = 0;
      let passedQuizzesCount = 0;
      let totalQuizAttempts = 0;
      const bestScores: number[] = [];
      let latestActivityMs: number | null = null;

      const lessonBreakdown = lessonsFlat.map((lesson) => {
        const lessonAccess = evaluateLessonAccessForStudent(
          studentCtx,
          lesson.lessonRaw as unknown as LessonAccessRuleSource,
          lesson.moduleRaw as unknown as ModuleAccessRuleSource,
        );
        perLessonAccess.set(lesson.id, lessonAccess);
        const prog = progByKey.get(`${st.id}:${lesson.id}`) ?? null;
        const qAttempts = lesson.quizId
          ? attemptsByKey.get(`${st.id}:${lesson.quizId}`) ?? []
          : [];
        const { videoProgress } = computeLessonVideoProgressState(
          { id: lesson.id, videos: lesson.videos },
          studentVpMap,
          prog,
          false,
        );

        let lessonLastActivityMs: number | null = null;
        const considerTs = (ts: Date | string | null | undefined) => {
          if (!ts) return;
          const ms = new Date(ts).getTime();
          if (Number.isNaN(ms)) return;
          if (lessonLastActivityMs === null || ms > lessonLastActivityMs) {
            lessonLastActivityMs = ms;
          }
          if (latestActivityMs === null || ms > latestActivityMs) {
            latestActivityMs = ms;
          }
        };

        considerTs(prog?.updatedAt);
        considerTs(qAttempts[0]?.submittedAt);
        for (const v of lesson.videos) {
          const vp = studentVpMap.get(v.id);
          considerTs(vp?.updatedAt ?? vp?.completedAt ?? vp?.startedAt);
        }

        const bestScore = qAttempts.reduce<number | null>(
          (max, a) =>
            max === null || a.scorePercent > max ? a.scorePercent : max,
          null,
        );
        const passedQuiz =
          Boolean(prog?.passedQuizAt) || qAttempts.some((a) => a.passed);

        if (lessonAccess.hasAccess) {
          accessibleLessonsCount += 1;
          if (lesson.quizId) accessibleQuizzesCount += 1;
          totalQuizAttempts += qAttempts.length;
          if (bestScore !== null) bestScores.push(bestScore);

          if (prog?.status === LessonProgressStatus.COMPLETED) {
            completedCount += 1;
          } else if (
            prog?.status === LessonProgressStatus.IN_PROGRESS ||
            videoProgress.completedParts > 0
          ) {
            inProgressCount += 1;
          }
          if (passedQuiz) passedQuizzesCount += 1;
        }

        return {
          lessonId: lesson.id,
          lessonTitle: lesson.title,
          moduleId: lesson.moduleId,
          moduleTitle: lesson.moduleTitle,
          stageId: lesson.stageId,
          stageTitle: lesson.stageTitle,
          hasAccess: lessonAccess.hasAccess,
          accessMatchedVia: lessonAccess.matchedVia,
          totalVideoParts: videoProgress.totalParts,
          completedVideoParts: videoProgress.completedParts,
          currentVideoPartNumber: videoProgress.currentPartNumber,
          currentVideoPartTitle: videoProgress.currentVideoTitle,
          status: prog?.status ?? LessonProgressStatus.NOT_STARTED,
          watchedSeconds: prog?.watchedSeconds ?? 0,
          completedAt: prog?.completedAt ?? null,
          passedQuizAt: prog?.passedQuizAt ?? null,
          hasQuiz: Boolean(lesson.quizId),
          attemptsCount: qAttempts.length,
          bestScorePercent: bestScore,
          latestScorePercent: qAttempts[0]?.scorePercent ?? null,
          passed: passedQuiz,
          lastActivityAt:
            lessonLastActivityMs !== null ? new Date(lessonLastActivityMs) : null,
        };
      });

      const hasAccess =
        totalFilteredModules === 0
          ? true
          : accessibleModulesCount > 0 || accessibleLessonsCount > 0;

      const effectiveTotalLessons = hasAccess ? accessibleLessonsCount : 0;
      const completionPercent =
        effectiveTotalLessons > 0
          ? Math.round((completedCount / effectiveTotalLessons) * 100)
          : 0;

      const hasStarted =
        hasAccess &&
        (completedCount > 0 || inProgressCount > 0 || totalQuizAttempts > 0);

      const hasNotStarted =
        hasAccess && effectiveTotalLessons > 0 && !hasStarted;

      const isCompleted =
        hasAccess &&
        effectiveTotalLessons > 0 &&
        completedCount >= effectiveTotalLessons;

      const latestActivityAt =
        latestActivityMs !== null ? new Date(latestActivityMs) : null;
      const isFallingBehind =
        hasAccess &&
        !isCompleted &&
        effectiveTotalLessons > 0 &&
        (hasNotStarted ||
          (completionPercent < 50 &&
            (latestActivityMs === null || latestActivityMs < sevenDaysAgoMs)));

      const statusCategory = !hasAccess
        ? LearningReportStatusFilter.NO_ACCESS
        : isCompleted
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

      const groupLabels = Array.isArray(st.groupMemberships)
        ? st.groupMemberships
            .filter((m: any) => m.group && !m.group.archivedAt)
            .map((m: any) =>
              m.group.parentGroup?.name
                ? `${m.group.parentGroup.name} — ${m.group.name}`
                : m.group.name,
            )
        : [];

      return {
        studentId: st.id,
        studentName: st.user.fullName,
        studentEmail: st.user.email,
        groupLabels,
        primaryCuratorName:
          st.curatorAssignments[0]?.curator?.user?.fullName ?? null,
        hasAccess,
        accessibleModulesCount,
        totalModulesCount: totalFilteredModules,
        moduleAccessSummary,
        totalLessons: effectiveTotalLessons,
        completedLessons: completedCount,
        inProgressLessons: inProgressCount,
        notStartedLessons: Math.max(
          0,
          effectiveTotalLessons - completedCount - inProgressCount,
        ),
        completionPercent,
        totalQuizzes: accessibleQuizzesCount,
        passedQuizzes: passedQuizzesCount,
        totalQuizAttempts,
        averageQuizScorePercent: avgQuizScorePercent,
        latestActivityAt,
        hasStarted,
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
      let studentsWithAccessCount = 0;
      let startedCount = 0;
      let completedCount = 0;
      let attemptsCount = 0;
      let passedCount = 0;
      const scores: number[] = [];

      for (const st of students) {
        const lessonAccess =
          studentLessonAccessMap.get(st.id)?.get(lesson.id) ??
          studentAccessMap.get(st.id)?.get(lesson.moduleId);
        if (!lessonAccess?.hasAccess) continue;
        studentsWithAccessCount += 1;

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
        moduleId: lesson.moduleId,
        moduleTitle: lesson.moduleTitle,
        stageTitle: lesson.stageTitle,
        totalVideoParts: lesson.videos.length,
        studentsWithAccessCount,
        hasQuiz: Boolean(lesson.quizId),
        quizTitle: lesson.quizTitle,
        startedCount,
        completedCount,
        attemptsCount,
        passedCount,
        passRatePercent:
          studentsWithAccessCount > 0 && lesson.quizId
            ? Math.round((passedCount / studentsWithAccessCount) * 100)
            : null,
        averageScorePercent:
          scores.length > 0
            ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length)
            : null,
      };
    });

    const totalStudents = studentRows.length;
    const accessibleRows = studentRows.filter((s) => s.hasAccess);
    const avgCompletion =
      accessibleRows.length > 0
        ? Math.round(
            accessibleRows.reduce((acc, s) => acc + s.completionPercent, 0) /
              accessibleRows.length,
          )
        : 0;

    return {
      summary: {
        totalStudents,
        studentsWithAccess: accessibleRows.length,
        studentsWithoutAccess: studentRows.filter((s) => !s.hasAccess).length,
        startedStudents: accessibleRows.filter((s) => s.hasStarted).length,
        totalLessons: lessonsFlat.length,
        notStartedStudents: accessibleRows.filter((s) => s.hasNotStarted).length,
        fallingBehindStudents: accessibleRows.filter((s) => s.isFallingBehind)
          .length,
        completedStudents: accessibleRows.filter(
          (s) => s.statusCategory === LearningReportStatusFilter.COMPLETED,
        ).length,
        averageCompletionPercent: avgCompletion,
      },
      students: studentRows,
      lessons: lessonStats,
      modules: Array.from(moduleById.values()).map((m) => ({
        id: m.id,
        title: m.title,
        accessMode: m.accessMode,
      })),
    };
  }

  // -------------------------------------------------------------------------
  // SYNCHRONIZED STUDENT PROFILE & CURRICULUM GROUP ACCESS MANAGEMENT
  // -------------------------------------------------------------------------

  async getStudentLearningAccess(
    actor: AuthenticatedUser,
    studentId: string,
  ) {
    if (actor.role === UserRole.STUDENT) {
      throw new ForbiddenException(
        'Only administrators and curators can view student learning access settings.',
      );
    }

    await this.ownership.assertCanReadStudent(actor, studentId);
    const curatorAssignmentRole =
      actor.role === UserRole.CURATOR &&
      actor.curatorProfileId &&
      this.ownership?.getActiveCuratorAssignmentRole
        ? await this.ownership.getActiveCuratorAssignmentRole(
            actor.curatorProfileId,
            studentId,
          )
        : null;
    const canManage =
      actor.role === UserRole.ADMIN ||
      actor.role === UserRole.MENTOR ||
      (actor.role === UserRole.CURATOR &&
        curatorAssignmentRole === CuratorAssignmentRole.PRIMARY);

    const [student, rawActiveTree] = await Promise.all([
      this.prisma.studentProfile.findUnique({
        where: { id: studentId },
        include: {
          user: { select: SAFE_USER_SELECT },
          groupMemberships: {
            where: { leftAt: null, group: { archivedAt: null } },
            include: {
              group: {
                include: {
                  parentGroup: {
                    select: { id: true, name: true, color: true, archivedAt: true },
                  },
                },
              },
            },
            orderBy: [{ isPrimary: 'desc' }, { joinedAt: 'asc' }],
          },
        },
      }),
      this.loadFullTree(false, { forStaff: actor.role === UserRole.ADMIN }),
    ]);

    const activeTree = this.isRestrictedStaff(actor)
      ? filterCurriculumTreeForStaff(actor.id, rawActiveTree)
      : rawActiveTree;

    if (!student || student.archivedAt) {
      throw new NotFoundException('Student profile not found.');
    }

    const studentCtx = buildStudentMembershipContext(
      student.id,
      student.groupMemberships ?? [],
    );

    const groups = (student.groupMemberships ?? [])
      .filter((m: any) => m.group && !m.group.archivedAt)
      .map((m: any) => ({
        id: m.group.id,
        name: m.group.name,
        category: m.group.category,
        color: m.group.color,
        isPrimary: m.isPrimary,
        isSubgroup: Boolean(m.group.parentGroupId),
        parentGroupId: m.group.parentGroupId,
        parentGroupName: m.group.parentGroup?.name ?? null,
      }));

    let openModulesCount = 0;
    let closedModulesCount = 0;
    let openLessonsCount = 0;
    let closedLessonsCount = 0;
    let groupGrantedModulesCount = 0;
    let individualGrantedModulesCount = 0;

    const modules = activeTree.map((mod: any) => {
      const modEval = evaluateModuleAccessForStudent(
        studentCtx,
        mod as unknown as ModuleAccessRuleSource,
      );
      const matchedModuleGroups = getMatchedGroupAccessRules(
        studentCtx,
        mod.groupAccess,
      );
      const modStudentRule = (mod.studentAccess ?? []).find(
        (sa: any) => sa.studentId === student.id,
      );
      const moduleIndividualOverride = modStudentRule
        ? modStudentRule.accessType === LearningAccessOverrideType.DENY
          ? StudentLearningAccessAction.DENY
          : StudentLearningAccessAction.ALLOW
        : null;

      if (modEval.hasAccess) {
        openModulesCount += 1;
        if (modEval.matchedVia === 'GROUP' || modEval.matchedVia === 'SUBGROUP') {
          groupGrantedModulesCount += 1;
        } else if (modEval.matchedVia === 'INDIVIDUAL') {
          individualGrantedModulesCount += 1;
        }
      } else {
        closedModulesCount += 1;
      }

      const stages = (mod.stages ?? []).map((st: any) => ({
        id: st.id,
        title: st.title,
        sortOrder: st.sortOrder,
        lessons: (st.lessons ?? []).map((lesson: any) => {
          const lessonEval = evaluateLessonAccessForStudent(
            studentCtx,
            lesson as unknown as LessonAccessRuleSource,
            mod as unknown as ModuleAccessRuleSource,
          );
          const lessonStudentRule = (lesson.studentAccess ?? []).find(
            (sa: any) => sa.studentId === student.id,
          );
          const lessonIndividualOverride = lessonStudentRule
            ? lessonStudentRule.accessType === LearningAccessOverrideType.DENY
              ? StudentLearningAccessAction.DENY
              : StudentLearningAccessAction.ALLOW
            : null;
          const matchedLessonGroups = lessonEval.inheritedFromModule
            ? matchedModuleGroups
            : getMatchedGroupAccessRules(studentCtx, lesson.groupAccess);

          if (lessonEval.hasAccess) {
            openLessonsCount += 1;
          } else {
            closedLessonsCount += 1;
          }

          return {
            id: lesson.id,
            stageId: st.id,
            moduleId: mod.id,
            title: lesson.title,
            isActive: lesson.isActive,
            lessonAccessMode:
              lesson.accessMode ?? LessonAccessMode.INHERIT_MODULE,
            videoCount: normalizeLessonVideos(lesson).length,
            hasAccess: lessonEval.hasAccess,
            matchedVia: lessonEval.matchedVia,
            inheritedFromModule: lessonEval.inheritedFromModule,
            individualOverride: lessonIndividualOverride,
            grantedGroups: matchedLessonGroups,
          };
        }),
      }));

      return {
        id: mod.id,
        title: mod.title,
        description: mod.description,
        isActive: mod.isActive,
        accessMode: mod.accessMode,
        hasAccess: modEval.hasAccess,
        matchedVia: modEval.matchedVia,
        individualOverride: moduleIndividualOverride,
        grantedGroups: matchedModuleGroups,
        stages,
      };
    });

    return {
      student: {
        id: student.id,
        fullName: student.user.fullName,
        email: student.user.email,
      },
      canManage,
      groups,
      summary: {
        totalModules: modules.length,
        openModules: openModulesCount,
        closedModules: closedModulesCount,
        openLessons: openLessonsCount,
        closedLessons: closedLessonsCount,
        groupGrantedModules: groupGrantedModulesCount,
        individualGrantedModules: individualGrantedModulesCount,
      },
      modules,
    };
  }

  async setStudentModuleAccess(
    actor: AuthenticatedUser,
    studentId: string,
    moduleId: string,
    dto: SetStudentLearningAccessDto,
  ) {
    await this.assertCanManageCurriculum(actor);
    await this.ownership.assertCanWriteStudent(actor, studentId);

    const mod = await this.prisma.learningModule.findUnique({
      where: { id: moduleId },
      include: { ...STAFF_ACCESS_INCLUDE },
    });
    if (!mod || mod.archivedAt) {
      throw new NotFoundException('Learning module not found.');
    }
    this.assertStaffCanAccessModule(actor, mod);

    await this.prisma.$transaction(async (tx) => {
      if (dto.action === StudentLearningAccessAction.INHERIT) {
        if (tx.learningModuleStudentAccess?.deleteMany) {
          await tx.learningModuleStudentAccess.deleteMany({
            where: { moduleId, studentId },
          });
        }
      } else {
        const accessType =
          dto.action === StudentLearningAccessAction.DENY
            ? LearningAccessOverrideType.DENY
            : LearningAccessOverrideType.ALLOW;
        if (tx.learningModuleStudentAccess?.upsert) {
          await tx.learningModuleStudentAccess.upsert({
            where: { moduleId_studentId: { moduleId, studentId } },
            create: { moduleId, studentId, accessType },
            update: { accessType },
          });
        } else if (
          tx.learningModuleStudentAccess?.deleteMany &&
          tx.learningModuleStudentAccess?.createMany
        ) {
          await tx.learningModuleStudentAccess.deleteMany({
            where: { moduleId, studentId },
          });
          await tx.learningModuleStudentAccess.createMany({
            data: [{ moduleId, studentId, accessType }],
            skipDuplicates: true,
          });
        }
      }

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId,
          curatorId: actor.curatorProfileId,
          category: 'learning',
          actionType: 'STUDENT_MODULE_ACCESS_UPDATED',
          actionDescription: `${actor.fullName} set module "${mod.title}" access to ${dto.action} for student`,
          entityType: 'learning_module',
          entityId: moduleId,
          metadata: { studentId, action: dto.action },
        },
      });
    });

    await this.accessCache?.invalidateStudentAccess(studentId);
    return this.getStudentLearningAccess(actor, studentId);
  }

  async setStudentLessonAccess(
    actor: AuthenticatedUser,
    studentId: string,
    lessonId: string,
    dto: SetStudentLearningAccessDto,
  ) {
    await this.assertCanManageCurriculum(actor);
    await this.ownership.assertCanWriteStudent(actor, studentId);

    const lesson = await this.prisma.videoLesson.findUnique({
      where: { id: lessonId },
      include: {
        ...STAFF_ACCESS_INCLUDE,
        stage: {
          include: {
            ...STAFF_ACCESS_INCLUDE,
            module: { include: { ...STAFF_ACCESS_INCLUDE } },
          },
        },
      },
    });
    if (!lesson || lesson.archivedAt) {
      throw new NotFoundException('Video lesson not found.');
    }
    this.assertStaffCanAccessLesson(
      actor,
      lesson,
      (lesson as any).stage,
      (lesson as any).stage?.module,
    );

    await this.prisma.$transaction(async (tx) => {
      if (dto.action === StudentLearningAccessAction.INHERIT) {
        if (tx.videoLessonStudentAccess?.deleteMany) {
          await tx.videoLessonStudentAccess.deleteMany({
            where: { lessonId, studentId },
          });
        }
      } else {
        const accessType =
          dto.action === StudentLearningAccessAction.DENY
            ? LearningAccessOverrideType.DENY
            : LearningAccessOverrideType.ALLOW;
        if (tx.videoLessonStudentAccess?.upsert) {
          await tx.videoLessonStudentAccess.upsert({
            where: { lessonId_studentId: { lessonId, studentId } },
            create: { lessonId, studentId, accessType },
            update: { accessType },
          });
        } else if (
          tx.videoLessonStudentAccess?.deleteMany &&
          tx.videoLessonStudentAccess?.createMany
        ) {
          await tx.videoLessonStudentAccess.deleteMany({
            where: { lessonId, studentId },
          });
          await tx.videoLessonStudentAccess.createMany({
            data: [{ lessonId, studentId, accessType }],
            skipDuplicates: true,
          });
        }
      }

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId,
          curatorId: actor.curatorProfileId,
          category: 'learning',
          actionType: 'STUDENT_LESSON_ACCESS_UPDATED',
          actionDescription: `${actor.fullName} set video lesson "${lesson.title}" access to ${dto.action} for student`,
          entityType: 'video_lesson',
          entityId: lessonId,
          metadata: { studentId, action: dto.action },
        },
      });
    });

    await this.accessCache?.invalidateStudentAccess(studentId);
    return this.getStudentLearningAccess(actor, studentId);
  }

  private async assertCanManageGroupLearningAccess(
    actor: AuthenticatedUser,
    groupId: string,
  ) {
    await this.assertCanManageCurriculum(actor);
    const group = await this.prisma.studentGroup.findFirst({
      where: { id: groupId, archivedAt: null },
      include: {
        parentGroup: { select: { id: true, name: true } },
      },
    });
    if (!group) {
      throw new NotFoundException('Student group not found.');
    }
    if (actor.role === UserRole.CURATOR || actor.role === UserRole.MENTOR) {
      const { accessibleGroupIds } = await this.getCuratorAccessibleScope(actor);
      if (!accessibleGroupIds || !accessibleGroupIds.has(groupId)) {
        throw new ForbiddenException(
          'You can only manage curriculum access for groups within your scope.',
        );
      }
    }
    return group;
  }

  async getGroupLearningAccess(actor: AuthenticatedUser, groupId: string) {
    const group = await this.assertCanManageGroupLearningAccess(actor, groupId);
    const rawActiveTree = await this.loadFullTree(false, {
      forStaff: actor.role === UserRole.ADMIN,
    });
    const activeTree = this.isRestrictedStaff(actor)
      ? filterCurriculumTreeForStaff(actor.id, rawActiveTree)
      : rawActiveTree;

    const moduleIds: string[] = [];
    const lessonIds: string[] = [];

    const modules = activeTree.map((mod: any) => {
      const hasDirectGroupAccess = (mod.groupAccess ?? []).some(
        (ga: any) => ga.groupId === groupId,
      );
      const hasParentGroupAccess = Boolean(
        group.parentGroupId &&
          (mod.groupAccess ?? []).some(
            (ga: any) => ga.groupId === group.parentGroupId,
          ),
      );
      if (hasDirectGroupAccess) moduleIds.push(mod.id);

      return {
        id: mod.id,
        title: mod.title,
        accessMode: mod.accessMode,
        hasGroupAccess: hasDirectGroupAccess,
        inheritedFromParentGroup: hasParentGroupAccess,
        stages: (mod.stages ?? []).map((st: any) => ({
          id: st.id,
          title: st.title,
          lessons: (st.lessons ?? []).map((lesson: any) => {
            const hasDirectLessonGroupAccess = (lesson.groupAccess ?? []).some(
              (ga: any) => ga.groupId === groupId,
            );
            if (hasDirectLessonGroupAccess) lessonIds.push(lesson.id);
            return {
              id: lesson.id,
              title: lesson.title,
              accessMode:
                lesson.accessMode ?? LessonAccessMode.INHERIT_MODULE,
              hasGroupAccess: hasDirectLessonGroupAccess,
            };
          }),
        })),
      };
    });

    return {
      group: {
        id: group.id,
        name: group.name,
        category: group.category,
        color: group.color,
        parentGroupId: group.parentGroupId,
        parentGroupName: group.parentGroup?.name ?? null,
      },
      moduleIds,
      lessonIds,
      modules,
    };
  }

  async updateGroupLearningAccess(
    actor: AuthenticatedUser,
    groupId: string,
    dto: UpdateGroupLearningAccessDto,
  ) {
    const group = await this.assertCanManageGroupLearningAccess(actor, groupId);

    const uniqueModuleIds =
      dto.moduleIds !== undefined ? Array.from(new Set(dto.moduleIds)) : null;
    const uniqueLessonIds =
      dto.lessonIds !== undefined ? Array.from(new Set(dto.lessonIds)) : null;

    const restricted = this.isRestrictedStaff(actor);
    let manageableModuleIds: string[] | null = null;
    let manageableLessonIds: string[] | null = null;

    if (restricted) {
      const rawActiveTree = await this.loadFullTree(false, { forStaff: false });
      const visibleTree = filterCurriculumTreeForStaff(actor.id, rawActiveTree as any);
      manageableModuleIds = visibleTree
        .filter((m: any) => evaluateModuleAccessForStaff(actor.id, m).hasAccess)
        .map((m: any) => m.id);
      manageableLessonIds = visibleTree.flatMap((m: any) =>
        (m.stages ?? []).flatMap((st: any) => (st.lessons ?? []).map((l: any) => l.id)),
      );
    }

    if (uniqueModuleIds && uniqueModuleIds.length > 0) {
      const foundMods = await this.prisma.learningModule.findMany({
        where: { id: { in: uniqueModuleIds }, archivedAt: null },
        include: restricted ? STAFF_ACCESS_INCLUDE : undefined,
      });
      if (foundMods.length !== uniqueModuleIds.length) {
        throw new BadRequestException(
          'One or more specified learning modules were not found or are archived.',
        );
      }
      if (restricted) {
        for (const mod of foundMods) {
          this.assertStaffCanAccessModule(actor, mod);
        }
      }
    }

    if (uniqueLessonIds && uniqueLessonIds.length > 0) {
      const foundLessons = await this.prisma.videoLesson.findMany({
        where: { id: { in: uniqueLessonIds }, archivedAt: null },
        include: restricted
          ? {
              ...STAFF_ACCESS_INCLUDE,
              stage: {
                include: {
                  ...STAFF_ACCESS_INCLUDE,
                  module: { include: STAFF_ACCESS_INCLUDE },
                },
              },
            }
          : undefined,
      });
      if (foundLessons.length !== uniqueLessonIds.length) {
        throw new BadRequestException(
          'One or more specified video lessons were not found or are archived.',
        );
      }
      if (restricted) {
        for (const les of foundLessons as any[]) {
          this.assertStaffCanAccessLesson(actor, les, les.stage, les.stage?.module);
        }
      }
    }

    await this.prisma.$transaction(async (tx) => {
      if (uniqueModuleIds !== null) {
        if (tx.learningModuleGroupAccess?.deleteMany) {
          if (restricted) {
            if (manageableModuleIds && manageableModuleIds.length > 0) {
              await tx.learningModuleGroupAccess.deleteMany({
                where: { groupId, moduleId: { in: manageableModuleIds } },
              });
            }
          } else {
            await tx.learningModuleGroupAccess.deleteMany({
              where: { groupId },
            });
          }
        }
        if (
          uniqueModuleIds.length > 0 &&
          tx.learningModuleGroupAccess?.createMany
        ) {
          await tx.learningModuleGroupAccess.createMany({
            data: uniqueModuleIds.map((moduleId) => ({ moduleId, groupId })),
            skipDuplicates: true,
          });
        }
      }

      if (uniqueLessonIds !== null) {
        if (tx.videoLessonGroupAccess?.deleteMany) {
          if (restricted) {
            if (manageableLessonIds && manageableLessonIds.length > 0) {
              await tx.videoLessonGroupAccess.deleteMany({
                where: { groupId, lessonId: { in: manageableLessonIds } },
              });
            }
          } else {
            await tx.videoLessonGroupAccess.deleteMany({
              where: { groupId },
            });
          }
        }
        if (
          uniqueLessonIds.length > 0 &&
          tx.videoLessonGroupAccess?.createMany
        ) {
          await tx.videoLessonGroupAccess.createMany({
            data: uniqueLessonIds.map((lessonId) => ({ lessonId, groupId })),
            skipDuplicates: true,
          });
        }
      }

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          category: 'learning',
          actionType: 'GROUP_LEARNING_ACCESS_UPDATED',
          actionDescription: `${actor.fullName} updated curriculum access for group "${group.name}"`,
          entityType: 'student_group',
          entityId: groupId,
          metadata: {
            moduleCount: uniqueModuleIds?.length ?? null,
            lessonCount: uniqueLessonIds?.length ?? null,
          },
        },
      });
    });

    await this.accessCache?.invalidateGlobalAccess();
    return this.getGroupLearningAccess(actor, groupId);
  }

  // -------------------------------------------------------------------------
  // ADMIN PANEL: CURATOR & MENTOR LEARNING LIBRARY ACCESS MANAGEMENT
  // -------------------------------------------------------------------------

  async getStaffLearningAccessOverview(actor: AuthenticatedUser) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException(
        'Only administrators can manage staff Learning Library access.',
      );
    }

    const [curatorProfiles, mentorProfiles, rawModules] = await Promise.all([
      this.prisma.curatorProfile?.findMany
        ? this.prisma.curatorProfile.findMany({
            where: {
              archivedAt: null,
              status: { not: CuratorStatus.INACTIVE },
              user: { archivedAt: null, isActive: true, role: UserRole.CURATOR },
            },
            orderBy: [{ user: { fullName: 'asc' } }],
            include: {
              user: { select: SAFE_USER_SELECT },
            },
          })
        : Promise.resolve([]),
      this.prisma.mentorProfile?.findMany
        ? this.prisma.mentorProfile.findMany({
            where: {
              archivedAt: null,
              status: { not: MentorStatus.INACTIVE },
              user: { archivedAt: null, isActive: true, role: UserRole.MENTOR },
            },
            orderBy: [{ user: { fullName: 'asc' } }],
            include: {
              user: { select: SAFE_USER_SELECT },
            },
          })
        : Promise.resolve([]),
      this.loadFullTree(false, { forStaff: true }),
    ]);

    const curators = curatorProfiles.map((cp: any) => ({
      userId: cp.userId,
      profileId: cp.id,
      role: UserRole.CURATOR,
      fullName: cp.user?.fullName ?? '',
      email: cp.user?.email ?? '',
      status: cp.status,
      specialization: cp.specialization ?? null,
      region: cp.region ?? null,
    }));

    const mentors = mentorProfiles.map((mp: any) => ({
      userId: mp.userId,
      profileId: mp.id,
      role: UserRole.MENTOR,
      fullName: mp.user?.fullName ?? '',
      email: mp.user?.email ?? '',
      status: mp.status,
      specialization: mp.specialization ?? null,
      region: mp.region ?? null,
    }));

    const modules = rawModules.map((mod: any) => {
      const modStaff = this.formatStaffAccess(mod.staffAccess);
      return {
        id: mod.id,
        title: mod.title,
        description: mod.description,
        isActive: mod.isActive,
        accessMode: mod.accessMode,
        staffUserIds: modStaff.userIds,
        staffAccess: modStaff,
        stages: (mod.stages ?? []).map((st: any) => {
          const stStaff = this.formatStaffAccess(st.staffAccess);
          return {
            id: st.id,
            moduleId: mod.id,
            title: st.title,
            staffUserIds: stStaff.userIds,
            staffAccess: stStaff,
            lessons: (st.lessons ?? []).map((l: any) => {
              const lStaff = this.formatStaffAccess(l.staffAccess);
              return {
                id: l.id,
                stageId: st.id,
                moduleId: mod.id,
                title: l.title,
                isActive: l.isActive,
                staffUserIds: lStaff.userIds,
                staffAccess: lStaff,
              };
            }),
          };
        }),
      };
    });

    return {
      curators,
      mentors,
      modules,
    };
  }

  async updateModuleStaffAccess(
    actor: AuthenticatedUser,
    moduleId: string,
    dto: UpdateStaffLearningAccessDto,
  ) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException(
        'Only administrators can manage staff Learning Library access.',
      );
    }

    const mod = await this.prisma.learningModule.findUnique({
      where: { id: moduleId },
      include: { ...STAFF_ACCESS_INCLUDE },
    });
    if (!mod || mod.archivedAt) {
      throw new NotFoundException('Learning module not found.');
    }

    const nextUserIds = await this.resolveAndValidateStaffUserIds(dto);
    const previousUserIds = ((mod as any).staffAccess ?? []).map(
      (s: any) => s.userId,
    );

    await this.prisma.$transaction(async (tx) => {
      if (tx.learningModuleStaffAccess?.deleteMany) {
        await tx.learningModuleStaffAccess.deleteMany({
          where: { moduleId },
        });
      }
      if (nextUserIds.length > 0 && tx.learningModuleStaffAccess?.createMany) {
        await tx.learningModuleStaffAccess.createMany({
          data: nextUserIds.map((userId) => ({
            moduleId,
            userId,
            grantedById: actor.id,
          })),
          skipDuplicates: true,
        });
      }

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          category: 'learning',
          actionType: 'LEARNING_MODULE_STAFF_ACCESS_UPDATED',
          actionDescription: `${actor.fullName} updated staff access for learning module "${mod.title}" (${nextUserIds.length} staff member(s))`,
          entityType: 'learning_module',
          entityId: moduleId,
          metadata: {
            staffUserIds: nextUserIds,
            previousCount: previousUserIds.length,
            nextCount: nextUserIds.length,
          },
        },
      });
    });

    await this.accessCache?.invalidateGlobalAccess();
    const affectedStaff = Array.from(
      new Set([...previousUserIds, ...nextUserIds]),
    ).map((id) => `staff:${id}`);
    if (affectedStaff.length > 0) {
      await this.accessCache?.invalidateStudentsAccess(affectedStaff);
    }

    return {
      moduleId,
      staffUserIds: nextUserIds,
    };
  }

  async updateStageStaffAccess(
    actor: AuthenticatedUser,
    stageId: string,
    dto: UpdateStaffLearningAccessDto,
  ) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException(
        'Only administrators can manage staff Learning Library access.',
      );
    }

    const stage = await this.prisma.learningStage.findUnique({
      where: { id: stageId },
      include: { ...STAFF_ACCESS_INCLUDE },
    });
    if (!stage || stage.archivedAt) {
      throw new NotFoundException('Learning stage not found.');
    }

    const nextUserIds = await this.resolveAndValidateStaffUserIds(dto);
    const previousUserIds = ((stage as any).staffAccess ?? []).map(
      (s: any) => s.userId,
    );

    await this.prisma.$transaction(async (tx) => {
      if (tx.learningStageStaffAccess?.deleteMany) {
        await tx.learningStageStaffAccess.deleteMany({
          where: { stageId },
        });
      }
      if (nextUserIds.length > 0 && tx.learningStageStaffAccess?.createMany) {
        await tx.learningStageStaffAccess.createMany({
          data: nextUserIds.map((userId) => ({
            stageId,
            userId,
            grantedById: actor.id,
          })),
          skipDuplicates: true,
        });
      }

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          category: 'learning',
          actionType: 'LEARNING_STAGE_STAFF_ACCESS_UPDATED',
          actionDescription: `${actor.fullName} updated staff access for learning stage "${stage.title}" (${nextUserIds.length} staff member(s))`,
          entityType: 'learning_stage',
          entityId: stageId,
          metadata: {
            staffUserIds: nextUserIds,
            previousCount: previousUserIds.length,
            nextCount: nextUserIds.length,
          },
        },
      });
    });

    await this.accessCache?.invalidateGlobalAccess();
    const affectedStaff = Array.from(
      new Set([...previousUserIds, ...nextUserIds]),
    ).map((id) => `staff:${id}`);
    if (affectedStaff.length > 0) {
      await this.accessCache?.invalidateStudentsAccess(affectedStaff);
    }

    return {
      stageId,
      staffUserIds: nextUserIds,
    };
  }

  async updateLessonStaffAccess(
    actor: AuthenticatedUser,
    lessonId: string,
    dto: UpdateStaffLearningAccessDto,
  ) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException(
        'Only administrators can manage staff Learning Library access.',
      );
    }

    const lesson = await this.prisma.videoLesson.findUnique({
      where: { id: lessonId },
      include: { ...STAFF_ACCESS_INCLUDE },
    });
    if (!lesson || lesson.archivedAt) {
      throw new NotFoundException('Video lesson not found.');
    }

    const nextUserIds = await this.resolveAndValidateStaffUserIds(dto);
    const previousUserIds = ((lesson as any).staffAccess ?? []).map(
      (s: any) => s.userId,
    );

    await this.prisma.$transaction(async (tx) => {
      if (tx.videoLessonStaffAccess?.deleteMany) {
        await tx.videoLessonStaffAccess.deleteMany({
          where: { lessonId },
        });
      }
      if (nextUserIds.length > 0 && tx.videoLessonStaffAccess?.createMany) {
        await tx.videoLessonStaffAccess.createMany({
          data: nextUserIds.map((userId) => ({
            lessonId,
            userId,
            grantedById: actor.id,
          })),
          skipDuplicates: true,
        });
      }

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          category: 'learning',
          actionType: 'VIDEO_LESSON_STAFF_ACCESS_UPDATED',
          actionDescription: `${actor.fullName} updated staff access for video lesson "${lesson.title}" (${nextUserIds.length} staff member(s))`,
          entityType: 'video_lesson',
          entityId: lessonId,
          metadata: {
            staffUserIds: nextUserIds,
            previousCount: previousUserIds.length,
            nextCount: nextUserIds.length,
          },
        },
      });
    });

    await this.accessCache?.invalidateGlobalAccess();
    const affectedStaff = Array.from(
      new Set([...previousUserIds, ...nextUserIds]),
    ).map((id) => `staff:${id}`);
    if (affectedStaff.length > 0) {
      await this.accessCache?.invalidateStudentsAccess(affectedStaff);
    }

    return {
      lessonId,
      staffUserIds: nextUserIds,
    };
  }

  // -------------------------------------------------------------------------
  // STAFF DASHBOARD ACCESS SUMMARY & MULTI-MODULE STAFF ACCESS MANAGEMENT
  // -------------------------------------------------------------------------

  async getMyStaffLearningAccess(actor: AuthenticatedUser) {
    if (actor.role === UserRole.STUDENT) {
      throw new ForbiddenException(
        'Staff learning access summary is only available to Admin, Curator, and Mentor accounts.',
      );
    }

    if (actor.role === UserRole.ADMIN) {
      const allModules = await this.loadFullTree(false, { forStaff: false });
      return {
        role: actor.role,
        modules: allModules.map((mod: any) => {
          const stages = mod.stages ?? [];
          const lessons = stages.flatMap((st: any) => st.lessons ?? []);
          return {
            id: mod.id,
            title: mod.title,
            description: mod.description ?? null,
            accessScope: 'ADMIN' as const,
            stageCount: stages.length,
            lessonCount: lessons.length,
            firstLessonId: lessons[0]?.id ?? null,
          };
        }),
      };
    }

    await this.assertCanManageCurriculum(actor);
    const rawModules = await this.loadFullTree(false, { forStaff: false });
    const filtered = filterCurriculumTreeForStaff(actor.id, rawModules as any);

    const modules = filtered.map((mod: any) => {
      const hasDirectModuleGrant = evaluateModuleAccessForStaff(actor.id, mod).hasAccess;
      const stages = mod.stages ?? [];
      const hasDirectStageGrant = stages.some((st: any) => {
        const evalSt = evaluateStageAccessForStaff(actor.id, st, mod);
        return evalSt.hasAccess && !evalSt.inheritedFromModule;
      });
      const lessons = stages.flatMap((st: any) => st.lessons ?? []);
      const accessScope: 'MODULE' | 'STAGE' | 'LESSON' = hasDirectModuleGrant
        ? 'MODULE'
        : hasDirectStageGrant
          ? 'STAGE'
          : 'LESSON';

      return {
        id: mod.id,
        title: mod.title,
        description: mod.description ?? null,
        accessScope,
        stageCount: stages.length,
        lessonCount: lessons.length,
        firstLessonId: lessons[0]?.id ?? null,
      };
    });

    return {
      role: actor.role,
      modules,
    };
  }

  async setStaffMemberModuleAccess(
    actor: AuthenticatedUser,
    userId: string,
    dto: SetStaffMemberModuleAccessDto,
  ) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException(
        'Only administrators can manage staff Learning Library access.',
      );
    }

    const staffUser = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        fullName: true,
        email: true,
        role: true,
        isActive: true,
        archivedAt: true,
      },
    });
    if (
      !staffUser ||
      staffUser.archivedAt ||
      staffUser.isActive === false ||
      (staffUser.role !== UserRole.CURATOR && staffUser.role !== UserRole.MENTOR)
    ) {
      throw new NotFoundException('Active Curator or Mentor account not found.');
    }

    const uniqueModuleIds = Array.from(new Set(dto.moduleIds ?? []));
    if (uniqueModuleIds.length > 0) {
      const validModules = await this.prisma.learningModule.findMany({
        where: { id: { in: uniqueModuleIds }, archivedAt: null },
        select: { id: true },
      });
      if (validModules.length !== uniqueModuleIds.length) {
        throw new BadRequestException(
          'One or more selected learning modules do not exist or are archived.',
        );
      }
    }

    let previousModuleIds: string[] = [];
    let revokedModuleIds: string[] = [];

    await this.prisma.$transaction(async (tx) => {
      const existingGrants = await tx.learningModuleStaffAccess.findMany({
        where: { userId },
        select: { moduleId: true },
      });
      previousModuleIds = existingGrants.map((g) => g.moduleId);
      const nextSet = new Set(uniqueModuleIds);
      revokedModuleIds = previousModuleIds.filter((id) => !nextSet.has(id));

      await tx.learningModuleStaffAccess.deleteMany({
        where: { userId },
      });

      if (uniqueModuleIds.length > 0) {
        await tx.learningModuleStaffAccess.createMany({
          data: uniqueModuleIds.map((moduleId) => ({
            moduleId,
            userId,
            grantedById: actor.id,
          })),
          skipDuplicates: true,
        });
      }

      // Clear any stage/lesson child grants belonging to modules NOT in the new authoritative moduleIds set
      // so revoked or partial stage/lesson grants cannot bypass module revocation.
      if (tx.learningStageStaffAccess?.deleteMany) {
        await tx.learningStageStaffAccess.deleteMany({
          where:
            uniqueModuleIds.length > 0
              ? { userId, stage: { moduleId: { notIn: uniqueModuleIds } } }
              : { userId },
        });
      }
      if (tx.videoLessonStaffAccess?.deleteMany) {
        await tx.videoLessonStaffAccess.deleteMany({
          where:
            uniqueModuleIds.length > 0
              ? {
                  userId,
                  lesson: { stage: { moduleId: { notIn: uniqueModuleIds } } },
                }
              : { userId },
        });
      }

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          category: 'learning',
          actionType: 'STAFF_LEARNING_MODULES_UPDATED',
          actionDescription: `${actor.fullName} updated Learning Library module access for ${staffUser.fullName} (${uniqueModuleIds.length} module(s))`,
          entityType: 'user',
          entityId: userId,
          metadata: {
            staffUserId: userId,
            staffRole: staffUser.role,
            moduleIds: uniqueModuleIds,
            previousCount: previousModuleIds.length,
            nextCount: uniqueModuleIds.length,
            revokedModuleIds,
          },
        },
      });
    });

    await this.accessCache?.invalidateGlobalAccess();
    await this.accessCache?.invalidateStudentsAccess([`staff:${userId}`]);

    return {
      userId,
      role: staffUser.role,
      moduleIds: uniqueModuleIds,
      revokedModuleIds,
    };
  }

  async bulkUpdateStaffModuleAccess(
    actor: AuthenticatedUser,
    dto: BulkStaffModuleAccessDto,
  ) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException(
        'Only administrators can manage staff Learning Library access.',
      );
    }

    const mode = dto.mode ?? BulkStaffAccessMode.SET;
    const staffUserIds = await this.resolveAndValidateStaffUserIds({
      staffUserIds: dto.staffUserIds,
    });
    if (staffUserIds.length === 0) {
      throw new BadRequestException('Select at least one Curator or Mentor.');
    }

    const moduleIds = Array.from(new Set(dto.moduleIds ?? []));
    if (moduleIds.length > 0) {
      const validModules = await this.prisma.learningModule.findMany({
        where: { id: { in: moduleIds }, archivedAt: null },
        select: { id: true },
      });
      if (validModules.length !== moduleIds.length) {
        throw new BadRequestException(
          'One or more selected learning modules do not exist or are archived.',
        );
      }
    }

    await this.prisma.$transaction(async (tx) => {
      if (mode === BulkStaffAccessMode.SET) {
        const existing = await tx.learningModuleStaffAccess.findMany({
          where: { userId: { in: staffUserIds } },
          select: { userId: true, moduleId: true },
        });
        const nextSet = new Set(moduleIds);

        await tx.learningModuleStaffAccess.deleteMany({
          where: { userId: { in: staffUserIds } },
        });
        if (moduleIds.length > 0) {
          const rows = staffUserIds.flatMap((userId) =>
            moduleIds.map((moduleId) => ({
              moduleId,
              userId,
              grantedById: actor.id,
            })),
          );
          await tx.learningModuleStaffAccess.createMany({
            data: rows,
            skipDuplicates: true,
          });
        }

        // Clear nested stage/lesson grants outside the authoritative moduleIds set
        if (tx.learningStageStaffAccess?.deleteMany) {
          await tx.learningStageStaffAccess.deleteMany({
            where:
              moduleIds.length > 0
                ? {
                    userId: { in: staffUserIds },
                    stage: { moduleId: { notIn: moduleIds } },
                  }
                : { userId: { in: staffUserIds } },
          });
        }
        if (tx.videoLessonStaffAccess?.deleteMany) {
          await tx.videoLessonStaffAccess.deleteMany({
            where:
              moduleIds.length > 0
                ? {
                    userId: { in: staffUserIds },
                    lesson: { stage: { moduleId: { notIn: moduleIds } } },
                  }
                : { userId: { in: staffUserIds } },
          });
        }
      } else if (mode === BulkStaffAccessMode.GRANT) {
        if (moduleIds.length > 0) {
          const rows = staffUserIds.flatMap((userId) =>
            moduleIds.map((moduleId) => ({
              moduleId,
              userId,
              grantedById: actor.id,
            })),
          );
          await tx.learningModuleStaffAccess.createMany({
            data: rows,
            skipDuplicates: true,
          });
        }
      } else if (mode === BulkStaffAccessMode.REVOKE && moduleIds.length > 0) {
        await tx.learningModuleStaffAccess.deleteMany({
          where: {
            userId: { in: staffUserIds },
            moduleId: { in: moduleIds },
          },
        });
        if (tx.learningStageStaffAccess?.deleteMany) {
          await tx.learningStageStaffAccess.deleteMany({
            where: {
              userId: { in: staffUserIds },
              stage: { moduleId: { in: moduleIds } },
            },
          });
        }
        if (tx.videoLessonStaffAccess?.deleteMany) {
          await tx.videoLessonStaffAccess.deleteMany({
            where: {
              userId: { in: staffUserIds },
              lesson: { stage: { moduleId: { in: moduleIds } } },
            },
          });
        }
      }

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          category: 'learning',
          actionType: 'STAFF_LEARNING_MODULES_BULK_UPDATED',
          actionDescription: `${actor.fullName} applied bulk ${mode} module access (${moduleIds.length} module(s)) for ${staffUserIds.length} staff member(s)`,
          entityType: 'learning_module',
          metadata: {
            mode,
            staffUserIds,
            moduleIds,
          },
        },
      });
    });

    await this.accessCache?.invalidateGlobalAccess();
    await this.accessCache?.invalidateStudentsAccess(
      staffUserIds.map((id) => `staff:${id}`),
    );

    return {
      mode,
      staffUserIds,
      moduleIds,
      updatedStaffCount: staffUserIds.length,
    };
  }

  // -------------------------------------------------------------------------
  // VIDEO LESSON SUBTITLES MANAGEMENT & AUTHORIZED STREAMING
  // -------------------------------------------------------------------------

  private serializeSubtitleSummary(sub: any) {
    return {
      id: sub.id,
      lessonId: sub.lessonId,
      videoId: sub.videoId ?? null,
      languageCode: sub.languageCode,
      languageLabel: sub.languageLabel,
      sourceFormat: sub.sourceFormat ?? 'VTT',
      originalFileName: sub.originalFileName ?? null,
      isDefault: Boolean(sub.isDefault),
      updatedAt:
        sub.updatedAt instanceof Date
          ? sub.updatedAt.toISOString()
          : String(sub.updatedAt ?? new Date().toISOString()),
    };
  }

  private async fetchSubtitlesSummaryForPlayback(
    lessonId: string,
    videoId?: string | null,
  ) {
    if (!this.prisma.lessonVideoSubtitle?.findMany) {
      return [];
    }
    const where: Prisma.LessonVideoSubtitleWhereInput = videoId
      ? {
          lessonId,
          OR: [{ videoId }, { videoId: null }],
        }
      : { lessonId };

    const rows = await this.prisma.lessonVideoSubtitle.findMany({
      where,
      orderBy: [{ isDefault: 'desc' }, { languageLabel: 'asc' }, { createdAt: 'asc' }],
      select: {
        id: true,
        lessonId: true,
        videoId: true,
        languageCode: true,
        languageLabel: true,
        sourceFormat: true,
        originalFileName: true,
        isDefault: true,
        updatedAt: true,
      },
    });

    // If a video-specific track and a lesson-level fallback share the same languageCode,
    // prefer the video-specific track.
    const byLang = new Map<string, any>();
    for (const row of rows) {
      const existing = byLang.get(row.languageCode);
      if (!existing || (row.videoId && !existing.videoId)) {
        byLang.set(row.languageCode, row);
      }
    }
    return Array.from(byLang.values()).map((r) => this.serializeSubtitleSummary(r));
  }

  private async assertCanReadLessonForSubtitles(
    actor: AuthenticatedUser,
    lessonId: string,
  ) {
    // Reuses exact lesson access & sequential unlock checks from getLessonById
    return this.getLessonById(actor, lessonId);
  }

  private async assertCanManageLessonForSubtitles(
    actor: AuthenticatedUser,
    lessonId: string,
  ) {
    if (actor.role === UserRole.STUDENT) {
      throw new ForbiddenException(
        'Students cannot add, edit, replace, or delete video subtitles.',
      );
    }
    await this.assertCanManageCurriculum(actor);

    const lesson = await this.prisma.videoLesson.findUnique({
      where: { id: lessonId },
      include: {
        ...STAFF_ACCESS_INCLUDE,
        videos: {
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
        },
        stage: {
          include: {
            ...STAFF_ACCESS_INCLUDE,
            module: {
              include: {
                ...STAFF_ACCESS_INCLUDE,
              },
            },
          },
        },
      },
    });
    if (!lesson || lesson.archivedAt) {
      throw new NotFoundException('Video lesson not found.');
    }
    if (this.isRestrictedStaff(actor)) {
      if (
        !lesson.isActive ||
        lesson.stage.archivedAt ||
        lesson.stage.module.archivedAt ||
        !lesson.stage.module.isActive
      ) {
        throw new NotFoundException('Video lesson is not available.');
      }
      this.assertStaffCanAccessLesson(
        actor,
        lesson,
        lesson.stage,
        lesson.stage.module,
      );
    }
    return lesson;
  }

  async listLessonSubtitles(
    actor: AuthenticatedUser,
    lessonId: string,
    query: ListSubtitlesQueryDto = {},
  ) {
    const lessonView: any = await this.assertCanReadLessonForSubtitles(
      actor,
      lessonId,
    );

    const lockedVideoIds = new Set<string>();
    if (actor.role === UserRole.STUDENT && Array.isArray(lessonView?.videos)) {
      for (const v of lessonView.videos) {
        if (v?.id && v.isLocked) {
          lockedVideoIds.add(v.id);
        }
      }
      if (query.videoId && lockedVideoIds.has(query.videoId)) {
        throw new ForbiddenException(
          'Finish watching the previous video part to access subtitles for this video.',
        );
      }
    }

    const where: Prisma.LessonVideoSubtitleWhereInput = query.videoId
      ? {
          lessonId,
          OR: [{ videoId: query.videoId }, { videoId: null }],
        }
      : { lessonId };

    const rawRows = await this.prisma.lessonVideoSubtitle.findMany({
      where,
      orderBy: [{ isDefault: 'desc' }, { languageLabel: 'asc' }, { createdAt: 'asc' }],
    });

    const filteredRows =
      actor.role === UserRole.STUDENT && lockedVideoIds.size > 0
        ? rawRows.filter((row) => !row.videoId || !lockedVideoIds.has(row.videoId))
        : rawRows;

    // Deduplicate by languageCode when scoped to a specific videoId (prefer exact videoId over lesson-wide null)
    let finalRows = filteredRows;
    if (query.videoId) {
      const byLang = new Map<string, (typeof filteredRows)[number]>();
      for (const row of filteredRows) {
        const key = row.languageCode.toLowerCase();
        const prev = byLang.get(key);
        if (!prev || (row.videoId === query.videoId && prev.videoId !== query.videoId)) {
          byLang.set(key, row);
        }
      }
      finalRows = Array.from(byLang.values());
    }

    return {
      lessonId,
      videoId: query.videoId ?? null,
      subtitles: finalRows.map((row) => ({
        ...this.serializeSubtitleSummary(row),
        ...(query.includeContent ? { vttContent: row.vttContent } : {}),
      })),
    };
  }

  async getLessonSubtitleById(
    actor: AuthenticatedUser,
    lessonId: string,
    subtitleId: string,
  ) {
    const lessonView: any = await this.assertCanReadLessonForSubtitles(
      actor,
      lessonId,
    );

    const row = await this.prisma.lessonVideoSubtitle.findFirst({
      where: { id: subtitleId, lessonId },
    });
    if (!row) {
      throw new NotFoundException('Subtitle track not found.');
    }

    if (
      actor.role === UserRole.STUDENT &&
      row.videoId &&
      Array.isArray(lessonView?.videos) &&
      lessonView.videos.some((v: any) => v?.id === row.videoId && v.isLocked)
    ) {
      throw new ForbiddenException(
        'Finish watching the previous video part to access subtitles for this video.',
      );
    }

    return {
      ...this.serializeSubtitleSummary(row),
      vttContent: row.vttContent,
    };
  }

  async createLessonSubtitle(
    actor: AuthenticatedUser,
    lessonId: string,
    dto: CreateVideoSubtitleDto,
  ) {
    const lesson = await this.assertCanManageLessonForSubtitles(actor, lessonId);
    const languageCode = normalizeSubtitleLanguageCode(dto.languageCode);
    const languageLabel = resolveSubtitleLanguageLabel(
      languageCode,
      dto.languageLabel,
    );
    const parsed = parseAndNormalizeSubtitles(
      dto.content,
      dto.sourceFormat ?? null,
      dto.originalFileName ?? null,
    );

    const targetVideoId = this.resolveTargetSubtitleVideoId(lesson, dto.videoId);

    const saved = await this.prisma.$transaction(async (tx) => {
      if (tx.$executeRaw) {
        await tx.$executeRaw`SELECT id FROM video_lessons WHERE id = ${lessonId}::uuid FOR UPDATE`;
      }

      const existing = await tx.lessonVideoSubtitle.findFirst({
        where: {
          lessonId,
          videoId: targetVideoId,
          languageCode,
        },
      });

      if (existing && !dto.replaceExisting) {
        throw new BadRequestException(
          `Subtitles for language "${languageLabel}" already exist for this video. Use edit or replace instead.`,
        );
      }

      if (dto.isDefault) {
        await tx.lessonVideoSubtitle.updateMany({
          where: { lessonId, videoId: targetVideoId },
          data: { isDefault: false },
        });
      }

      const result = existing
        ? await tx.lessonVideoSubtitle.update({
            where: { id: existing.id },
            data: {
              languageLabel,
              sourceFormat: parsed.sourceFormat,
              originalFileName:
                dto.originalFileName?.trim() || existing.originalFileName,
              vttContent: parsed.vttContent,
              isDefault:
                dto.isDefault !== undefined ? dto.isDefault : existing.isDefault,
              updatedById: actor.id,
            },
          })
        : await tx.lessonVideoSubtitle.create({
            data: {
              lessonId,
              videoId: targetVideoId,
              languageCode,
              languageLabel,
              sourceFormat: parsed.sourceFormat,
              originalFileName: dto.originalFileName?.trim() || null,
              vttContent: parsed.vttContent,
              isDefault: Boolean(dto.isDefault),
              createdById: actor.id,
              updatedById: actor.id,
            },
          });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          category: 'learning',
          actionType: existing
            ? 'VIDEO_SUBTITLE_REPLACED'
            : 'VIDEO_SUBTITLE_CREATED',
          actionDescription: `${actor.fullName} ${existing ? 'replaced' : 'added'} ${languageLabel} subtitles for lesson "${lesson.title}"`,
          entityType: 'lesson_video_subtitle',
          entityId: result.id,
          metadata: {
            lessonId,
            videoId: targetVideoId,
            languageCode,
            languageLabel,
            sourceFormat: parsed.sourceFormat,
            cueCount: parsed.cueCount,
          },
        },
      });

      return result;
    });

    await this.accessCache?.invalidateGlobalAccess();

    return {
      ...this.serializeSubtitleSummary(saved),
      vttContent: saved.vttContent,
      cueCount: parsed.cueCount,
    };
  }

  async uploadLessonSubtitle(
    actor: AuthenticatedUser,
    lessonId: string,
    file: { originalname: string; mimetype: string; size: number; buffer: Buffer },
    dto: UploadVideoSubtitleDto,
  ) {
    const rawText = file.buffer.toString('utf8');
    return this.createLessonSubtitle(actor, lessonId, {
      videoId: dto.videoId,
      languageCode: dto.languageCode,
      languageLabel: dto.languageLabel,
      content: rawText,
      originalFileName: file.originalname,
      isDefault: dto.isDefault,
      replaceExisting: dto.replaceExisting,
    });
  }

  async updateLessonSubtitle(
    actor: AuthenticatedUser,
    lessonId: string,
    subtitleId: string,
    dto: UpdateVideoSubtitleDto,
  ) {
    const lesson = await this.assertCanManageLessonForSubtitles(actor, lessonId);
    const existing = await this.prisma.lessonVideoSubtitle.findFirst({
      where: { id: subtitleId, lessonId },
    });
    if (!existing) {
      throw new NotFoundException('Subtitle track not found.');
    }

    const nextLanguageCode = dto.languageCode
      ? normalizeSubtitleLanguageCode(dto.languageCode)
      : existing.languageCode;
    const nextLanguageLabel =
      dto.languageLabel !== undefined || dto.languageCode !== undefined
        ? resolveSubtitleLanguageLabel(
            nextLanguageCode,
            dto.languageLabel ?? (dto.languageCode ? null : existing.languageLabel),
          )
        : existing.languageLabel;

    let nextVttContent = existing.vttContent;
    let nextSourceFormat = existing.sourceFormat;
    let cueCount: number | undefined;

    if (dto.content !== undefined) {
      const parsed = parseAndNormalizeSubtitles(
        dto.content,
        dto.sourceFormat ?? null,
        dto.originalFileName ?? null,
      );
      nextVttContent = parsed.vttContent;
      nextSourceFormat = parsed.sourceFormat;
      cueCount = parsed.cueCount;
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      if (tx.$executeRaw) {
        await tx.$executeRaw`SELECT id FROM video_lessons WHERE id = ${lessonId}::uuid FOR UPDATE`;
      }

      if (nextLanguageCode !== existing.languageCode) {
        const collision = await tx.lessonVideoSubtitle.findFirst({
          where: {
            lessonId,
            videoId: existing.videoId,
            languageCode: nextLanguageCode,
            id: { not: subtitleId },
          },
        });
        if (collision) {
          throw new BadRequestException(
            `Subtitles for language "${nextLanguageLabel}" already exist on this video.`,
          );
        }
      }

      if (dto.isDefault === true) {
        await tx.lessonVideoSubtitle.updateMany({
          where: {
            lessonId,
            videoId: existing.videoId,
            id: { not: subtitleId },
          },
          data: { isDefault: false },
        });
      }

      const row = await tx.lessonVideoSubtitle.update({
        where: { id: subtitleId },
        data: {
          languageCode: nextLanguageCode,
          languageLabel: nextLanguageLabel,
          sourceFormat: nextSourceFormat,
          originalFileName:
            dto.originalFileName !== undefined
              ? dto.originalFileName.trim() || null
              : existing.originalFileName,
          vttContent: nextVttContent,
          isDefault:
            dto.isDefault !== undefined ? dto.isDefault : existing.isDefault,
          updatedById: actor.id,
        },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          category: 'learning',
          actionType: 'VIDEO_SUBTITLE_UPDATED',
          actionDescription: `${actor.fullName} updated ${nextLanguageLabel} subtitles for lesson "${lesson.title}"`,
          entityType: 'lesson_video_subtitle',
          entityId: subtitleId,
          metadata: {
            lessonId,
            videoId: existing.videoId,
            languageCode: nextLanguageCode,
            languageLabel: nextLanguageLabel,
          },
        },
      });

      return row;
    });

    await this.accessCache?.invalidateGlobalAccess();

    return {
      ...this.serializeSubtitleSummary(updated),
      vttContent: updated.vttContent,
      ...(cueCount !== undefined ? { cueCount } : {}),
    };
  }

  async replaceLessonSubtitle(
    actor: AuthenticatedUser,
    lessonId: string,
    subtitleId: string,
    file:
      | { originalname: string; mimetype: string; size: number; buffer: Buffer }
      | undefined,
    dto: UpdateVideoSubtitleDto = {},
  ) {
    if (!file?.buffer && !dto.content) {
      throw new BadRequestException(
        'Provide a replacement .srt/.vtt file or subtitle content.',
      );
    }

    const content = file?.buffer ? file.buffer.toString('utf8') : dto.content;
    const originalFileName = file?.originalname ?? dto.originalFileName;

    return this.updateLessonSubtitle(actor, lessonId, subtitleId, {
      ...dto,
      content,
      originalFileName,
    });
  }

  async deleteLessonSubtitle(
    actor: AuthenticatedUser,
    lessonId: string,
    subtitleId: string,
  ) {
    const lesson = await this.assertCanManageLessonForSubtitles(actor, lessonId);
    const existing = await this.prisma.lessonVideoSubtitle.findFirst({
      where: { id: subtitleId, lessonId },
    });
    if (!existing) {
      throw new NotFoundException('Subtitle track not found.');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.lessonVideoSubtitle.delete({
        where: { id: subtitleId },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          category: 'learning',
          actionType: 'VIDEO_SUBTITLE_DELETED',
          actionDescription: `${actor.fullName} removed ${existing.languageLabel} subtitles from lesson "${lesson.title}"`,
          entityType: 'lesson_video_subtitle',
          entityId: subtitleId,
          metadata: {
            lessonId,
            videoId: existing.videoId,
            languageCode: existing.languageCode,
            languageLabel: existing.languageLabel,
          },
        },
      });
    });

    await this.accessCache?.invalidateGlobalAccess();

    return {
      deleted: true,
      id: subtitleId,
      lessonId,
    };
  }

  private resolveTargetSubtitleVideoId(
    lesson: { id: string; videos?: Array<{ id: string }> },
    requestedVideoId?: string | null,
  ): string | null {
    const videos = lesson.videos ?? [];
    if (requestedVideoId) {
      // Legacy single-video lessons use virtual part id === lesson.id when lesson_videos is empty
      if (requestedVideoId === lesson.id && videos.length === 0) {
        return null;
      }
      if (!videos.some((v) => v.id === requestedVideoId)) {
        throw new BadRequestException(
          'The specified videoId does not belong to this lesson.',
        );
      }
      return requestedVideoId;
    }
    return videos[0]?.id ?? null;
  }
}
