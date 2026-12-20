import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  Prisma,
  PriorityLevel,
  ResourceVisibility,
  UserRole,
} from '@prisma/client';
import { SAFE_USER_SELECT } from '../../common/constants/prisma-selects';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { buildPaginatedResponse } from '../../common/utils/pagination.util';
import { PrismaService } from '../../prisma/prisma.service';
import {
  CreateAssignmentTemplateDto,
  ListAssignmentTemplatesQueryDto,
  UpdateAssignmentTemplateDto,
} from './dto/assignments.dto';

@Injectable()
export class AssignmentTemplatesService {
  constructor(private readonly prisma: PrismaService) {}

  private async ensureCategoryExists(categoryId: string): Promise<void> {
    const category = await this.prisma.assignmentCategory.findFirst({
      where: { id: categoryId, archivedAt: null },
      select: { id: true },
    });
    if (!category) {
      throw new NotFoundException(
        `Assignment category "${categoryId}" not found.`,
      );
    }
  }

  async findTemplates(
    actor: AuthenticatedUser,
    query: ListAssignmentTemplatesQueryDto,
  ) {
    const includeArchived =
      actor.role === UserRole.ADMIN ? Boolean(query.includeArchived) : false;

    const andClauses: Prisma.AssignmentTemplateWhereInput[] = [];
    if (actor.role === UserRole.CURATOR || actor.role === UserRole.MENTOR) {
      andClauses.push({
        OR: [
          { visibility: ResourceVisibility.PUBLISHED },
          { createdById: actor.id },
        ],
      });
    }
    if (query.search?.trim()) {
      const term = query.search.trim();
      andClauses.push({
        OR: [
          { title: { contains: term, mode: 'insensitive' } },
          { titleRu: { contains: term, mode: 'insensitive' } },
          { description: { contains: term, mode: 'insensitive' } },
          { descriptionRu: { contains: term, mode: 'insensitive' } },
          { category: { name: { contains: term, mode: 'insensitive' } } },
          { subcategory: { contains: term, mode: 'insensitive' } },
        ],
      });
    }

    const where: Prisma.AssignmentTemplateWhereInput = {
      ...(includeArchived ? {} : { archivedAt: null }),
      ...(query.categoryId ? { categoryId: query.categoryId } : {}),
      ...(query.subcategory?.trim()
        ? {
            subcategory: {
              equals: query.subcategory.trim(),
              mode: 'insensitive',
            },
          }
        : {}),
      ...(query.priority ? { priority: query.priority } : {}),
      ...(query.programStage ? { programStage: query.programStage } : {}),
      ...(query.assignmentType ? { assignmentType: query.assignmentType } : {}),
      ...(query.visibility ? { visibility: query.visibility } : {}),
      ...(query.country?.trim()
        ? { targetCountries: { has: query.country.trim() } }
        : {}),
      ...(query.educationLevel?.trim()
        ? { educationLevels: { has: query.educationLevel.trim() } }
        : {}),
      ...(andClauses.length > 0 ? { AND: andClauses } : {}),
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
      throw new NotFoundException(
        `Assignment template "${templateId}" not found.`,
      );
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
          subcategory: dto.subcategory?.trim() || null,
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
          subcategory: template.subcategory,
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
      throw new NotFoundException(
        `Assignment template "${templateId}" not found.`,
      );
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
          ...(dto.subcategory !== undefined
            ? { subcategory: dto.subcategory.trim() || null }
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
          subcategory: updated.subcategory,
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
      throw new NotFoundException(
        `Assignment template "${templateId}" not found.`,
      );
    }
    if (
      actor.role !== UserRole.ADMIN &&
      existing.visibility === ResourceVisibility.DRAFT &&
      existing.createdById !== actor.id
    ) {
      throw new ForbiddenException(
        "Cannot duplicate another user's draft template.",
      );
    }

    return this.createTemplate(actor, {
      title: `${existing.title} (Copy)`.slice(0, 200),
      titleRu: existing.titleRu
        ? `${existing.titleRu} (Копия)`.slice(0, 200)
        : undefined,
      description: existing.description ?? undefined,
      descriptionRu: existing.descriptionRu ?? undefined,
      instructions: existing.instructions ?? undefined,
      categoryId: existing.categoryId ?? undefined,
      subcategory: existing.subcategory ?? undefined,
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
      throw new NotFoundException(
        `Assignment template "${templateId}" not found.`,
      );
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
      throw new NotFoundException(
        `Assignment template "${templateId}" not found.`,
      );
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
}
