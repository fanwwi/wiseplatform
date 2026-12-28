import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { CuratorAssignmentRole, UserRole } from '@prisma/client';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { calculateWeightedGoalProgress } from '../../common/utils/goal-progress.util';
import { PrismaService } from '../../prisma/prisma.service';
import { LearningAccessCacheService } from '../../redis/learning-access-cache.service';
import { CuratorsService } from '../curators/curators.service';
import { MentorsService } from '../mentors/mentors.service';
import { StudentsService } from '../students/students.service';

export type ArchiveCategory =
  | 'students'
  | 'curators'
  | 'mentors'
  | 'assignments'
  | 'deadlines'
  | 'goals'
  | 'resources'
  | 'groups'
  | 'learningModules';

@Injectable()
export class ArchiveService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly studentsService: StudentsService,
    private readonly curatorsService: CuratorsService,
    @Optional() private readonly learningAccessCache?: LearningAccessCacheService,
    @Optional() private readonly mentorsService?: MentorsService,
  ) {}

  private async recalculateStudentGoalProgress(studentId: string) {
    const activeGoals = await this.prisma.goal.findMany({
      where: { studentId, archivedAt: null },
      select: {
        id: true,
        status: true,
        weight: true,
        archivedAt: true,
        milestones: {
          where: { archivedAt: null },
          select: {
            id: true,
            status: true,
            archivedAt: true,
            assignments: {
              where: { archivedAt: null },
              select: { id: true, status: true, archivedAt: true },
            },
          },
        },
      },
    });
    const weightedProgressPercent = calculateWeightedGoalProgress(activeGoals);
    await this.prisma.studentProfile.update({
      where: { id: studentId },
      data: { cachedProgressPercent: weightedProgressPercent },
    });
  }

  private async getCuratorLinkedStudentIds(curatorProfileId: string): Promise<string[]> {
    const links = await this.prisma.curatorStudentAssignment.findMany({
      where: {
        curatorId: curatorProfileId,
        assignmentRole: CuratorAssignmentRole.PRIMARY,
        isActive: true,
      },
      select: { studentId: true },
      distinct: ['studentId'],
    });
    return links.map((l) => l.studentId);
  }

  private async getMentorLinkedStudentIds(mentorProfileId: string): Promise<string[]> {
    const links = await this.prisma.mentorStudentAssignment.findMany({
      where: {
        mentorId: mentorProfileId,
        isActive: true,
      },
      select: { studentId: true },
      distinct: ['studentId'],
    });
    return links.map((l) => l.studentId);
  }

  async listArchived(actor: AuthenticatedUser) {
    if (
      actor.role !== UserRole.ADMIN &&
      actor.role !== UserRole.CURATOR &&
      actor.role !== UserRole.MENTOR
    ) {
      throw new ForbiddenException('Only Admin, Curators, and Mentors can access the archive.');
    }

    const isAdmin = actor.role === UserRole.ADMIN;
    let curatorStudentIds: string[] = [];
    if (!isAdmin) {
      if (actor.role === UserRole.CURATOR) {
        if (!actor.curatorProfileId) {
          return {
            students: [],
            curators: [],
            mentors: [],
            assignments: [],
            deadlines: [],
            goals: [],
            resources: [],
            groups: [],
            learningModules: [],
          };
        }
        curatorStudentIds = await this.getCuratorLinkedStudentIds(actor.curatorProfileId);
      } else if (actor.role === UserRole.MENTOR) {
        if (!actor.mentorProfileId) {
          return {
            students: [],
            curators: [],
            mentors: [],
            assignments: [],
            deadlines: [],
            goals: [],
            resources: [],
            groups: [],
            learningModules: [],
          };
        }
        curatorStudentIds = await this.getMentorLinkedStudentIds(actor.mentorProfileId);
      }
    }

    const studentScopeWhere = isAdmin ? {} : { studentId: { in: curatorStudentIds } };

    const [
      students,
      curators,
      mentors,
      assignments,
      deadlines,
      goals,
      resources,
      groups,
      learningModules,
    ] = await Promise.all([
        this.prisma.studentProfile.findMany({
          where: {
            archivedAt: { not: null },
            ...(isAdmin ? {} : { id: { in: curatorStudentIds } }),
          },
          include: {
            user: { select: { id: true, fullName: true, email: true, initials: true } },
          },
          orderBy: { archivedAt: 'desc' },
          take: 100,
        }),
        isAdmin
          ? this.prisma.curatorProfile.findMany({
              where: { archivedAt: { not: null } },
              include: {
                user: { select: { id: true, fullName: true, email: true, initials: true } },
              },
              orderBy: { archivedAt: 'desc' },
              take: 100,
            })
          : Promise.resolve([]),
        isAdmin && this.prisma.mentorProfile?.findMany
          ? this.prisma.mentorProfile.findMany({
              where: { archivedAt: { not: null } },
              include: {
                user: { select: { id: true, fullName: true, email: true, initials: true } },
              },
              orderBy: { archivedAt: 'desc' },
              take: 100,
            })
          : Promise.resolve([]),
        this.prisma.studentAssignment.findMany({
          where: {
            archivedAt: { not: null },
            ...studentScopeWhere,
            ...(actor.role === UserRole.CURATOR
              ? {
                  AND: [
                    { mentorId: null },
                    {
                      OR: [
                        { creatorRole: UserRole.CURATOR },
                        { curatorId: actor.curatorProfileId },
                      ],
                    },
                    {
                      NOT: {
                        creatorRole: { in: [UserRole.MENTOR, UserRole.ADMIN] },
                      },
                    },
                  ],
                }
              : actor.role === UserRole.MENTOR
                ? {
                    OR: [
                      { mentorId: actor.mentorProfileId },
                      {
                        AND: [
                          { creatorRole: UserRole.MENTOR },
                          { assignedById: actor.id },
                        ],
                      },
                    ],
                  }
                : {}),
          },
          include: {
            student: {
              select: { id: true, user: { select: { fullName: true, email: true } } },
            },
            category: { select: { name: true } },
          },
          orderBy: { archivedAt: 'desc' },
          take: 100,
        }),
        this.prisma.deadline.findMany({
          where: { archivedAt: { not: null }, ...studentScopeWhere },
          include: {
            student: {
              select: { id: true, user: { select: { fullName: true, email: true } } },
            },
          },
          orderBy: { archivedAt: 'desc' },
          take: 100,
        }),
        this.prisma.goal.findMany({
          where: { archivedAt: { not: null }, ...studentScopeWhere },
          include: {
            student: {
              select: { id: true, user: { select: { fullName: true, email: true } } },
            },
          },
          orderBy: { archivedAt: 'desc' },
          take: 100,
        }),
        this.prisma.resource.findMany({
          where: {
            archivedAt: { not: null },
            ...(isAdmin ? {} : { createdById: actor.id }),
          },
          include: { category: { select: { name: true } } },
          orderBy: { archivedAt: 'desc' },
          take: 100,
        }),
        isAdmin
          ? this.prisma.studentGroup.findMany({
              where: { archivedAt: { not: null } },
              orderBy: { archivedAt: 'desc' },
              take: 100,
            })
          : Promise.resolve([]),
        this.prisma.learningModule?.findMany
          ? this.prisma.learningModule.findMany({
              where: {
                archivedAt: { not: null },
                ...(isAdmin
                  ? {}
                  : {
                      OR: [
                        { createdById: actor.id },
                        { staffAccess: { some: { userId: actor.id } } },
                      ],
                    }),
              },
              include: {
                stages: {
                  where: { archivedAt: null },
                  select: {
                    id: true,
                    lessons: { where: { archivedAt: null }, select: { id: true } },
                  },
                },
              },
              orderBy: { archivedAt: 'desc' },
              take: 100,
            })
          : Promise.resolve([]),
      ]);

    return {
      students: students.map((s) => ({
        id: s.id,
        title: s.user.fullName,
        subtitle: s.user.email,
        meta: s.major || s.targetCountry || 'Student',
        archivedAt: s.archivedAt,
      })),
      curators: curators.map((c) => ({
        id: c.id,
        title: c.user.fullName,
        subtitle: c.user.email,
        meta: c.specialization || c.region || 'Curator',
        archivedAt: c.archivedAt,
      })),
      mentors: mentors.map((m) => ({
        id: m.id,
        title: m.user.fullName,
        subtitle: m.user.email,
        meta: m.specialization || m.region || 'Mentor',
        archivedAt: m.archivedAt,
      })),
      assignments: assignments.map((a) => ({
        id: a.id,
        title: a.title,
        subtitle: a.student?.user?.fullName || '',
        meta: a.category?.name || a.status,
        archivedAt: a.archivedAt,
      })),
      deadlines: deadlines.map((d) => ({
        id: d.id,
        title: d.title,
        subtitle: d.student?.user?.fullName || '',
        meta: `${d.category} · ${d.currentDueAt.toISOString().slice(0, 10)}`,
        archivedAt: d.archivedAt,
      })),
      goals: goals.map((g) => ({
        id: g.id,
        title: g.title,
        subtitle: g.student?.user?.fullName || '',
        meta: g.stage || g.status,
        archivedAt: g.archivedAt,
      })),
      resources: resources.map((r) => ({
        id: r.id,
        title: r.title,
        subtitle: r.category?.name || r.resourceType,
        meta: r.language || '',
        archivedAt: r.archivedAt,
      })),
      groups: groups.map((g) => ({
        id: g.id,
        title: g.name,
        subtitle: g.category || 'General',
        meta: g.description || '',
        archivedAt: g.archivedAt,
      })),
      learningModules: learningModules.map((m: any) => {
        const stagesCount = Array.isArray(m.stages) ? m.stages.length : 0;
        const lessonsCount = Array.isArray(m.stages)
          ? m.stages.reduce((acc: number, st: any) => acc + (st.lessons?.length ?? 0), 0)
          : 0;
        return {
          id: m.id,
          title: m.title,
          subtitle: m.description || m.accessMode || 'RESTRICTED',
          meta: `${stagesCount} stage(s) · ${lessonsCount} lesson(s)`,
          archivedAt: m.archivedAt,
        };
      }),
    };
  }

  private async assertCuratorOwnsStudentRecord(
    actor: AuthenticatedUser,
    studentId: string,
  ) {
    if (actor.role === UserRole.ADMIN) return;
    if (actor.role === UserRole.MENTOR) {
      if (!actor.mentorProfileId) {
        throw new ForbiddenException('Mentor profile is not linked.');
      }
      const allowed = await this.getMentorLinkedStudentIds(actor.mentorProfileId);
      if (!allowed.includes(studentId)) {
        throw new ForbiddenException('You can only manage archived items for your own students.');
      }
      return;
    }
    if (!actor.curatorProfileId) {
      throw new ForbiddenException('Curator profile is not linked.');
    }
    const allowed = await this.getCuratorLinkedStudentIds(actor.curatorProfileId);
    if (!allowed.includes(studentId)) {
      throw new ForbiddenException('You can only manage archived items for your own students.');
    }
  }

  async restoreItem(
    actor: AuthenticatedUser,
    category: ArchiveCategory,
    id: string,
  ) {
    switch (category) {
      case 'students':
        return this.studentsService.restoreStudent(actor, id);
      case 'curators':
        return this.curatorsService.restoreCurator(actor, id);
      case 'mentors':
        if (!this.mentorsService) {
          throw new BadRequestException('Mentors service unavailable.');
        }
        return this.mentorsService.restoreMentor(actor, id);
      case 'assignments': {
        const existing = await this.prisma.studentAssignment.findUnique({ where: { id } });
        if (!existing) throw new NotFoundException('Assignment not found.');
        await this.assertCuratorOwnsStudentRecord(actor, existing.studentId);
        if (actor.role === UserRole.CURATOR) {
          if (
            existing.mentorId ||
            existing.creatorRole === UserRole.MENTOR ||
            existing.creatorRole === UserRole.ADMIN
          ) {
            throw new ForbiddenException(
              'Curators cannot restore assignments created by mentors or administrators.',
            );
          }
        } else if (actor.role === UserRole.MENTOR) {
          const isOwnedByMentor =
            existing.mentorId === actor.mentorProfileId ||
            (existing.creatorRole === UserRole.MENTOR &&
              existing.assignedById === actor.id);
          if (!isOwnedByMentor) {
            throw new ForbiddenException(
              'Mentors can only restore their own archived assignments.',
            );
          }
        }
        return this.prisma.$transaction(async (tx) => {
          const restored = await tx.studentAssignment.update({
            where: { id },
            data: { archivedAt: null },
          });
          await tx.deadline.updateMany({
            where: { assignmentId: id },
            data: { archivedAt: null },
          });
          await tx.activityLog.create({
            data: {
              actorUserId: actor.id,
              studentId: existing.studentId,
              curatorId: actor.curatorProfileId,
              category: 'assignment',
              actionType: 'ASSIGNMENT_RESTORED',
              actionDescription: `${actor.fullName} restored assignment "${existing.title}" from archive`,
              entityType: 'student_assignment',
              entityId: id,
            },
          });
          return restored;
        });
      }
      case 'deadlines': {
        const existing = await this.prisma.deadline.findUnique({ where: { id } });
        if (!existing) throw new NotFoundException('Deadline not found.');
        await this.assertCuratorOwnsStudentRecord(actor, existing.studentId);
        return this.prisma.deadline.update({
          where: { id },
          data: { archivedAt: null },
        });
      }
      case 'goals': {
        const existing = await this.prisma.goal.findUnique({ where: { id } });
        if (!existing) throw new NotFoundException('Goal not found.');
        await this.assertCuratorOwnsStudentRecord(actor, existing.studentId);
        const restored = await this.prisma.goal.update({
          where: { id },
          data: { archivedAt: null },
        });
        await this.recalculateStudentGoalProgress(existing.studentId);
        return restored;
      }
      case 'resources': {
        const existing = await this.prisma.resource.findUnique({ where: { id } });
        if (!existing) throw new NotFoundException('Resource not found.');
        if (actor.role !== UserRole.ADMIN && existing.createdById !== actor.id) {
          throw new ForbiddenException('You can only restore resources you created.');
        }
        return this.prisma.resource.update({
          where: { id },
          data: { archivedAt: null },
        });
      }
      case 'groups': {
        if (actor.role !== UserRole.ADMIN) {
          throw new ForbiddenException('Only Admin can restore archived student groups.');
        }
        const existing = await this.prisma.studentGroup.findUnique({ where: { id } });
        if (!existing) throw new NotFoundException('Student group not found.');
        const restoredGroup = await this.prisma.studentGroup.update({
          where: { id },
          data: { archivedAt: null },
        });
        await this.learningAccessCache?.invalidateGlobalAccess();
        return restoredGroup;
      }
      case 'learningModules': {
        const existing = await this.prisma.learningModule.findUnique({
          where: { id },
          include:
            actor.role === UserRole.ADMIN
              ? undefined
              : {
                  staffAccess: {
                    where: { userId: actor.id },
                    select: { userId: true },
                  },
                },
        });
        if (!existing) throw new NotFoundException('Learning module not found.');
        if (actor.role !== UserRole.ADMIN) {
          const hasExplicitAccess =
            existing.createdById === actor.id ||
            (Array.isArray((existing as any).staffAccess) &&
              (existing as any).staffAccess.length > 0);
          if (!hasExplicitAccess) {
            throw new ForbiddenException(
              'You do not have permission to restore this archived learning module.',
            );
          }
        }
        const restoredMod = await this.prisma.$transaction(async (tx) => {
          const restored = await tx.learningModule.update({
            where: { id },
            data: { archivedAt: null },
          });
          await tx.activityLog.create({
            data: {
              actorUserId: actor.id,
              category: 'learning',
              actionType: 'LEARNING_MODULE_RESTORED',
              actionDescription: `${actor.fullName} restored learning module "${existing.title}" from archive`,
              entityType: 'learning_module',
              entityId: id,
            },
          });
          return restored;
        });
        await this.learningAccessCache?.invalidateGlobalAccess();
        return restoredMod;
      }
      default:
        throw new BadRequestException(`Unsupported archive category "${category}".`);
    }
  }

  async deleteItemPermanently(
    actor: AuthenticatedUser,
    category: ArchiveCategory,
    id: string,
  ) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException(
        'Only Admin can permanently delete archived items.',
      );
    }

    switch (category) {
      case 'students':
        return this.studentsService.deleteStudent(actor, id);
      case 'curators':
        return this.curatorsService.deleteCurator(actor, id);
      case 'mentors':
        if (!this.mentorsService) {
          throw new BadRequestException('Mentors service unavailable.');
        }
        return this.mentorsService.deleteMentor(actor, id);
      case 'assignments': {
        const existing = await this.prisma.studentAssignment.findUnique({ where: { id } });
        if (!existing) throw new NotFoundException('Assignment not found.');
        if (!existing.archivedAt) {
          throw new BadRequestException('Only archived assignments can be permanently deleted via Archive Center.');
        }
        await this.assertCuratorOwnsStudentRecord(actor, existing.studentId);
        await this.prisma.$transaction(async (tx) => {
          await tx.reviewComment.deleteMany({ where: { assignmentId: id } });
          await tx.assignmentReview.deleteMany({ where: { assignmentId: id } });
          await tx.assignmentSubmission.deleteMany({ where: { assignmentId: id } });
          await tx.deadlineHistory.deleteMany({ where: { assignmentId: id } });
          await tx.deadline.deleteMany({ where: { assignmentId: id } });
          await tx.studentAssignment.delete({ where: { id } });
        });
        return { deleted: true, id };
      }
      case 'deadlines': {
        const existing = await this.prisma.deadline.findUnique({ where: { id } });
        if (!existing) throw new NotFoundException('Deadline not found.');
        if (!existing.archivedAt) {
          throw new BadRequestException('Only archived deadlines can be permanently deleted via Archive Center.');
        }
        await this.assertCuratorOwnsStudentRecord(actor, existing.studentId);
        await this.prisma.$transaction(async (tx) => {
          await tx.deadlineHistory.deleteMany({ where: { deadlineId: id } });
          await tx.deadline.delete({ where: { id } });
        });
        return { deleted: true, id };
      }
      case 'goals': {
        const existing = await this.prisma.goal.findUnique({ where: { id } });
        if (!existing) throw new NotFoundException('Goal not found.');
        if (!existing.archivedAt) {
          throw new BadRequestException('Only archived goals can be permanently deleted via Archive Center.');
        }
        await this.assertCuratorOwnsStudentRecord(actor, existing.studentId);
        await this.prisma.$transaction(async (tx) => {
          await tx.goalHistory.deleteMany({ where: { goalId: id } });
          await tx.goalMilestone.deleteMany({ where: { goalId: id } });
          await tx.studentAssignment.updateMany({
            where: { goalId: id },
            data: { goalId: null },
          });
          await tx.deadline.updateMany({
            where: { goalId: id },
            data: { goalId: null },
          });
          await tx.goal.delete({ where: { id } });
        });
        await this.recalculateStudentGoalProgress(existing.studentId);
        return { deleted: true, id };
      }
      case 'resources': {
        const existing = await this.prisma.resource.findUnique({ where: { id } });
        if (!existing) throw new NotFoundException('Resource not found.');
        if (!existing.archivedAt) {
          throw new BadRequestException('Only archived resources can be permanently deleted via Archive Center.');
        }
        if (actor.role !== UserRole.ADMIN && existing.createdById !== actor.id) {
          throw new ForbiddenException('You can only delete resources you created.');
        }
        await this.prisma.$transaction(async (tx) => {
          await tx.studentResourceBookmark.deleteMany({ where: { resourceId: id } });
          await tx.lessonProgress.deleteMany({ where: { resourceId: id } });
          await tx.resource.delete({ where: { id } });
        });
        return { deleted: true, id };
      }
      case 'groups': {
        const existing = await this.prisma.studentGroup.findUnique({ where: { id } });
        if (!existing) throw new NotFoundException('Student group not found.');
        if (!existing.archivedAt) {
          throw new BadRequestException('Only archived student groups can be permanently deleted via Archive Center.');
        }
        if (actor.role !== UserRole.ADMIN) {
          throw new ForbiddenException('Only Admin can permanently delete groups.');
        }
        await this.prisma.$transaction(async (tx) => {
          await tx.studentGroupMembership.deleteMany({ where: { groupId: id } });
          await tx.resource.updateMany({
            where: { targetGroupId: id },
            data: { targetGroupId: null },
          });
          await tx.studentGroup.delete({ where: { id } });
        });
        await this.learningAccessCache?.invalidateGlobalAccess();
        return { deleted: true, id };
      }
      case 'learningModules': {
        const existing = await this.prisma.learningModule.findUnique({ where: { id } });
        if (!existing) throw new NotFoundException('Learning module not found.');
        if (!existing.archivedAt) {
          throw new BadRequestException('Only archived learning modules can be permanently deleted via Archive Center.');
        }
        await this.prisma.$transaction(async (tx) => {
          await tx.learningModule.delete({ where: { id } });
          await tx.activityLog.create({
            data: {
              actorUserId: actor.id,
              category: 'learning',
              actionType: 'LEARNING_MODULE_DELETED',
              actionDescription: `${actor.fullName} permanently deleted learning module "${existing.title}"`,
              entityType: 'learning_module',
              entityId: id,
            },
          });
        });
        await this.learningAccessCache?.invalidateGlobalAccess();
        return { deleted: true, id };
      }
      default:
        throw new BadRequestException(`Unsupported archive category "${category}".`);
    }
  }
}
