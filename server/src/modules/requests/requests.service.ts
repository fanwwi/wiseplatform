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
  CreateStudentRequestDto,
  ListStudentRequestsQueryDto,
  ResubmitStudentRequestDto,
  ReviewStudentRequestDto,
  StudentRequestReviewDecision,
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

  private normalizeLinks(
    links?: Array<{ title?: string; url: string }>,
  ): Array<{ title: string; url: string }> {
    if (!Array.isArray(links)) return [];
    return links
      .map((item) => {
        const url = String(item?.url || '').trim();
        if (!/^https?:\/\//i.test(url)) return null;
        const title = String(item?.title || '').trim() || url;
        return { title, url };
      })
      .filter((item): item is { title: string; url: string } => Boolean(item));
  }

  private serialize(req: RequestWithRelations) {
    return {
      ...req,
      links: Array.isArray(req.links) ? req.links : [],
      attachments: req.attachments.map((att) => ({
        ...att,
        document: {
          ...att.document,
          fileSizeBytes: Number(att.document.fileSizeBytes),
        },
      })),
    };
  }

  private async validateDocumentsForStudent(
    studentId: string,
    documentIds: string[] = [],
  ) {
    const uniqueIds = Array.from(new Set(documentIds.filter(Boolean)));
    if (uniqueIds.length === 0) return [];
    const docs = await this.prisma.document.findMany({
      where: {
        id: { in: uniqueIds },
        studentId,
        archivedAt: null,
      },
      select: { id: true },
    });
    if (docs.length !== uniqueIds.length) {
      throw new BadRequestException(
        'One or more attached documents do not belong to this student or were archived.',
      );
    }
    return uniqueIds;
  }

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
    } else if (actor.role === UserRole.CURATOR) {
      if (!actor.curatorProfileId) {
        return buildPaginatedResponse([], 0, page, limit);
      }
      const assignedIds = await this.ownershipService.getAssignedStudentIds(
        actor.curatorProfileId,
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
    if (query.requestType) where.requestType = query.requestType;
    if (query.search) {
      where.OR = [
        { title: { contains: query.search, mode: 'insensitive' } },
        { description: { contains: query.search, mode: 'insensitive' } },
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
    const studentId =
      actor.role === UserRole.STUDENT ? actor.studentProfileId : dto.studentId;

    if (!studentId) {
      throw new BadRequestException('studentId is required.');
    }

    await this.ownershipService.assertCanWriteStudent(actor, studentId, true);
    const validDocIds = await this.validateDocumentsForStudent(
      studentId,
      dto.documentIds,
    );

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
    const sanitizedLinks = this.normalizeLinks(dto.links);

    const created = await this.prisma.$transaction(async (tx) => {
      const req = await tx.studentRequest.create({
        data: {
          studentId,
          curatorId: primaryAssignment?.curatorId ?? null,
          title: dto.title.trim(),
          requestType: dto.requestType ?? StudentRequestType.ESSAY_REVIEW,
          description: dto.description?.trim() || null,
          links: sanitizedLinks,
          deadlineAt: deadlineDate,
          status: StudentRequestStatus.PENDING_REVIEW,
          ...(validDocIds.length > 0
            ? {
                attachments: {
                  create: validDocIds.map((documentId) => ({ documentId })),
                },
              }
            : {}),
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
          actionDescription: `${actor.fullName} submitted request "${req.title}"`,
          entityType: 'student_request',
          entityId: req.id,
        },
      });

      return req;
    });

    const deadlineText = deadlineDate
      ? ` Deadline: ${deadlineDate.toISOString().slice(0, 10)}.`
      : '';

    if (primaryAssignment?.curator.userId && primaryAssignment.curator.userId !== actor.id) {
      await this.notificationsService.dispatch({
        recipientUserId: primaryAssignment.curator.userId,
        senderUserId: actor.id,
        eventType: NotificationEventType.NEW_FEEDBACK,
        title: `New Student Request: ${created.title}`,
        message: `${student.user.fullName} sent a request (${created.requestType}).${deadlineText}`,
        relatedEntityType: 'StudentRequest',
        relatedEntityId: created.id,
        targetHref: `/curator/students/${studentId}`,
        adminHref: `/admin/students/${studentId}`,
        sendEmail: true,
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
            message: `${student.user.fullName} sent a request (${created.requestType}).${deadlineText}`,
            relatedEntityType: 'StudentRequest',
            relatedEntityId: created.id,
            targetHref: `/admin/students/${studentId}`,
            adminHref: `/admin/students/${studentId}`,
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

    const validDocIds =
      dto.documentIds !== undefined
        ? await this.validateDocumentsForStudent(
            existing.studentId,
            dto.documentIds,
          )
        : null;

    const updated = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.studentRequest.updateMany({
        where: {
          id: requestId,
          archivedAt: null,
          status: { not: StudentRequestStatus.APPROVED },
        },
        data: {
          ...(dto.description !== undefined
            ? { description: dto.description || null }
            : {}),
          ...(dto.links !== undefined
            ? { links: this.normalizeLinks(dto.links) }
            : {}),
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

      if (validDocIds !== null) {
        await tx.studentRequestAttachment.deleteMany({ where: { requestId } });
        if (validDocIds.length > 0) {
          await tx.studentRequestAttachment.createMany({
            data: validDocIds.map((documentId) => ({ requestId, documentId })),
          });
        }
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
