import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  AssignmentStatus,
  CuratorAssignmentRole,
  NotificationEventType,
  Prisma,
  UserRole,
} from '@prisma/client';
import { SAFE_USER_SELECT } from '../../common/constants/prisma-selects';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { OwnershipService } from '../../common/services/ownership.service';
import { computeDaysLateUtc } from '../../common/utils/date-time.util';
import { resolveAssignmentOwnerRole } from '../../common/utils/overdue.util';
import {
  assertBufferMatchesMimeType,
  assertFilenameMatchesMimeType,
} from '../../common/utils/file-validation.util';
import { PrismaService } from '../../prisma/prisma.service';
import { StorageService } from '../../storage/storage.service';
import {
  ALLOWED_DOCUMENT_MIME_TYPES,
  MAX_ASSIGNMENT_SUBMISSION_FILE_SIZE_BYTES,
} from '../documents/dto/documents.dto';
import { GoogleCalendarService } from '../google-calendar/google-calendar.service';
import { NotificationsService } from '../notifications/notifications.service';
import { CreateSubmissionDto } from './dto/submissions.dto';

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
    private readonly notificationsService: NotificationsService,
    @Optional() private readonly storageService?: StorageService,
    @Optional() private readonly googleCalendar?: GoogleCalendarService,
  ) {}

  async findByStudent(actor: AuthenticatedUser, studentId: string) {
    await this.ownershipService.assertCanReadStudent(actor, studentId);

    let assignmentWhere: Prisma.StudentAssignmentWhereInput | undefined;
    if (
      (actor.role === UserRole.CURATOR || actor.role === UserRole.MENTOR) &&
      typeof this.ownershipService.getAccessibleStudentAssignmentScope ===
        'function'
    ) {
      const scope =
        await this.ownershipService.getAccessibleStudentAssignmentScope(actor, {
          studentId,
        });
      if (scope.isEmpty || !scope.assignmentWhere) {
        return [];
      }
      assignmentWhere = {
        AND: [scope.assignmentWhere, { archivedAt: null }],
      };
    } else if (actor.role !== UserRole.ADMIN) {
      assignmentWhere = { archivedAt: null };
    }

    return this.prisma.assignmentSubmission.findMany({
      where: {
        studentId,
        ...(assignmentWhere ? { assignment: assignmentWhere } : {}),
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
        assignedBy: { select: { id: true, role: true } },
        responsibleReviewer: { select: { id: true, role: true } },
        mentor: { select: { id: true, userId: true } },
        curator: { select: { id: true, userId: true } },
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

    if (assignment.status === AssignmentStatus.NOT_ACCEPTED) {
      throw new ConflictException(
        'This assignment has been marked Not Accepted by the reviewer and cannot be resubmitted unless reopened.',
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

    const verifiedManualSizes = new Map<number, bigint>();
    for (let i = 0; i < manualAttachments.length; i++) {
      const att = manualAttachments[i];
      const normalizedMime = att.mimeType.trim().toLowerCase();
      if (
        !(ALLOWED_DOCUMENT_MIME_TYPES as readonly string[]).includes(
          normalizedMime,
        )
      ) {
        throw new BadRequestException(
          `Unsupported attachment MIME type "${att.mimeType}".`,
        );
      }
      assertFilenameMatchesMimeType(att.fileName, normalizedMime);

      if (att.fileSizeBytes > MAX_ASSIGNMENT_SUBMISSION_FILE_SIZE_BYTES) {
        throw new BadRequestException(
          `Attachment "${att.fileName}" exceeds the 5 MB maximum size limit for assignment submissions.`,
        );
      }

      const rawKey = att.storageKey?.trim();
      if (rawKey) {
        if (rawKey.includes('..') || rawKey.startsWith('/')) {
          throw new BadRequestException('Invalid attachment storage key.');
        }
        const allowedPrefixes = [
          `private/students/${actor.studentProfileId}/`,
          `students/${actor.studentProfileId}/`,
        ];
        if (!allowedPrefixes.some((p) => rawKey.startsWith(p))) {
          throw new BadRequestException(
            'Attachment storage key must belong to the submitting student.',
          );
        }

        if (this.storageService?.isConfigured()) {
          const head = await this.storageService.headObject(rawKey);
          if (!head.exists) {
            throw new BadRequestException(
              'Uploaded attachment object was not found in private storage for the supplied storageKey.',
            );
          }
          if (
            typeof head.contentLength !== 'number' ||
            head.contentLength <= 0 ||
            head.contentLength > MAX_ASSIGNMENT_SUBMISSION_FILE_SIZE_BYTES
          ) {
            throw new BadRequestException(
              'Uploaded attachment size is invalid or exceeds the 5 MB maximum limit.',
            );
          }
          if (
            (normalizedMime === 'text/plain' || normalizedMime === 'text/csv') &&
            head.contentLength > 1024 * 1024
          ) {
            await this.storageService.deleteObject(rawKey).catch(() => undefined);
            throw new BadRequestException(
              'Text and CSV submission attachments must not exceed 1 MB.',
            );
          }
          const prefixBytes = await this.storageService.getObjectPrefixBytes(
            rawKey,
            normalizedMime === 'text/plain' || normalizedMime === 'text/csv'
              ? Math.min(head.contentLength, 1024 * 1024)
              : Math.min(head.contentLength, 65536),
          );
          if (!prefixBytes || prefixBytes.length === 0) {
            await this.storageService.deleteObject(rawKey).catch(() => undefined);
            throw new BadRequestException(
              'Unable to verify uploaded attachment content signature.',
            );
          }
          try {
            assertBufferMatchesMimeType(prefixBytes, normalizedMime);
          } catch (err) {
            await this.storageService.deleteObject(rawKey).catch(() => undefined);
            throw err;
          }
          verifiedManualSizes.set(i, BigInt(head.contentLength));
        }
      }
    }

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

    for (const doc of linkedDocs) {
      if (doc.sourceType === 'LINK') {
        throw new BadRequestException(
          `Document "${doc.title}" is an external link and cannot be attached as a submission file. Paste the URL in the external link field instead.`,
        );
      }
      if (Number(doc.fileSizeBytes) > MAX_ASSIGNMENT_SUBMISSION_FILE_SIZE_BYTES) {
        throw new BadRequestException(
          `Document "${doc.originalFileName || doc.title}" exceeds the 5 MB maximum size limit for assignment submissions.`,
        );
      }
    }

    const now = new Date();
    const rawDaysLate = computeDaysLateUtc(assignment.currentDeadlineAt, now);

    const txResult = await this.prisma.$transaction(async (tx) => {
      // Lock assignment row to prevent concurrent submission races & allowResubmission bypass
      await tx.$executeRaw`SELECT id FROM student_assignments WHERE id = ${assignment.id}::uuid FOR UPDATE`;

      const freshAssignment = await tx.studentAssignment.findUnique({
        where: { id: assignment.id },
        select: {
          status: true,
          allowResubmission: true,
          missedDeadlineCount: true,
          currentDeadlineAt: true,
          actualSubmittedAt: true,
        },
      });
      if (
        !freshAssignment ||
        freshAssignment.status === AssignmentStatus.APPROVED ||
        freshAssignment.status === AssignmentStatus.NOT_ACCEPTED
      ) {
        throw new ConflictException(
          freshAssignment?.status === AssignmentStatus.NOT_ACCEPTED
            ? 'This assignment has been marked Not Accepted by the reviewer.'
            : 'This assignment has already been approved and cannot be resubmitted.',
        );
      }

      // Re-read attempts inside locked transaction to guarantee monotonic uniqueness
      // and preserve on-time status if the student's first submission was on time.
      const [latest, firstAttempt] = await Promise.all([
        tx.assignmentSubmission.findFirst({
          where: { assignmentId: assignment.id },
          orderBy: { attemptNumber: 'desc' },
          select: { attemptNumber: true },
        }),
        tx.assignmentSubmission.findFirst({
          where: { assignmentId: assignment.id },
          orderBy: { attemptNumber: 'asc' },
          select: { isLate: true, submittedAt: true },
        }),
      ]);
      const latestAttempt = latest?.attemptNumber ?? 0;
      const lockedIsResubmission = latestAttempt > 0;
      if (lockedIsResubmission && !freshAssignment.allowResubmission) {
        throw new ForbiddenException(
          'Resubmission is not permitted for this assignment.',
        );
      }
      const nextAttemptNumber = latestAttempt + 1;
      const isFirstSubmission = !lockedIsResubmission;

      const effectiveDeadline =
        freshAssignment.currentDeadlineAt ?? assignment.currentDeadlineAt;
      const firstWasOnTime =
        lockedIsResubmission &&
        ((firstAttempt && !firstAttempt.isLate) ||
          (Boolean(freshAssignment.actualSubmittedAt) &&
            freshAssignment.actualSubmittedAt!.getTime() <=
              effectiveDeadline.getTime()));
      const daysLate = firstWasOnTime
        ? 0
        : computeDaysLateUtc(effectiveDeadline, now) ?? rawDaysLate;
      const isLate = daysLate > 0;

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
            mimeType: att.mimeType.trim().toLowerCase(),
            fileSizeBytes:
              verifiedManualSizes.get(idx) ?? BigInt(Math.max(0, att.fileSizeBytes)),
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
          isFirstSubmission,
          isLate,
          daysLate,
          ...(attachmentsToCreate.length > 0
            ? { attachments: { create: attachmentsToCreate } }
            : {}),
        },
        include: SUBMISSION_INCLUDE,
      });

      const shouldRecordMissedDeadline =
        isFirstSubmission &&
        isLate &&
        (freshAssignment.missedDeadlineCount ?? 0) === 0;

      const updatedAssignment = await tx.studentAssignment.update({
        where: { id: assignment.id },
        data: {
          status: isFirstSubmission
            ? AssignmentStatus.REQUIRES_CHECK
            : AssignmentStatus.SUBMITTED,
          // Preserve original on-time submission timestamp when resubmitting revisions
          ...(isFirstSubmission || !freshAssignment.actualSubmittedAt
            ? { actualSubmittedAt: now }
            : {}),
          ...(shouldRecordMissedDeadline
            ? {
                missedDeadlineCount: { increment: 1 },
                lastMissedDeadlineAt: effectiveDeadline,
              }
            : {}),
        },
      });

      const primaryCurators = assignment.student.curatorAssignments;

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId: assignment.studentId,
          curatorId: assignment.curatorId ?? null,
          mentorId: assignment.mentorId ?? null,
          category: 'assignment',
          actionType: lockedIsResubmission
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
        primaryCurators,
        lockedIsResubmission,
        nextAttemptNumber,
      };
    });

    const sysSetting = await this.prisma.systemSetting.findUnique({
      where: { id: 'default' },
      select: { notifyOnSubmission: true },
    });
    if (sysSetting?.notifyOnSubmission ?? true) {
      const ownerRole = resolveAssignmentOwnerRole(assignment);
      const reviewerTargets: Array<{ userId: string; href: string }> = [];

      const responsibleUserId =
        assignment.responsibleReviewerId ?? assignment.assignedById ?? null;
      const responsibleRole =
        assignment.responsibleReviewer?.role ??
        assignment.assignedBy?.role ??
        ownerRole;

      if (responsibleUserId) {
        reviewerTargets.push({
          userId: responsibleUserId,
          href:
            responsibleRole === UserRole.MENTOR
              ? '/mentor/assignments'
              : responsibleRole === UserRole.ADMIN
                ? '/admin/assignments'
                : '/curator/assignments',
        });
      } else if (ownerRole === UserRole.MENTOR && assignment.mentor?.userId) {
        reviewerTargets.push({
          userId: assignment.mentor.userId,
          href: '/mentor/assignments',
        });
      } else {
        for (const pc of txResult.primaryCurators) {
          reviewerTargets.push({
            userId: pc.curator.userId,
            href: '/curator/assignments',
          });
        }
      }

      const uniqueTargets = Array.from(
        new Map(reviewerTargets.map((t) => [t.userId, t])).values(),
      );

      await Promise.all(
        uniqueTargets.map((target) =>
          this.notificationsService.dispatch({
            recipientUserId: target.userId,
            senderUserId: actor.id,
            eventType: NotificationEventType.NEW_FEEDBACK,
            title: txResult.lockedIsResubmission
              ? `Resubmission (Attempt #${txResult.nextAttemptNumber}): ${assignment.title}`
              : `Requires Check — First Submission: ${assignment.title}`,
            message: txResult.lockedIsResubmission
              ? `${actor.fullName} resubmitted attempt #${txResult.nextAttemptNumber} for "${assignment.title}".`
              : `${actor.fullName} submitted "${assignment.title}" for the first time. Initial check required.`,
            relatedEntityType: 'student_assignment',
            relatedEntityId: assignment.id,
            targetHref: target.href,
            adminHref: '/admin/assignments',
            dedupeKey: `assignment-submission:${assignment.id}:${txResult.submission.id}:${target.userId}`,
            sendEmail: true,
          }),
        ),
      );
    }

    this.googleCalendar?.triggerNonBlockingSyncForStudent(assignment.studentId);

    return {
      submission: txResult.submission,
      assignmentStatus: txResult.assignmentStatus,
    };
  }
}
