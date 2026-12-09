import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { PrismaService } from '../../prisma/prisma.service';
import {
  CreateAssignmentCategoryDto,
  UpdateAssignmentCategoryDto,
} from './dto/assignments.dto';

@Injectable()
export class AssignmentCategoriesService {
  constructor(private readonly prisma: PrismaService) {}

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

  async ensureExists(categoryId: string): Promise<void> {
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
      throw new NotFoundException(
        `Assignment category "${categoryId}" not found.`,
      );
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

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.assignmentCategory.update({
        where: { id: categoryId },
        data: { name: trimmed },
      });
      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          curatorId: actor.curatorProfileId,
          category: 'assignment',
          actionType: 'ASSIGNMENT_CATEGORY_UPDATED',
          actionDescription: `${actor.fullName} updated assignment category "${trimmed}"`,
          entityType: 'assignment_category',
          entityId: categoryId,
        },
      });
      return updated;
    });
  }

  async archiveCategory(actor: AuthenticatedUser, categoryId: string) {
    const existing = await this.prisma.assignmentCategory.findUnique({
      where: { id: categoryId },
    });
    if (!existing) {
      throw new NotFoundException(
        `Assignment category "${categoryId}" not found.`,
      );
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
}
