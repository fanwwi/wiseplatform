import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  CuratorAssignmentRole,
  Prisma,
  StudentStatus,
  UserRole,
} from '@prisma/client';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { OwnershipService } from '../../common/services/ownership.service';
import { PrismaService } from '../../prisma/prisma.service';
import { LearningAccessCacheService } from '../../redis/learning-access-cache.service';
import {
  GROUP_COLOR_PALETTE,
  GroupColorKey,
  ListStudentGroupsQueryDto,
} from './dto/groups.dto';

@Injectable()
export class StudentGroupsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ownershipService: OwnershipService,
    @Optional() private readonly learningAccessCache?: LearningAccessCacheService,
  ) {}

  async listGroups(actor: AuthenticatedUser, query?: ListStudentGroupsQueryDto) {
    let allowedStudentIds: string[] | null = null;
    let curatorGroupIds: string[] | null = null;
    if (actor.role === UserRole.CURATOR || actor.role === UserRole.MENTOR) {
      allowedStudentIds = await this.ownershipService.getAccessibleStudentIds(
        actor,
        false,
      );
      if (actor.role === UserRole.CURATOR && !actor.curatorProfileId) return [];
      if (actor.role === UserRole.MENTOR && !actor.mentorProfileId) return [];
      const [memberGroups, createdLogs] = await Promise.all([
        allowedStudentIds.length > 0
          ? this.prisma.studentGroupMembership.findMany({
              where: { studentId: { in: allowedStudentIds }, leftAt: null },
              select: { groupId: true, group: { select: { parentGroupId: true } } },
            })
          : Promise.resolve([]),
        this.prisma.activityLog.findMany({
          where: {
            actorUserId: actor.id,
            category: 'group',
            actionType: 'STUDENT_GROUP_CREATED',
            entityType: 'student_group',
            entityId: { not: null },
          },
          select: { entityId: true },
        }),
      ]);
      const baseIds = new Set([
        ...memberGroups.map((m) => m.groupId),
        ...memberGroups
          .map((m) => m.group?.parentGroupId)
          .filter((id): id is string => Boolean(id)),
        ...createdLogs
          .map((l) => l.entityId)
          .filter((id): id is string => Boolean(id)),
      ]);
      if (baseIds.size === 0) {
        return [];
      }
      // Also include subgroups belonging to main groups the curator owns
      const childSubgroups = await this.prisma.studentGroup.findMany({
        where: { archivedAt: null, parentGroupId: { in: Array.from(baseIds) } },
        select: { id: true },
      });
      for (const sub of childSubgroups) baseIds.add(sub.id);
      curatorGroupIds = Array.from(baseIds);
    }

    const where: Prisma.StudentGroupWhereInput = {
      archivedAt: null,
      ...(curatorGroupIds ? { id: { in: curatorGroupIds } } : {}),
      ...(query?.mainGroupId
        ? {
            OR: [
              { id: query.mainGroupId },
              { parentGroupId: query.mainGroupId },
            ],
          }
        : {}),
      ...(query?.color ? { color: query.color } : {}),
      ...(query?.search
        ? {
            OR: [
              { name: { contains: query.search, mode: 'insensitive' } },
              { category: { contains: query.search, mode: 'insensitive' } },
              {
                parentGroup: {
                  name: { contains: query.search, mode: 'insensitive' },
                },
              },
            ],
          }
        : {}),
    };

    const groups = await this.prisma.studentGroup.findMany({
      where,
      include: {
        parentGroup: {
          select: { id: true, name: true, color: true, category: true },
        },
        _count: {
          select: {
            subgroups: { where: { archivedAt: null } },
          },
        },
        memberships: {
          where: {
            leftAt: null,
            student: { archivedAt: null, status: StudentStatus.ACTIVE },
            ...(allowedStudentIds ? { studentId: { in: allowedStudentIds } } : {}),
          },
          include: {
            student: {
              select: {
                id: true,
                major: true,
                grade: true,
                targetCountry: true,
                user: {
                  select: { id: true, fullName: true, email: true, initials: true },
                },
              },
            },
          },
          orderBy: { joinedAt: 'desc' },
        },
      },
      orderBy: [{ parentGroupId: 'asc' }, { name: 'asc' }],
    });

    return groups.map((g) => ({
      id: g.id,
      name: g.name,
      category: g.category || 'General',
      color: (g.color as GroupColorKey) || 'BLUE',
      parentGroupId: g.parentGroupId ?? null,
      parentGroup: g.parentGroup ?? null,
      isSubgroup: Boolean(g.parentGroupId),
      subgroupCount: g._count?.subgroups ?? 0,
      description: g.description,
      memberCount: g.memberships.length,
      members: g.memberships.map((m) => ({
        membershipId: m.id,
        studentId: m.studentId,
        joinedAt: m.joinedAt,
        isPrimary: m.isPrimary,
        fullName: m.student.user.fullName,
        email: m.student.user.email,
        initials: m.student.user.initials,
        major: m.student.major,
        grade: m.student.grade,
        targetCountry: m.student.targetCountry,
      })),
      createdAt: g.createdAt,
      updatedAt: g.updatedAt,
    }));
  }

  private async assertCanManageGroups(actor: AuthenticatedUser) {
    await this.ownershipService.assertHasActivePrimaryStudents(
      actor,
      'Only Admin or active Primary Curators with assigned students can create or edit student groups.',
    );
  }

  private normalizeColor(color?: string): GroupColorKey {
    const upper = String(color || 'BLUE').trim().toUpperCase();
    if (!(GROUP_COLOR_PALETTE as readonly string[]).includes(upper)) {
      throw new BadRequestException(
        `Invalid group color "${color}". Allowed: ${GROUP_COLOR_PALETTE.join(', ')}.`,
      );
    }
    return upper as GroupColorKey;
  }

  private async assertCuratorOwnsGroup(
    actor: AuthenticatedUser,
    groupId: string,
  ): Promise<void> {
    if (actor.role === UserRole.ADMIN) return;
    const createdLog = await this.prisma.activityLog.findFirst({
      where: {
        category: 'group',
        actionType: 'STUDENT_GROUP_CREATED',
        entityType: 'student_group',
        entityId: groupId,
      },
      select: { actorUserId: true },
    });
    if (!createdLog || createdLog.actorUserId !== actor.id) {
      throw new ForbiddenException(
        'Curators can only modify student groups or subgroups they created.',
      );
    }
  }

  async createGroup(
    actor: AuthenticatedUser,
    dto: {
      name: string;
      category?: string;
      description?: string;
      color?: GroupColorKey;
      parentGroupId?: string | null;
    },
  ) {
    await this.assertCanManageGroups(actor);
    const trimmed = dto.name.trim();
    const color = this.normalizeColor(dto.color);
    let parentGroup: { id: string; category: string; parentGroupId: string | null } | null =
      null;

    if (dto.parentGroupId) {
      parentGroup = await this.prisma.studentGroup.findFirst({
        where: { id: dto.parentGroupId, archivedAt: null },
        select: { id: true, category: true, parentGroupId: true },
      });
      if (!parentGroup) {
        throw new NotFoundException(
          `Parent main group "${dto.parentGroupId}" not found.`,
        );
      }
      if (parentGroup.parentGroupId) {
        throw new BadRequestException(
          'Subgroups can only be nested directly under a main group (maximum depth: 2 levels).',
        );
      }
      if (actor.role === UserRole.CURATOR || actor.role === UserRole.MENTOR) {
        const hasMember =
          actor.role === UserRole.CURATOR && actor.curatorProfileId
            ? await this.prisma.studentGroupMembership.findFirst({
                where: {
                  groupId: parentGroup.id,
                  leftAt: null,
                  student: {
                    curatorAssignments: {
                      some: {
                        curatorId: actor.curatorProfileId,
                        isActive: true,
                        assignmentRole: CuratorAssignmentRole.PRIMARY,
                      },
                    },
                  },
                },
                select: { id: true },
              })
            : actor.role === UserRole.MENTOR && actor.mentorProfileId
              ? await this.prisma.studentGroupMembership.findFirst({
                  where: {
                    groupId: parentGroup.id,
                    leftAt: null,
                    student: {
                      mentorAssignments: {
                        some: {
                          mentorId: actor.mentorProfileId,
                          isActive: true,
                        },
                      },
                    },
                  },
                  select: { id: true },
                })
              : null;
        if (!hasMember) {
          await this.assertCuratorOwnsGroup(actor, parentGroup.id);
        }
      }
    }

    const category = dto.category?.trim() || parentGroup?.category || 'General';
    const existing = await this.prisma.studentGroup.findFirst({
      where: { name: { equals: trimmed, mode: 'insensitive' } },
    });
    if (existing) {
      throw new ConflictException(`Student group "${trimmed}" already exists.`);
    }

    return this.prisma.$transaction(async (tx) => {
      const created = await tx.studentGroup.create({
        data: {
          name: trimmed,
          category,
          color,
          parentGroupId: dto.parentGroupId || null,
          description: dto.description?.trim() || null,
        },
        include: {
          parentGroup: {
            select: { id: true, name: true, color: true, category: true },
          },
        },
      });
      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          curatorId: actor.curatorProfileId,
          category: 'group',
          actionType: 'STUDENT_GROUP_CREATED',
          actionDescription: `${actor.fullName} created ${created.parentGroupId ? 'subgroup' : 'group'} "${created.name}" (${created.color})`,
          entityType: 'student_group',
          entityId: created.id,
          metadata: {
            parentGroupId: created.parentGroupId,
            color: created.color,
          },
        },
      });
      return created;
    });
  }

  async updateGroup(
    actor: AuthenticatedUser,
    groupId: string,
    dto: {
      name?: string;
      category?: string;
      description?: string;
      color?: GroupColorKey;
      parentGroupId?: string | null;
    },
  ) {
    await this.assertCanManageGroups(actor);
    const existing = await this.prisma.studentGroup.findFirst({
      where: { id: groupId, archivedAt: null },
      include: { _count: { select: { subgroups: { where: { archivedAt: null } } } } },
    });
    if (!existing) {
      throw new NotFoundException(`Student group "${groupId}" not found.`);
    }
    await this.assertCuratorOwnsGroup(actor, groupId);

    if (dto.parentGroupId !== undefined && dto.parentGroupId !== null) {
      if (dto.parentGroupId === groupId) {
        throw new BadRequestException('A group cannot be its own parent.');
      }
      if (existing._count.subgroups > 0) {
        throw new BadRequestException(
          'A main group that already contains subgroups cannot become a subgroup.',
        );
      }
      const parentGroup = await this.prisma.studentGroup.findFirst({
        where: { id: dto.parentGroupId, archivedAt: null },
        select: { id: true, parentGroupId: true },
      });
      if (!parentGroup) {
        throw new NotFoundException(
          `Parent main group "${dto.parentGroupId}" not found.`,
        );
      }
      if (parentGroup.parentGroupId) {
        throw new BadRequestException(
          'Subgroups can only belong to a top-level main group.',
        );
      }
      await this.assertCuratorOwnsGroup(actor, dto.parentGroupId);
    }

    const nextColor =
      dto.color !== undefined ? this.normalizeColor(dto.color) : undefined;

    if (dto.name) {
      const dup = await this.prisma.studentGroup.findFirst({
        where: {
          id: { not: groupId },
          name: { equals: dto.name.trim(), mode: 'insensitive' },
        },
      });
      if (dup) {
        throw new ConflictException(
          `Student group "${dto.name.trim()}" already exists.`,
        );
      }
    }
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.studentGroup.update({
        where: { id: groupId },
        data: {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.category !== undefined
            ? { category: dto.category.trim() || 'General' }
            : {}),
          ...(nextColor !== undefined ? { color: nextColor } : {}),
          ...(dto.parentGroupId !== undefined
            ? { parentGroupId: dto.parentGroupId }
            : {}),
          ...(dto.description !== undefined
            ? { description: dto.description.trim() || null }
            : {}),
        },
        include: {
          parentGroup: {
            select: { id: true, name: true, color: true, category: true },
          },
        },
      });
      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          curatorId: actor.curatorProfileId,
          category: 'group',
          actionType: 'STUDENT_GROUP_UPDATED',
          actionDescription: `${actor.fullName} updated group "${updated.name}"`,
          entityType: 'student_group',
          entityId: groupId,
        },
      });
      return updated;
    }).then(async (updated) => {
      if (dto.parentGroupId !== undefined) {
        await this.learningAccessCache?.invalidateGlobalAccess();
      }
      return updated;
    });
  }

  async archiveGroup(actor: AuthenticatedUser, groupId: string) {
    const existing = await this.prisma.studentGroup.findUnique({
      where: { id: groupId },
    });
    if (!existing) {
      throw new NotFoundException(`Student group "${groupId}" not found.`);
    }
    await this.assertCuratorOwnsGroup(actor, groupId);
    return this.prisma.$transaction(async (tx) => {
      const archived = await tx.studentGroup.update({
        where: { id: groupId },
        data: { archivedAt: new Date() },
      });
      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          curatorId: actor.curatorProfileId,
          category: 'group',
          actionType: 'STUDENT_GROUP_ARCHIVED',
          actionDescription: `${actor.fullName} archived student group "${existing.name}"`,
          entityType: 'student_group',
          entityId: groupId,
        },
      });
      return archived;
    }).then(async (archived) => {
      await this.learningAccessCache?.invalidateGlobalAccess();
      return archived;
    });
  }

  async addGroupMembers(
    actor: AuthenticatedUser,
    groupId: string,
    studentIds: string[],
  ) {
    const group = await this.prisma.studentGroup.findFirst({
      where: { id: groupId, archivedAt: null },
    });
    if (!group) {
      throw new NotFoundException(`Student group "${groupId}" not found.`);
    }
    await this.assertCuratorOwnsGroup(actor, groupId);

    const uniqueIds = Array.from(new Set(studentIds));
    if (actor.role === UserRole.CURATOR) {
      if (!actor.curatorProfileId) {
        throw new ForbiddenException('Curator profile is not linked.');
      }
      const roleMap = await this.ownershipService.getAssignedStudentRoleMap(
        actor.curatorProfileId,
      );
      for (const sid of uniqueIds) {
        if (roleMap.get(sid) !== CuratorAssignmentRole.PRIMARY) {
          throw new ForbiddenException(
            'Curators can only add actively assigned PRIMARY students to groups.',
          );
        }
      }
    } else if (actor.role === UserRole.MENTOR) {
      if (!actor.mentorProfileId) {
        throw new ForbiddenException('Mentor profile is not linked.');
      }
      const assignedIds = new Set(
        await this.ownershipService.getMentorAssignedStudentIds(
          actor.mentorProfileId,
        ),
      );
      for (const sid of uniqueIds) {
        if (!assignedIds.has(sid)) {
          throw new ForbiddenException(
            'Mentors can only add their actively assigned students to groups.',
          );
        }
      }
    } else if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException(
        'You do not have permission to modify this student record.',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const existingMemberships = await tx.studentGroupMembership.findMany({
        where: { groupId, studentId: { in: uniqueIds }, leftAt: null },
        select: { studentId: true },
      });
      const existingSet = new Set(existingMemberships.map((m) => m.studentId));
      const toAdd = uniqueIds.filter((sid) => !existingSet.has(sid));

      if (toAdd.length > 0) {
        await tx.studentGroupMembership.createMany({
          data: toAdd.map((sid) => ({
            groupId,
            studentId: sid,
            isPrimary: false,
          })),
        });
      }
      const addedCount = toAdd.length;
      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          curatorId: actor.curatorProfileId,
          category: 'group',
          actionType: 'STUDENT_GROUP_MEMBERS_ADDED',
          actionDescription: `${actor.fullName} added ${addedCount} student(s) to group "${group.name}"`,
          entityType: 'student_group',
          entityId: groupId,
        },
      });
      return { groupId, addedCount };
    }).then(async (res) => {
      await this.learningAccessCache?.invalidateStudentsAccess(uniqueIds);
      return res;
    });
  }

  async removeGroupMember(
    actor: AuthenticatedUser,
    groupId: string,
    studentId: string,
  ) {
    await this.ownershipService.assertCanWriteStudent(actor, studentId, false);
    const activeMembership = await this.prisma.studentGroupMembership.findFirst({
      where: { groupId, studentId, leftAt: null },
    });
    if (!activeMembership) {
      throw new NotFoundException('Active group membership not found.');
    }
    const updated = await this.prisma.studentGroupMembership.update({
      where: { id: activeMembership.id },
      data: { leftAt: new Date() },
    });
    await this.learningAccessCache?.invalidateStudentAccess(studentId);
    return updated;
  }

  async getGroupHistory(actor: AuthenticatedUser, groupId: string) {
    const group = await this.prisma.studentGroup.findUnique({
      where: { id: groupId },
    });
    if (!group) {
      throw new NotFoundException(`Student group "${groupId}" not found.`);
    }

    let allowedIds: string[] | null = null;
    if (actor.role === UserRole.CURATOR || actor.role === UserRole.MENTOR) {
      if (actor.role === UserRole.CURATOR && !actor.curatorProfileId) return [];
      if (actor.role === UserRole.MENTOR && !actor.mentorProfileId) return [];
      allowedIds = await this.ownershipService.getAccessibleStudentIds(
        actor,
        false,
      );
    }

    return this.prisma.studentGroupMembership.findMany({
      where: {
        groupId,
        ...(allowedIds ? { studentId: { in: allowedIds } } : {}),
      },
      include: {
        student: {
          select: {
            id: true,
            user: { select: { fullName: true, email: true } },
          },
        },
      },
      orderBy: [{ joinedAt: 'desc' }],
    });
  }
}
