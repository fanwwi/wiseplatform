import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CuratorAssignmentRole,
  StudentStatus,
  UserRole,
} from '@prisma/client';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { OwnershipService } from '../../common/services/ownership.service';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class StudentGroupsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ownershipService: OwnershipService,
  ) {}

  async listGroups(actor: AuthenticatedUser) {
    let allowedStudentIds: string[] | null = null;
    let curatorGroupIds: string[] | null = null;
    if (actor.role === UserRole.CURATOR) {
      if (!actor.curatorProfileId) return [];
      allowedStudentIds = await this.ownershipService.getAssignedStudentIds(
        actor.curatorProfileId,
        false,
      );
      const [memberGroups, createdLogs] = await Promise.all([
        allowedStudentIds.length > 0
          ? this.prisma.studentGroupMembership.findMany({
              where: { studentId: { in: allowedStudentIds }, leftAt: null },
              select: { groupId: true },
              distinct: ['groupId'],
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
      curatorGroupIds = Array.from(
        new Set([
          ...memberGroups.map((m) => m.groupId),
          ...createdLogs
            .map((l) => l.entityId)
            .filter((id): id is string => Boolean(id)),
        ]),
      );
      if (curatorGroupIds.length === 0) {
        return [];
      }
    }

    const groups = await this.prisma.studentGroup.findMany({
      where: {
        archivedAt: null,
        ...(curatorGroupIds ? { id: { in: curatorGroupIds } } : {}),
      },
      include: {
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
      orderBy: { name: 'asc' },
    });

    return groups.map((g) => ({
      id: g.id,
      name: g.name,
      category: g.category || 'General',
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

  async createGroup(
    actor: AuthenticatedUser,
    dto: { name: string; category?: string; description?: string },
  ) {
    await this.assertCanManageGroups(actor);
    const trimmed = dto.name.trim();
    const category = dto.category?.trim() || 'General';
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
          description: dto.description?.trim() || null,
        },
      });
      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          curatorId: actor.curatorProfileId,
          category: 'group',
          actionType: 'STUDENT_GROUP_CREATED',
          actionDescription: `${actor.fullName} created student group "${created.name}" (${created.category})`,
          entityType: 'student_group',
          entityId: created.id,
        },
      });
      return created;
    });
  }

  async updateGroup(
    actor: AuthenticatedUser,
    groupId: string,
    dto: { name?: string; category?: string; description?: string },
  ) {
    await this.assertCanManageGroups(actor);
    const existing = await this.prisma.studentGroup.findFirst({
      where: { id: groupId, archivedAt: null },
    });
    if (!existing) {
      throw new NotFoundException(`Student group "${groupId}" not found.`);
    }
    if (actor.role === UserRole.CURATOR) {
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
          'Curators can only modify student groups they created.',
        );
      }
    }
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
    return this.prisma.studentGroup.update({
      where: { id: groupId },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.category !== undefined
          ? { category: dto.category.trim() || 'General' }
          : {}),
        ...(dto.description !== undefined
          ? { description: dto.description.trim() || null }
          : {}),
      },
    });
  }

  async archiveGroup(actor: AuthenticatedUser, groupId: string) {
    const existing = await this.prisma.studentGroup.findUnique({
      where: { id: groupId },
    });
    if (!existing) {
      throw new NotFoundException(`Student group "${groupId}" not found.`);
    }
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
    return this.prisma.studentGroupMembership.update({
      where: { id: activeMembership.id },
      data: { leftAt: new Date() },
    });
  }

  async getGroupHistory(actor: AuthenticatedUser, groupId: string) {
    const group = await this.prisma.studentGroup.findUnique({
      where: { id: groupId },
    });
    if (!group) {
      throw new NotFoundException(`Student group "${groupId}" not found.`);
    }

    let allowedIds: string[] | null = null;
    if (actor.role === UserRole.CURATOR) {
      if (!actor.curatorProfileId) return [];
      allowedIds = await this.ownershipService.getAssignedStudentIds(
        actor.curatorProfileId,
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
