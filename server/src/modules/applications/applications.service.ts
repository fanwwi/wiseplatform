import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  ApplicationStatus,
  ApplicationType,
  CollegeListStatus,
  CuratorAssignmentRole,
  NotificationEventType,
  RequirementReviewStatus,
  RequirementStatus,
  UserRole,
} from '@prisma/client';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { OwnershipService } from '../../common/services/ownership.service';
import { PrismaService } from '../../prisma/prisma.service';
import { GoogleCalendarService } from '../google-calendar/google-calendar.service';
import { NotificationsService } from '../notifications/notifications.service';
import {
  ApplicationReadinessStatus,
  CreateApplicationRequirementDto,
  CreateUniversityApplicationDto,
  RequirementReviewDecision,
  ReviewApplicationReadinessDto,
  ReviewCollegeListDto,
  ReviewRequirementDto,
  SubmitCollegeListDto,
  SubmitRequirementDto,
  UpdateApplicationRequirementDto,
  UpdateUniversityApplicationDto,
} from './dto/applications.dto';

const STUDENT_EDITABLE_STATUSES: ApplicationStatus[] = [
  ApplicationStatus.RESEARCHING,
  ApplicationStatus.SHORTLISTED,
  ApplicationStatus.APPLYING,
  ApplicationStatus.SUBMITTED,
];

@Injectable()
export class ApplicationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ownershipService: OwnershipService,
    @Optional() private readonly notificationsService?: NotificationsService,
    @Optional() private readonly googleCalendar?: GoogleCalendarService,
  ) {}

  private computeRequirementProgress(
    requirements: Array<{ status: RequirementStatus; archivedAt?: Date | null }>,
  ) {
    const active = requirements.filter((r) => !r.archivedAt);
    const total = active.length;
    const completed = active.filter(
      (r) =>
        r.status === RequirementStatus.COMPLETED ||
        r.status === RequirementStatus.WAIVED,
    ).length;
    const pendingReview = active.filter(
      (r) => r.status === RequirementStatus.SUBMITTED,
    ).length;

    return {
      total,
      completed,
      pendingReview,
      completionPercent: total > 0 ? Math.round((completed / total) * 100) : 0,
    };
  }

  private sanitizeApplicationForRole<
    T extends { internalNotes?: string | null; requirements?: Array<{ status: RequirementStatus; archivedAt?: Date | null }> },
  >(actor: AuthenticatedUser, app: T) {
    const progress = this.computeRequirementProgress(app.requirements ?? []);
    if (actor.role === UserRole.STUDENT) {
      const { internalNotes: _hidden, ...studentSafe } = app;
      return { ...studentSafe, requirementProgress: progress };
    }
    return { ...app, requirementProgress: progress };
  }

  private async findApplicationOrThrow(applicationId: string) {
    const app = await this.prisma.universityApplication.findUnique({
      where: { id: applicationId },
      include: {
        university: true,
        program: true,
        admissionCycle: true,
        readinessReviewedBy: { select: { id: true, fullName: true, role: true } },
        requirements: {
          where: { archivedAt: null },
          include: {
            document: {
              select: {
                id: true,
                title: true,
                originalFileName: true,
                verificationStatus: true,
              },
            },
            responsibleUser: { select: { id: true, fullName: true, role: true } },
            reviewer: { select: { id: true, fullName: true, role: true } },
          },
          orderBy: [{ dueAt: 'asc' }, { createdAt: 'asc' }],
        },
      },
    });
    if (!app) {
      throw new NotFoundException(`Application "${applicationId}" not found.`);
    }
    return app;
  }

  async findByStudent(actor: AuthenticatedUser, studentId: string) {
    await this.ownershipService.assertCanReadStudent(actor, studentId);

    const applications = await this.prisma.universityApplication.findMany({
      where: { studentId, archivedAt: null },
      include: {
        university: true,
        program: true,
        admissionCycle: true,
        readinessReviewedBy: { select: { id: true, fullName: true, role: true } },
        requirements: {
          where: { archivedAt: null },
          include: {
            document: {
              select: {
                id: true,
                title: true,
                originalFileName: true,
                verificationStatus: true,
              },
            },
            reviewer: { select: { id: true, fullName: true, role: true } },
          },
          orderBy: [{ dueAt: 'asc' }, { createdAt: 'asc' }],
        },
      },
      orderBy: [{ deadlineAt: 'asc' }, { createdAt: 'desc' }],
    });

    return applications.map((app) => this.sanitizeApplicationForRole(actor, app));
  }

  async findOne(actor: AuthenticatedUser, applicationId: string) {
    const app = await this.findApplicationOrThrow(applicationId);
    await this.ownershipService.assertCanReadStudent(actor, app.studentId);
    return this.sanitizeApplicationForRole(actor, app);
  }

  async createApplication(
    actor: AuthenticatedUser,
    studentId: string,
    dto: CreateUniversityApplicationDto,
  ) {
    await this.ownershipService.assertCanWriteStudent(actor, studentId, true);

    const isStudent = actor.role === UserRole.STUDENT;
    const requestedStatus = dto.status ?? ApplicationStatus.RESEARCHING;
    if (isStudent && !STUDENT_EDITABLE_STATUSES.includes(requestedStatus)) {
      throw new ForbiddenException(
        'Students can only set Researching, Shortlisted, Applying, or Submitted application statuses.',
      );
    }

    const createdApplication = await this.prisma.$transaction(async (tx) => {
      const student = await tx.studentProfile.findFirst({
        where: { id: studentId, archivedAt: null },
        select: { id: true, admissionCycleId: true },
      });
      if (!student) {
        throw new NotFoundException(`Active student "${studentId}" not found.`);
      }

      const university = await tx.university.findFirst({
        where: { id: dto.universityId, archivedAt: null },
        select: { id: true, name: true },
      });
      if (!university) {
        throw new NotFoundException(
          `Active university "${dto.universityId}" not found.`,
        );
      }

      if (dto.programId) {
        const program = await tx.universityProgram.findFirst({
          where: {
            id: dto.programId,
            universityId: dto.universityId,
            archivedAt: null,
          },
          select: { id: true },
        });
        if (!program) {
          throw new NotFoundException(
            `Active program "${dto.programId}" not found for this university.`,
          );
        }
      }

      const cycleId = dto.admissionCycleId ?? student.admissionCycleId ?? null;
      if (cycleId) {
        const cycle = await tx.admissionCycle.findFirst({
          where: { id: cycleId, archivedAt: null },
          select: { id: true },
        });
        if (!cycle) {
          throw new NotFoundException(`Admission cycle "${cycleId}" not found.`);
        }
      }

      const created = await tx.universityApplication.create({
        data: {
          studentId,
          universityId: dto.universityId,
          programId: dto.programId ?? null,
          admissionCycleId: cycleId,
          intendedProgramName: dto.intendedProgramName ?? null,
          major: dto.major ?? null,
          applicationType:
            dto.applicationType ?? ApplicationType.REGULAR_DECISION,
          deadlineAt: dto.deadlineAt ? new Date(dto.deadlineAt) : null,
          status: requestedStatus,
          notes: dto.notes ?? null,
          internalNotes: isStudent ? null : dto.internalNotes ?? null,
        },
        include: {
          university: true,
          program: true,
          admissionCycle: true,
          requirements: { where: { archivedAt: null } },
        },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId,
          curatorId: actor.curatorProfileId,
          category: 'application',
          actionType: 'APPLICATION_CREATED',
          actionDescription: `${actor.fullName} added ${university.name} to student application list`,
          entityType: 'university_application',
          entityId: created.id,
        },
      });

      return this.sanitizeApplicationForRole(actor, created);
    });
    this.googleCalendar?.triggerNonBlockingSyncForStudent(studentId);
    return createdApplication;
  }

  async updateApplication(
    actor: AuthenticatedUser,
    applicationId: string,
    dto: UpdateUniversityApplicationDto,
  ) {
    const existing = await this.findApplicationOrThrow(applicationId);
    await this.ownershipService.assertCanWriteStudent(
      actor,
      existing.studentId,
      true,
    );

    if (existing.archivedAt) {
      throw new BadRequestException('Cannot update an archived application.');
    }

    if (actor.role === UserRole.STUDENT) {
      if (dto.internalNotes !== undefined) {
        throw new ForbiddenException(
          'Students cannot modify internal staff notes.',
        );
      }
      if (
        dto.status !== undefined &&
        !STUDENT_EDITABLE_STATUSES.includes(dto.status)
      ) {
        throw new ForbiddenException(
          'Students cannot set final admissions outcome statuses (Accepted, Waitlisted, Rejected).',
        );
      }
      if (dto.submittedAt !== undefined) {
        throw new ForbiddenException(
          'Students cannot manually override submission timestamps.',
        );
      }
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      if (dto.programId) {
        const program = await tx.universityProgram.findFirst({
          where: {
            id: dto.programId,
            universityId: existing.universityId,
            archivedAt: null,
          },
          select: { id: true },
        });
        if (!program) {
          throw new NotFoundException(
            `Active program "${dto.programId}" not found for this university.`,
          );
        }
      }

      if (dto.admissionCycleId) {
        const cycle = await tx.admissionCycle.findFirst({
          where: { id: dto.admissionCycleId, archivedAt: null },
          select: { id: true },
        });
        if (!cycle) {
          throw new NotFoundException(
            `Admission cycle "${dto.admissionCycleId}" not found.`,
          );
        }
      }

      const app = await tx.universityApplication.update({
        where: { id: applicationId },
        data: {
          ...(dto.programId !== undefined ? { programId: dto.programId } : {}),
          ...(dto.admissionCycleId !== undefined
            ? { admissionCycleId: dto.admissionCycleId }
            : {}),
          ...(dto.intendedProgramName !== undefined
            ? { intendedProgramName: dto.intendedProgramName }
            : {}),
          ...(dto.major !== undefined ? { major: dto.major } : {}),
          ...(dto.applicationType !== undefined
            ? { applicationType: dto.applicationType }
            : {}),
          ...(dto.deadlineAt !== undefined
            ? { deadlineAt: new Date(dto.deadlineAt) }
            : {}),
          ...(dto.status !== undefined ? { status: dto.status } : {}),
          ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
          ...(dto.internalNotes !== undefined
            ? { internalNotes: dto.internalNotes }
            : {}),
          ...(dto.submittedAt !== undefined
            ? { submittedAt: new Date(dto.submittedAt) }
            : dto.status === ApplicationStatus.SUBMITTED && !existing.submittedAt
              ? { submittedAt: new Date() }
              : {}),
        },
        include: {
          university: true,
          program: true,
          admissionCycle: true,
          requirements: { where: { archivedAt: null } },
        },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId: existing.studentId,
          curatorId: actor.curatorProfileId,
          category: 'application',
          actionType: 'APPLICATION_UPDATED',
          actionDescription: `${actor.fullName} updated application for ${existing.university.name}`,
          entityType: 'university_application',
          entityId: app.id,
        },
      });

      return app;
    });

    this.googleCalendar?.triggerNonBlockingSyncForStudent(existing.studentId);
    return this.sanitizeApplicationForRole(actor, updated);
  }

  async reviewReadiness(
    actor: AuthenticatedUser,
    applicationId: string,
    dto: ReviewApplicationReadinessDto,
  ) {
    const existing = await this.findApplicationOrThrow(applicationId);
    await this.ownershipService.assertCanWriteStudent(
      actor,
      existing.studentId,
      false,
    );

    if (existing.archivedAt) {
      throw new BadRequestException('Cannot review an archived application.');
    }

    if (
      existing.readinessStatus === ApplicationReadinessStatus.READY_TO_SUBMIT &&
      dto.readinessStatus === ApplicationReadinessStatus.READY_TO_SUBMIT
    ) {
      throw new ConflictException(
        'This application is already approved as ready to submit.',
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      if (dto.readinessStatus === ApplicationReadinessStatus.READY_TO_SUBMIT) {
        const claimed = await tx.universityApplication.updateMany({
          where: {
            id: applicationId,
            archivedAt: null,
            NOT: { readinessStatus: ApplicationReadinessStatus.READY_TO_SUBMIT },
          },
          data: {
            readinessStatus: dto.readinessStatus,
            readinessReviewedById: actor.id,
            readinessReviewedAt: new Date(),
            ...(dto.internalNotes !== undefined
              ? { internalNotes: dto.internalNotes }
              : {}),
          },
        });
        if (claimed.count !== 1) {
          throw new ConflictException(
            'This application has already been approved as ready to submit.',
          );
        }
        return tx.universityApplication.findUniqueOrThrow({
          where: { id: applicationId },
          include: {
            university: true,
            program: true,
            admissionCycle: true,
            readinessReviewedBy: {
              select: { id: true, fullName: true, role: true },
            },
            requirements: { where: { archivedAt: null } },
          },
        });
      }

      return tx.universityApplication.update({
        where: { id: applicationId },
        data: {
          readinessStatus: dto.readinessStatus,
          readinessReviewedById: actor.id,
          readinessReviewedAt: new Date(),
          ...(dto.internalNotes !== undefined
            ? { internalNotes: dto.internalNotes }
            : {}),
        },
        include: {
          university: true,
          program: true,
          admissionCycle: true,
          readinessReviewedBy: {
            select: { id: true, fullName: true, role: true },
          },
          requirements: { where: { archivedAt: null } },
        },
      });
    });

    return this.sanitizeApplicationForRole(actor, updated);
  }

  async archiveApplication(actor: AuthenticatedUser, applicationId: string) {
    const existing = await this.findApplicationOrThrow(applicationId);
    await this.ownershipService.assertCanWriteStudent(
      actor,
      existing.studentId,
      true,
    );

    if (existing.archivedAt) {
      throw new ConflictException('Application is already archived.');
    }

    const archived = await this.prisma.universityApplication.update({
      where: { id: applicationId },
      data: { archivedAt: new Date() },
      include: {
        university: true,
        program: true,
        admissionCycle: true,
        requirements: { where: { archivedAt: null } },
      },
    });
    this.googleCalendar?.triggerNonBlockingSyncForStudent(existing.studentId);
    return this.sanitizeApplicationForRole(actor, archived);
  }

  // --- College List Approval Workflow ---

  async getCollegeListStatus(actor: AuthenticatedUser, studentId: string) {
    await this.ownershipService.assertCanReadStudent(actor, studentId);
    const student = await this.prisma.studentProfile.findUnique({
      where: { id: studentId },
      select: {
        id: true,
        collegeListStatus: true,
        collegeListSubmittedAt: true,
        collegeListReviewedAt: true,
        collegeListFeedback: true,
        collegeListStudentNote: true,
        collegeListReviewedBy: {
          select: { id: true, fullName: true, role: true },
        },
      },
    });
    if (!student) {
      throw new NotFoundException(`Student "${studentId}" not found.`);
    }
    return student;
  }

  async submitCollegeList(
    actor: AuthenticatedUser,
    studentId: string,
    dto: SubmitCollegeListDto,
  ) {
    await this.ownershipService.assertCanWriteStudent(actor, studentId, true);

    const activeCount = await this.prisma.universityApplication.count({
      where: { studentId, archivedAt: null },
    });
    if (activeCount === 0) {
      throw new BadRequestException(
        'Add at least one university to your College List before submitting for review.',
      );
    }

    const now = new Date();
    const updated = await this.prisma.$transaction(async (tx) => {
      const profile = await tx.studentProfile.update({
        where: { id: studentId },
        data: {
          collegeListStatus: CollegeListStatus.PENDING_REVIEW,
          collegeListSubmittedAt: now,
          collegeListStudentNote: dto.note?.trim() || null,
        },
        select: {
          id: true,
          userId: true,
          collegeListStatus: true,
          collegeListSubmittedAt: true,
          collegeListReviewedAt: true,
          collegeListFeedback: true,
          collegeListStudentNote: true,
          collegeListReviewedBy: {
            select: { id: true, fullName: true, role: true },
          },
          user: { select: { fullName: true } },
          curatorAssignments: {
            where: { isActive: true, assignmentRole: CuratorAssignmentRole.PRIMARY },
            select: { curator: { select: { userId: true } } },
          },
        },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId,
          curatorId: actor.curatorProfileId,
          category: 'application',
          actionType: 'COLLEGE_LIST_SUBMITTED',
          actionDescription: `${profile.user.fullName} submitted their College List (${activeCount} universities) for review`,
          entityType: 'student_profile',
          entityId: studentId,
        },
      });

      return profile;
    });

    if (this.notificationsService) {
      const recipients = updated.curatorAssignments
        .map((ca) => ca.curator.userId)
        .filter((uid) => uid !== actor.id);
      await Promise.all(
        recipients.map((recipientUserId) =>
          this.notificationsService!.dispatch({
            recipientUserId,
            senderUserId: actor.id,
            eventType: NotificationEventType.NEW_FEEDBACK,
            title: `College List Submitted: ${updated.user.fullName}`,
            message: `${updated.user.fullName} submitted ${activeCount} universities for your approval.${dto.note?.trim() ? ` Note: "${dto.note.trim()}"` : ''}`,
            relatedEntityType: 'StudentProfile',
            relatedEntityId: studentId,
            targetHref: `/curator/students/${studentId}`,
            adminHref: `/admin/students/${studentId}`,
          }),
        ),
      );
    }

    const { user: _u, curatorAssignments: _ca, ...result } = updated;
    return result;
  }

  async reviewCollegeList(
    actor: AuthenticatedUser,
    studentId: string,
    dto: ReviewCollegeListDto,
  ) {
    await this.ownershipService.assertCanWriteStudent(actor, studentId, false);
    const currentProfile = await this.prisma.studentProfile.findFirst({
      where: { id: studentId, archivedAt: null },
      select: { id: true, collegeListStatus: true },
    });
    if (!currentProfile) {
      throw new NotFoundException(`Student "${studentId}" not found.`);
    }
    if (currentProfile.collegeListStatus === CollegeListStatus.APPROVED) {
      throw new ConflictException(
        'This College List has already been approved and cannot be reviewed again.',
      );
    }

    const isApproved = dto.decision === RequirementReviewDecision.APPROVED;
    const now = new Date();
    const trimmedFeedback = dto.feedback?.trim() || null;

    const updated = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.studentProfile.updateMany({
        where: {
          id: studentId,
          archivedAt: null,
          collegeListStatus: { not: CollegeListStatus.APPROVED },
        },
        data: {
          collegeListStatus: isApproved
            ? CollegeListStatus.APPROVED
            : CollegeListStatus.REVISION_REQUIRED,
          collegeListReviewedAt: now,
          collegeListReviewedById: actor.id,
          collegeListFeedback: trimmedFeedback,
        },
      });
      if (claimed.count !== 1) {
        throw new ConflictException(
          'This College List has already been approved or is no longer active.',
        );
      }

      const profile = await tx.studentProfile.findUniqueOrThrow({
        where: { id: studentId },
        select: {
          id: true,
          userId: true,
          collegeListStatus: true,
          collegeListSubmittedAt: true,
          collegeListReviewedAt: true,
          collegeListFeedback: true,
          collegeListStudentNote: true,
          collegeListReviewedBy: {
            select: { id: true, fullName: true, role: true },
          },
        },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId,
          curatorId: actor.curatorProfileId,
          category: 'application',
          actionType: isApproved
            ? 'COLLEGE_LIST_APPROVED'
            : 'COLLEGE_LIST_REVISION_REQUESTED',
          actionDescription: `${actor.fullName} ${isApproved ? 'approved' : 'requested revision on'} student College List`,
          entityType: 'student_profile',
          entityId: studentId,
        },
      });

      return profile;
    });

    if (this.notificationsService && updated.userId !== actor.id) {
      await this.notificationsService.dispatch({
        recipientUserId: updated.userId,
        senderUserId: actor.id,
        eventType: isApproved
          ? NotificationEventType.SUBMISSION_APPROVED
          : NotificationEventType.REVISION_REQUIRED,
        title: isApproved
          ? 'College List Approved'
          : 'College List Needs Revision',
        message:
          trimmedFeedback ||
          (isApproved
            ? `${actor.fullName} approved your College List.`
            : `${actor.fullName} requested revisions to your College List.`),
        relatedEntityType: 'StudentProfile',
        relatedEntityId: studentId,
        targetHref: '/student/universities',
        adminHref: `/admin/students/${studentId}`,
        sendEmail: true,
      });
    }

    const { userId: _uid, ...result } = updated;
    return result;
  }

  // --- Per-Application Requirements & Checklist ---

  async listRequirements(actor: AuthenticatedUser, applicationId: string) {
    const app = await this.findApplicationOrThrow(applicationId);
    await this.ownershipService.assertCanReadStudent(actor, app.studentId);
    return {
      applicationId: app.id,
      progress: this.computeRequirementProgress(app.requirements),
      requirements: app.requirements,
    };
  }

  private async assertValidResponsibleUser(
    responsibleUserId: string,
    studentId: string,
  ) {
    const user = await this.prisma.user.findFirst({
      where: {
        id: responsibleUserId,
        isActive: true,
        archivedAt: null,
      },
      include: {
        studentProfile: { select: { id: true } },
        curatorProfile: {
          select: {
            studentAssignments: {
              where: { studentId, isActive: true },
              select: { id: true },
            },
          },
        },
        mentorProfile: {
          select: {
            studentAssignments: {
              where: { studentId, isActive: true },
              select: { id: true },
            },
          },
        },
      },
    });
    if (!user) {
      throw new BadRequestException(
        `Responsible user "${responsibleUserId}" does not exist or is inactive.`,
      );
    }
    const isPermitted =
      user.role === UserRole.ADMIN ||
      (user.role === UserRole.STUDENT && user.studentProfile?.id === studentId) ||
      (user.role === UserRole.CURATOR &&
        (user.curatorProfile?.studentAssignments.length ?? 0) > 0) ||
      (user.role === UserRole.MENTOR &&
        (user.mentorProfile?.studentAssignments.length ?? 0) > 0);
    if (!isPermitted) {
      throw new ForbiddenException(
        'Responsible user must be Admin, the target student, or an assigned curator/mentor.',
      );
    }
  }

  async addRequirement(
    actor: AuthenticatedUser,
    applicationId: string,
    dto: CreateApplicationRequirementDto,
  ) {
    const app = await this.findApplicationOrThrow(applicationId);
    await this.ownershipService.assertCanWriteStudent(
      actor,
      app.studentId,
      true,
    );

    if (app.archivedAt) {
      throw new BadRequestException(
        'Cannot add requirements to an archived application.',
      );
    }

    if (dto.documentId) {
      await this.assertDocumentBelongsToStudent(dto.documentId, app.studentId);
    }
    if (dto.responsibleUserId) {
      await this.assertValidResponsibleUser(dto.responsibleUserId, app.studentId);
    }

    // Attaching a file NEVER marks a requirement COMPLETED automatically
    const createdReq = await this.prisma.applicationRequirement.create({
      data: {
        applicationId,
        title: dto.title.trim(),
        description: dto.description ?? null,
        requirementType: dto.requirementType,
        status: dto.documentId
          ? RequirementStatus.IN_PROGRESS
          : RequirementStatus.PENDING,
        reviewStatus: RequirementReviewStatus.NOT_SUBMITTED,
        dueAt: dto.dueAt ? new Date(dto.dueAt) : null,
        responsibleUserId: dto.responsibleUserId ?? null,
        responsibleName: dto.responsibleName ?? null,
        documentId: dto.documentId ?? null,
        notes: dto.notes ?? null,
      },
      include: {
        document: {
          select: { id: true, title: true, originalFileName: true },
        },
      },
    });
    this.googleCalendar?.triggerNonBlockingSyncForStudent(app.studentId);
    return createdReq;
  }

  async updateRequirement(
    actor: AuthenticatedUser,
    applicationId: string,
    requirementId: string,
    dto: UpdateApplicationRequirementDto,
  ) {
    const app = await this.findApplicationOrThrow(applicationId);
    await this.ownershipService.assertCanWriteStudent(
      actor,
      app.studentId,
      true,
    );

    const existing = await this.prisma.applicationRequirement.findFirst({
      where: { id: requirementId, applicationId, archivedAt: null },
    });
    if (!existing) {
      throw new NotFoundException(`Requirement "${requirementId}" not found.`);
    }

    if (dto.status === RequirementStatus.COMPLETED) {
      throw new BadRequestException(
        'Requirements cannot be marked COMPLETED directly; submit and obtain curator review approval.',
      );
    }

    if (actor.role === UserRole.STUDENT && dto.status === RequirementStatus.WAIVED) {
      throw new ForbiddenException(
        'Students cannot mark requirements as waived.',
      );
    }

    if (dto.documentId) {
      await this.assertDocumentBelongsToStudent(dto.documentId, app.studentId);
    }
    if (dto.responsibleUserId) {
      await this.assertValidResponsibleUser(dto.responsibleUserId, app.studentId);
    }

    // Business Rule: uploading/attaching a document NEVER sets status = COMPLETED
    let nextStatus = dto.status ?? existing.status;
    if (
      dto.documentId &&
      nextStatus === RequirementStatus.PENDING
    ) {
      nextStatus = RequirementStatus.IN_PROGRESS;
    }

    const updatedReq = await this.prisma.applicationRequirement.update({
      where: { id: requirementId },
      data: {
        ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
        ...(dto.description !== undefined
          ? { description: dto.description }
          : {}),
        ...(dto.requirementType !== undefined
          ? { requirementType: dto.requirementType }
          : {}),
        ...(dto.dueAt !== undefined ? { dueAt: new Date(dto.dueAt) } : {}),
        ...(dto.responsibleUserId !== undefined
          ? { responsibleUserId: dto.responsibleUserId }
          : {}),
        ...(dto.responsibleName !== undefined
          ? { responsibleName: dto.responsibleName }
          : {}),
        ...(dto.documentId !== undefined ? { documentId: dto.documentId } : {}),
        ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
        status: nextStatus,
        ...(nextStatus === RequirementStatus.WAIVED
          ? { completedAt: new Date() }
          : {}),
      },
      include: {
        document: {
          select: { id: true, title: true, originalFileName: true },
        },
        reviewer: { select: { id: true, fullName: true, role: true } },
      },
    });
    this.googleCalendar?.triggerNonBlockingSyncForStudent(app.studentId);
    return updatedReq;
  }

  async submitRequirement(
    actor: AuthenticatedUser,
    applicationId: string,
    requirementId: string,
    dto: SubmitRequirementDto,
  ) {
    const app = await this.findApplicationOrThrow(applicationId);
    await this.ownershipService.assertCanWriteStudent(
      actor,
      app.studentId,
      true,
    );

    const existing = await this.prisma.applicationRequirement.findFirst({
      where: { id: requirementId, applicationId, archivedAt: null },
    });
    if (!existing) {
      throw new NotFoundException(`Requirement "${requirementId}" not found.`);
    }

    if (existing.status === RequirementStatus.COMPLETED) {
      throw new ConflictException('Requirement is already completed and approved.');
    }

    if (dto.documentId) {
      await this.assertDocumentBelongsToStudent(dto.documentId, app.studentId);
    }

    const submittedReq = await this.prisma.applicationRequirement.update({
      where: { id: requirementId },
      data: {
        ...(dto.documentId !== undefined ? { documentId: dto.documentId } : {}),
        ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
        status: RequirementStatus.SUBMITTED,
        reviewStatus: RequirementReviewStatus.PENDING_REVIEW,
      },
      include: {
        document: {
          select: { id: true, title: true, originalFileName: true },
        },
      },
    });
    this.googleCalendar?.triggerNonBlockingSyncForStudent(app.studentId);
    return submittedReq;
  }

  async reviewRequirement(
    actor: AuthenticatedUser,
    applicationId: string,
    requirementId: string,
    dto: ReviewRequirementDto,
  ) {
    const app = await this.findApplicationOrThrow(applicationId);
    await this.ownershipService.assertCanWriteStudent(
      actor,
      app.studentId,
      false,
    );

    const existing = await this.prisma.applicationRequirement.findFirst({
      where: { id: requirementId, applicationId, archivedAt: null },
    });
    if (!existing) {
      throw new NotFoundException(`Requirement "${requirementId}" not found.`);
    }
    if (
      existing.status === RequirementStatus.COMPLETED ||
      existing.reviewStatus === RequirementReviewStatus.APPROVED
    ) {
      throw new ConflictException(
        'This application requirement has already been approved.',
      );
    }

    const approved = dto.decision === RequirementReviewDecision.APPROVED;
    const now = new Date();

    const reviewedReq = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.applicationRequirement.updateMany({
        where: {
          id: requirementId,
          applicationId,
          archivedAt: null,
          status: { not: RequirementStatus.COMPLETED },
          NOT: { reviewStatus: RequirementReviewStatus.APPROVED },
        },
        data: {
          status: approved
            ? RequirementStatus.COMPLETED
            : RequirementStatus.IN_PROGRESS,
          reviewStatus: approved
            ? RequirementReviewStatus.APPROVED
            : RequirementReviewStatus.REVISION_REQUIRED,
          completedAt: approved ? now : null,
          reviewerId: actor.id,
          reviewedAt: now,
          reviewFeedback: dto.feedback ?? null,
        },
      });
      if (claimed.count !== 1) {
        throw new ConflictException(
          'This application requirement has already been approved or is no longer active.',
        );
      }

      const updated = await tx.applicationRequirement.findUniqueOrThrow({
        where: { id: requirementId },
        include: {
          document: {
            select: { id: true, title: true, originalFileName: true },
          },
          reviewer: { select: { id: true, fullName: true, role: true } },
        },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId: app.studentId,
          curatorId: actor.curatorProfileId,
          category: 'application',
          actionType: approved
            ? 'APPLICATION_REQUIREMENT_APPROVED'
            : 'APPLICATION_REQUIREMENT_REVISION_REQUESTED',
          actionDescription: `${actor.fullName} ${approved ? 'approved' : 'requested revision on'} requirement "${updated.title}"`,
          entityType: 'application_requirement',
          entityId: updated.id,
        },
      });

      return updated;
    });
    this.googleCalendar?.triggerNonBlockingSyncForStudent(app.studentId);
    return reviewedReq;
  }

  async archiveRequirement(
    actor: AuthenticatedUser,
    applicationId: string,
    requirementId: string,
  ) {
    const app = await this.findApplicationOrThrow(applicationId);
    await this.ownershipService.assertCanWriteStudent(
      actor,
      app.studentId,
      true,
    );

    const existing = await this.prisma.applicationRequirement.findFirst({
      where: { id: requirementId, applicationId, archivedAt: null },
    });
    if (!existing) {
      throw new NotFoundException(`Requirement "${requirementId}" not found.`);
    }

    const archivedReq = await this.prisma.applicationRequirement.update({
      where: { id: requirementId },
      data: { archivedAt: new Date() },
    });
    this.googleCalendar?.triggerNonBlockingSyncForStudent(app.studentId);
    return archivedReq;
  }

  private async assertDocumentBelongsToStudent(
    documentId: string,
    studentId: string,
  ): Promise<void> {
    const doc = await this.prisma.document.findFirst({
      where: { id: documentId, studentId, archivedAt: null },
      select: { id: true },
    });
    if (!doc) {
      throw new BadRequestException(
        `Document "${documentId}" does not exist or does not belong to this student.`,
      );
    }
  }
}
