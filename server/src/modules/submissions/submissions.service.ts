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
  UserRole,
} from '@prisma/client';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { OwnershipService } from '../../common/services/ownership.service';
import { computeDaysLateUtc } from '../../common/utils/date-time.util';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateSubmissionDto } from './dto/submissions.dto';

const SAFE_USER_SELECT = {
  id: true,
  fullName: true,
  initials: true,
  email: true,
  role: true,
} as const;

const SUBMISSION_INCLUDE = {
  assignment: {
    select: {
      id: true,
      title: true,
      status: true,
      currentDeadlineAt: true,
      archivedAt: true,
    },
  },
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
  reviews: {
    include: {
      reviewer: { select: SAFE_USER_SELECT },
    },
    orderBy: { reviewedAt: 'desc' as const },
  },
} satisfies Prisma.AssignmentSubmissionInclude;

@Injectable()
export class SubmissionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ownershipService: OwnershipService,
  ) {}

  async findByStudent(actor: AuthenticatedUser, studentId: string) {
    await this.ownershipService.assertCanReadStudent(actor, studentId);
    return this.prisma.assignmentSubmission.findMany({
      where: {
        studentId,
        ...(actor.role === UserRole.ADMIN
          ? {}
          : { assignment: { archivedAt: null } }),
      },
      include: SUBMISSION_INCLUDE,
      orderBy: [{ submittedAt: 'desc' }],
    });
  }

  async findByAssignment(actor: AuthenticatedUser, assignmentId: string) {
    await this.ownershipService.assertCanAccessAssignment(
      actor,
      assignmentId,
      false,
      { allowArchived: actor.role === UserRole.ADMIN },
    );

    return this.prisma.assignmentSubmission.findMany({
      where: { assignmentId },
      include: SUBMISSION_INCLUDE,
      orderBy: [{ attemptNumber: 'desc' }],
    });
  }

  async findById(actor: AuthenticatedUser, submissionId: string) {
    await this.ownershipService.assertCanAccessSubmission(actor, submissionId);
    return this.prisma.assignmentSubmission.findUniqueOrThrow({
      where: { id: submissionId },
      include: SUBMISSION_INCLUDE,
    });
  }

  async createForAssignment(
    actor: AuthenticatedUser,
    assignmentId: string,
    dto: CreateSubmissionDto,
  ) {
    if (actor.role !== UserRole.STUDENT || !actor.studentProfileId) {
      throw new ForbiddenException(
        'Only the assigned student can submit work for an assignment.',
      );
    }

    const assignment = await this.prisma.studentAssignment.findUnique({
      where: { id: assignmentId },
      include: {
        student: {
          select: {
            id: true,
            curatorAssignments: {
              where: {
                isActive: true,
                assignmentRole: CuratorAssignmentRole.PRIMARY,
              },
              select: {
                curatorId: true,
                curator: { select: { userId: true } },
              },
            },
          },
        },
        submissions: {
          select: { attemptNumber: true },
          orderBy: { attemptNumber: 'desc' },
          take: 1,
        },
      },
    });

    if (!assignment) {
      throw new NotFoundException(`Assignment "${assignmentId}" not found.`);
    }

    if (assignment.studentId !== actor.studentProfileId) {
      throw new ForbiddenException(
        'You do not have permission to submit work for another student.',
      );
    }

    if (assignment.archivedAt) {
      throw new NotFoundException(`Assignment "${assignmentId}" not found.`);
    }

    if (assignment.status === AssignmentStatus.APPROVED) {
      throw new ConflictException(
        'This assignment has already been approved and cannot be resubmitted.',
      );
    }

    const previousAttemptNumber = assignment.submissions[0]?.attemptNumber ?? 0;
    const isResubmission = previousAttemptNumber > 0;

    if (isResubmission && !assignment.allowResubmission) {
      throw new ForbiddenException(
        'Resubmission is not permitted for this assignment.',
      );
    }

    if (
      assignment.status === AssignmentStatus.UNDER_REVIEW &&
      !assignment.allowResubmission
    ) {
      throw new ConflictException(
        'This assignment is currently under review and cannot be resubmitted.',
      );
    }

    const trimmedText = dto.textContent?.trim() || null;
    const trimmedLink = dto.externalLink?.trim() || null;
    const hasStructured =
      dto.structuredResponse !== undefined &&
      Object.keys(dto.structuredResponse).length > 0;
    const uniqueDocIds = Array.from(new Set(dto.documentIds ?? []));
    const manualAttachments = dto.attachments ?? [];

    if (
      !trimmedText &&
      !trimmedLink &&
      !hasStructured &&
      uniqueDocIds.length === 0 &&
      manualAttachments.length === 0
    ) {
      throw new BadRequestException(
        'Submission must include text content, an external link, a structured response, or at least one attachment.',
      );
    }

    // Validate all linked Document IDs strictly belong to this student & are not archived
    const linkedDocs =
      uniqueDocIds.length > 0
        ? await this.prisma.document.findMany({
            where: {
              id: { in: uniqueDocIds },
              studentId: actor.studentProfileId,
              archivedAt: null,
            },
          })
        : [];

    if (linkedDocs.length !== uniqueDocIds.length) {
      throw new BadRequestException(
        'One or more referenced documents do not exist or do not belong to your account.',
      );
    }

    const now = new Date();
    const daysLate = computeDaysLateUtc(assignment.currentDeadlineAt, now);
    const isLate = daysLate > 0;

    return this.prisma.$transaction(async (tx) => {
      // Re-read max attemptNumber inside transaction to guarantee monotonic uniqueness
      const latest = await tx.assignmentSubmission.findFirst({
        where: { assignmentId: assignment.id },
        orderBy: { attemptNumber: 'desc' },
        select: { attemptNumber: true },
      });
      const nextAttemptNumber = (latest?.attemptNumber ?? 0) + 1;

      const attachmentsToCreate: Prisma.SubmissionAttachmentCreateWithoutSubmissionInput[] =
        [
          ...linkedDocs.map((doc) => ({
            document: { connect: { id: doc.id } },
            fileName: doc.originalFileName || doc.title,
            mimeType: doc.mimeType,
            fileSizeBytes: doc.fileSizeBytes,
            storageKey: doc.storageKey,
          })),
          ...manualAttachments.map((att, idx) => ({
            fileName: att.fileName.trim(),
            mimeType: att.mimeType.trim(),
            fileSizeBytes: BigInt(Math.max(0, att.fileSizeBytes)),
            storageKey:
              att.storageKey?.trim() ||
              `students/${actor.studentProfileId}/submissions/${assignment.id}/attempt-${nextAttemptNumber}-${idx}-${att.fileName.trim().replace(/[^a-zA-Z0-9._-]/g, '_')}`,
          })),
        ];

      const submission = await tx.assignmentSubmission.create({
        data: {
          assignmentId: assignment.id,
          studentId: actor.studentProfileId!,
          attemptNumber: nextAttemptNumber,
          textContent: trimmedText,
          externalLink: trimmedLink,
          structuredResponse: hasStructured
            ? (dto.structuredResponse as Prisma.InputJsonValue)
            : undefined,
          submittedAt: now,
          isLate,
          daysLate,
          ...(attachmentsToCreate.length > 0
            ? { attachments: { create: attachmentsToCreate } }
            : {}),
        },
        include: SUBMISSION_INCLUDE,
      });

      const updatedAssignment = await tx.studentAssignment.update({
        where: { id: assignment.id },
        data: {
          status: AssignmentStatus.SUBMITTED,
          actualSubmittedAt: now,
        },
      });

      // Notify assigned active primary curator(s)
      const primaryCurators = assignment.student.curatorAssignments;
      if (primaryCurators.length > 0) {
        await tx.notification.createMany({
          data: primaryCurators.map((pc) => ({
            recipientUserId: pc.curator.userId,
            senderUserId: actor.id,
            eventType: NotificationEventType.NEW_FEEDBACK,
            title: isResubmission
              ? `Resubmission (Attempt #${nextAttemptNumber}): ${assignment.title}`
              : `New Submission: ${assignment.title}`,
            message: `${actor.fullName} submitted attempt #${nextAttemptNumber} for "${assignment.title}".`,
            relatedEntityType: 'student_assignment',
            relatedEntityId: assignment.id,
            targetHref: '/curator/assignments',
            adminHref: '/admin/assignments',
          })),
        });
      }

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId: assignment.studentId,
          curatorId:
            assignment.curatorId ?? primaryCurators[0]?.curatorId ?? null,
          category: 'assignment',
          actionType: isResubmission
            ? 'ASSIGNMENT_RESUBMITTED'
            : 'ASSIGNMENT_SUBMITTED',
          actionDescription: `${actor.fullName} submitted attempt #${nextAttemptNumber} for "${assignment.title}"`,
          entityType: 'student_assignment',
          entityId: assignment.id,
          metadata: {
            submissionId: submission.id,
            attemptNumber: nextAttemptNumber,
            isLate,
            daysLate,
          },
        },
      });

      return {
        submission,
        assignmentStatus: updatedAssignment.status,
      };
    });
  }
}
