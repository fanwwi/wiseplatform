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
import { GoogleCalendarService } from '../google-calendar/google-calendar.service';
import { NotificationsService } from '../notifications/notifications.service';
import {
  CreateStudentRequestCategoryDto,
  CreateStudentRequestDto,
  ListStudentRequestCategoriesQueryDto,
  ListStudentRequestsQueryDto,
  ReassignStudentRequestDto,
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
  mentor: {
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
    @Optional() private readonly googleCalendar?: GoogleCalendarService,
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

  private canActorReviewRequest(
    actor: AuthenticatedUser,
    req: {
      targetRole?: UserRole | null;
      curatorId?: string | null;
      mentorId?: string | null;
    },
  ): { allowed: boolean; isAdminOverride: boolean; reason?: string } {
    if (actor.role === UserRole.ADMIN) {
      const isOverride =
        req.targetRole === UserRole.CURATOR || req.targetRole === UserRole.MENTOR;
      return { allowed: true, isAdminOverride: isOverride };
    }
    if (actor.role === UserRole.CURATOR) {
      if (req.targetRole === UserRole.MENTOR || (req.mentorId && !req.curatorId)) {
        return {
          allowed: false,
          isAdminOverride: false,
          reason:
            'This request is addressed to the student’s Mentor. Curators cannot approve or reject Mentor-targeted requests.',
        };
      }
      if (
        req.curatorId &&
        actor.curatorProfileId &&
        req.curatorId !== actor.curatorProfileId
      ) {
        return {
          allowed: false,
          isAdminOverride: false,
          reason:
            'This request is assigned to another curator.',
        };
      }
      return { allowed: true, isAdminOverride: false };
    }
    if (actor.role === UserRole.MENTOR) {
      if (req.targetRole === UserRole.CURATOR || (req.curatorId && !req.mentorId)) {
        return {
          allowed: false,
          isAdminOverride: false,
          reason:
            'This request is addressed to the student’s Curator. Mentors cannot approve or reject Curator-targeted requests.',
        };
      }
      if (
        req.mentorId &&
        actor.mentorProfileId &&
        req.mentorId !== actor.mentorProfileId
      ) {
        return {
          allowed: false,
          isAdminOverride: false,
          reason:
            'This request is assigned to another mentor.',
        };
      }
      return { allowed: true, isAdminOverride: false };
    }
    return {
      allowed: false,
      isAdminOverride: false,
      reason: 'Only Admin, assigned Curator, or assigned Mentor can review requests.',
    };
  }

  private serialize(req: RequestWithRelations, actor?: AuthenticatedUser) {
    const access = actor ? this.canActorReviewRequest(actor, req) : null;
    return {
      ...req,
      canReview: access ? access.allowed : undefined,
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

    const andClauses: Prisma.StudentRequestWhereInput[] = [];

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

      // Strict staff-specific request ownership isolation: never expose another curator's or mentor's requests
      if (actor.role === UserRole.CURATOR) {
        andClauses.push({
          curatorId: actor.curatorProfileId!,
          OR: [{ targetRole: UserRole.CURATOR }, { targetRole: null }],
        });
      } else if (actor.role === UserRole.MENTOR) {
        andClauses.push({
          mentorId: actor.mentorProfileId!,
          OR: [{ targetRole: UserRole.MENTOR }, { targetRole: null }],
        });
      }
    } else if (query.studentId) {
      where.studentId = query.studentId;
    }

    if (query.status) where.status = query.status;
    if (query.categoryId) where.categoryId = query.categoryId;
    if (query.requestType) where.requestType = query.requestType;
    if (query.targetRole === UserRole.CURATOR) {
      andClauses.push({
        OR: [
          { targetRole: UserRole.CURATOR },
          { targetRole: null, curatorId: { not: null } },
        ],
      });
    } else if (query.targetRole === UserRole.MENTOR) {
      andClauses.push({
        OR: [
          { targetRole: UserRole.MENTOR },
          { targetRole: null, mentorId: { not: null } },
        ],
      });
    }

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
      andClauses.push({
        OR: [
          { title: { contains: term, mode: 'insensitive' } },
          { description: { contains: term, mode: 'insensitive' } },
          {
            student: {
              user: { fullName: { contains: term, mode: 'insensitive' } },
            },
          },
          { category: { nameEn: { contains: term, mode: 'insensitive' } } },
          { category: { nameRu: { contains: term, mode: 'insensitive' } } },
        ],
      });
    }

    if (andClauses.length > 0) {
      where.AND = andClauses;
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
      rows.map((r) => this.serialize(r, actor)),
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
        mentorAssignments: {
          where: { isActive: true },
          select: {
            mentorId: true,
            mentor: { select: { userId: true } },
          },
          take: 1,
        },
      },
    });

    if (!student || student.archivedAt) {
      throw new NotFoundException(`Active student "${studentId}" not found.`);
    }

    const primaryAssignment = student.curatorAssignments[0] ?? null;
    const mentorAssignment = student.mentorAssignments[0] ?? null;
    const requestedTargetRole =
      dto.targetRole === UserRole.CURATOR || dto.targetRole === UserRole.MENTOR
        ? dto.targetRole
        : actor.role === UserRole.CURATOR
          ? UserRole.CURATOR
          : actor.role === UserRole.MENTOR
            ? UserRole.MENTOR
            : null;

    const resolvedCuratorId =
      requestedTargetRole === UserRole.MENTOR
        ? null
        : (primaryAssignment?.curatorId ??
          (actor.role === UserRole.CURATOR ? actor.curatorProfileId : null));
    const resolvedMentorId =
      requestedTargetRole === UserRole.CURATOR
        ? null
        : (mentorAssignment?.mentorId ??
          (actor.role === UserRole.MENTOR ? actor.mentorProfileId : null));

    const deadlineDate = dto.deadlineAt ? new Date(dto.deadlineAt) : null;

    const created = await this.prisma.$transaction(async (tx) => {
      const req = await tx.studentRequest.create({
        data: {
          studentId,
          curatorId: resolvedCuratorId,
          mentorId: resolvedMentorId,
          targetRole: requestedTargetRole,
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
          curatorId: resolvedCuratorId,
          mentorId: resolvedMentorId,
          category: 'request',
          actionType: 'STUDENT_REQUEST_CREATED',
          actionDescription: `${actor.fullName} submitted request "${req.title}" (${category.nameEn})${requestedTargetRole ? ` to ${requestedTargetRole}` : ''}`,
          entityType: 'student_request',
          entityId: req.id,
        },
      });

      return req;
    });

    const deadlineText = deadlineDate
      ? ` Deadline: ${deadlineDate.toISOString().slice(0, 10)}.`
      : '';

    const staffRecipients: Array<{ userId: string; targetHref: string }> = [];
    if (
      requestedTargetRole !== UserRole.MENTOR &&
      primaryAssignment?.curator.userId &&
      primaryAssignment.curator.userId !== actor.id
    ) {
      staffRecipients.push({
        userId: primaryAssignment.curator.userId,
        targetHref: `/curator/students/${studentId}?tab=requests`,
      });
    }
    if (
      requestedTargetRole !== UserRole.CURATOR &&
      mentorAssignment?.mentor.userId &&
      mentorAssignment.mentor.userId !== actor.id
    ) {
      staffRecipients.push({
        userId: mentorAssignment.mentor.userId,
        targetHref: `/mentor/students/${studentId}?tab=requests`,
      });
    }

    if (staffRecipients.length > 0) {
      await Promise.all(
        staffRecipients.map((r) =>
          this.notificationsService.dispatch({
            recipientUserId: r.userId,
            senderUserId: actor.id,
            eventType: NotificationEventType.NEW_FEEDBACK,
            title: `New Student Request: ${created.title}`,
            message: `${student.user.fullName} sent a request (${category.nameEn}).${deadlineText}`,
            relatedEntityType: 'StudentRequest',
            relatedEntityId: created.id,
            targetHref: r.targetHref,
            adminHref: `/admin/students/${studentId}?tab=requests`,
            sendEmail: true,
            dedupeKey: `req-create:${created.id}:${r.userId}`,
          }),
        ),
      );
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
            targetHref: `/admin/students/${studentId}?tab=requests`,
            adminHref: `/admin/students/${studentId}?tab=requests`,
            dedupeKey: `req-create:${created.id}:${adm.id}`,
          }),
        ),
      );
    }

    this.googleCalendar?.triggerNonBlockingSyncForStaffProfiles({
      curatorIds: [created.curatorId],
      mentorIds: [created.mentorId],
    });

    return this.serialize(created, actor);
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
            mentorAssignments: {
              where: { isActive: true },
              select: { mentor: { select: { userId: true } } },
              take: 1,
            },
          },
        },
        curator: { select: { userId: true } },
        mentor: { select: { userId: true } },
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

    const resubmitRecipients: Array<{ userId: string; targetHref: string }> = [];
    const curatorUserId =
      existing.curator?.userId ??
      existing.student.curatorAssignments[0]?.curator.userId;
    const mentorUserId =
      existing.mentor?.userId ??
      existing.student.mentorAssignments[0]?.mentor.userId;

    if (
      existing.targetRole !== UserRole.MENTOR &&
      curatorUserId &&
      curatorUserId !== actor.id
    ) {
      resubmitRecipients.push({
        userId: curatorUserId,
        targetHref: `/curator/students/${existing.studentId}?tab=requests`,
      });
    }
    if (
      existing.targetRole !== UserRole.CURATOR &&
      mentorUserId &&
      mentorUserId !== actor.id
    ) {
      resubmitRecipients.push({
        userId: mentorUserId,
        targetHref: `/mentor/students/${existing.studentId}?tab=requests`,
      });
    }

    if (resubmitRecipients.length > 0) {
      await Promise.all(
        resubmitRecipients.map((r) =>
          this.notificationsService.dispatch({
            recipientUserId: r.userId,
            senderUserId: actor.id,
            eventType: NotificationEventType.NEW_FEEDBACK,
            title: `Request Resubmitted: ${updated.title}`,
            message: `${existing.student.user.fullName} updated and resubmitted their request.`,
            relatedEntityType: 'StudentRequest',
            relatedEntityId: updated.id,
            targetHref: r.targetHref,
            adminHref: `/admin/students/${existing.studentId}?tab=requests`,
          }),
        ),
      );
    }

    this.googleCalendar?.triggerNonBlockingSyncForStaffProfiles({
      curatorIds: [updated.curatorId],
      mentorIds: [updated.mentorId],
    });

    return this.serialize(updated, actor);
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

    const reviewAccess = this.canActorReviewRequest(actor, existing);
    if (!reviewAccess.allowed) {
      throw new ForbiddenException(
        reviewAccess.reason || 'You do not have permission to review this request.',
      );
    }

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
          ...(actor.role === UserRole.MENTOR && actor.mentorProfileId && !existing.mentorId
            ? { mentorId: actor.mentorProfileId }
            : {}),
          ...(actor.role === UserRole.CURATOR && actor.curatorProfileId && !existing.curatorId
            ? { curatorId: actor.curatorProfileId }
            : {}),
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

      const baseAction = isApproved
        ? 'STUDENT_REQUEST_APPROVED'
        : 'STUDENT_REQUEST_REVISION_REQUESTED';

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId: existing.studentId,
          curatorId: actor.curatorProfileId ?? (actor.role === UserRole.ADMIN ? existing.curatorId : null),
          mentorId: actor.mentorProfileId ?? (actor.role === UserRole.ADMIN ? existing.mentorId : null),
          category: 'request',
          actionType: reviewAccess.isAdminOverride
            ? `ADMIN_OVERRIDE_${baseAction}`
            : baseAction,
          actionDescription: `${actor.fullName} (${actor.role}) ${isApproved ? 'approved' : 'requested revision on'} request "${req.title}"`,
          entityType: 'student_request',
          entityId: req.id,
          metadata: reviewAccess.isAdminOverride
            ? { isAdminOverride: true, targetRole: existing.targetRole }
            : undefined,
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
        adminHref: `/admin/students/${existing.studentId}?tab=requests`,
        sendEmail: true,
      });
    }

    this.googleCalendar?.triggerNonBlockingSyncForStaffProfiles({
      curatorIds: [updated.curatorId],
      mentorIds: [updated.mentorId],
    });

    return this.serialize(updated, actor);
  }

  async reassign(
    actor: AuthenticatedUser,
    requestId: string,
    dto: ReassignStudentRequestDto,
  ) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException(
        'Only administrators can reassign student requests.',
      );
    }

    if (
      dto.targetRole !== UserRole.CURATOR &&
      dto.targetRole !== UserRole.MENTOR
    ) {
      throw new BadRequestException(
        'targetRole must be either CURATOR or MENTOR.',
      );
    }

    const existing = await this.prisma.studentRequest.findFirst({
      where: { id: requestId, archivedAt: null },
      select: {
        id: true,
        studentId: true,
        curatorId: true,
        mentorId: true,
        targetRole: true,
        title: true,
      },
    });
    if (!existing) {
      throw new NotFoundException(`Request "${requestId}" not found.`);
    }

    let nextCuratorId: string | null = null;
    let nextMentorId: string | null = null;
    let assigneeName = '';

    if (dto.targetRole === UserRole.CURATOR) {
      if (!dto.curatorId) {
        throw new BadRequestException(
          'curatorId is required when reassigning a request to CURATOR.',
        );
      }
      const curator = await this.prisma.curatorProfile.findFirst({
        where: { id: dto.curatorId, archivedAt: null },
        select: { id: true, user: { select: { fullName: true } } },
      });
      if (!curator) {
        throw new NotFoundException('Target curator profile not found.');
      }
      nextCuratorId = curator.id;
      assigneeName = curator.user?.fullName ?? curator.id;
    } else {
      if (!dto.mentorId) {
        throw new BadRequestException(
          'mentorId is required when reassigning a request to MENTOR.',
        );
      }
      const mentor = await this.prisma.mentorProfile.findFirst({
        where: { id: dto.mentorId, archivedAt: null },
        select: { id: true, user: { select: { fullName: true } } },
      });
      if (!mentor) {
        throw new NotFoundException('Target mentor profile not found.');
      }
      nextMentorId = mentor.id;
      assigneeName = mentor.user?.fullName ?? mentor.id;
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const req = await tx.studentRequest.update({
        where: { id: requestId },
        data: {
          targetRole: dto.targetRole,
          curatorId: nextCuratorId,
          mentorId: nextMentorId,
        },
        include: REQUEST_INCLUDE,
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId: existing.studentId,
          curatorId: nextCuratorId,
          mentorId: nextMentorId,
          category: 'request',
          actionType: 'STUDENT_REQUEST_REASSIGNED',
          actionDescription: `${actor.fullName} reassigned request "${existing.title}" to ${dto.targetRole} (${assigneeName})${dto.reason ? `: ${dto.reason}` : ''}`,
          entityType: 'student_request',
          entityId: req.id,
          metadata: {
            previousTargetRole: existing.targetRole,
            previousCuratorId: existing.curatorId,
            previousMentorId: existing.mentorId,
            targetRole: dto.targetRole,
            curatorId: nextCuratorId,
            mentorId: nextMentorId,
            reason: dto.reason ?? null,
          },
        },
      });

      return req;
    });

    // Reassignment immediately removes event from previous owner's calendar and creates it in new owner's calendar
    this.googleCalendar?.triggerNonBlockingSyncForStaffProfiles({
      curatorIds: [existing.curatorId, nextCuratorId],
      mentorIds: [existing.mentorId, nextMentorId],
    });

    return this.serialize(updated, actor);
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

    if (
      actor.role === UserRole.STUDENT &&
      existing.status === StudentRequestStatus.APPROVED
    ) {
      throw new ConflictException(
        'Approved requests cannot be archived by students.',
      );
    }

    if (actor.role === UserRole.CURATOR || actor.role === UserRole.MENTOR) {
      const access = this.canActorReviewRequest(actor, existing);
      if (!access.allowed) {
        throw new ForbiddenException(
          access.reason || 'You do not have permission to archive this request.',
        );
      }
    }

    await this.prisma.studentRequest.update({
      where: { id: requestId },
      data: { archivedAt: new Date() },
    });
    this.googleCalendar?.triggerNonBlockingSyncForStaffProfiles({
      curatorIds: [existing.curatorId],
      mentorIds: [existing.mentorId],
    });
    return { archived: true, id: requestId };
  }
}
