import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CuratorAssignmentRole,
  NotificationEventType,
  Prisma,
  StudentRequestStatus,
  StudentRequestType,
  UserRole,
} from '@prisma/client';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { OwnershipService } from '../../common/services/ownership.service';
import { buildPaginatedResponse } from '../../common/utils/pagination.util';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import {
  CreateStudentRequestCategoryDto,
  CreateStudentRequestDto,
  ListStudentRequestCategoriesQueryDto,
  ListStudentRequestsQueryDto,
  ResubmitStudentRequestDto,
  ReviewStudentRequestDto,
  StudentRequestReviewDecision,
  UpdateStudentRequestCategoryDto,
} from './dto/requests.dto';

const SAFE_USER_SELECT = {
  id: true,
  fullName: true,
  initials: true,
  email: true,
  role: true,
} as const;

const REQUEST_INCLUDE = {
  student: {
    select: {
      id: true,
      userId: true,
      user: { select: SAFE_USER_SELECT },
    },
  },
  curator: {
    select: {
      id: true,
      user: { select: SAFE_USER_SELECT },
    },
  },
  category: {
    select: {
      id: true,
      nameEn: true,
      nameRu: true,
      description: true,
      descriptionRu: true,
      color: true,
      isActive: true,
    },
  },
  reviewedBy: { select: SAFE_USER_SELECT },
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
} satisfies Prisma.StudentRequestInclude;

type RequestWithRelations = Prisma.StudentRequestGetPayload<{
  include: typeof REQUEST_INCLUDE;
}>;

@Injectable()
export class RequestsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ownershipService: OwnershipService,
    private readonly notificationsService: NotificationsService,
  ) {}

  private normalizeAndValidateLinks(
    links?: Array<{ title?: string; url: string }>,
  ): Array<{ title: string; url: string }> {
    if (!Array.isArray(links)) return [];
    const normalized: Array<{ title: string; url: string }> = [];
    for (const item of links) {
      const rawUrl = String(item?.url || '').trim();
      if (!rawUrl) {
        throw new BadRequestException('Each link entry must contain a valid URL.');
      }
      let parsed: URL;
      try {
        parsed = new URL(rawUrl);
      } catch {
        throw new BadRequestException(`Invalid URL "${rawUrl}".`);
      }
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw new BadRequestException(
          `Unsupported URL protocol for "${rawUrl}". Only http:// and https:// links are allowed.`,
        );
      }
      if (parsed.username || parsed.password) {
        throw new BadRequestException(
          'Links containing embedded credentials are not permitted.',
        );
      }
      const title = String(item?.title || '').trim() || rawUrl;
      normalized.push({ title, url: rawUrl });
    }
    return normalized;
  }

  private serialize(req: RequestWithRelations) {
    return {
      ...req,
      links: Array.isArray(req.links) ? req.links : [],
      attachments: Array.isArray(req.attachments)
        ? req.attachments.map((att) => ({
            ...att,
            document: {
              ...att.document,
              fileSizeBytes: Number(att.document.fileSizeBytes),
            },
          }))
        : [],
    };
  }

  // ===========================================================================
  // REQUEST CATEGORIES MANAGEMENT
  // ===========================================================================

  async listCategories(
    actor: AuthenticatedUser,
    query: ListStudentRequestCategoriesQueryDto = {},
  ) {
    const isAdmin = actor.role === UserRole.ADMIN;
    const includeInactive = isAdmin && Boolean(query.includeInactive);
    const includeArchived = isAdmin && Boolean(query.includeArchived);

    return this.prisma.studentRequestCategory.findMany({
      where: {
        ...(includeArchived ? {} : { archivedAt: null }),
        ...(includeInactive ? {} : { isActive: true }),
      },
      include: {
        _count: {
          select: {
            requests: { where: { archivedAt: null } },
          },
        },
      },
      orderBy: [{ sortOrder: 'asc' }, { nameEn: 'asc' }],
    });
  }

  async createCategory(
    actor: AuthenticatedUser,
    dto: CreateStudentRequestCategoryDto,
  ) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException(
        'Only administrators can manage student request categories.',
      );
    }

    const nameEn = dto.nameEn.trim();
    const nameRu = dto.nameRu.trim();
    const duplicate = await this.prisma.studentRequestCategory.findFirst({
      where: {
        nameEn: { equals: nameEn, mode: 'insensitive' },
        archivedAt: null,
      },
      select: { id: true },
    });
    if (duplicate) {
      throw new ConflictException(
        `Request category "${nameEn}" already exists.`,
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const created = await tx.studentRequestCategory.create({
        data: {
          nameEn,
          nameRu,
          description: dto.description?.trim() || null,
          descriptionRu: dto.descriptionRu?.trim() || null,
          color: dto.color?.trim() || '#2563eb',
          isActive: dto.isActive ?? true,
          sortOrder: dto.sortOrder ?? 0,
        },
        include: {
          _count: { select: { requests: { where: { archivedAt: null } } } },
        },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          category: 'request',
          actionType: 'REQUEST_CATEGORY_CREATED',
          actionDescription: `${actor.fullName} created request category "${created.nameEn}"`,
          entityType: 'student_request_category',
          entityId: created.id,
        },
      });

      return created;
    });
  }

  async updateCategory(
    actor: AuthenticatedUser,
    categoryId: string,
    dto: UpdateStudentRequestCategoryDto,
  ) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException(
        'Only administrators can manage student request categories.',
      );
    }

    const existing = await this.prisma.studentRequestCategory.findUnique({
      where: { id: categoryId },
    });
    if (!existing || existing.archivedAt) {
      throw new NotFoundException(
        `Request category "${categoryId}" not found.`,
      );
    }

    if (dto.nameEn !== undefined) {
      const trimmedEn = dto.nameEn.trim();
      const duplicate = await this.prisma.studentRequestCategory.findFirst({
        where: {
          id: { not: categoryId },
          nameEn: { equals: trimmedEn, mode: 'insensitive' },
          archivedAt: null,
        },
        select: { id: true },
      });
      if (duplicate) {
        throw new ConflictException(
          `Request category "${trimmedEn}" already exists.`,
        );
      }
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.studentRequestCategory.update({
        where: { id: categoryId },
        data: {
          ...(dto.nameEn !== undefined ? { nameEn: dto.nameEn.trim() } : {}),
          ...(dto.nameRu !== undefined ? { nameRu: dto.nameRu.trim() } : {}),
          ...(dto.description !== undefined
            ? { description: dto.description.trim() || null }
            : {}),
          ...(dto.descriptionRu !== undefined
            ? { descriptionRu: dto.descriptionRu.trim() || null }
            : {}),
          ...(dto.color !== undefined ? { color: dto.color.trim() } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
          ...(dto.sortOrder !== undefined ? { sortOrder: dto.sortOrder } : {}),
        },
        include: {
          _count: { select: { requests: { where: { archivedAt: null } } } },
        },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          category: 'request',
          actionType: 'REQUEST_CATEGORY_UPDATED',
          actionDescription: `${actor.fullName} updated request category "${updated.nameEn}"`,
          entityType: 'student_request_category',
          entityId: updated.id,
        },
      });

      return updated;
    });
  }

  async deleteCategory(actor: AuthenticatedUser, categoryId: string) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException(
        'Only administrators can delete student request categories.',
      );
    }

    const existing = await this.prisma.studentRequestCategory.findUnique({
      where: { id: categoryId },
      select: { id: true, nameEn: true },
    });
    if (!existing) {
      throw new NotFoundException(
        `Request category "${categoryId}" not found.`,
      );
    }

    const linkedCount = await this.prisma.studentRequest.count({
      where: { categoryId },
    });
    if (linkedCount > 0) {
      throw new ConflictException(
        `Category "${existing.nameEn}" has ${linkedCount} existing request(s) and cannot be deleted. Disable it instead.`,
      );
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.studentRequestCategory.delete({ where: { id: categoryId } });
      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          category: 'request',
          actionType: 'REQUEST_CATEGORY_DELETED',
          actionDescription: `${actor.fullName} deleted unused request category "${existing.nameEn}"`,
          entityType: 'student_request_category',
          entityId: categoryId,
        },
      });
    });

    return { deleted: true, id: categoryId };
  }

  // ===========================================================================
  // STUDENT REQUESTS (LINK-ONLY SUBMISSIONS + CATEGORY & STATUS FILTERS)
  // ===========================================================================

  async findAll(actor: AuthenticatedUser, query: ListStudentRequestsQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const where: Prisma.StudentRequestWhereInput = {
      archivedAt: null,
    };

    if (actor.role === UserRole.STUDENT) {
      if (!actor.studentProfileId) {
        return buildPaginatedResponse([], 0, page, limit);
      }
      where.studentId = actor.studentProfileId;
    } else if (actor.role === UserRole.CURATOR || actor.role === UserRole.MENTOR) {
      if (actor.role === UserRole.CURATOR && !actor.curatorProfileId) {
        return buildPaginatedResponse([], 0, page, limit);
      }
      if (actor.role === UserRole.MENTOR && !actor.mentorProfileId) {
        return buildPaginatedResponse([], 0, page, limit);
      }
      const assignedIds = await this.ownershipService.getAccessibleStudentIds(
        actor,
        false,
      );
      if (assignedIds.length === 0) {
        return buildPaginatedResponse([], 0, page, limit);
      }
      if (query.studentId) {
        if (!assignedIds.includes(query.studentId)) {
          throw new ForbiddenException(
            'You do not have permission to view requests for this student.',
          );
        }
        where.studentId = query.studentId;
      } else {
        where.studentId = { in: assignedIds };
      }
    } else if (query.studentId) {
      where.studentId = query.studentId;
    }

    if (query.status) where.status = query.status;
    if (query.categoryId) where.categoryId = query.categoryId;
    if (query.requestType) where.requestType = query.requestType;

    if (query.dateFrom || query.dateTo) {
      const createdAtFilter: Prisma.DateTimeFilter = {};
      if (query.dateFrom) {
        createdAtFilter.gte = new Date(query.dateFrom);
      }
      if (query.dateTo) {
        const end = new Date(query.dateTo);
        if (/^\d{4}-\d{2}-\d{2}$/.test(query.dateTo.trim())) {
          end.setUTCHours(23, 59, 59, 999);
        }
        createdAtFilter.lte = end;
      }
      where.createdAt = createdAtFilter;
    }

    if (query.search) {
      const term = query.search.trim();
      where.OR = [
        { title: { contains: term, mode: 'insensitive' } },
        { description: { contains: term, mode: 'insensitive' } },
        {
          student: {
            user: { fullName: { contains: term, mode: 'insensitive' } },
          },
        },
        { category: { nameEn: { contains: term, mode: 'insensitive' } } },
        { category: { nameRu: { contains: term, mode: 'insensitive' } } },
      ];
    }

    const [rows, total] = await Promise.all([
      this.prisma.studentRequest.findMany({
        where,
        include: REQUEST_INCLUDE,
        orderBy: [{ createdAt: 'desc' }],
        skip,
        take: limit,
      }),
      this.prisma.studentRequest.count({ where }),
    ]);

    return buildPaginatedResponse(
      rows.map((r) => this.serialize(r)),
      total,
      page,
      limit,
    );
  }

  async create(actor: AuthenticatedUser, dto: CreateStudentRequestDto) {
    // Reject direct file uploads on Student Requests
    if (
      Array.isArray((dto as { documentIds?: string[] }).documentIds) &&
      (dto as { documentIds?: string[] }).documentIds!.length > 0
    ) {
      throw new BadRequestException(
        'Direct file uploads are not supported for student requests. Please share documents using a link.',
      );
    }

    const studentId =
      actor.role === UserRole.STUDENT ? actor.studentProfileId : dto.studentId;

    if (!studentId) {
      throw new BadRequestException('studentId is required.');
    }

    await this.ownershipService.assertCanWriteStudent(actor, studentId, true);

    const category = await this.prisma.studentRequestCategory.findFirst({
      where: { id: dto.categoryId, archivedAt: null, isActive: true },
      select: { id: true, nameEn: true },
    });
    if (!category) {
      throw new BadRequestException(
        'Selected request category does not exist or is disabled.',
      );
    }

    const sanitizedLinks = this.normalizeAndValidateLinks(dto.links);

    const student = await this.prisma.studentProfile.findUnique({
      where: { id: studentId },
      select: {
        id: true,
        userId: true,
        archivedAt: true,
        user: { select: { fullName: true } },
        curatorAssignments: {
          where: { isActive: true, assignmentRole: CuratorAssignmentRole.PRIMARY },
          select: {
            curatorId: true,
            curator: { select: { userId: true } },
          },
          take: 1,
        },
      },
    });

    if (!student || student.archivedAt) {
      throw new NotFoundException(`Active student "${studentId}" not found.`);
    }

    const primaryAssignment = student.curatorAssignments[0] ?? null;
    const deadlineDate = dto.deadlineAt ? new Date(dto.deadlineAt) : null;

    const created = await this.prisma.$transaction(async (tx) => {
      const req = await tx.studentRequest.create({
        data: {
          studentId,
          curatorId: primaryAssignment?.curatorId ?? null,
          categoryId: category.id,
          title: dto.title.trim(),
          requestType: dto.requestType ?? StudentRequestType.GENERAL,
          description: dto.description?.trim() || null,
          links: sanitizedLinks,
          deadlineAt: deadlineDate,
          status: StudentRequestStatus.PENDING_REVIEW,
        },
        include: REQUEST_INCLUDE,
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId,
          curatorId: primaryAssignment?.curatorId ?? null,
          category: 'request',
          actionType: 'STUDENT_REQUEST_CREATED',
          actionDescription: `${actor.fullName} submitted request "${req.title}" (${category.nameEn})`,
          entityType: 'student_request',
          entityId: req.id,
        },
      });

      return req;
    });

    const deadlineText = deadlineDate
      ? ` Deadline: ${deadlineDate.toISOString().slice(0, 10)}.`
      : '';

    if (
      primaryAssignment?.curator.userId &&
      primaryAssignment.curator.userId !== actor.id
    ) {
      await this.notificationsService.dispatch({
        recipientUserId: primaryAssignment.curator.userId,
        senderUserId: actor.id,
        eventType: NotificationEventType.NEW_FEEDBACK,
        title: `New Student Request: ${created.title}`,
        message: `${student.user.fullName} sent a request (${category.nameEn}).${deadlineText}`,
        relatedEntityType: 'StudentRequest',
        relatedEntityId: created.id,
        targetHref: `/curator/students/${studentId}`,
        adminHref: `/admin/students/${studentId}`,
        sendEmail: true,
        dedupeKey: `req-create:${created.id}:${primaryAssignment.curator.userId}`,
      });
    } else if (actor.role === UserRole.STUDENT) {
      const admins = await this.prisma.user.findMany({
        where: { role: UserRole.ADMIN, isActive: true, archivedAt: null },
        select: { id: true },
      });
      await Promise.all(
        admins.map((adm) =>
          this.notificationsService.dispatch({
            recipientUserId: adm.id,
            senderUserId: actor.id,
            eventType: NotificationEventType.NEW_FEEDBACK,
            title: `New Student Request: ${created.title}`,
            message: `${student.user.fullName} sent a request (${category.nameEn}).${deadlineText}`,
            relatedEntityType: 'StudentRequest',
            relatedEntityId: created.id,
            targetHref: `/admin/students/${studentId}`,
            adminHref: `/admin/students/${studentId}`,
            dedupeKey: `req-create:${created.id}:${adm.id}`,
          }),
        ),
      );
    }

    return this.serialize(created);
  }

  async resubmit(
    actor: AuthenticatedUser,
    requestId: string,
    dto: ResubmitStudentRequestDto,
  ) {
    if (
      Array.isArray((dto as { documentIds?: string[] }).documentIds) &&
      (dto as { documentIds?: string[] }).documentIds!.length > 0
    ) {
      throw new BadRequestException(
        'Direct file uploads are not supported for student requests. Please share documents using a link.',
      );
    }

    const existing = await this.prisma.studentRequest.findFirst({
      where: { id: requestId, archivedAt: null },
      include: {
        student: {
          select: {
            id: true,
            userId: true,
            user: { select: { fullName: true } },
            curatorAssignments: {
              where: { isActive: true, assignmentRole: CuratorAssignmentRole.PRIMARY },
              select: { curator: { select: { userId: true } } },
              take: 1,
            },
          },
        },
      },
    });
    if (!existing) {
      throw new NotFoundException(`Request "${requestId}" not found.`);
    }

    await this.ownershipService.assertCanWriteStudent(
      actor,
      existing.studentId,
      true,
    );

    if (existing.status === StudentRequestStatus.APPROVED) {
      throw new ConflictException(
        'Approved requests cannot be modified or resubmitted.',
      );
    }

    if (dto.categoryId !== undefined) {
      const cat = await this.prisma.studentRequestCategory.findFirst({
        where: { id: dto.categoryId, archivedAt: null, isActive: true },
        select: { id: true },
      });
      if (!cat) {
        throw new BadRequestException(
          'Selected request category does not exist or is disabled.',
        );
      }
    }

    const sanitizedLinks =
      dto.links !== undefined
        ? this.normalizeAndValidateLinks(dto.links)
        : undefined;

    const updated = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.studentRequest.updateMany({
        where: {
          id: requestId,
          archivedAt: null,
          status: { not: StudentRequestStatus.APPROVED },
        },
        data: {
          ...(dto.categoryId !== undefined ? { categoryId: dto.categoryId } : {}),
          ...(dto.description !== undefined
            ? { description: dto.description || null }
            : {}),
          ...(sanitizedLinks !== undefined ? { links: sanitizedLinks } : {}),
          ...(dto.deadlineAt !== undefined
            ? { deadlineAt: dto.deadlineAt ? new Date(dto.deadlineAt) : null }
            : {}),
          status: StudentRequestStatus.RESUBMITTED,
          resubmittedAt: new Date(),
        },
      });
      if (claimed.count !== 1) {
        throw new ConflictException(
          'This request has already been approved or is no longer active.',
        );
      }

      return tx.studentRequest.findUniqueOrThrow({
        where: { id: requestId },
        include: REQUEST_INCLUDE,
      });
    });

    const curatorUserId = existing.student.curatorAssignments[0]?.curator.userId;
    if (curatorUserId && curatorUserId !== actor.id) {
      await this.notificationsService.dispatch({
        recipientUserId: curatorUserId,
        senderUserId: actor.id,
        eventType: NotificationEventType.NEW_FEEDBACK,
        title: `Request Resubmitted: ${updated.title}`,
        message: `${existing.student.user.fullName} updated and resubmitted their request.`,
        relatedEntityType: 'StudentRequest',
        relatedEntityId: updated.id,
        targetHref: `/curator/students/${existing.studentId}`,
        adminHref: `/admin/students/${existing.studentId}`,
      });
    }

    return this.serialize(updated);
  }

  async review(
    actor: AuthenticatedUser,
    requestId: string,
    dto: ReviewStudentRequestDto,
  ) {
    const existing = await this.prisma.studentRequest.findFirst({
      where: { id: requestId, archivedAt: null },
      include: {
        student: { select: { id: true, userId: true } },
      },
    });
    if (!existing) {
      throw new NotFoundException(`Request "${requestId}" not found.`);
    }

    await this.ownershipService.assertCanWriteStudent(
      actor,
      existing.studentId,
      false,
    );

    if (existing.status === StudentRequestStatus.APPROVED) {
      throw new ConflictException(
        'This request has already been approved and cannot be reviewed again.',
      );
    }

    const isApproved = dto.decision === StudentRequestReviewDecision.APPROVED;
    const now = new Date();
    const trimmedFeedback = dto.feedback?.trim() || null;

    const updated = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.studentRequest.updateMany({
        where: {
          id: requestId,
          archivedAt: null,
          status: { not: StudentRequestStatus.APPROVED },
        },
        data: {
          status: isApproved
            ? StudentRequestStatus.APPROVED
            : StudentRequestStatus.REVISION_REQUIRED,
          feedback: trimmedFeedback,
          reviewedById: actor.id,
          reviewedAt: now,
          ...(isApproved ? {} : { revisionCount: { increment: 1 } }),
        },
      });
      if (claimed.count !== 1) {
        throw new ConflictException(
          'This request has already been approved or is no longer active.',
        );
      }

      const req = await tx.studentRequest.findUniqueOrThrow({
        where: { id: requestId },
        include: REQUEST_INCLUDE,
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId: existing.studentId,
          curatorId: actor.curatorProfileId,
          category: 'request',
          actionType: isApproved
            ? 'STUDENT_REQUEST_APPROVED'
            : 'STUDENT_REQUEST_REVISION_REQUESTED',
          actionDescription: `${actor.fullName} ${isApproved ? 'approved' : 'requested revision on'} request "${req.title}"`,
          entityType: 'student_request',
          entityId: req.id,
        },
      });

      return req;
    });

    if (existing.student.userId !== actor.id) {
      await this.notificationsService.dispatch({
        recipientUserId: existing.student.userId,
        senderUserId: actor.id,
        eventType: isApproved
          ? NotificationEventType.SUBMISSION_APPROVED
          : NotificationEventType.REVISION_REQUIRED,
        title: isApproved
          ? `Request Approved: ${updated.title}`
          : `Revision Requested: ${updated.title}`,
        message:
          trimmedFeedback ||
          `${actor.fullName} ${isApproved ? 'approved' : 'requested revisions on'} your request "${updated.title}".`,
        relatedEntityType: 'StudentRequest',
        relatedEntityId: updated.id,
        targetHref: '/student/requests',
        adminHref: `/admin/students/${existing.studentId}`,
        sendEmail: true,
      });
    }

    return this.serialize(updated);
  }

  async archive(actor: AuthenticatedUser, requestId: string) {
    const existing = await this.prisma.studentRequest.findFirst({
      where: { id: requestId, archivedAt: null },
    });
    if (!existing) {
      throw new NotFoundException(`Request "${requestId}" not found.`);
    }

    await this.ownershipService.assertCanWriteStudent(
      actor,
      existing.studentId,
      true,
    );

    await this.prisma.studentRequest.update({
      where: { id: requestId },
      data: { archivedAt: new Date() },
    });
    return { archived: true, id: requestId };
  }
}
