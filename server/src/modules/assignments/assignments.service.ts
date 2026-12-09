import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AssignmentStatus,
  CuratorAssignmentRole,
  NotificationEventType,
  Prisma,
  PriorityLevel,
  ResourceVisibility,
  ReviewDecision,
  StudentStatus,
  UserRole,
} from '@prisma/client';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { OwnershipService } from '../../common/services/ownership.service';
import { buildPaginatedResponse } from '../../common/utils/pagination.util';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import {
  CreateAssignmentCategoryDto,
  CreateAssignmentReviewDto,
  CreateAssignmentTemplateDto,
  CreateReviewCommentDto,
  CreateStudentAssignmentDto,
  DistributeAssignmentDto,
  ListAssignmentsQueryDto,
  ListAssignmentTemplatesQueryDto,
  UpdateAssignmentCategoryDto,
  UpdateAssignmentTemplateDto,
} from './dto/assignments.dto';
import { UpdateStudentAssignmentDto } from './dto/update-student-assignment.dto';

const SAFE_USER_SELECT = {
  id: true,
  fullName: true,
  initials: true,
  email: true,
  role: true,
} as const;

const ASSIGNMENT_LIST_INCLUDE = {
  category: true,
  goal: { select: { id: true, title: true, stage: true, status: true } },
  milestone: { select: { id: true, title: true, goalId: true } },
  template: { select: { id: true, title: true, currentVersion: true } },
  student: {
    select: {
      id: true,
      userId: true,
      status: true,
      user: { select: SAFE_USER_SELECT },
    },
  },
  curator: {
    select: {
      id: true,
      user: { select: SAFE_USER_SELECT },
    },
  },
  assignedBy: { select: SAFE_USER_SELECT },
  submissions: {
    include: {
      attachments: {
        include: {
          document: {
            select: {
              id: true,
              title: true,
              originalFileName: true,
              mimeType: true,
              fileSizeBytes: true,
              verificationStatus: true,
            },
          },
        },
      },
    },
    orderBy: { attemptNumber: 'desc' as const },
  },
  reviews: {
    include: {
      reviewer: { select: SAFE_USER_SELECT },
      submission: { select: { id: true, attemptNumber: true, submittedAt: true } },
    },
    orderBy: { reviewedAt: 'desc' as const },
  },
  reviewComments: {
    where: { archivedAt: null },
    include: { author: { select: SAFE_USER_SELECT } },
    orderBy: { createdAt: 'asc' as const },
  },
} satisfies Prisma.StudentAssignmentInclude;

const ASSIGNMENT_DETAIL_INCLUDE = {
  ...ASSIGNMENT_LIST_INCLUDE,
  templateVersion: {
    select: {
      id: true,
      versionNumber: true,
      title: true,
      priority: true,
      defaultDays: true,
    },
  },
  distributionBatch: {
    select: {
      id: true,
      targetLabel: true,
      deadlineSummary: true,
      assignedAt: true,
    },
  },
  deadlineRecord: true,
  deadlineHistory: {
    include: { changedBy: { select: SAFE_USER_SELECT } },
    orderBy: { changedAt: 'desc' as const },
  },
} satisfies Prisma.StudentAssignmentInclude;

@Injectable()
export class AssignmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ownershipService: OwnershipService,
    private readonly notificationsService: NotificationsService,
  ) {}

  // ===========================================================================
  // CATEGORIES
  // ===========================================================================

  findCategories(includeArchived = false) {
    return this.prisma.assignmentCategory.findMany({
      where: includeArchived ? undefined : { archivedAt: null },
      include: {
        _count: {
          select: {
            templates: { where: { archivedAt: null } },
            assignments: { where: { archivedAt: null } },
          },
        },
      },
      orderBy: { name: 'asc' },
    });
  }

  async createCategory(
    actor: AuthenticatedUser,
    dto: CreateAssignmentCategoryDto,
  ) {
    const trimmed = dto.name.trim();
    const existing = await this.prisma.assignmentCategory.findFirst({
      where: { name: { equals: trimmed, mode: 'insensitive' } },
    });
    if (existing) {
      throw new ConflictException(
        `Assignment category "${trimmed}" already exists.`,
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const created = await tx.assignmentCategory.create({
        data: { name: trimmed },
      });
      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          category: 'assignment',
          actionType: 'ASSIGNMENT_CATEGORY_CREATED',
          actionDescription: `${actor.fullName} created assignment category "${created.name}"`,
          entityType: 'assignment_category',
          entityId: created.id,
        },
      });
      return created;
    });
  }

  async updateCategory(
    actor: AuthenticatedUser,
    categoryId: string,
    dto: UpdateAssignmentCategoryDto,
  ) {
    const existing = await this.prisma.assignmentCategory.findUnique({
      where: { id: categoryId },
    });
    if (!existing) {
      throw new NotFoundException(`Assignment category "${categoryId}" not found.`);
    }
    const trimmed = dto.name.trim();
    const duplicate = await this.prisma.assignmentCategory.findFirst({
      where: {
        id: { not: categoryId },
        name: { equals: trimmed, mode: 'insensitive' },
      },
    });
    if (duplicate) {
      throw new ConflictException(
        `Assignment category "${trimmed}" already exists.`,
      );
    }

    return this.prisma.assignmentCategory.update({
      where: { id: categoryId },
      data: { name: trimmed },
    });
  }

  async archiveCategory(actor: AuthenticatedUser, categoryId: string) {
    const existing = await this.prisma.assignmentCategory.findUnique({
      where: { id: categoryId },
    });
    if (!existing) {
      throw new NotFoundException(`Assignment category "${categoryId}" not found.`);
    }
    if (existing.archivedAt) {
      throw new ConflictException('Assignment category is already archived.');
    }

    return this.prisma.$transaction(async (tx) => {
      const archived = await tx.assignmentCategory.update({
        where: { id: categoryId },
        data: { archivedAt: new Date() },
      });
      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          category: 'assignment',
          actionType: 'ASSIGNMENT_CATEGORY_ARCHIVED',
          actionDescription: `${actor.fullName} archived assignment category "${archived.name}"`,
          entityType: 'assignment_category',
          entityId: archived.id,
        },
      });
      return archived;
    });
  }

  // ===========================================================================
  // TEMPLATES & IMMUTABLE VERSIONING
  // ===========================================================================

  async findTemplates(
    actor: AuthenticatedUser,
    query: ListAssignmentTemplatesQueryDto,
  ) {
    const includeArchived =
      actor.role === UserRole.ADMIN ? Boolean(query.includeArchived) : false;

    const where: Prisma.AssignmentTemplateWhereInput = {
      ...(includeArchived ? {} : { archivedAt: null }),
      ...(query.categoryId ? { categoryId: query.categoryId } : {}),
      ...(query.priority ? { priority: query.priority } : {}),
      ...(query.programStage ? { programStage: query.programStage } : {}),
      ...(query.assignmentType ? { assignmentType: query.assignmentType } : {}),
      ...(query.visibility ? { visibility: query.visibility } : {}),
      ...(actor.role === UserRole.CURATOR
        ? {
            OR: [
              { visibility: ResourceVisibility.PUBLISHED },
              { createdById: actor.id },
            ],
          }
        : {}),
      ...(query.country?.trim()
        ? { targetCountries: { has: query.country.trim() } }
        : {}),
      ...(query.educationLevel?.trim()
        ? { educationLevels: { has: query.educationLevel.trim() } }
        : {}),
      ...(query.search?.trim()
        ? {
            OR: [
              { title: { contains: query.search.trim(), mode: 'insensitive' } },
              { titleRu: { contains: query.search.trim(), mode: 'insensitive' } },
              {
                description: {
                  contains: query.search.trim(),
                  mode: 'insensitive',
                },
              },
              {
                descriptionRu: {
                  contains: query.search.trim(),
                  mode: 'insensitive',
                },
              },
              {
                category: {
                  name: { contains: query.search.trim(), mode: 'insensitive' },
                },
              },
            ],
          }
        : {}),
    };

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const sortBy = query.sortBy ?? 'updatedAt';
    const sortOrder = query.sortOrder ?? 'desc';

    const [rows, total] = await Promise.all([
      this.prisma.assignmentTemplate.findMany({
        where,
        include: {
          category: true,
          createdBy: { select: SAFE_USER_SELECT },
          _count: {
            select: {
              studentAssignments: { where: { archivedAt: null } },
              versions: true,
            },
          },
        },
        orderBy: [{ [sortBy]: sortOrder }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.assignmentTemplate.count({ where }),
    ]);

    return buildPaginatedResponse(rows, total, page, limit);
  }

  async findTemplateById(actor: AuthenticatedUser, templateId: string) {
    const template = await this.prisma.assignmentTemplate.findUnique({
      where: { id: templateId },
      include: {
        category: true,
        createdBy: { select: SAFE_USER_SELECT },
        versions: {
          include: {
            category: true,
            createdBy: { select: SAFE_USER_SELECT },
          },
          orderBy: { versionNumber: 'desc' },
        },
        _count: {
          select: {
            studentAssignments: { where: { archivedAt: null } },
            distributionBatches: true,
          },
        },
      },
    });
    if (
      !template ||
      (template.archivedAt && actor.role !== UserRole.ADMIN) ||
      (actor.role !== UserRole.ADMIN &&
        template.visibility === ResourceVisibility.DRAFT &&
        template.createdById !== actor.id)
    ) {
      throw new NotFoundException(`Assignment template "${templateId}" not found.`);
    }
    return template;
  }

  async createTemplate(
    actor: AuthenticatedUser,
    dto: CreateAssignmentTemplateDto,
  ) {
    let resolvedCategoryId = dto.categoryId;
    if (resolvedCategoryId) {
      await this.ensureCategoryExists(resolvedCategoryId);
    } else {
      const firstCategory = await this.prisma.assignmentCategory.findFirst({
        where: { archivedAt: null },
        orderBy: { name: 'asc' },
        select: { id: true },
      });
      if (!firstCategory) {
        throw new BadRequestException(
          'At least one active assignment category is required to create a template.',
        );
      }
      resolvedCategoryId = firstCategory.id;
    }

    return this.prisma.$transaction(async (tx) => {
      const template = await tx.assignmentTemplate.create({
        data: {
          title: dto.title.trim(),
          titleRu: dto.titleRu?.trim() || null,
          description: dto.description?.trim() || null,
          descriptionRu: dto.descriptionRu?.trim() || null,
          instructions: dto.instructions?.trim() || null,
          categoryId: resolvedCategoryId,
          createdById: actor.id,
          targetCountries: dto.targetCountries ?? [],
          educationLevels: dto.educationLevels ?? [],
          programStage: dto.programStage ?? null,
          assignmentType: dto.assignmentType ?? 'CORE',
          estimatedMinutes: dto.estimatedMinutes ?? null,
          submissionFormat: dto.submissionFormat?.trim() || null,
          visibility: dto.visibility ?? ResourceVisibility.PUBLISHED,
          checklist: dto.checklist
            ? (dto.checklist as Prisma.InputJsonValue)
            : undefined,
          priority: dto.priority ?? PriorityLevel.MEDIUM,
          defaultDays: dto.defaultDays ?? 7,
          currentVersion: 1,
        },
      });

      await tx.assignmentTemplateVersion.create({
        data: {
          templateId: template.id,
          versionNumber: 1,
          categoryId: template.categoryId,
          createdById: actor.id,
          title: template.title,
          description: template.description,
          priority: template.priority,
          defaultDays: template.defaultDays,
        },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          category: 'assignment',
          actionType: 'ASSIGNMENT_TEMPLATE_CREATED',
          actionDescription: `${actor.fullName} created assignment template "${template.title}"`,
          entityType: 'assignment_template',
          entityId: template.id,
        },
      });

      return tx.assignmentTemplate.findUniqueOrThrow({
        where: { id: template.id },
        include: {
          category: true,
          createdBy: { select: SAFE_USER_SELECT },
          _count: { select: { studentAssignments: true, versions: true } },
        },
      });
    });
  }

  async updateTemplate(
    actor: AuthenticatedUser,
    templateId: string,
    dto: UpdateAssignmentTemplateDto,
  ) {
    const existing = await this.prisma.assignmentTemplate.findUnique({
      where: { id: templateId },
    });
    if (!existing) {
      throw new NotFoundException(`Assignment template "${templateId}" not found.`);
    }
    if (actor.role !== UserRole.ADMIN && existing.createdById !== actor.id) {
      throw new ForbiddenException(
        'You can only edit assignment templates that you created.',
      );
    }
    if (dto.categoryId) {
      await this.ensureCategoryExists(dto.categoryId);
    }

    return this.prisma.$transaction(async (tx) => {
      const nextVersion = existing.currentVersion + 1;
      const updated = await tx.assignmentTemplate.update({
        where: { id: templateId },
        data: {
          ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
          ...(dto.titleRu !== undefined
            ? { titleRu: dto.titleRu.trim() || null }
            : {}),
          ...(dto.description !== undefined
            ? { description: dto.description.trim() || null }
            : {}),
          ...(dto.descriptionRu !== undefined
            ? { descriptionRu: dto.descriptionRu.trim() || null }
            : {}),
          ...(dto.instructions !== undefined
            ? { instructions: dto.instructions.trim() || null }
            : {}),
          ...(dto.categoryId !== undefined ? { categoryId: dto.categoryId } : {}),
          ...(dto.targetCountries !== undefined
            ? { targetCountries: dto.targetCountries }
            : {}),
          ...(dto.educationLevels !== undefined
            ? { educationLevels: dto.educationLevels }
            : {}),
          ...(dto.programStage !== undefined
            ? { programStage: dto.programStage }
            : {}),
          ...(dto.assignmentType !== undefined
            ? { assignmentType: dto.assignmentType }
            : {}),
          ...(dto.estimatedMinutes !== undefined
            ? { estimatedMinutes: dto.estimatedMinutes }
            : {}),
          ...(dto.submissionFormat !== undefined
            ? { submissionFormat: dto.submissionFormat.trim() || null }
            : {}),
          ...(dto.visibility !== undefined
            ? { visibility: dto.visibility }
            : {}),
          ...(dto.checklist !== undefined
            ? { checklist: dto.checklist as Prisma.InputJsonValue }
            : {}),
          ...(dto.priority !== undefined ? { priority: dto.priority } : {}),
          ...(dto.defaultDays !== undefined
            ? { defaultDays: dto.defaultDays }
            : {}),
          currentVersion: nextVersion,
        },
      });

      await tx.assignmentTemplateVersion.create({
        data: {
          templateId: updated.id,
          versionNumber: nextVersion,
          categoryId: updated.categoryId,
          createdById: actor.id,
          title: updated.title,
          description: updated.description,
          priority: updated.priority,
          defaultDays: updated.defaultDays,
        },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          category: 'assignment',
          actionType: 'ASSIGNMENT_TEMPLATE_UPDATED',
          actionDescription: `${actor.fullName} updated assignment template "${updated.title}" (v${nextVersion})`,
          entityType: 'assignment_template',
          entityId: updated.id,
        },
      });

      return tx.assignmentTemplate.findUniqueOrThrow({
        where: { id: updated.id },
        include: {
          category: true,
          createdBy: { select: SAFE_USER_SELECT },
          _count: { select: { studentAssignments: true, versions: true } },
        },
      });
    });
  }

  async duplicateTemplate(actor: AuthenticatedUser, templateId: string) {
    const existing = await this.prisma.assignmentTemplate.findUnique({
      where: { id: templateId },
    });
    if (!existing || (existing.archivedAt && actor.role !== UserRole.ADMIN)) {
      throw new NotFoundException(`Assignment template "${templateId}" not found.`);
    }
    if (
      actor.role !== UserRole.ADMIN &&
      existing.visibility === ResourceVisibility.DRAFT &&
      existing.createdById !== actor.id
    ) {
      throw new ForbiddenException('Cannot duplicate another user\'s draft template.');
    }

    return this.createTemplate(actor, {
      title: `${existing.title} (Copy)`.slice(0, 200),
      titleRu: existing.titleRu ? `${existing.titleRu} (Копия)`.slice(0, 200) : undefined,
      description: existing.description ?? undefined,
      descriptionRu: existing.descriptionRu ?? undefined,
      instructions: existing.instructions ?? undefined,
      categoryId: existing.categoryId ?? undefined,
      targetCountries: existing.targetCountries ?? [],
      educationLevels: existing.educationLevels ?? [],
      programStage: existing.programStage ?? undefined,
      assignmentType: existing.assignmentType as
        | 'CORE'
        | 'RECOMMENDED'
        | 'CONDITIONAL',
      estimatedMinutes: existing.estimatedMinutes ?? undefined,
      submissionFormat: existing.submissionFormat ?? undefined,
      visibility: existing.visibility,
      checklist: Array.isArray(existing.checklist)
        ? (existing.checklist as string[])
        : undefined,
      priority: existing.priority,
      defaultDays: existing.defaultDays,
    });
  }

  async archiveTemplate(actor: AuthenticatedUser, templateId: string) {
    const existing = await this.prisma.assignmentTemplate.findUnique({
      where: { id: templateId },
    });
    if (!existing) {
      throw new NotFoundException(`Assignment template "${templateId}" not found.`);
    }
    if (actor.role !== UserRole.ADMIN && existing.createdById !== actor.id) {
      throw new ForbiddenException(
        'You can only delete assignment templates that you created.',
      );
    }
    if (existing.archivedAt) {
      throw new ConflictException('Assignment template is already archived.');
    }

    return this.prisma.$transaction(async (tx) => {
      const archived = await tx.assignmentTemplate.update({
        where: { id: templateId },
        data: { archivedAt: new Date() },
        include: { category: true, createdBy: { select: SAFE_USER_SELECT } },
      });
      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          category: 'assignment',
          actionType: 'ASSIGNMENT_TEMPLATE_ARCHIVED',
          actionDescription: `${actor.fullName} archived template "${archived.title}"`,
          entityType: 'assignment_template',
          entityId: archived.id,
        },
      });
      return archived;
    });
  }

  async restoreTemplate(actor: AuthenticatedUser, templateId: string) {
    const existing = await this.prisma.assignmentTemplate.findUnique({
      where: { id: templateId },
    });
    if (!existing) {
      throw new NotFoundException(`Assignment template "${templateId}" not found.`);
    }

    return this.prisma.$transaction(async (tx) => {
      const restored = await tx.assignmentTemplate.update({
        where: { id: templateId },
        data: { archivedAt: null },
        include: { category: true, createdBy: { select: SAFE_USER_SELECT } },
      });
      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          category: 'assignment',
          actionType: 'ASSIGNMENT_TEMPLATE_RESTORED',
          actionDescription: `${actor.fullName} restored template "${restored.title}"`,
          entityType: 'assignment_template',
          entityId: restored.id,
        },
      });
      return restored;
    });
  }

  // ===========================================================================
  // ASSIGNMENTS DIRECTORY, DETAIL & CREATION
  // ===========================================================================

  async findAll(actor: AuthenticatedUser, query: ListAssignmentsQueryDto) {
    const includeArchived =
      actor.role === UserRole.ADMIN ? Boolean(query.includeArchived) : false;

    let curatorRoleMap: Map<string, CuratorAssignmentRole> | null = null;
    const scopeWhere: Prisma.StudentAssignmentWhereInput = {};

    if (actor.role === UserRole.STUDENT) {
      if (!actor.studentProfileId) {
        return {
          ...buildPaginatedResponse([], 0, query.page ?? 1, query.limit ?? 20),
          summary: {
            total: 0,
            assigned: 0,
            inProgress: 0,
            pendingReview: 0,
            approved: 0,
            overdue: 0,
          },
        };
      }
      scopeWhere.studentId = actor.studentProfileId;
    } else if (actor.role === UserRole.CURATOR) {
      if (!actor.curatorProfileId) {
        return {
          ...buildPaginatedResponse([], 0, query.page ?? 1, query.limit ?? 20),
          summary: {
            total: 0,
            assigned: 0,
            inProgress: 0,
            pendingReview: 0,
            approved: 0,
            overdue: 0,
          },
        };
      }
      curatorRoleMap = await this.ownershipService.getAssignedStudentRoleMap(
        actor.curatorProfileId,
      );
      const assignedIds = Array.from(curatorRoleMap.keys());
      if (assignedIds.length === 0) {
        return {
          ...buildPaginatedResponse([], 0, query.page ?? 1, query.limit ?? 20),
          summary: {
            total: 0,
            assigned: 0,
            inProgress: 0,
            pendingReview: 0,
            approved: 0,
            overdue: 0,
          },
        };
      }
      if (query.studentId) {
        if (!curatorRoleMap.has(query.studentId)) {
          throw new ForbiddenException(
            'You do not have permission to access assignments for this student.',
          );
        }
        scopeWhere.studentId = query.studentId;
      } else {
        scopeWhere.studentId = { in: assignedIds };
      }
    } else if (query.studentId) {
      scopeWhere.studentId = query.studentId;
    }

    if (actor.role === UserRole.ADMIN && query.curatorId) {
      scopeWhere.curatorId = query.curatorId;
    }

    const baseWhere: Prisma.StudentAssignmentWhereInput = {
      ...scopeWhere,
      ...(includeArchived ? {} : { archivedAt: null }),
    };

    const now = new Date();
    const isOverdueFilter =
      Boolean(query.overdueOnly) || query.status === AssignmentStatus.OVERDUE;
    const andClauses: Prisma.StudentAssignmentWhereInput[] = [];

    if (query.status && query.status !== AssignmentStatus.OVERDUE) {
      andClauses.push({ status: query.status });
    }
    if (isOverdueFilter) {
      andClauses.push({
        OR: [
          { status: AssignmentStatus.OVERDUE },
          {
            currentDeadlineAt: { lt: now },
            status: {
              in: [
                AssignmentStatus.ASSIGNED,
                AssignmentStatus.IN_PROGRESS,
                AssignmentStatus.REVISION_REQUIRED,
              ],
            },
          },
        ],
      });
    }
    if (query.search?.trim()) {
      const term = query.search.trim();
      andClauses.push({
        OR: [
          { title: { contains: term, mode: 'insensitive' } },
          { description: { contains: term, mode: 'insensitive' } },
          { personalInstruction: { contains: term, mode: 'insensitive' } },
          { category: { name: { contains: term, mode: 'insensitive' } } },
          {
            student: {
              user: { fullName: { contains: term, mode: 'insensitive' } },
            },
          },
        ],
      });
    }

    const filterWhere: Prisma.StudentAssignmentWhereInput = {
      ...baseWhere,
      ...(query.priority ? { priority: query.priority } : {}),
      ...(query.categoryId ? { categoryId: query.categoryId } : {}),
      ...(query.goalId ? { goalId: query.goalId } : {}),
      ...(andClauses.length > 0 ? { AND: andClauses } : {}),
    };

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const sortBy = query.sortBy ?? 'currentDeadlineAt';
    const sortOrder = query.sortOrder ?? 'asc';

    const orderBy: Prisma.StudentAssignmentOrderByWithRelationInput[] = [
      { [sortBy]: sortOrder },
      { id: 'asc' },
    ];

    const [rows, total, statusGroups, overdueActiveCount] = await Promise.all([
      this.prisma.studentAssignment.findMany({
        where: filterWhere,
        include: ASSIGNMENT_LIST_INCLUDE,
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.studentAssignment.count({ where: filterWhere }),
      this.prisma.studentAssignment.groupBy({
        by: ['status'],
        where: { ...scopeWhere, archivedAt: null },
        _count: { _all: true },
      }),
      this.prisma.studentAssignment.count({
        where: {
          ...scopeWhere,
          archivedAt: null,
          OR: [
            { status: AssignmentStatus.OVERDUE },
            {
              currentDeadlineAt: { lt: now },
              status: {
                in: [
                  AssignmentStatus.ASSIGNED,
                  AssignmentStatus.IN_PROGRESS,
                  AssignmentStatus.REVISION_REQUIRED,
                ],
              },
            },
          ],
        },
      }),
    ]);

    const statusCountMap = new Map<AssignmentStatus, number>();
    let activeTotal = 0;
    for (const grp of statusGroups) {
      statusCountMap.set(grp.status, grp._count._all);
      activeTotal += grp._count._all;
    }

    const enrichedRows = rows.map((row) => ({
      ...row,
      assignmentRole: curatorRoleMap
        ? (curatorRoleMap.get(row.studentId) ?? null)
        : null,
    }));

    return {
      ...buildPaginatedResponse(enrichedRows, total, page, limit),
      summary: {
        total: activeTotal,
        assigned: statusCountMap.get(AssignmentStatus.ASSIGNED) ?? 0,
        inProgress: statusCountMap.get(AssignmentStatus.IN_PROGRESS) ?? 0,
        submitted: statusCountMap.get(AssignmentStatus.SUBMITTED) ?? 0,
        underReview: statusCountMap.get(AssignmentStatus.UNDER_REVIEW) ?? 0,
        revisionRequired:
          statusCountMap.get(AssignmentStatus.REVISION_REQUIRED) ?? 0,
        pendingReview:
          (statusCountMap.get(AssignmentStatus.SUBMITTED) ?? 0) +
          (statusCountMap.get(AssignmentStatus.UNDER_REVIEW) ?? 0) +
          (statusCountMap.get(AssignmentStatus.REVISION_REQUIRED) ?? 0),
        approved: statusCountMap.get(AssignmentStatus.APPROVED) ?? 0,
        overdue: overdueActiveCount,
      },
    };
  }

  async findByStudent(actor: AuthenticatedUser, studentId: string) {
    await this.ownershipService.assertCanReadStudent(actor, studentId);
    const assignmentRole =
      actor.role === UserRole.CURATOR && actor.curatorProfileId
        ? await this.ownershipService.getActiveCuratorAssignmentRole(
            actor.curatorProfileId,
            studentId,
          )
        : null;

    const rows = await this.prisma.studentAssignment.findMany({
      where: { studentId, archivedAt: null },
      include: ASSIGNMENT_LIST_INCLUDE,
      orderBy: [{ currentDeadlineAt: 'asc' }, { createdAt: 'desc' }],
    });

    return rows.map((row) => ({
      ...row,
      assignmentRole,
    }));
  }

  async findById(actor: AuthenticatedUser, assignmentId: string) {
    const access = await this.ownershipService.assertCanAccessAssignment(
      actor,
      assignmentId,
      false,
      { allowArchived: actor.role === UserRole.ADMIN },
    );

    const assignmentRole =
      actor.role === UserRole.CURATOR && actor.curatorProfileId
        ? await this.ownershipService.getActiveCuratorAssignmentRole(
            actor.curatorProfileId,
            access.studentId,
          )
        : null;

    const detail = await this.prisma.studentAssignment.findUniqueOrThrow({
      where: { id: assignmentId },
      include: ASSIGNMENT_DETAIL_INCLUDE,
    });

    return {
      ...detail,
      assignmentRole,
    };
  }

  async createForStudent(
    actor: AuthenticatedUser,
    studentId: string,
    dto: CreateStudentAssignmentDto,
  ) {
    await this.ownershipService.assertCanWriteStudent(actor, studentId, false);

    const student = await this.prisma.studentProfile.findUnique({
      where: { id: studentId },
      select: {
        id: true,
        userId: true,
        status: true,
        archivedAt: true,
        curatorAssignments: {
          where: { isActive: true, assignmentRole: CuratorAssignmentRole.PRIMARY },
          select: { curatorId: true },
          take: 1,
        },
      },
    });
    if (!student || student.archivedAt || student.status === StudentStatus.ARCHIVED) {
      throw new NotFoundException(`Active student "${studentId}" not found.`);
    }

    if (dto.categoryId) {
      await this.ensureCategoryExists(dto.categoryId);
    }
    let resolvedGoalId = dto.goalId ?? null;
    if (dto.milestoneId) {
      resolvedGoalId = await this.ensureMilestoneBelongsToStudent(
        dto.milestoneId,
        studentId,
        dto.goalId,
      );
    } else if (resolvedGoalId) {
      await this.ensureGoalBelongsToStudent(resolvedGoalId, studentId);
    }

    let templateVersionId: string | null = null;
    if (dto.templateId) {
      const tpl = await this.prisma.assignmentTemplate.findUnique({
        where: { id: dto.templateId },
        include: {
          versions: { orderBy: { versionNumber: 'desc' }, take: 1 },
        },
      });
      if (!tpl || tpl.archivedAt) {
        throw new NotFoundException(`Assignment template "${dto.templateId}" not found.`);
      }
      templateVersionId = tpl.versions[0]?.id ?? null;
    }

    const deadlineDate = new Date(dto.deadlineAt);
    const curatorId =
      student.curatorAssignments[0]?.curatorId ?? actor.curatorProfileId ?? null;

    return this.prisma.$transaction(async (tx) => {
      const created = await tx.studentAssignment.create({
        data: {
          templateId: dto.templateId ?? null,
          templateVersionId,
          studentId,
          curatorId,
          assignedById: actor.id,
          goalId: resolvedGoalId,
          milestoneId: dto.milestoneId ?? null,
          categoryId: dto.categoryId ?? null,
          title: dto.title.trim(),
          description: dto.description?.trim() || null,
          personalInstruction: dto.personalInstruction?.trim() || null,
          priority: dto.priority ?? PriorityLevel.MEDIUM,
          initialDeadlineAt: deadlineDate,
          currentDeadlineAt: deadlineDate,
          allowResubmission: dto.allowResubmission ?? true,
          status: AssignmentStatus.ASSIGNED,
        },
      });

      await tx.deadline.create({
        data: {
          studentId,
          assignmentId: created.id,
          createdById: actor.id,
          title: created.title,
          category: 'Assignment',
          initialDueAt: deadlineDate,
          currentDueAt: deadlineDate,
          isUrgent: created.priority === PriorityLevel.HIGH,
        },
      });

      await tx.notification.create({
        data: {
          recipientUserId: student.userId,
          senderUserId: actor.id,
          eventType: NotificationEventType.NEW_ASSIGNMENT,
          title: `New Assignment: ${created.title}`,
          message: `You have been assigned "${created.title}". Due ${deadlineDate.toISOString().slice(0, 10)}.`,
          relatedEntityType: 'student_assignment',
          relatedEntityId: created.id,
          targetHref: '/student/assignments',
          adminHref: '/admin/assignments',
        },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId,
          curatorId,
          category: 'assignment',
          actionType: 'ASSIGNMENT_CREATED',
          actionDescription: `${actor.fullName} assigned "${created.title}"`,
          entityType: 'student_assignment',
          entityId: created.id,
        },
      });

      return tx.studentAssignment.findUniqueOrThrow({
        where: { id: created.id },
        include: ASSIGNMENT_DETAIL_INCLUDE,
      });
    });
  }

  // ===========================================================================
  // BULK DISTRIBUTION (MODES A / B / C), PREVIEW & BATCH HISTORY
  // ===========================================================================

  private async resolveDistributionPlan(
    actor: AuthenticatedUser,
    dto: DistributeAssignmentDto,
  ) {
    let template:
      | (Prisma.AssignmentTemplateGetPayload<{
          include: { versions: true };
        }>)
      | null = null;

    if (dto.templateId) {
      template = await this.prisma.assignmentTemplate.findUnique({
        where: { id: dto.templateId },
        include: { versions: { orderBy: { versionNumber: 'desc' }, take: 1 } },
      });
      if (!template || template.archivedAt) {
        throw new NotFoundException(
          `Assignment template "${dto.templateId}" not found.`,
        );
      }
    }

    const resolvedTitle = dto.title?.trim() || template?.title;
    if (!resolvedTitle) {
      throw new BadRequestException(
        'Either "title" or a valid "templateId" must be provided.',
      );
    }

    const resolvedDescription =
      dto.description !== undefined
        ? dto.description.trim() || null
        : (template?.instructions ?? template?.description ?? null);
    const resolvedCategoryId = dto.categoryId ?? template?.categoryId ?? null;
    const resolvedPriority =
      dto.priority ?? template?.priority ?? PriorityLevel.MEDIUM;

    if (resolvedCategoryId) {
      await this.ensureCategoryExists(resolvedCategoryId);
    }

    const excludeSet = new Set(dto.excludeStudentIds ?? []);
    const targetMap = new Map<
      string,
      {
        deadlineAt?: string;
        personalInstruction?: string;
        priority?: PriorityLevel;
        goalId?: string;
      }
    >();

    // Determine Curator PRIMARY scope when actor is CURATOR
    let curatorPrimaryIds: string[] | null = null;
    if (actor.role === UserRole.CURATOR) {
      if (!actor.curatorProfileId) {
        throw new ForbiddenException('Curator profile is not linked.');
      }
      curatorPrimaryIds = await this.ownershipService.getAssignedStudentIds(
        actor.curatorProfileId,
        true,
      );
    }

    // MODE A: Assign to Everyone within permitted scope
    if (dto.mode === 'ALL') {
      const eligible = await this.prisma.studentProfile.findMany({
        where: {
          archivedAt: null,
          status: StudentStatus.ACTIVE,
          ...(curatorPrimaryIds ? { id: { in: curatorPrimaryIds } } : {}),
        },
        select: { id: true },
      });
      for (const s of eligible) {
        targetMap.set(s.id, {});
      }
    }

    // MODE B: Assign to One or More Groups
    const allGroupIds = Array.from(
      new Set([
        ...(dto.groupId ? [dto.groupId] : []),
        ...(dto.groupIds ?? []),
      ]),
    );
    if (allGroupIds.length > 0) {
      const memberships = await this.prisma.studentGroupMembership.findMany({
        where: {
          groupId: { in: allGroupIds },
          leftAt: null,
          student: {
            archivedAt: null,
            status: StudentStatus.ACTIVE,
            ...(curatorPrimaryIds ? { id: { in: curatorPrimaryIds } } : {}),
          },
        },
        select: { studentId: true },
      });
      for (const m of memberships) {
        if (!targetMap.has(m.studentId)) targetMap.set(m.studentId, {});
      }
    }

    // MODE C: Individual students / per-student overrides
    if (dto.studentIds) {
      for (const id of dto.studentIds) {
        if (!targetMap.has(id)) targetMap.set(id, {});
      }
    }
    if (dto.targets) {
      for (const t of dto.targets) {
        targetMap.set(t.studentId, {
          deadlineAt: t.deadlineAt,
          personalInstruction: t.personalInstruction,
          priority: t.priority,
          goalId: t.goalId,
        });
      }
    }

    // Apply explicit exclusions
    const excludedStudents: Array<{ studentId: string; reason: string }> = [];
    for (const excludedId of excludeSet) {
      if (targetMap.has(excludedId)) {
        targetMap.delete(excludedId);
        excludedStudents.push({
          studentId: excludedId,
          reason: 'Excluded manually by distributor',
        });
      }
    }

    const candidateIds = Array.from(targetMap.keys());
    if (candidateIds.length === 0) {
      throw new BadRequestException(
        'No eligible active students selected for distribution.',
      );
    }

    // Enforce RBAC for EVERY target student
    for (const studentId of candidateIds) {
      await this.ownershipService.assertCanWriteStudent(actor, studentId, false);
    }

    const students = await this.prisma.studentProfile.findMany({
      where: {
        id: { in: candidateIds },
        archivedAt: null,
        status: StudentStatus.ACTIVE,
      },
      select: {
        id: true,
        userId: true,
        user: { select: { fullName: true, email: true } },
        curatorAssignments: {
          where: { isActive: true, assignmentRole: CuratorAssignmentRole.PRIMARY },
          select: { curatorId: true },
          take: 1,
        },
      },
    });

    if (students.length !== candidateIds.length) {
      throw new BadRequestException(
        'One or more target students do not exist or are archived.',
      );
    }

    // Detect potential duplicate active assignments
    const existingDuplicates = await this.prisma.studentAssignment.findMany({
      where: {
        studentId: { in: candidateIds },
        archivedAt: null,
        ...(template
          ? {
              OR: [
                { templateId: template.id },
                { title: { equals: resolvedTitle, mode: 'insensitive' } },
              ],
            }
          : { title: { equals: resolvedTitle, mode: 'insensitive' } }),
      },
      select: {
        id: true,
        studentId: true,
        status: true,
        title: true,
      },
    });

    const dupByStudent = new Map(existingDuplicates.map((d) => [d.studentId, d]));
    const studentById = new Map(students.map((s) => [s.id, s]));

    const duplicates = existingDuplicates.map((d) => ({
      studentId: d.studentId,
      studentName: studentById.get(d.studentId)?.user.fullName || '',
      existingAssignmentId: d.id,
      existingStatus: d.status,
      title: d.title,
    }));

    const skipDuplicates = dto.skipDuplicates !== false;
    const finalTargetIds = skipDuplicates
      ? candidateIds.filter((id) => !dupByStudent.has(id))
      : candidateIds;

    const defaultDays = template?.defaultDays ?? 7;
    const fallbackDeadline = dto.defaultDeadlineAt
      ? new Date(dto.defaultDeadlineAt)
      : new Date(Date.now() + defaultDays * 24 * 60 * 60 * 1000);

    const deadlinesList = finalTargetIds.map((id) => {
      const override = targetMap.get(id)?.deadlineAt;
      return (override ? new Date(override) : fallbackDeadline)
        .toISOString()
        .slice(0, 10);
    });
    const uniqueDeadlines = Array.from(new Set(deadlinesList));
    const deadlineSummary =
      uniqueDeadlines.length === 0
        ? fallbackDeadline.toISOString().slice(0, 10)
        : uniqueDeadlines.length === 1
          ? uniqueDeadlines[0]
          : `${uniqueDeadlines.length} custom deadlines`;

    const customInstructionsCount = finalTargetIds.filter((id) =>
      Boolean(targetMap.get(id)?.personalInstruction?.trim()),
    ).length;

    const targetLabel =
      dto.targetLabel?.trim() ||
      (dto.mode === 'ALL'
        ? `All eligible students (${finalTargetIds.length})`
        : finalTargetIds.length === 1
          ? studentById.get(finalTargetIds[0])?.user.fullName || '1 student'
          : `${finalTargetIds.length} students`);

    return {
      template,
      resolvedTitle,
      resolvedDescription,
      resolvedCategoryId,
      resolvedPriority,
      fallbackDeadline,
      deadlineSummary,
      targetLabel,
      targetMap,
      studentById,
      candidateIds,
      finalTargetIds,
      duplicates,
      excludedStudents,
      customInstructionsCount,
      skipDuplicates,
    };
  }

  async previewDistribution(
    actor: AuthenticatedUser,
    dto: DistributeAssignmentDto,
  ) {
    const plan = await this.resolveDistributionPlan(actor, dto);
    return {
      title: plan.resolvedTitle,
      totalCandidateStudents: plan.candidateIds.length,
      totalRecipients: plan.candidateIds.length,
      willCreateCount: plan.finalTargetIds.length,
      duplicateCount: plan.duplicates.length,
      deadlineSummary: plan.deadlineSummary,
      customInstructionsCount: plan.customInstructionsCount,
      duplicates: plan.duplicates,
      excludedStudents: plan.excludedStudents,
      recipients: plan.finalTargetIds.map((id) => {
        const s = plan.studentById.get(id)!;
        const ov = plan.targetMap.get(id);
        return {
          studentId: id,
          fullName: s.user.fullName,
          studentName: s.user.fullName,
          email: s.user.email,
          deadlineAt: (ov?.deadlineAt
            ? new Date(ov.deadlineAt)
            : plan.fallbackDeadline
          )
            .toISOString()
            .slice(0, 10),
          hasCustomInstruction: Boolean(ov?.personalInstruction?.trim()),
          hasCustomOverride: Boolean(
            ov?.deadlineAt || ov?.personalInstruction?.trim() || ov?.priority,
          ),
          priority: ov?.priority ?? plan.resolvedPriority,
        };
      }),
    };
  }

  async distributeAssignment(
    actor: AuthenticatedUser,
    dto: DistributeAssignmentDto,
  ) {
    const plan = await this.resolveDistributionPlan(actor, dto);
    const {
      template,
      resolvedTitle,
      resolvedDescription,
      resolvedCategoryId,
      resolvedPriority,
      fallbackDeadline,
      deadlineSummary,
      targetLabel,
      targetMap,
      studentById,
      finalTargetIds,
      duplicates,
    } = plan;

    if (finalTargetIds.length === 0) {
      throw new ConflictException(
        'All selected students already have an active assignment for this task. Uncheck "Skip duplicates" to assign again.',
      );
    }

    // Validate any specified goals belong to the respective student
    for (const studentId of finalTargetIds) {
      const perTarget = targetMap.get(studentId);
      const goalId = perTarget?.goalId ?? dto.goalId;
      if (goalId && finalTargetIds.length === 1) {
        await this.ensureGoalBelongsToStudent(goalId, studentId);
      } else if (perTarget?.goalId) {
        await this.ensureGoalBelongsToStudent(perTarget.goalId, studentId);
      }
    }

    const templateVersionId = template?.versions[0]?.id ?? null;

    return this.prisma.$transaction(async (tx) => {
      const batch = await tx.assignmentDistributionBatch.create({
        data: {
          templateId: template?.id ?? null,
          templateVersionId,
          assignedById: actor.id,
          goalId: finalTargetIds.length === 1 ? (dto.goalId ?? null) : null,
          targetLabel,
          deadlineSummary,
        },
      });

      const createdIds: string[] = [];

      for (const studentId of finalTargetIds) {
        const student = studentById.get(studentId)!;
        const override = targetMap.get(studentId) ?? {};
        const dueAt = override.deadlineAt
          ? new Date(override.deadlineAt)
          : fallbackDeadline;
        const instruction =
          override.personalInstruction?.trim() ||
          dto.personalInstruction?.trim() ||
          null;
        const itemPriority = override.priority ?? resolvedPriority;
        const linkedMilestoneId =
          finalTargetIds.length === 1 ? (dto.milestoneId ?? null) : null;
        const linkedGoalId =
          override.goalId ??
          (finalTargetIds.length === 1 ? (dto.goalId ?? null) : null);
        const curatorId =
          student.curatorAssignments[0]?.curatorId ??
          actor.curatorProfileId ??
          null;

        const created = await tx.studentAssignment.create({
          data: {
            templateId: template?.id ?? null,
            templateVersionId,
            distributionBatchId: batch.id,
            studentId,
            curatorId,
            assignedById: actor.id,
            goalId: linkedGoalId,
            milestoneId: linkedMilestoneId,
            categoryId: resolvedCategoryId,
            title: resolvedTitle,
            description: resolvedDescription,
            personalInstruction: instruction,
            priority: itemPriority,
            initialDeadlineAt: dueAt,
            currentDeadlineAt: dueAt,
            allowResubmission: dto.allowResubmission ?? true,
            status: AssignmentStatus.ASSIGNED,
          },
        });

        createdIds.push(created.id);

        await tx.deadline.create({
          data: {
            studentId,
            assignmentId: created.id,
            createdById: actor.id,
            title: created.title,
            category: 'Assignment',
            initialDueAt: dueAt,
            currentDueAt: dueAt,
            isUrgent: itemPriority === PriorityLevel.HIGH,
          },
        });

        await tx.notification.create({
          data: {
            recipientUserId: student.userId,
            senderUserId: actor.id,
            eventType: NotificationEventType.NEW_ASSIGNMENT,
            title: `New Assignment: ${created.title}`,
            message: `You have been assigned "${created.title}". Due ${dueAt.toISOString().slice(0, 10)}.`,
            relatedEntityType: 'student_assignment',
            relatedEntityId: created.id,
            targetHref: '/student/assignments',
            adminHref: '/admin/assignments',
          },
        });

        await tx.activityLog.create({
          data: {
            actorUserId: actor.id,
            studentId,
            curatorId,
            category: 'assignment',
            actionType: 'ASSIGNMENT_DISTRIBUTED',
            actionDescription: `${actor.fullName} distributed "${created.title}" to ${student.user.fullName}`,
            entityType: 'student_assignment',
            entityId: created.id,
            metadata: { batchId: batch.id },
          },
        });
      }

      const assignments = await tx.studentAssignment.findMany({
        where: { id: { in: createdIds } },
        include: ASSIGNMENT_LIST_INCLUDE,
        orderBy: { createdAt: 'asc' },
      });

      const fullBatch = await tx.assignmentDistributionBatch.findUniqueOrThrow({
        where: { id: batch.id },
        include: {
          template: { select: { id: true, title: true } },
          assignedBy: { select: SAFE_USER_SELECT },
          goal: { select: { id: true, title: true } },
        },
      });

      return {
        batch: fullBatch,
        assignedCount: assignments.length,
        skippedDuplicatesCount: plan.skipDuplicates ? duplicates.length : 0,
        duplicates,
        assignments,
      };
    });
  }

  async findDistributions(
    actor: AuthenticatedUser,
    page = 1,
    limit = 20,
  ) {
    let where: Prisma.AssignmentDistributionBatchWhereInput = {};

    let curatorAssignedSet: Set<string> | null = null;
    if (actor.role === UserRole.CURATOR) {
      if (!actor.curatorProfileId) {
        return buildPaginatedResponse([], 0, page, limit);
      }
      const assignedIds = await this.ownershipService.getAssignedStudentIds(
        actor.curatorProfileId,
        false,
      );
      curatorAssignedSet = new Set(assignedIds);
      where = {
        OR: [
          { assignedById: actor.id },
          { assignments: { some: { studentId: { in: assignedIds } } } },
        ],
      };
    }

    const [rows, total] = await Promise.all([
      this.prisma.assignmentDistributionBatch.findMany({
        where,
        include: {
          template: { select: { id: true, title: true } },
          assignedBy: { select: SAFE_USER_SELECT },
          goal: { select: { id: true, title: true } },
          assignments: {
            ...(curatorAssignedSet
              ? { where: { studentId: { in: Array.from(curatorAssignedSet) } } }
              : {}),
            select: {
              id: true,
              title: true,
              studentId: true,
              currentDeadlineAt: true,
              status: true,
              student: { select: { user: { select: { fullName: true } } } },
            },
          },
        },
        orderBy: { assignedAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.assignmentDistributionBatch.count({ where }),
    ]);

    return buildPaginatedResponse(rows, total, page, limit);
  }

  // ===========================================================================
  // UPDATE, START, ARCHIVE, RESTORE, HISTORY
  // ===========================================================================

  async updateAssignment(
    actor: AuthenticatedUser,
    assignmentId: string,
    dto: UpdateStudentAssignmentDto,
  ) {
    const existingAccess = await this.ownershipService.assertCanAccessAssignment(
      actor,
      assignmentId,
      true,
    );

    const current = await this.prisma.studentAssignment.findUniqueOrThrow({
      where: { id: existingAccess.id },
      include: {
        student: { select: { userId: true } },
        deadlineRecord: true,
      },
    });

    if (dto.categoryId) {
      await this.ensureCategoryExists(dto.categoryId);
    }
    let resolvedGoalId = dto.goalId;
    if (dto.milestoneId) {
      resolvedGoalId = await this.ensureMilestoneBelongsToStudent(
        dto.milestoneId,
        current.studentId,
        dto.goalId ?? current.goalId ?? undefined,
      );
    } else if (dto.goalId) {
      await this.ensureGoalBelongsToStudent(dto.goalId, current.studentId);
    }

    const nextDeadline =
      dto.currentDeadlineAt !== undefined
        ? new Date(dto.currentDeadlineAt)
        : null;
    const deadlineChanged =
      nextDeadline !== null &&
      nextDeadline.getTime() !== current.currentDeadlineAt.getTime();

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.studentAssignment.update({
        where: { id: current.id },
        data: {
          ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
          ...(dto.description !== undefined
            ? { description: dto.description.trim() || null }
            : {}),
          ...(dto.personalInstruction !== undefined
            ? { personalInstruction: dto.personalInstruction.trim() || null }
            : {}),
          ...(dto.categoryId !== undefined ? { categoryId: dto.categoryId } : {}),
          ...(resolvedGoalId !== undefined ? { goalId: resolvedGoalId } : {}),
          ...(dto.milestoneId !== undefined ? { milestoneId: dto.milestoneId } : {}),
          ...(dto.priority !== undefined ? { priority: dto.priority } : {}),
          ...(dto.status !== undefined ? { status: dto.status } : {}),
          ...(dto.allowResubmission !== undefined
            ? { allowResubmission: dto.allowResubmission }
            : {}),
          ...(deadlineChanged && nextDeadline
            ? {
                currentDeadlineAt: nextDeadline,
                rescheduleCount: { increment: 1 },
              }
            : {}),
        },
        include: ASSIGNMENT_DETAIL_INCLUDE,
      });

      if (deadlineChanged && nextDeadline) {
        const reason =
          dto.rescheduleReason?.trim() || 'Assignment deadline updated';

        if (current.deadlineRecord) {
          await tx.deadline.update({
            where: { id: current.deadlineRecord.id },
            data: {
              currentDueAt: nextDeadline,
              rescheduleCount: { increment: 1 },
              notes: reason,
              title: updated.title,
            },
          });
        }

        await tx.deadlineHistory.create({
          data: {
            deadlineId: current.deadlineRecord?.id ?? null,
            assignmentId: current.id,
            previousDueAt: current.currentDeadlineAt,
            newDueAt: nextDeadline,
            reason,
            changedById: actor.id,
          },
        });

        await tx.notification.create({
          data: {
            recipientUserId: current.student.userId,
            senderUserId: actor.id,
            eventType: NotificationEventType.DEADLINE_CHANGED,
            title: `Deadline Updated: ${updated.title}`,
            message: `Deadline changed to ${nextDeadline.toISOString().slice(0, 10)}. ${reason}`,
            relatedEntityType: 'student_assignment',
            relatedEntityId: updated.id,
            targetHref: '/student/assignments',
            adminHref: '/admin/assignments',
          },
        });
      }

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId: current.studentId,
          curatorId: current.curatorId ?? actor.curatorProfileId,
          category: 'assignment',
          actionType: deadlineChanged
            ? 'ASSIGNMENT_DEADLINE_RESCHEDULED'
            : 'ASSIGNMENT_UPDATED',
          actionDescription: `${actor.fullName} updated assignment "${updated.title}"`,
          entityType: 'student_assignment',
          entityId: updated.id,
        },
      });

      return tx.studentAssignment.findUniqueOrThrow({
        where: { id: current.id },
        include: ASSIGNMENT_DETAIL_INCLUDE,
      });
    });
  }

  async startAssignment(actor: AuthenticatedUser, assignmentId: string) {
    const access = await this.ownershipService.assertCanAccessAssignment(
      actor,
      assignmentId,
      true,
      { allowStudentSelf: true },
    );

    const current = await this.prisma.studentAssignment.findUniqueOrThrow({
      where: { id: access.id },
    });

    if (current.status === AssignmentStatus.APPROVED) {
      throw new ConflictException('Approved assignment cannot be restarted.');
    }

    if (current.status !== AssignmentStatus.ASSIGNED) {
      return this.findById(actor, current.id);
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.studentAssignment.update({
        where: { id: current.id },
        data: { status: AssignmentStatus.IN_PROGRESS },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId: current.studentId,
          curatorId: current.curatorId ?? actor.curatorProfileId,
          category: 'assignment',
          actionType: 'ASSIGNMENT_STARTED',
          actionDescription: `${actor.fullName} started assignment "${current.title}"`,
          entityType: 'student_assignment',
          entityId: current.id,
        },
      });

      return tx.studentAssignment.findUniqueOrThrow({
        where: { id: current.id },
        include: ASSIGNMENT_DETAIL_INCLUDE,
      });
    });
  }

  async archiveAssignment(actor: AuthenticatedUser, assignmentId: string) {
    const access = await this.ownershipService.assertCanAccessAssignment(
      actor,
      assignmentId,
      true,
    );

    if (access.archivedAt) {
      throw new ConflictException('Assignment is already archived.');
    }

    return this.prisma.$transaction(async (tx) => {
      const archived = await tx.studentAssignment.update({
        where: { id: access.id },
        data: { archivedAt: new Date() },
        include: ASSIGNMENT_LIST_INCLUDE,
      });

      await tx.deadline.updateMany({
        where: { assignmentId: access.id, archivedAt: null },
        data: { archivedAt: new Date() },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId: archived.studentId,
          curatorId: archived.curatorId ?? actor.curatorProfileId,
          category: 'assignment',
          actionType: 'ASSIGNMENT_ARCHIVED',
          actionDescription: `${actor.fullName} archived assignment "${archived.title}"`,
          entityType: 'student_assignment',
          entityId: archived.id,
        },
      });

      return archived;
    });
  }

  async restoreAssignment(actor: AuthenticatedUser, assignmentId: string) {
    const access = await this.ownershipService.assertCanAccessAssignment(
      actor,
      assignmentId,
      true,
      { allowArchived: true },
    );

    return this.prisma.$transaction(async (tx) => {
      const restored = await tx.studentAssignment.update({
        where: { id: access.id },
        data: { archivedAt: null },
        include: ASSIGNMENT_LIST_INCLUDE,
      });

      await tx.deadline.updateMany({
        where: { assignmentId: access.id },
        data: { archivedAt: null },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId: restored.studentId,
          curatorId: restored.curatorId ?? actor.curatorProfileId,
          category: 'assignment',
          actionType: 'ASSIGNMENT_RESTORED',
          actionDescription: `${actor.fullName} restored assignment "${restored.title}"`,
          entityType: 'student_assignment',
          entityId: restored.id,
        },
      });

      return restored;
    });
  }

  async getAssignmentHistory(actor: AuthenticatedUser, assignmentId: string) {
    await this.ownershipService.assertCanAccessAssignment(
      actor,
      assignmentId,
      false,
      { allowArchived: actor.role === UserRole.ADMIN },
    );

    const [logs, deadlineHistory, submissions, reviews] = await Promise.all([
      this.prisma.activityLog.findMany({
        where: { entityType: 'student_assignment', entityId: assignmentId },
        include: { actor: { select: SAFE_USER_SELECT } },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.deadlineHistory.findMany({
        where: { assignmentId },
        include: { changedBy: { select: SAFE_USER_SELECT } },
        orderBy: { changedAt: 'desc' },
      }),
      this.prisma.assignmentSubmission.findMany({
        where: { assignmentId },
        select: {
          id: true,
          attemptNumber: true,
          submittedAt: true,
          isLate: true,
          daysLate: true,
        },
        orderBy: { attemptNumber: 'desc' },
      }),
      this.prisma.assignmentReview.findMany({
        where: { assignmentId },
        include: {
          reviewer: { select: SAFE_USER_SELECT },
          submission: { select: { id: true, attemptNumber: true } },
        },
        orderBy: { reviewedAt: 'desc' },
      }),
    ]);

    return {
      assignmentId,
      activityLogs: logs,
      deadlineHistory,
      submissions,
      reviews,
    };
  }

  // ===========================================================================
  // REVIEWS & COMMENTS
  // ===========================================================================

  async findReviews(actor: AuthenticatedUser, assignmentId: string) {
    await this.ownershipService.assertCanAccessAssignment(
      actor,
      assignmentId,
      false,
      { allowArchived: actor.role === UserRole.ADMIN },
    );

    return this.prisma.assignmentReview.findMany({
      where: { assignmentId },
      include: {
        reviewer: { select: SAFE_USER_SELECT },
        submission: {
          select: {
            id: true,
            attemptNumber: true,
            submittedAt: true,
            isLate: true,
            daysLate: true,
          },
        },
        comments: {
          where: { archivedAt: null },
          include: { author: { select: SAFE_USER_SELECT } },
          orderBy: { createdAt: 'asc' },
        },
      },
      orderBy: { reviewedAt: 'desc' },
    });
  }

  async createReview(
    actor: AuthenticatedUser,
    assignmentId: string,
    dto: CreateAssignmentReviewDto,
  ) {
    const access = await this.ownershipService.assertCanAccessAssignment(
      actor,
      assignmentId,
      true,
    );

    const assignment = await this.prisma.studentAssignment.findUniqueOrThrow({
      where: { id: access.id },
      include: {
        student: { select: { userId: true } },
        submissions: { orderBy: { attemptNumber: 'desc' }, take: 1 },
      },
    });

    let submissionId = dto.submissionId ?? null;
    if (submissionId) {
      const sub = await this.prisma.assignmentSubmission.findFirst({
        where: { id: submissionId, assignmentId: assignment.id },
        select: { id: true },
      });
      if (!sub) {
        throw new BadRequestException(
          `Submission "${submissionId}" does not belong to assignment "${assignmentId}".`,
        );
      }
    } else {
      submissionId = assignment.submissions[0]?.id ?? null;
    }

    const nextStatusMap: Record<ReviewDecision, AssignmentStatus> = {
      [ReviewDecision.UNDER_REVIEW]: AssignmentStatus.UNDER_REVIEW,
      [ReviewDecision.APPROVED]: AssignmentStatus.APPROVED,
      [ReviewDecision.REVISION_REQUIRED]: AssignmentStatus.REVISION_REQUIRED,
    };
    const nextStatus = nextStatusMap[dto.decision];

    const notifEventMap: Record<ReviewDecision, NotificationEventType> = {
      [ReviewDecision.UNDER_REVIEW]: NotificationEventType.NEW_FEEDBACK,
      [ReviewDecision.APPROVED]: NotificationEventType.SUBMISSION_APPROVED,
      [ReviewDecision.REVISION_REQUIRED]: NotificationEventType.REVISION_REQUIRED,
    };

    const now = new Date();
    const trimmedFeedback = dto.feedback?.trim() || null;

    const result = await this.prisma.$transaction(async (tx) => {
      const review = await tx.assignmentReview.create({
        data: {
          assignmentId: assignment.id,
          submissionId,
          reviewerId: actor.id,
          decision: dto.decision,
          feedback: trimmedFeedback,
          reviewedAt: now,
        },
        include: {
          reviewer: { select: SAFE_USER_SELECT },
          submission: { select: { id: true, attemptNumber: true, submittedAt: true } },
        },
      });

      await tx.studentAssignment.update({
        where: { id: assignment.id },
        data: {
          status: nextStatus,
          ...(dto.decision === ReviewDecision.REVISION_REQUIRED
            ? { revisionCount: { increment: 1 } }
            : {}),
        },
      });

      if (dto.decision === ReviewDecision.APPROVED) {
        // TZ §6.2: Use actualSubmittedAt (when available) so on-time submission approved late is never counted late
        const completedTimestamp = assignment.actualSubmittedAt ?? now;
        await tx.deadline.updateMany({
          where: { assignmentId: assignment.id, archivedAt: null },
          data: { isCompleted: true, actualCompletedAt: completedTimestamp },
        });
      } else if (dto.decision === ReviewDecision.REVISION_REQUIRED) {
        await tx.deadline.updateMany({
          where: { assignmentId: assignment.id, archivedAt: null },
          data: { isCompleted: false, actualCompletedAt: null },
        });
      }

      const updatedAssignment = await tx.studentAssignment.findUniqueOrThrow({
        where: { id: assignment.id },
        include: ASSIGNMENT_DETAIL_INCLUDE,
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId: assignment.studentId,
          curatorId: assignment.curatorId ?? actor.curatorProfileId,
          category: 'assignment',
          actionType:
            dto.decision === ReviewDecision.APPROVED
              ? 'ASSIGNMENT_APPROVED'
              : dto.decision === ReviewDecision.REVISION_REQUIRED
                ? 'ASSIGNMENT_REVISION_REQUESTED'
                : 'ASSIGNMENT_MARKED_UNDER_REVIEW',
          actionDescription: `${actor.fullName} reviewed "${assignment.title}" (${dto.decision})`,
          entityType: 'student_assignment',
          entityId: assignment.id,
          metadata: { reviewId: review.id, decision: dto.decision },
        },
      });

      return {
        review,
        assignment: updatedAssignment,
      };
    });

    await this.notificationsService.dispatch({
      recipientUserId: assignment.student.userId,
      senderUserId: actor.id,
      eventType: notifEventMap[dto.decision],
      title:
        dto.decision === ReviewDecision.APPROVED
          ? `Approved: ${assignment.title}`
          : dto.decision === ReviewDecision.REVISION_REQUIRED
            ? `Revision Requested: ${assignment.title}`
            : `Under Review: ${assignment.title}`,
      message:
        trimmedFeedback ||
        `Your assignment "${assignment.title}" status is now ${nextStatus}.`,
      relatedEntityType: 'student_assignment',
      relatedEntityId: assignment.id,
      targetHref: '/student/assignments',
      adminHref: '/admin/assignments',
      sendEmail: true,
    });

    return result;
  }

  async findComments(actor: AuthenticatedUser, assignmentId: string) {
    await this.ownershipService.assertCanAccessAssignment(
      actor,
      assignmentId,
      false,
      { allowArchived: actor.role === UserRole.ADMIN },
    );

    return this.prisma.reviewComment.findMany({
      where: { assignmentId, archivedAt: null },
      include: { author: { select: SAFE_USER_SELECT } },
      orderBy: { createdAt: 'asc' },
    });
  }

  async createComment(
    actor: AuthenticatedUser,
    assignmentId: string,
    dto: CreateReviewCommentDto,
  ) {
    // ADMIN, active PRIMARY CURATOR, and self STUDENT only (SECONDARY CURATOR -> 403)
    const access = await this.ownershipService.assertCanAccessAssignment(
      actor,
      assignmentId,
      true,
      { allowStudentSelf: true },
    );

    if (dto.reviewId) {
      const review = await this.prisma.assignmentReview.findFirst({
        where: { id: dto.reviewId, assignmentId: access.id },
        select: { id: true },
      });
      if (!review) {
        throw new BadRequestException(
          `Review "${dto.reviewId}" does not belong to assignment "${assignmentId}".`,
        );
      }
    }

    const comment = await this.prisma.$transaction(async (tx) => {
      const created = await tx.reviewComment.create({
        data: {
          assignmentId: access.id,
          reviewId: dto.reviewId ?? null,
          authorId: actor.id,
          body: dto.body.trim(),
        },
        include: { author: { select: SAFE_USER_SELECT } },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId: access.studentId,
          curatorId: access.curatorId ?? actor.curatorProfileId,
          category: 'assignment',
          actionType: 'ASSIGNMENT_COMMENT_ADDED',
          actionDescription: `${actor.fullName} commented on an assignment`,
          entityType: 'student_assignment',
          entityId: access.id,
          metadata: { commentId: created.id },
        },
      });

      return created;
    });

    // TZ §9 #5: Notify student when staff comments; notify Primary Curator when student comments
    const assignInfo = await this.prisma.studentAssignment.findUnique({
      where: { id: access.id },
      select: {
        title: true,
        student: {
          select: {
            userId: true,
            curatorAssignments: {
              where: { isActive: true, assignmentRole: CuratorAssignmentRole.PRIMARY },
              select: { curator: { select: { userId: true } } },
            },
          },
        },
      },
    });
    const preview =
      comment.body.length > 140 ? `${comment.body.slice(0, 137)}...` : comment.body;
    if (assignInfo) {
      if (actor.role !== UserRole.STUDENT) {
        if (assignInfo.student.userId !== actor.id) {
          await this.notificationsService.dispatch({
            recipientUserId: assignInfo.student.userId,
            senderUserId: actor.id,
            eventType: NotificationEventType.NEW_FEEDBACK,
            title: `New Comment on "${assignInfo.title}"`,
            message: `${actor.fullName}: ${preview}`,
            relatedEntityType: 'student_assignment',
            relatedEntityId: access.id,
            targetHref: '/student/assignments',
            adminHref: '/admin/assignments',
            sendEmail: true,
          });
        }
      } else {
        await Promise.all(
          assignInfo.student.curatorAssignments
            .filter((ca) => ca.curator.userId !== actor.id)
            .map((ca) =>
              this.notificationsService.dispatch({
                recipientUserId: ca.curator.userId,
                senderUserId: actor.id,
                eventType: NotificationEventType.NEW_FEEDBACK,
                title: `Student Comment on "${assignInfo.title}"`,
                message: `${actor.fullName}: ${preview}`,
                relatedEntityType: 'student_assignment',
                relatedEntityId: access.id,
                targetHref: '/curator/assignments',
                adminHref: '/admin/assignments',
              }),
            ),
        );
      }
    }

    return comment;
  }

  async archiveComment(
    actor: AuthenticatedUser,
    assignmentId: string,
    commentId: string,
  ) {
    await this.ownershipService.assertCanAccessAssignment(
      actor,
      assignmentId,
      true,
      { allowStudentSelf: true },
    );

    const existing = await this.prisma.reviewComment.findFirst({
      where: { id: commentId, assignmentId, archivedAt: null },
    });
    if (!existing) {
      throw new NotFoundException(`Comment "${commentId}" not found.`);
    }

    if (actor.role !== UserRole.ADMIN && existing.authorId !== actor.id) {
      throw new ForbiddenException(
        'Only the comment author or Admin can delete this comment.',
      );
    }

    return this.prisma.reviewComment.update({
      where: { id: commentId },
      data: { archivedAt: new Date() },
    });
  }

  // ===========================================================================
  // INTERNAL VALIDATION HELPERS
  // ===========================================================================

  private async ensureCategoryExists(categoryId: string): Promise<void> {
    const cat = await this.prisma.assignmentCategory.findFirst({
      where: { id: categoryId, archivedAt: null },
      select: { id: true },
    });
    if (!cat) {
      throw new BadRequestException(
        `Assignment category "${categoryId}" not found or archived.`,
      );
    }
  }

  private async ensureGoalBelongsToStudent(
    goalId: string,
    studentId: string,
  ): Promise<void> {
    const goal = await this.prisma.goal.findFirst({
      where: { id: goalId, studentId, archivedAt: null },
      select: { id: true },
    });
    if (!goal) {
      throw new BadRequestException(
        `Goal "${goalId}" does not belong to student "${studentId}" or is archived.`,
      );
    }
  }

  private async ensureMilestoneBelongsToStudent(
    milestoneId: string,
    studentId: string,
    expectedGoalId?: string,
  ): Promise<string> {
    const milestone = await this.prisma.goalMilestone.findFirst({
      where: {
        id: milestoneId,
        archivedAt: null,
        goal: { studentId, archivedAt: null },
      },
      select: { id: true, goalId: true },
    });
    if (!milestone) {
      throw new BadRequestException(
        `Milestone "${milestoneId}" does not belong to student "${studentId}" or is archived.`,
      );
    }
    if (expectedGoalId && milestone.goalId !== expectedGoalId) {
      throw new BadRequestException(
        `Milestone "${milestoneId}" does not belong to goal "${expectedGoalId}".`,
      );
    }
    return milestone.goalId;
  }
}
