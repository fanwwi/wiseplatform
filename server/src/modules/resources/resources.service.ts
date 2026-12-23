import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AudienceType,
  CuratorAssignmentRole,
  LessonProgressStatus,
  NotificationEventType,
  Prisma,
  ResourceVisibility,
  StudentStatus,
  UserRole,
} from '@prisma/client';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { OwnershipService } from '../../common/services/ownership.service';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import {
  CreateResourceCategoryDto,
  CreateResourceDto,
  ListResourcesQueryDto,
  UpdateLessonProgressDto,
  UpdateResourceCategoryDto,
  UpdateResourceDto,
} from './dto/resources.dto';

const RESOURCE_INCLUDE = {
  category: true,
  createdBy: {
    select: { id: true, fullName: true, role: true },
  },
  targetGroup: {
    select: { id: true, name: true },
  },
  targetStudent: {
    select: {
      id: true,
      user: { select: { fullName: true, email: true } },
    },
  },
  document: {
    select: {
      id: true,
      title: true,
      originalFileName: true,
      mimeType: true,
      fileSizeBytes: true,
      storageProvider: true,
    },
  },
  _count: {
    select: { bookmarks: true, lessonProgress: true },
  },
} satisfies Prisma.ResourceInclude;

type ResourceWithRelations = Prisma.ResourceGetPayload<{
  include: typeof RESOURCE_INCLUDE;
}>;

@Injectable()
export class ResourcesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ownershipService: OwnershipService,
    private readonly notificationsService: NotificationsService,
  ) {}

  private serialize(
    resource: ResourceWithRelations,
    studentState?: {
      bookmarkedIds?: Set<string>;
      progressMap?: Map<
        string,
        {
          status: LessonProgressStatus;
          progressPercent: number;
          timeSpentSeconds: number;
          completedAt: Date | null;
          lastAccessedAt: Date | null;
        }
      >;
    },
  ) {
    return {
      ...resource,
      document: resource.document
        ? {
            ...resource.document,
            fileSizeBytes: Number(resource.document.fileSizeBytes),
          }
        : null,
      ...(studentState?.bookmarkedIds
        ? { isBookmarked: studentState.bookmarkedIds.has(resource.id) }
        : {}),
      ...(studentState?.progressMap
        ? { lessonProgress: studentState.progressMap.get(resource.id) ?? null }
        : {}),
    };
  }

  private async getStudentGroupIds(studentId: string): Promise<string[]> {
    const memberships = await this.prisma.studentGroupMembership.findMany({
      where: { studentId, leftAt: null, group: { archivedAt: null } },
      select: { groupId: true },
    });
    return memberships.map((m) => m.groupId);
  }

  private async buildStudentVisibilityWhere(
    studentId: string,
  ): Promise<Prisma.ResourceWhereInput> {
    const groupIds = await this.getStudentGroupIds(studentId);
    const audienceOr: Prisma.ResourceWhereInput[] = [
      { audienceType: AudienceType.ALL_STUDENTS },
      {
        audienceType: AudienceType.INDIVIDUAL_STUDENT,
        targetStudentId: studentId,
      },
    ];
    if (groupIds.length > 0) {
      audienceOr.push({
        audienceType: AudienceType.GROUP,
        targetGroupId: { in: groupIds },
      });
    }
    return {
      archivedAt: null,
      visibility: ResourceVisibility.PUBLISHED,
      OR: audienceOr,
    };
  }

  private async getCuratorScope(curatorProfileId: string): Promise<{
    assignedIds: string[];
    primaryIds: string[];
    groupIds: string[];
  }> {
    const assignments = await this.prisma.curatorStudentAssignment.findMany({
      where: {
        curatorId: curatorProfileId,
        isActive: true,
        student: { archivedAt: null },
      },
      select: { studentId: true, assignmentRole: true },
    });
    const assignedIds = Array.from(new Set(assignments.map((a) => a.studentId)));
    const primaryIds = Array.from(
      new Set(
        assignments
          .filter((a) => a.assignmentRole === CuratorAssignmentRole.PRIMARY)
          .map((a) => a.studentId),
      ),
    );
    const memberships =
      assignedIds.length > 0
        ? await this.prisma.studentGroupMembership.findMany({
            where: {
              studentId: { in: assignedIds },
              leftAt: null,
              group: { archivedAt: null },
            },
            select: { groupId: true },
            distinct: ['groupId'],
          })
        : [];
    return {
      assignedIds,
      primaryIds,
      groupIds: memberships.map((m) => m.groupId),
    };
  }

  private async getStaffScope(actor: AuthenticatedUser): Promise<{
    assignedIds: string[];
    primaryIds: string[];
    groupIds: string[];
  }> {
    if (actor.role === UserRole.MENTOR) {
      if (!actor.mentorProfileId) {
        return { assignedIds: [], primaryIds: [], groupIds: [] };
      }
      const assignments = await this.prisma.mentorStudentAssignment.findMany({
        where: {
          mentorId: actor.mentorProfileId,
          isActive: true,
          student: { archivedAt: null },
        },
        select: { studentId: true },
      });
      const assignedIds = Array.from(new Set(assignments.map((a) => a.studentId)));
      const memberships =
        assignedIds.length > 0
          ? await this.prisma.studentGroupMembership.findMany({
              where: {
                studentId: { in: assignedIds },
                leftAt: null,
                group: { archivedAt: null },
              },
              select: { groupId: true },
              distinct: ['groupId'],
            })
          : [];
      return {
        assignedIds,
        primaryIds: assignedIds,
        groupIds: memberships.map((m) => m.groupId),
      };
    }
    if (!actor.curatorProfileId) {
      return { assignedIds: [], primaryIds: [], groupIds: [] };
    }
    return this.getCuratorScope(actor.curatorProfileId);
  }

  private async buildCuratorVisibilityWhere(
    actor: AuthenticatedUser,
  ): Promise<Prisma.ResourceWhereInput> {
    if (actor.role === UserRole.CURATOR && !actor.curatorProfileId) {
      return {
        archivedAt: null,
        createdById: actor.id,
      };
    }
    if (actor.role === UserRole.MENTOR && !actor.mentorProfileId) {
      return {
        archivedAt: null,
        createdById: actor.id,
      };
    }
    const { assignedIds, groupIds } = await this.getStaffScope(actor);
    const publishedOr: Prisma.ResourceWhereInput[] = [
      { audienceType: AudienceType.ALL_STUDENTS },
    ];
    if (groupIds.length > 0) {
      publishedOr.push({
        audienceType: AudienceType.GROUP,
        targetGroupId: { in: groupIds },
      });
    }
    if (assignedIds.length > 0) {
      publishedOr.push({
        audienceType: AudienceType.INDIVIDUAL_STUDENT,
        targetStudentId: { in: assignedIds },
      });
    }
    return {
      archivedAt: null,
      OR: [
        { createdById: actor.id },
        {
          visibility: ResourceVisibility.PUBLISHED,
          OR: publishedOr,
        },
      ],
    };
  }

  async findVisible(actor: AuthenticatedUser, query: ListResourcesQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const andFilters: Prisma.ResourceWhereInput[] = [];

    if (actor.role === UserRole.ADMIN) {
      if (!query.includeArchived) {
        andFilters.push({ archivedAt: null });
      }
      if (query.visibility) {
        andFilters.push({ visibility: query.visibility });
      }
    } else if (actor.role === UserRole.CURATOR || actor.role === UserRole.MENTOR) {
      andFilters.push(await this.buildCuratorVisibilityWhere(actor));
      if (query.visibility) {
        andFilters.push({ visibility: query.visibility });
      }
    } else {
      // STUDENT: strict audience + published enforcement
      if (!actor.studentProfileId) {
        return {
          items: [],
          meta: { page, limit, total: 0, totalPages: 0 },
        };
      }
      andFilters.push(
        await this.buildStudentVisibilityWhere(actor.studentProfileId),
      );
      if (query.bookmarkedOnly) {
        andFilters.push({
          bookmarks: { some: { studentId: actor.studentProfileId } },
        });
      }
    }

    if (query.categoryId) andFilters.push({ categoryId: query.categoryId });
    if (query.resourceType) andFilters.push({ resourceType: query.resourceType });
    if (query.audienceType) andFilters.push({ audienceType: query.audienceType });
    if (query.language && query.language !== 'all') {
      andFilters.push({
        OR: [{ language: query.language }, { language: 'both' }],
      });
    }
    if (query.search) {
      andFilters.push({
        OR: [
          { title: { contains: query.search, mode: 'insensitive' } },
          { description: { contains: query.search, mode: 'insensitive' } },
          { content: { contains: query.search, mode: 'insensitive' } },
        ],
      });
    }

    const where: Prisma.ResourceWhereInput =
      andFilters.length > 0 ? { AND: andFilters } : {};

    const [items, total] = await Promise.all([
      this.prisma.resource.findMany({
        where,
        include: RESOURCE_INCLUDE,
        orderBy: [{ publishedAt: 'desc' }, { createdAt: 'desc' }],
        skip,
        take: limit,
      }),
      this.prisma.resource.count({ where }),
    ]);

    let bookmarkedIds: Set<string> | undefined;
    let progressMap:
      | Map<
          string,
          {
            status: LessonProgressStatus;
            progressPercent: number;
            timeSpentSeconds: number;
            completedAt: Date | null;
            lastAccessedAt: Date | null;
          }
        >
      | undefined;

    if (
      actor.role === UserRole.STUDENT &&
      actor.studentProfileId &&
      items.length > 0
    ) {
      const resourceIds = items.map((i) => i.id);
      const [bookmarks, progress] = await Promise.all([
        this.prisma.studentResourceBookmark.findMany({
          where: {
            studentId: actor.studentProfileId,
            resourceId: { in: resourceIds },
          },
          select: { resourceId: true },
        }),
        this.prisma.lessonProgress.findMany({
          where: {
            studentId: actor.studentProfileId,
            resourceId: { in: resourceIds },
          },
          select: {
            resourceId: true,
            status: true,
            progressPercent: true,
            timeSpentSeconds: true,
            completedAt: true,
            lastAccessedAt: true,
          },
        }),
      ]);
      bookmarkedIds = new Set(bookmarks.map((b) => b.resourceId));
      progressMap = new Map(progress.map((p) => [p.resourceId, p]));
    }

    return {
      items: items.map((item) =>
        this.serialize(item, { bookmarkedIds, progressMap }),
      ),
      meta: {
        page,
        limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / limit),
      },
    };
  }

  async findOne(actor: AuthenticatedUser, resourceId: string) {
    const resource = await this.prisma.resource.findFirst({
      where: {
        id: resourceId,
        ...(actor.role === UserRole.ADMIN ? {} : { archivedAt: null }),
      },
      include: RESOURCE_INCLUDE,
    });

    if (!resource) {
      throw new NotFoundException(`Resource "${resourceId}" not found.`);
    }

    if (actor.role === UserRole.STUDENT) {
      if (
        resource.visibility !== ResourceVisibility.PUBLISHED ||
        !actor.studentProfileId
      ) {
        throw new ForbiddenException('You cannot access this resource.');
      }
      if (resource.audienceType === AudienceType.INDIVIDUAL_STUDENT) {
        if (resource.targetStudentId !== actor.studentProfileId) {
          throw new ForbiddenException('You cannot access this resource.');
        }
      } else if (resource.audienceType === AudienceType.GROUP) {
        const groupIds = await this.getStudentGroupIds(actor.studentProfileId);
        if (!resource.targetGroupId || !groupIds.includes(resource.targetGroupId)) {
          throw new ForbiddenException('You cannot access this resource.');
        }
      }

      const [bookmark, progress] = await Promise.all([
        this.prisma.studentResourceBookmark.findUnique({
          where: {
            studentId_resourceId: {
              studentId: actor.studentProfileId,
              resourceId: resource.id,
            },
          },
        }),
        this.prisma.lessonProgress.findUnique({
          where: {
            studentId_resourceId: {
              studentId: actor.studentProfileId,
              resourceId: resource.id,
            },
          },
        }),
      ]);

      return this.serialize(resource, {
        bookmarkedIds: new Set(bookmark ? [resource.id] : []),
        progressMap: new Map(progress ? [[resource.id, progress]] : []),
      });
    }

    if (actor.role === UserRole.CURATOR || actor.role === UserRole.MENTOR) {
      if (resource.createdById !== actor.id) {
        if (resource.visibility !== ResourceVisibility.PUBLISHED) {
          throw new ForbiddenException('You cannot access this unpublished resource.');
        }
        if (actor.role === UserRole.CURATOR && !actor.curatorProfileId) {
          throw new ForbiddenException('Curator profile is not linked.');
        }
        if (actor.role === UserRole.MENTOR && !actor.mentorProfileId) {
          throw new ForbiddenException('Mentor profile is not linked.');
        }
        const scope = await this.getStaffScope(actor);
        if (
          resource.audienceType === AudienceType.INDIVIDUAL_STUDENT &&
          (!resource.targetStudentId || !scope.assignedIds.includes(resource.targetStudentId))
        ) {
          throw new ForbiddenException(
            'You do not have permission to access another curator\'s individual student resource.',
          );
        }
        if (
          resource.audienceType === AudienceType.GROUP &&
          (!resource.targetGroupId || !scope.groupIds.includes(resource.targetGroupId))
        ) {
          throw new ForbiddenException(
            'You do not have permission to access resources targeting groups outside your assigned students.',
          );
        }
      }
    }

    return this.serialize(resource);
  }

  private async validateAudience(
    actor: AuthenticatedUser,
    audienceType: AudienceType,
    targetGroupId?: string | null,
    targetStudentId?: string | null,
    visibility: ResourceVisibility = ResourceVisibility.PUBLISHED,
  ) {
    if (audienceType === AudienceType.ALL_STUDENTS && actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException(
        'Only Admin can publish resources globally to all students.',
      );
    }

    if (audienceType === AudienceType.GROUP) {
      if (!targetGroupId) {
        if (visibility === ResourceVisibility.DRAFT) return;
        throw new BadRequestException(
          'targetGroupId is required when audienceType is GROUP.',
        );
      }
      const group = await this.prisma.studentGroup.findFirst({
        where: { id: targetGroupId, archivedAt: null },
      });
      if (!group) {
        throw new NotFoundException(`Group "${targetGroupId}" not found.`);
      }
      if (actor.role === UserRole.CURATOR || actor.role === UserRole.MENTOR) {
        if (actor.role === UserRole.CURATOR && !actor.curatorProfileId) {
          throw new ForbiddenException('Curator profile is not linked.');
        }
        if (actor.role === UserRole.MENTOR && !actor.mentorProfileId) {
          throw new ForbiddenException('Mentor profile is not linked.');
        }
        const scope = await this.getStaffScope(actor);
        if (scope.primaryIds.length === 0) {
          throw new ForbiddenException(
            'Only active Primary Curators can manage group resources.',
          );
        }
        const createdGroupLog = await this.prisma.activityLog.findFirst({
          where: {
            category: 'group',
            actionType: 'STUDENT_GROUP_CREATED',
            entityType: 'student_group',
            entityId: targetGroupId,
          },
          select: { actorUserId: true },
        });
        const ownsGroup = createdGroupLog?.actorUserId === actor.id;
        const hasPrimaryStudentInGroup = await this.prisma.studentGroupMembership.count({
          where: {
            groupId: targetGroupId,
            leftAt: null,
            studentId: { in: scope.primaryIds },
          },
        });
        if (!ownsGroup && hasPrimaryStudentInGroup === 0) {
          throw new ForbiddenException(
            'Curators can only target groups they created or groups containing their active Primary students.',
          );
        }
      }
    }

    if (audienceType === AudienceType.INDIVIDUAL_STUDENT) {
      if (!targetStudentId) {
        if (visibility === ResourceVisibility.DRAFT) return;
        throw new BadRequestException(
          'targetStudentId is required when audienceType is INDIVIDUAL_STUDENT.',
        );
      }
      await this.ownershipService.assertCanWriteStudent(actor, targetStudentId);
    }
  }

  private async notifyEligibleStudentsForResource(
    actor: AuthenticatedUser,
    resource: {
      id: string;
      title: string;
      audienceType: AudienceType;
      targetGroupId: string | null;
      targetStudentId: string | null;
    },
  ) {
    let userIds: string[] = [];
    if (resource.audienceType === AudienceType.INDIVIDUAL_STUDENT && resource.targetStudentId) {
      const student = await this.prisma.studentProfile.findUnique({
        where: { id: resource.targetStudentId },
        select: { userId: true },
      });
      if (student) userIds = [student.userId];
    } else if (resource.audienceType === AudienceType.GROUP && resource.targetGroupId) {
      const members = await this.prisma.studentGroupMembership.findMany({
        where: {
          groupId: resource.targetGroupId,
          leftAt: null,
          student: { archivedAt: null, status: StudentStatus.ACTIVE },
        },
        select: { student: { select: { userId: true } } },
      });
      userIds = members.map((m) => m.student.userId);
    } else {
      const students = await this.prisma.studentProfile.findMany({
        where: { archivedAt: null, status: StudentStatus.ACTIVE },
        select: { userId: true },
      });
      userIds = students.map((s) => s.userId);
    }

    if (userIds.length === 0) return;

    await Promise.all(
      userIds.map((recipientUserId) =>
        this.notificationsService.dispatch({
          recipientUserId,
          senderUserId: actor.id,
          eventType: NotificationEventType.NEW_PLAN_VERSION,
          title: `New study resource: ${resource.title}`,
          message: `A new resource "${resource.title}" is now available in your Knowledge Base.`,
          relatedEntityType: 'Resource',
          relatedEntityId: resource.id,
          targetHref: '/student/resources',
          adminHref: '/admin/resources',
          dedupeKey: `resource_published:${resource.id}:${recipientUserId}`,
        }),
      ),
    );
  }

  private async validateAttachedDocument(
    actor: AuthenticatedUser,
    documentId: string | null | undefined,
    audienceType: AudienceType,
    targetStudentId?: string | null,
  ) {
    if (!documentId) return;
    const doc = await this.prisma.document.findFirst({
      where: { id: documentId, archivedAt: null },
      select: { id: true, studentId: true, uploadedById: true, sourceType: true },
    });
    if (!doc) {
      throw new BadRequestException(`Referenced document "${documentId}" was not found.`);
    }
    if (doc.sourceType === 'LINK') {
      throw new BadRequestException(
        'External link documents cannot be attached as binary resource files. Use the resource externalUrl field instead.',
      );
    }
    if (doc.studentId) {
      if (
        audienceType !== AudienceType.INDIVIDUAL_STUDENT ||
        targetStudentId !== doc.studentId
      ) {
        throw new ForbiddenException(
          'Private student documents cannot be attached to shared or other students\' resources.',
        );
      }
      if (actor.role === UserRole.CURATOR || actor.role === UserRole.MENTOR) {
        await this.ownershipService.assertCanWriteStudent(actor, doc.studentId);
      }
    } else if (
      (actor.role === UserRole.CURATOR || actor.role === UserRole.MENTOR) &&
      doc.uploadedById !== actor.id
    ) {
      throw new ForbiddenException(
        'Curators and Mentors can only attach shared documents they uploaded themselves.',
      );
    }
  }

  private async assertCuratorCanPublishShared(actor: AuthenticatedUser) {
    await this.ownershipService.assertHasActivePrimaryStudents(
      actor,
      'Only Admin, active Primary Curators, or active Mentors can publish shared resources.',
    );
  }

  async create(actor: AuthenticatedUser, dto: CreateResourceDto) {
    const category = await this.prisma.resourceCategory.findFirst({
      where: { id: dto.categoryId, archivedAt: null },
    });
    if (!category) {
      throw new NotFoundException(`Resource category "${dto.categoryId}" not found.`);
    }

    const audienceType =
      dto.audienceType ??
      (actor.role === UserRole.ADMIN
        ? AudienceType.ALL_STUDENTS
        : AudienceType.INDIVIDUAL_STUDENT);
    const visibility = dto.visibility ?? ResourceVisibility.PUBLISHED;
    if (audienceType !== AudienceType.INDIVIDUAL_STUDENT) {
      await this.assertCuratorCanPublishShared(actor);
    }
    await this.validateAudience(
      actor,
      audienceType,
      dto.targetGroupId,
      dto.targetStudentId,
      visibility,
    );
    await this.validateAttachedDocument(
      actor,
      dto.documentId,
      audienceType,
      dto.targetStudentId,
    );

    const created = await this.prisma.$transaction(async (tx) => {
      const resource = await tx.resource.create({
        data: {
          categoryId: dto.categoryId,
          createdById: actor.id,
          title: dto.title,
          description: dto.description ?? null,
          content: dto.content ?? null,
          language: dto.language ?? 'en',
          resourceType: dto.resourceType,
          visibility,
          audienceType,
          targetGroupId:
            audienceType === AudienceType.GROUP ? dto.targetGroupId ?? null : null,
          targetStudentId:
            audienceType === AudienceType.INDIVIDUAL_STUDENT
              ? dto.targetStudentId ?? null
              : null,
          externalUrl: dto.externalUrl ?? null,
          documentId: dto.documentId ?? null,
          publishedAt:
            visibility === ResourceVisibility.PUBLISHED ? new Date() : null,
        },
        include: RESOURCE_INCLUDE,
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          category: 'resource',
          actionType: 'RESOURCE_CREATED',
          actionDescription: `Resource "${resource.title}" created (${resource.visibility}).`,
          entityType: 'Resource',
          entityId: resource.id,
        },
      });

      return resource;
    });

    if (created.visibility === ResourceVisibility.PUBLISHED) {
      await this.notifyEligibleStudentsForResource(actor, created);
    }

    return this.serialize(created);
  }

  async update(
    actor: AuthenticatedUser,
    resourceId: string,
    dto: UpdateResourceDto,
  ) {
    const existing = await this.prisma.resource.findFirst({
      where: { id: resourceId, archivedAt: null },
    });
    if (!existing) {
      throw new NotFoundException(`Resource "${resourceId}" not found.`);
    }
    if (
      (actor.role === UserRole.CURATOR || actor.role === UserRole.MENTOR) &&
      existing.createdById !== actor.id
    ) {
      throw new ForbiddenException(
        'Curators and mentors can only edit resources they created.',
      );
    }

    const nextAudience = dto.audienceType ?? existing.audienceType;
    const nextGroupId =
      dto.targetGroupId !== undefined ? dto.targetGroupId : existing.targetGroupId;
    const nextStudentId =
      dto.targetStudentId !== undefined
        ? dto.targetStudentId
        : existing.targetStudentId;

    const nextVisibility = dto.visibility ?? existing.visibility;
    if (nextAudience !== AudienceType.INDIVIDUAL_STUDENT) {
      await this.assertCuratorCanPublishShared(actor);
    }
    if (dto.categoryId !== undefined) {
      const cat = await this.prisma.resourceCategory.findFirst({
        where: { id: dto.categoryId, archivedAt: null },
        select: { id: true },
      });
      if (!cat) {
        throw new BadRequestException('Selected resource category not found or archived.');
      }
    }
    await this.validateAudience(actor, nextAudience, nextGroupId, nextStudentId, nextVisibility);
    const nextDocId =
      dto.documentId !== undefined ? dto.documentId : existing.documentId;
    await this.validateAttachedDocument(actor, nextDocId, nextAudience, nextStudentId);

    const becamePublished =
      existing.visibility !== ResourceVisibility.PUBLISHED &&
      dto.visibility === ResourceVisibility.PUBLISHED;

    const updated = await this.prisma.resource.update({
      where: { id: existing.id },
      data: {
        ...(dto.categoryId !== undefined ? { categoryId: dto.categoryId } : {}),
        ...(dto.title !== undefined ? { title: dto.title } : {}),
        ...(dto.description !== undefined ? { description: dto.description } : {}),
        ...(dto.content !== undefined ? { content: dto.content } : {}),
        ...(dto.language !== undefined ? { language: dto.language } : {}),
        ...(dto.resourceType !== undefined ? { resourceType: dto.resourceType } : {}),
        ...(dto.visibility !== undefined ? { visibility: dto.visibility } : {}),
        audienceType: nextAudience,
        targetGroupId: nextAudience === AudienceType.GROUP ? nextGroupId : null,
        targetStudentId:
          nextAudience === AudienceType.INDIVIDUAL_STUDENT ? nextStudentId : null,
        ...(dto.externalUrl !== undefined ? { externalUrl: dto.externalUrl } : {}),
        ...(dto.documentId !== undefined ? { documentId: dto.documentId } : {}),
        ...(becamePublished && !existing.publishedAt
          ? { publishedAt: new Date() }
          : {}),
      },
      include: RESOURCE_INCLUDE,
    });

    if (becamePublished) {
      await this.notifyEligibleStudentsForResource(actor, updated);
    }

    return this.serialize(updated);
  }

  async archive(actor: AuthenticatedUser, resourceId: string) {
    const existing = await this.prisma.resource.findFirst({
      where: { id: resourceId, archivedAt: null },
    });
    if (!existing) {
      throw new NotFoundException(`Resource "${resourceId}" not found.`);
    }
    if (
      (actor.role === UserRole.CURATOR || actor.role === UserRole.MENTOR) &&
      existing.createdById !== actor.id
    ) {
      throw new ForbiddenException(
        'Curators and mentors can only archive resources they created.',
      );
    }

    await this.prisma.resource.update({
      where: { id: existing.id },
      data: { archivedAt: new Date() },
    });

    return { archived: true, id: existing.id };
  }

  async toggleBookmark(actor: AuthenticatedUser, resourceId: string) {
    if (!actor.studentProfileId) {
      throw new ForbiddenException('Student profile is not linked.');
    }
    // Verify student has visibility to the resource first
    await this.findOne(actor, resourceId);

    const existing = await this.prisma.studentResourceBookmark.findUnique({
      where: {
        studentId_resourceId: {
          studentId: actor.studentProfileId,
          resourceId,
        },
      },
    });

    if (existing) {
      await this.prisma.studentResourceBookmark.delete({
        where: { id: existing.id },
      });
      return { resourceId, bookmarked: false };
    }

    await this.prisma.studentResourceBookmark.create({
      data: {
        studentId: actor.studentProfileId,
        resourceId,
      },
    });
    return { resourceId, bookmarked: true };
  }

  async getBookmarks(actor: AuthenticatedUser) {
    if (!actor.studentProfileId) {
      return [];
    }
    const visibilityWhere = await this.buildStudentVisibilityWhere(
      actor.studentProfileId,
    );
    const bookmarks = await this.prisma.studentResourceBookmark.findMany({
      where: {
        studentId: actor.studentProfileId,
        resource: visibilityWhere,
      },
      include: {
        resource: { include: RESOURCE_INCLUDE },
      },
      orderBy: { createdAt: 'desc' },
    });
    const bookmarkedIds = new Set(bookmarks.map((b) => b.resourceId));
    return bookmarks.map((b) => this.serialize(b.resource, { bookmarkedIds }));
  }

  async updateLessonProgress(
    actor: AuthenticatedUser,
    resourceId: string,
    dto: UpdateLessonProgressDto,
  ) {
    if (!actor.studentProfileId) {
      throw new ForbiddenException('Student profile is not linked.');
    }
    await this.findOne(actor, resourceId);

    const progressPercent =
      dto.progressPercent ??
      (dto.status === LessonProgressStatus.COMPLETED
        ? 100
        : dto.status === LessonProgressStatus.IN_PROGRESS
          ? 50
          : 0);

    const status =
      dto.status ??
      (progressPercent >= 100
        ? LessonProgressStatus.COMPLETED
        : progressPercent > 0
          ? LessonProgressStatus.IN_PROGRESS
          : LessonProgressStatus.NOT_STARTED);

    const now = new Date();
    return this.prisma.lessonProgress.upsert({
      where: {
        studentId_resourceId: {
          studentId: actor.studentProfileId,
          resourceId,
        },
      },
      create: {
        studentId: actor.studentProfileId,
        resourceId,
        status,
        progressPercent,
        timeSpentSeconds: dto.timeSpentSeconds ?? 0,
        lastAccessedAt: now,
        completedAt: status === LessonProgressStatus.COMPLETED ? now : null,
      },
      update: {
        status,
        progressPercent,
        ...(dto.timeSpentSeconds !== undefined
          ? { timeSpentSeconds: dto.timeSpentSeconds }
          : {}),
        lastAccessedAt: now,
        completedAt: status === LessonProgressStatus.COMPLETED ? now : null,
      },
    });
  }

  async findCategories() {
    return this.prisma.resourceCategory.findMany({
      where: { archivedAt: null },
      include: {
        _count: {
          select: { resources: { where: { archivedAt: null } } },
        },
      },
      orderBy: { name: 'asc' },
    });
  }

  async createCategory(dto: CreateResourceCategoryDto) {
    const existing = await this.prisma.resourceCategory.findUnique({
      where: { name: dto.name },
    });
    if (existing && !existing.archivedAt) {
      throw new ConflictException(
        `Resource category "${dto.name}" already exists.`,
      );
    }
    if (existing && existing.archivedAt) {
      return this.prisma.resourceCategory.update({
        where: { id: existing.id },
        data: { archivedAt: null },
      });
    }
    return this.prisma.resourceCategory.create({
      data: { name: dto.name },
    });
  }

  async updateCategory(categoryId: string, dto: UpdateResourceCategoryDto) {
    const existing = await this.prisma.resourceCategory.findFirst({
      where: { id: categoryId, archivedAt: null },
    });
    if (!existing) {
      throw new NotFoundException(`Resource category "${categoryId}" not found.`);
    }
    return this.prisma.resourceCategory.update({
      where: { id: categoryId },
      data: { ...(dto.name !== undefined ? { name: dto.name } : {}) },
    });
  }

  async archiveCategory(categoryId: string) {
    const existing = await this.prisma.resourceCategory.findFirst({
      where: { id: categoryId, archivedAt: null },
    });
    if (!existing) {
      throw new NotFoundException(`Resource category "${categoryId}" not found.`);
    }
    await this.prisma.resourceCategory.update({
      where: { id: categoryId },
      data: { archivedAt: new Date() },
    });
    return { archived: true, id: categoryId };
  }
}
