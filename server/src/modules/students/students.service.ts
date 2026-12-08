import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CuratorAssignmentRole,
  CuratorStatus,
  DigestFrequency,
  InvitationStatus,
  NotificationEventType,
  Prisma,
  StudentStatus,
  SupportedLocale,
  UserRole,
} from '@prisma/client';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { OwnershipService } from '../../common/services/ownership.service';
import { isValidIanaTimezone } from '../../common/utils/date-time.util';
import { calculateWeightedGoalProgress } from '../../common/utils/goal-progress.util';
import {
  buildPaginatedResponse,
  deriveInitials,
} from '../../common/utils/pagination.util';
import {
  decryptGeneratedPassword,
  encryptGeneratedPassword,
  generateReadablePassword,
} from '../../common/utils/password-generator.util';
import { hashPasswordArgon2id } from '../../common/utils/password-hash.util';
import { PrismaService } from '../../prisma/prisma.service';
import { InvitationsService } from '../invitations/invitations.service';
import { NotificationsService } from '../notifications/notifications.service';
import {
  AssignPrimaryCuratorDto,
  AssignSecondaryCuratorDto,
} from './dto/assign-curator.dto';
import { CreateStudentDto } from './dto/create-student.dto';
import {
  ListStudentsQueryDto,
  StudentSortField,
} from './dto/list-students-query.dto';
import { UpdateStudentDto } from './dto/update-student.dto';

const SAFE_USER_SELECT = {
  id: true,
  email: true,
  role: true,
  fullName: true,
  initials: true,
  photoUrl: true,
  phone: true,
  locale: true,
  timezone: true,
  isActive: true,
  lastLoginAt: true,
  archivedAt: true,
  createdAt: true,
} as const;

@Injectable()
export class StudentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ownershipService: OwnershipService,
    private readonly invitationsService: InvitationsService,
    private readonly notificationsService: NotificationsService,
  ) {}

  async createStudent(actor: AuthenticatedUser, dto: CreateStudentDto) {
    if (actor.role !== UserRole.ADMIN && actor.role !== UserRole.CURATOR) {
      throw new ForbiddenException(
        'Only Admin and active Curators can create student accounts.',
      );
    }

    let resolvedPrimaryCuratorId = dto.primaryCuratorId ?? null;
    if (actor.role === UserRole.CURATOR) {
      if (!actor.curatorProfileId) {
        throw new ForbiddenException('Curator profile is not linked.');
      }
      if (
        dto.primaryCuratorId &&
        dto.primaryCuratorId !== actor.curatorProfileId
      ) {
        throw new ForbiddenException(
          'Curators can only onboard students assigned to themselves as Primary Curator.',
        );
      }
      resolvedPrimaryCuratorId = actor.curatorProfileId;
    }

    const timezone = dto.timezone || 'UTC';
    if (!isValidIanaTimezone(timezone)) {
      throw new BadRequestException(`Invalid IANA timezone "${timezone}".`);
    }

    if (dto.sendInvitation && !resolvedPrimaryCuratorId) {
      throw new BadRequestException(
        'primaryCuratorId is required when sendInvitation is true.',
      );
    }

    const normalizedTargets =
      dto.targetCountries && dto.targetCountries.length > 0
        ? dto.targetCountries
        : dto.targetCountry
          ? [dto.targetCountry]
          : [];
    const primaryTargetCountry =
      dto.targetCountry ?? normalizedTargets[0] ?? null;

    const resolvedFullName = (
      dto.fullName?.trim() ||
      [dto.firstName, dto.lastName].filter(Boolean).join(' ').trim()
    );
    if (!resolvedFullName) {
      throw new BadRequestException('Student full name (or first & last name) is required.');
    }

    const hasCustomPassword = Boolean(dto.password && dto.password.trim().length > 0);
    const shouldDirectActivate =
      Boolean(dto.autoGeneratePassword) || hasCustomPassword;
    const plainPassword = shouldDirectActivate
      ? dto.password?.trim() || generateReadablePassword(dto.firstName || resolvedFullName)
      : null;
    const hashedPassword = plainPassword
      ? await hashPasswordArgon2id(plainPassword)
      : null;
    const encryptedGeneratedPassword =
      plainPassword && !hasCustomPassword
        ? encryptGeneratedPassword(plainPassword)
        : null;

    const student = await this.prisma.$transaction(async (tx) => {
      const existingEmail = await tx.user.findUnique({
        where: { email: dto.email },
        select: { id: true },
      });
      if (existingEmail) {
        throw new ConflictException(
          `A user account with email "${dto.email}" already exists.`,
        );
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

      if (dto.groupId) {
        const group = await tx.studentGroup.findFirst({
          where: { id: dto.groupId, archivedAt: null },
          select: { id: true },
        });
        if (!group) {
          throw new NotFoundException(`Student group "${dto.groupId}" not found.`);
        }
      }

      if (resolvedPrimaryCuratorId) {
        await this.validateCuratorAvailableForPrimary(tx, resolvedPrimaryCuratorId);
      }

      const createdUser = await tx.user.create({
        data: {
          email: dto.email,
          passwordHash: hashedPassword,
          encryptedGeneratedPassword,
          role: UserRole.STUDENT,
          fullName: resolvedFullName,
          initials: deriveInitials(resolvedFullName),
          phone: dto.phone,
          locale: dto.locale ?? SupportedLocale.EN,
          timezone,
          isActive: shouldDirectActivate,
          notificationPreference: {
            create: {
              newSubmissions: false,
              overdueAlerts: true,
              deadlineReminders: true,
              goalReviewRequests: false,
              assignmentUpdates: true,
              feedbackAlerts: true,
              digestFrequency: DigestFrequency.DAILY,
              emailEnabled: true,
              inAppEnabled: true,
            },
          },
        },
        select: SAFE_USER_SELECT,
      });

      const createdStudent = await tx.studentProfile.create({
        data: {
          userId: createdUser.id,
          admissionCycleId: dto.admissionCycleId ?? null,
          country: dto.country ?? null,
          city: dto.city ?? null,
          targetCountry: primaryTargetCountry,
          targetCountries: normalizedTargets,
          major: dto.major ?? null,
          grade: dto.grade ?? null,
          graduationYear: dto.graduationYear ?? null,
          programStartDate: dto.programStartDate
            ? new Date(dto.programStartDate)
            : null,
          status: StudentStatus.ACTIVE,
          attentionReason:
            dto.attentionReason ??
            (resolvedPrimaryCuratorId ? null : 'No curator assigned'),
          academicProfile: {
            create: {
              gpa: dto.gpa ?? null,
              gradingScale: dto.gradingScale ?? null,
              satScore: dto.satScore ?? null,
              ieltsScore: dto.ieltsScore ?? null,
              toeflScore: dto.toeflScore ?? null,
            },
          },
          ...(dto.groupId
            ? {
                groupMemberships: {
                  create: {
                    groupId: dto.groupId,
                    isPrimary: true,
                  },
                },
              }
            : {}),
          ...(resolvedPrimaryCuratorId
            ? {
                curatorAssignments: {
                  create: {
                    curatorId: resolvedPrimaryCuratorId,
                    assignmentRole: CuratorAssignmentRole.PRIMARY,
                    isActive: true,
                    assignedById: actor.id,
                  },
                },
              }
            : {}),
          ...(dto.initialNote?.trim()
            ? {
                curatorNotes: {
                  create: {
                    authorId: actor.id,
                    body: dto.initialNote.trim(),
                    adminOnly: false,
                  },
                },
              }
            : {}),
        },
        include: {
          user: { select: SAFE_USER_SELECT },
          admissionCycle: true,
          academicProfile: true,
          groupMemberships: {
            where: { leftAt: null },
            include: { group: true },
          },
          curatorAssignments: {
            where: { isActive: true },
            include: {
              curator: {
                include: {
                  user: { select: { id: true, fullName: true, email: true } },
                },
              },
            },
          },
        },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId: createdStudent.id,
          curatorId: resolvedPrimaryCuratorId,
          category: 'student',
          actionType: 'STUDENT_CREATED',
          actionDescription: `${actor.fullName} created student ${createdUser.fullName}`,
          entityType: 'student_profile',
          entityId: createdStudent.id,
        },
      });

      return createdStudent;
    });

    if (plainPassword) {
      return {
        student,
        invitation: null,
        generatedCredentials: {
          email: student.user.email,
          password: plainPassword,
          fullName: student.user.fullName,
          role: UserRole.STUDENT,
        },
      };
    }

    if (dto.sendInvitation && resolvedPrimaryCuratorId) {
      const invitation = await this.invitationsService.createAndSendInvitation(
        actor,
        student.id,
      );
      return { student, invitation, generatedCredentials: null };
    }

    return { student, invitation: null, generatedCredentials: null };
  }

  async findVisibleStudents(
    actor: AuthenticatedUser,
    query: ListStudentsQueryDto,
  ) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const where: Prisma.StudentProfileWhereInput = {};

    // Non-admins can NEVER inspect archived students.
    // For Admins explicitly requesting status=ARCHIVED, allow archived rows automatically.
    const includeArchived =
      actor.role === UserRole.ADMIN
        ? Boolean(query.includeArchived) || query.status === StudentStatus.ARCHIVED
        : false;

    if (!includeArchived) {
      where.archivedAt = null;
    }

    if (query.status) {
      where.status = query.status;
    }

    if (query.admissionCycleId) {
      where.admissionCycleId = query.admissionCycleId;
    }

    if (query.groupId || query.groupCategory) {
      where.groupMemberships = {
        some: {
          leftAt: null,
          ...(query.groupId ? { groupId: query.groupId } : {}),
          ...(query.groupCategory
            ? {
                group: {
                  archivedAt: null,
                  category: {
                    equals: query.groupCategory.trim(),
                    mode: 'insensitive',
                  },
                },
              }
            : {}),
        },
      };
    }

    if (query.targetCountry) {
      where.AND = [
        ...(Array.isArray(where.AND) ? where.AND : []),
        {
          OR: [
            {
              targetCountry: {
                contains: query.targetCountry,
                mode: 'insensitive',
              },
            },
            {
              targetCountries: { has: query.targetCountry },
            },
          ],
        },
      ];
    }

    if (query.search && query.search.trim().length > 0) {
      const term = query.search.trim();
      where.AND = [
        ...(Array.isArray(where.AND) ? where.AND : []),
        {
          OR: [
            { user: { fullName: { contains: term, mode: 'insensitive' } } },
            { user: { email: { contains: term, mode: 'insensitive' } } },
            { major: { contains: term, mode: 'insensitive' } },
            { country: { contains: term, mode: 'insensitive' } },
            { city: { contains: term, mode: 'insensitive' } },
          ],
        },
      ];
    }

    // Strict role scoping
    if (actor.role === UserRole.ADMIN) {
      if (query.curatorId) {
        where.curatorAssignments = {
          some: { curatorId: query.curatorId, isActive: true },
        };
      } else if (query.unassignedOnly) {
        where.curatorAssignments = {
          none: {
            isActive: true,
            assignmentRole: CuratorAssignmentRole.PRIMARY,
          },
        };
      }
    } else if (actor.role === UserRole.CURATOR) {
      if (!actor.curatorProfileId) {
        return buildPaginatedResponse([], 0, page, limit);
      }
      where.curatorAssignments = {
        some: {
          curatorId: actor.curatorProfileId,
          isActive: true,
        },
      };
    } else if (actor.role === UserRole.STUDENT) {
      if (!actor.studentProfileId) {
        return buildPaginatedResponse([], 0, page, limit);
      }
      where.id = actor.studentProfileId;
    } else {
      return buildPaginatedResponse([], 0, page, limit);
    }

    // Always append a deterministic tie-breaker ({ id: 'asc' }) so pagination
    // never duplicates or skips rows when primary sort values tie.
    const primaryOrder: Prisma.StudentProfileOrderByWithRelationInput =
      query.sortBy === StudentSortField.FullName
        ? { user: { fullName: query.sortOrder } }
        : { [query.sortBy]: query.sortOrder };
    const orderBy: Prisma.StudentProfileOrderByWithRelationInput[] = [
      primaryOrder,
      { id: 'asc' },
    ];

    const [total, items] = await Promise.all([
      this.prisma.studentProfile.count({ where }),
      this.prisma.studentProfile.findMany({
        where,
        skip,
        take: limit,
        orderBy,
        include: {
          user: { select: SAFE_USER_SELECT },
          admissionCycle: true,
          academicProfile: true,
          groupMemberships: {
            where: { leftAt: null },
            include: { group: true },
          },
          curatorAssignments: {
            where: { isActive: true },
            include: {
              curator: {
                include: {
                  user: { select: { id: true, fullName: true, email: true } },
                },
              },
            },
          },
          goals: {
            where: { archivedAt: null },
            select: { weight: true, status: true, archivedAt: true },
          },
        },
      }),
    ]);

    const enriched = items.map(({ goals, ...student }) => ({
      ...student,
      weightedProgressPercent: calculateWeightedGoalProgress(goals),
    }));

    return buildPaginatedResponse(enriched, total, page, limit);
  }

  async findOneById(actor: AuthenticatedUser, studentId: string) {
    await this.ownershipService.assertCanReadStudent(actor, studentId);

    const isStaff =
      actor.role === UserRole.ADMIN || actor.role === UserRole.CURATOR;

    const student = await this.prisma.studentProfile.findUnique({
      where: { id: studentId },
      include: {
        user: { select: SAFE_USER_SELECT },
        admissionCycle: true,
        academicProfile: true,
        schools: { where: { archivedAt: null }, orderBy: { createdAt: 'desc' } },
        academicRecords: {
          where: { archivedAt: null },
          orderBy: { createdAt: 'desc' },
        },
        testScores: {
          where: { archivedAt: null },
          orderBy: { createdAt: 'desc' },
        },
        activities: {
          where: { archivedAt: null },
          orderBy: { createdAt: 'desc' },
        },
        groupMemberships: {
          where: { leftAt: null },
          include: { group: true },
        },
        curatorAssignments: {
          where: { isActive: true },
          include: {
            curator: {
              include: {
                user: { select: { id: true, fullName: true, email: true, phone: true } },
              },
            },
          },
          orderBy: { assignedAt: 'desc' },
        },
        goals: {
          where: { archivedAt: null },
          include: {
            milestones: {
              where: { archivedAt: null },
              orderBy: { sortOrder: 'asc' },
            },
          },
          orderBy: { createdAt: 'desc' },
        },
        universityApplications: {
          where: { archivedAt: null },
          include: {
            university: true,
            program: true,
            requirements: { where: { archivedAt: null } },
          },
          orderBy: { deadlineAt: 'asc' },
        },
        assignments: {
          where: { archivedAt: null },
          include: {
            category: true,
            goal: { select: { id: true, title: true } },
            submissions: {
              include: { attachments: true },
              orderBy: { attemptNumber: 'desc' },
            },
            reviews: {
              include: {
                reviewer: { select: { id: true, fullName: true, initials: true, role: true } },
              },
              orderBy: { reviewedAt: 'desc' },
            },
          },
          orderBy: { currentDeadlineAt: 'asc' },
        },
        deadlines: {
          where: { archivedAt: null },
          include: {
            history: { orderBy: { changedAt: 'desc' } },
          },
          orderBy: { currentDueAt: 'asc' },
        },
        documents: {
          where: { archivedAt: null },
          orderBy: { uploadedAt: 'desc' },
        },
        ...(isStaff
          ? {
              issues: {
                where: { archivedAt: null },
                include: { history: { orderBy: { createdAt: 'desc' } } },
                orderBy: { createdAt: 'desc' },
              },
              curatorNotes: {
                where: {
                  archivedAt: null,
                  ...(actor.role === UserRole.ADMIN
                    ? {}
                    : { OR: [{ adminOnly: false }, { authorId: actor.id }] }),
                },
                include: {
                  author: { select: { id: true, fullName: true, role: true } },
                },
                orderBy: { createdAt: 'desc' },
              },
            }
          : {}),
      },
    });

    if (!student) {
      throw new NotFoundException(`Student profile "${studentId}" not found.`);
    }

    const weightedProgressPercent = calculateWeightedGoalProgress(student.goals);

    return {
      ...student,
      ...(isStaff ? {} : { attentionReason: null }),
      universityApplications: student.universityApplications.map((app) =>
        isStaff ? app : { ...app, internalNotes: null },
      ),
      documents: student.documents.map((doc) => ({
        ...doc,
        fileSizeBytes: Number(doc.fileSizeBytes),
      })),
      weightedProgressPercent,
    };
  }

  async getStudentDisciplineAnalytics(
    actor: AuthenticatedUser,
    studentId: string,
  ) {
    await this.ownershipService.assertCanReadStudent(actor, studentId);
    const now = new Date();

    const [assignments, deadlines, submissions] = await Promise.all([
      this.prisma.studentAssignment.findMany({
        where: { studentId, archivedAt: null },
        select: {
          id: true,
          status: true,
          currentDeadlineAt: true,
          revisionCount: true,
          actualSubmittedAt: true,
        },
      }),
      this.prisma.deadline.findMany({
        where: { studentId, archivedAt: null },
        select: {
          id: true,
          isCompleted: true,
          currentDueAt: true,
          rescheduleCount: true,
          historicalOverdue: true,
        },
      }),
      this.prisma.assignmentSubmission.findMany({
        where: { studentId },
        select: {
          id: true,
          assignmentId: true,
          attemptNumber: true,
          isLate: true,
          daysLate: true,
        },
      }),
    ]);

    const totalWithDeadlines = assignments.length;
    const activeIncompleteStatuses = new Set(['ASSIGNED', 'IN_PROGRESS', 'REVISION_REQUIRED', 'OVERDUE']);
    const currentOverdueCount = assignments.filter(
      (a) =>
        a.status === 'OVERDUE' ||
        (activeIncompleteStatuses.has(a.status) && a.currentDeadlineAt < now),
    ).length;

    const latestSubByAssignment = new Map<string, (typeof submissions)[number]>();
    for (const sub of submissions) {
      const prev = latestSubByAssignment.get(sub.assignmentId);
      if (!prev || sub.attemptNumber > prev.attemptNumber) {
        latestSubByAssignment.set(sub.assignmentId, sub);
      }
    }

    let onTimeCount = 0;
    let lateCount = 0;
    let totalDelayDays = 0;
    for (const sub of latestSubByAssignment.values()) {
      if (sub.isLate || sub.daysLate > 0) {
        lateCount += 1;
        totalDelayDays += Math.max(0, sub.daysLate);
      } else {
        onTimeCount += 1;
      }
    }

    const submittedAssignments = onTimeCount + lateCount;
    const onTimeRatePercent =
      submittedAssignments > 0
        ? Math.round((onTimeCount / submittedAssignments) * 100)
        : 100;
    const averageDelayDays =
      lateCount > 0 ? Number((totalDelayDays / lateCount).toFixed(1)) : 0;
    const rescheduleCount = deadlines.reduce(
      (sum, d) => sum + (d.rescheduleCount || 0),
      0,
    );
    const revisionCount = assignments.reduce(
      (sum, a) => sum + (a.revisionCount || 0),
      0,
    );

    const approvedIds = new Set(
      assignments.filter((a) => a.status === 'APPROVED').map((a) => a.id),
    );
    let approvedAttemptsSum = 0;
    let approvedWithSubs = 0;
    for (const aId of approvedIds) {
      const latest = latestSubByAssignment.get(aId);
      if (latest) {
        approvedAttemptsSum += latest.attemptNumber;
        approvedWithSubs += 1;
      }
    }
    const averageAttemptsToApproval =
      approvedWithSubs > 0
        ? Number((approvedAttemptsSum / approvedWithSubs).toFixed(2))
        : 0;

    return {
      studentId,
      totalWithDeadlines,
      onTimeCount,
      lateCount,
      currentOverdueCount,
      averageDelayDays,
      rescheduleCount,
      revisionCount,
      averageAttemptsToApproval,
      onTimeRatePercent,
    };
  }

  async findAcademicProfile(actor: AuthenticatedUser, studentId: string) {
    await this.ownershipService.assertCanReadStudent(actor, studentId);

    const student = await this.prisma.studentProfile.findUnique({
      where: { id: studentId },
      select: {
        id: true,
        grade: true,
        graduationYear: true,
        major: true,
        academicProfile: true,
        schools: { where: { archivedAt: null }, orderBy: { createdAt: 'desc' } },
        academicRecords: {
          where: { archivedAt: null },
          orderBy: { createdAt: 'desc' },
        },
        testScores: {
          where: { archivedAt: null },
          orderBy: { createdAt: 'desc' },
        },
        activities: {
          where: { archivedAt: null },
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    if (!student) {
      throw new NotFoundException(`Student profile "${studentId}" not found.`);
    }

    return student;
  }

  async updateStudent(
    actor: AuthenticatedUser,
    studentId: string,
    dto: UpdateStudentDto,
  ) {
    await this.ownershipService.assertCanWriteStudent(actor, studentId, true);

    if (dto.timezone && !isValidIanaTimezone(dto.timezone)) {
      throw new BadRequestException(`Invalid IANA timezone "${dto.timezone}".`);
    }

    if (actor.role !== UserRole.ADMIN) {
      if (
        dto.status !== undefined ||
        dto.admissionCycleId !== undefined ||
        dto.groupId !== undefined
      ) {
        throw new ForbiddenException(
          'Only Admin can change student status, admission cycle, or group membership.',
        );
      }
      if (actor.role === UserRole.STUDENT) {
        if (
          dto.attentionReason !== undefined ||
          dto.programStartDate !== undefined ||
          dto.gpa !== undefined ||
          dto.gradingScale !== undefined ||
          dto.satScore !== undefined ||
          dto.ieltsScore !== undefined ||
          dto.toeflScore !== undefined
        ) {
          throw new ForbiddenException(
            'Students cannot modify internal flags, official program dates, or verified academic summary scores via profile update.',
          );
        }
      }
    }

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.studentProfile.findUnique({
        where: { id: studentId },
        include: { user: { select: { id: true, fullName: true } } },
      });

      if (!existing) {
        throw new NotFoundException(`Student profile "${studentId}" not found.`);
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

      if (dto.groupId) {
        const group = await tx.studentGroup.findFirst({
          where: { id: dto.groupId, archivedAt: null },
          select: { id: true },
        });
        if (!group) {
          throw new NotFoundException(`Student group "${dto.groupId}" not found.`);
        }

        await tx.studentGroupMembership.updateMany({
          where: { studentId, leftAt: null, isPrimary: true },
          data: { leftAt: new Date() },
        });
        await tx.studentGroupMembership.create({
          data: { studentId, groupId: dto.groupId, isPrimary: true },
        });
      }

      const userUpdate: Prisma.UserUpdateInput = {
        ...(dto.fullName !== undefined
          ? {
              fullName: dto.fullName.trim(),
              initials: deriveInitials(dto.fullName),
            }
          : {}),
        ...(dto.phone !== undefined ? { phone: dto.phone } : {}),
        ...(dto.photoUrl !== undefined ? { photoUrl: dto.photoUrl } : {}),
        ...(dto.locale !== undefined ? { locale: dto.locale } : {}),
        ...(dto.timezone !== undefined ? { timezone: dto.timezone } : {}),
      };

      if (Object.keys(userUpdate).length > 0) {
        await tx.user.update({
          where: { id: existing.userId },
          data: userUpdate,
        });
      }

      const academicUpdate: Prisma.AcademicProfileUpdateInput = {
        ...(dto.gpa !== undefined ? { gpa: dto.gpa } : {}),
        ...(dto.gradingScale !== undefined
          ? { gradingScale: dto.gradingScale }
          : {}),
        ...(dto.satScore !== undefined ? { satScore: dto.satScore } : {}),
        ...(dto.ieltsScore !== undefined ? { ieltsScore: dto.ieltsScore } : {}),
        ...(dto.toeflScore !== undefined ? { toeflScore: dto.toeflScore } : {}),
      };

      if (Object.keys(academicUpdate).length > 0) {
        await tx.academicProfile.upsert({
          where: { studentId },
          update: academicUpdate,
          create: {
            studentId,
            gpa: dto.gpa ?? null,
            gradingScale: dto.gradingScale ?? null,
            satScore: dto.satScore ?? null,
            ieltsScore: dto.ieltsScore ?? null,
            toeflScore: dto.toeflScore ?? null,
          },
        });
      }

      const targetCountryDerived =
        dto.targetCountry !== undefined
          ? dto.targetCountry
          : dto.targetCountries && dto.targetCountries.length > 0
            ? dto.targetCountries[0]
            : undefined;

      const updated = await tx.studentProfile.update({
        where: { id: studentId },
        data: {
          ...(dto.country !== undefined ? { country: dto.country } : {}),
          ...(dto.city !== undefined ? { city: dto.city } : {}),
          ...(targetCountryDerived !== undefined
            ? { targetCountry: targetCountryDerived }
            : {}),
          ...(dto.targetCountries !== undefined
            ? { targetCountries: dto.targetCountries }
            : {}),
          ...(dto.major !== undefined ? { major: dto.major } : {}),
          ...(dto.grade !== undefined ? { grade: dto.grade } : {}),
          ...(dto.graduationYear !== undefined
            ? { graduationYear: dto.graduationYear }
            : {}),
          ...(dto.programStartDate !== undefined
            ? { programStartDate: new Date(dto.programStartDate) }
            : {}),
          ...(dto.admissionCycleId !== undefined
            ? { admissionCycleId: dto.admissionCycleId }
            : {}),
          ...(dto.status !== undefined ? { status: dto.status } : {}),
          ...(dto.attentionReason !== undefined
            ? { attentionReason: dto.attentionReason }
            : {}),
        },
        include: {
          user: { select: SAFE_USER_SELECT },
          admissionCycle: true,
          academicProfile: true,
          groupMemberships: {
            where: { leftAt: null },
            include: { group: true },
          },
        },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId,
          curatorId: actor.curatorProfileId,
          category: 'student',
          actionType: 'STUDENT_UPDATED',
          actionDescription: `${actor.fullName} updated student profile for ${updated.user.fullName}`,
          entityType: 'student_profile',
          entityId: studentId,
        },
      });

      return updated;
    });
  }

  async getStudentCredentials(actor: AuthenticatedUser, studentId: string) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Only Admin can view student passwords.');
    }
    const student = await this.prisma.studentProfile.findUnique({
      where: { id: studentId },
      include: {
        user: {
          select: {
            email: true,
            fullName: true,
            role: true,
            encryptedGeneratedPassword: true,
          },
        },
      },
    });
    if (!student) {
      throw new NotFoundException(`Student "${studentId}" not found.`);
    }
    const password = decryptGeneratedPassword(
      student.user.encryptedGeneratedPassword,
    );
    await this.prisma.activityLog.create({
      data: {
        actorUserId: actor.id,
        studentId: student.id,
        category: 'security',
        actionType: 'CREDENTIALS_VIEWED',
        actionDescription: `${actor.fullName} viewed generated credentials for ${student.user.fullName}`,
        entityType: 'student_profile',
        entityId: student.id,
      },
    });
    return {
      studentId: student.id,
      email: student.user.email,
      fullName: student.user.fullName,
      role: student.user.role,
      password,
      hasStoredPassword: Boolean(password),
    };
  }

  async archiveStudent(actor: AuthenticatedUser, studentId: string) {
    if (actor.role === UserRole.CURATOR) {
      await this.ownershipService.assertCanWriteStudent(actor, studentId, false);
    } else if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Only Admin or assigned Curator can archive students.');
    }

    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.studentProfile.findUnique({
        where: { id: studentId },
        include: { user: { select: { id: true, fullName: true } } },
      });

      if (!existing) {
        throw new NotFoundException(`Student profile "${studentId}" not found.`);
      }

      if (existing.archivedAt) {
        throw new ConflictException('Student is already archived.');
      }

      await tx.user.update({
        where: { id: existing.userId },
        data: {
          isActive: false,
          archivedAt: now,
        },
      });

      await tx.refreshToken.updateMany({
        where: { userId: existing.userId, revokedAt: null },
        data: {
          revokedAt: now,
          revokedReason: 'STUDENT_ARCHIVED',
        },
      });

      await tx.studentInvitation.updateMany({
        where: { studentId, status: InvitationStatus.PENDING },
        data: {
          status: InvitationStatus.REVOKED,
          revokedAt: now,
          revokedReason: 'STUDENT_ARCHIVED',
        },
      });

      const archived = await tx.studentProfile.update({
        where: { id: studentId },
        data: {
          status: StudentStatus.ARCHIVED,
          archivedAt: now,
        },
        include: {
          user: { select: SAFE_USER_SELECT },
        },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId,
          category: 'student',
          actionType: 'STUDENT_ARCHIVED',
          actionDescription: `${actor.fullName} archived student ${existing.user.fullName}`,
          entityType: 'student_profile',
          entityId: studentId,
        },
      });

      return archived;
    });
  }

  async assignPrimaryCurator(
    actor: AuthenticatedUser,
    studentId: string,
    dto: AssignPrimaryCuratorDto,
  ) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Only Admin can assign a Primary Curator.');
    }

    const now = new Date();
    const { assignment, curatorUserId, studentName, shouldInvite } =
      await this.prisma.$transaction(
      async (tx) => {
        const student = await tx.studentProfile.findUnique({
          where: { id: studentId },
          include: {
            user: {
              select: {
                id: true,
                fullName: true,
                isActive: true,
                passwordHash: true,
              },
            },
          },
        });

        if (!student || student.archivedAt) {
          throw new NotFoundException(`Active student "${studentId}" not found.`);
        }

        const curator = await this.validateCuratorAvailableForPrimary(
          tx,
          dto.curatorId,
        );

        const existingSameActive =
          await tx.curatorStudentAssignment.findFirst({
            where: {
              studentId,
              curatorId: dto.curatorId,
              isActive: true,
            },
          });

        if (
          existingSameActive &&
          existingSameActive.assignmentRole === CuratorAssignmentRole.PRIMARY
        ) {
          throw new ConflictException(
            'This curator is already the active Primary Curator for this student.',
          );
        }

        // If this curator was an active Secondary Curator, close that row first (preserving history)
        if (
          existingSameActive &&
          existingSameActive.assignmentRole === CuratorAssignmentRole.SECONDARY
        ) {
          await tx.curatorStudentAssignment.update({
            where: { id: existingSameActive.id },
            data: {
              isActive: false,
              unassignedAt: now,
              unassignReason: dto.reason || 'Promoted to Primary Curator',
            },
          });
        }

        // Deactivate any previous active Primary Curator (preserving full history)
        await tx.curatorStudentAssignment.updateMany({
          where: {
            studentId,
            assignmentRole: CuratorAssignmentRole.PRIMARY,
            isActive: true,
          },
          data: {
            isActive: false,
            unassignedAt: now,
            unassignReason: dto.reason || 'Primary curator changed',
          },
        });

        const created = await tx.curatorStudentAssignment.create({
          data: {
            studentId,
            curatorId: dto.curatorId,
            assignmentRole: CuratorAssignmentRole.PRIMARY,
            isActive: true,
            assignedAt: now,
            assignedById: actor.id,
          },
          include: {
            curator: {
              include: {
                user: { select: { id: true, fullName: true, email: true } },
              },
            },
          },
        });

        if (student.attentionReason === 'No curator assigned') {
          await tx.studentProfile.update({
            where: { id: studentId },
            data: { attentionReason: null },
          });
        }

        await tx.activityLog.create({
          data: {
            actorUserId: actor.id,
            studentId,
            curatorId: dto.curatorId,
            category: 'student',
            actionType: 'PRIMARY_CURATOR_ASSIGNED',
            actionDescription: `${actor.fullName} assigned ${curator.user.fullName} as Primary Curator for ${student.user.fullName}`,
            entityType: 'curator_student_assignment',
            entityId: created.id,
          },
        });

        const isPendingActivation =
          !student.user.isActive && !student.user.passwordHash;

        return {
          assignment: created,
          curatorUserId: curator.userId,
          studentName: student.user.fullName,
          shouldInvite: Boolean(
            dto.sendInvitationIfPending && isPendingActivation,
          ),
        };
      },
    );

    await this.notificationsService.dispatch({
      recipientUserId: curatorUserId,
      senderUserId: actor.id,
      eventType: NotificationEventType.NEW_PLAN_VERSION,
      title: `New primary student assigned: ${studentName}`,
      message: `${actor.fullName} assigned ${studentName} to you as Primary Curator.`,
      relatedEntityType: 'StudentProfile',
      relatedEntityId: studentId,
      targetHref: `/curator/students/${studentId}`,
      adminHref: `/admin/students/${studentId}`,
    });

    if (shouldInvite) {
      const invitation = await this.invitationsService.createAndSendInvitation(
        actor,
        studentId,
      );
      return { assignment, invitation };
    }

    return { assignment, invitation: null };
  }

  async assignSecondaryCurator(
    actor: AuthenticatedUser,
    studentId: string,
    dto: AssignSecondaryCuratorDto,
  ) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException(
        'Only Admin can assign a Secondary Curator.',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const student = await tx.studentProfile.findUnique({
        where: { id: studentId },
        include: { user: { select: { fullName: true } } },
      });
      if (!student || student.archivedAt) {
        throw new NotFoundException(`Active student "${studentId}" not found.`);
      }

      const curator = await tx.curatorProfile.findUnique({
        where: { id: dto.curatorId },
        include: { user: { select: { fullName: true, isActive: true } } },
      });
      if (
        !curator ||
        curator.archivedAt ||
        curator.status === CuratorStatus.INACTIVE ||
        !curator.user.isActive
      ) {
        throw new NotFoundException(
          `Active curator "${dto.curatorId}" not found.`,
        );
      }

      const duplicate = await tx.curatorStudentAssignment.findFirst({
        where: {
          studentId,
          curatorId: dto.curatorId,
          isActive: true,
        },
        select: { id: true, assignmentRole: true },
      });

      if (duplicate) {
        throw new ConflictException(
          `Curator is already actively assigned to this student as ${duplicate.assignmentRole}.`,
        );
      }

      const created = await tx.curatorStudentAssignment.create({
        data: {
          studentId,
          curatorId: dto.curatorId,
          assignmentRole: CuratorAssignmentRole.SECONDARY,
          isActive: true,
          assignedById: actor.id,
        },
        include: {
          curator: {
            include: {
              user: { select: { id: true, fullName: true, email: true } },
            },
          },
        },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId,
          curatorId: dto.curatorId,
          category: 'student',
          actionType: 'SECONDARY_CURATOR_ASSIGNED',
          actionDescription: `${actor.fullName} assigned ${curator.user.fullName} as Secondary Curator for ${student.user.fullName}`,
          entityType: 'curator_student_assignment',
          entityId: created.id,
        },
      });

      return created;
    });
  }

  async removeSecondaryCurator(
    actor: AuthenticatedUser,
    studentId: string,
    curatorId: string,
    reason?: string,
  ) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException(
        'Only Admin can remove a Secondary Curator.',
      );
    }

    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.curatorStudentAssignment.findFirst({
        where: {
          studentId,
          curatorId,
          assignmentRole: CuratorAssignmentRole.SECONDARY,
          isActive: true,
        },
      });

      if (!existing) {
        throw new NotFoundException(
          'Active Secondary Curator assignment not found for this student.',
        );
      }

      const updated = await tx.curatorStudentAssignment.update({
        where: { id: existing.id },
        data: {
          isActive: false,
          unassignedAt: now,
          unassignReason: reason || 'Secondary curator removed by Admin',
        },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId,
          curatorId,
          category: 'student',
          actionType: 'SECONDARY_CURATOR_REMOVED',
          actionDescription: `${actor.fullName} removed Secondary Curator assignment`,
          entityType: 'curator_student_assignment',
          entityId: updated.id,
        },
      });

      return updated;
    });
  }

  async getCuratorAssignmentHistory(
    actor: AuthenticatedUser,
    studentId: string,
  ) {
    await this.ownershipService.assertCanAccessStaffOnlyStudentData(
      actor,
      studentId,
      false,
    );

    return this.prisma.curatorStudentAssignment.findMany({
      where: { studentId },
      include: {
        curator: {
          include: {
            user: { select: { id: true, fullName: true, email: true } },
          },
        },
        assignedBy: {
          select: { id: true, fullName: true, email: true },
        },
      },
      orderBy: [{ isActive: 'desc' }, { assignedAt: 'desc' }],
    });
  }

  async restoreStudent(actor: AuthenticatedUser, studentId: string) {
    if (actor.role === UserRole.CURATOR) {
      if (!actor.curatorProfileId) {
        throw new ForbiddenException('Curator profile is not linked.');
      }
      const linked = await this.prisma.curatorStudentAssignment.findFirst({
        where: {
          studentId,
          curatorId: actor.curatorProfileId,
          assignmentRole: CuratorAssignmentRole.PRIMARY,
          isActive: true,
        },
        select: { id: true },
      });
      if (!linked) {
        throw new ForbiddenException('You can only restore your own assigned students.');
      }
    } else if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Only Admin or assigned Curator can restore archived students.');
    }
    const existing = await this.prisma.studentProfile.findUnique({
      where: { id: studentId },
      include: { user: { select: { id: true, fullName: true, passwordHash: true } } },
    });
    if (!existing) {
      throw new NotFoundException(`Student "${studentId}" not found.`);
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: existing.userId },
        data: {
          archivedAt: null,
          isActive: Boolean(existing.user.passwordHash),
        },
      });
      const restored = await tx.studentProfile.update({
        where: { id: studentId },
        data: { archivedAt: null, status: StudentStatus.ACTIVE },
        include: { user: { select: SAFE_USER_SELECT } },
      });
      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId,
          category: 'student',
          actionType: 'STUDENT_RESTORED',
          actionDescription: `${actor.fullName} restored student ${existing.user.fullName}`,
          entityType: 'student_profile',
          entityId: studentId,
        },
      });
      return restored;
    });
  }

  // ===========================================================================
  // STUDENT GROUPS & MEMBERSHIP HISTORY
  // ===========================================================================

  async listGroups(actor: AuthenticatedUser) {
    let allowedStudentIds: string[] | null = null;
    let curatorGroupIds: string[] | null = null;
    if (actor.role === UserRole.CURATOR) {
      if (!actor.curatorProfileId) return [];
      allowedStudentIds = await this.ownershipService.getAssignedStudentIds(
        actor.curatorProfileId,
        false,
      );
      const [memberGroups, createdLogs] = await Promise.all([
        allowedStudentIds.length > 0
          ? this.prisma.studentGroupMembership.findMany({
              where: { studentId: { in: allowedStudentIds }, leftAt: null },
              select: { groupId: true },
              distinct: ['groupId'],
            })
          : Promise.resolve([]),
        this.prisma.activityLog.findMany({
          where: {
            actorUserId: actor.id,
            category: 'group',
            actionType: 'STUDENT_GROUP_CREATED',
            entityType: 'student_group',
            entityId: { not: null },
          },
          select: { entityId: true },
        }),
      ]);
      curatorGroupIds = Array.from(
        new Set([
          ...memberGroups.map((m) => m.groupId),
          ...createdLogs.map((l) => l.entityId).filter((id): id is string => Boolean(id)),
        ]),
      );
      if (curatorGroupIds.length === 0) {
        return [];
      }
    }

    const groups = await this.prisma.studentGroup.findMany({
      where: {
        archivedAt: null,
        ...(curatorGroupIds ? { id: { in: curatorGroupIds } } : {}),
      },
      include: {
        memberships: {
          where: {
            leftAt: null,
            student: { archivedAt: null, status: StudentStatus.ACTIVE },
            ...(allowedStudentIds ? { studentId: { in: allowedStudentIds } } : {}),
          },
          include: {
            student: {
              select: {
                id: true,
                major: true,
                grade: true,
                targetCountry: true,
                user: { select: { id: true, fullName: true, email: true, initials: true } },
              },
            },
          },
          orderBy: { joinedAt: 'desc' },
        },
      },
      orderBy: { name: 'asc' },
    });

    return groups.map((g) => ({
      id: g.id,
      name: g.name,
      category: g.category || 'General',
      description: g.description,
      memberCount: g.memberships.length,
      members: g.memberships.map((m) => ({
        membershipId: m.id,
        studentId: m.studentId,
        joinedAt: m.joinedAt,
        isPrimary: m.isPrimary,
        fullName: m.student.user.fullName,
        email: m.student.user.email,
        initials: m.student.user.initials,
        major: m.student.major,
        grade: m.student.grade,
        targetCountry: m.student.targetCountry,
      })),
      createdAt: g.createdAt,
      updatedAt: g.updatedAt,
    }));
  }

  private async assertCanManageGroups(actor: AuthenticatedUser) {
    if (actor.role === UserRole.ADMIN) return;
    if (actor.role !== UserRole.CURATOR || !actor.curatorProfileId) {
      throw new ForbiddenException('Only Admin or active Primary Curators can manage student groups.');
    }
    const primaryCount = await this.prisma.curatorStudentAssignment.count({
      where: {
        curatorId: actor.curatorProfileId,
        assignmentRole: CuratorAssignmentRole.PRIMARY,
        isActive: true,
        student: { archivedAt: null },
      },
    });
    if (primaryCount === 0) {
      throw new ForbiddenException(
        'Only Admin or active Primary Curators with assigned students can create or edit student groups.',
      );
    }
  }

  async createGroup(
    actor: AuthenticatedUser,
    dto: { name: string; category?: string; description?: string },
  ) {
    await this.assertCanManageGroups(actor);
    const trimmed = dto.name.trim();
    const category = dto.category?.trim() || 'General';
    const existing = await this.prisma.studentGroup.findFirst({
      where: { name: { equals: trimmed, mode: 'insensitive' } },
    });
    if (existing) {
      throw new ConflictException(`Student group "${trimmed}" already exists.`);
    }

    return this.prisma.$transaction(async (tx) => {
      const created = await tx.studentGroup.create({
        data: {
          name: trimmed,
          category,
          description: dto.description?.trim() || null,
        },
      });
      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          curatorId: actor.curatorProfileId,
          category: 'group',
          actionType: 'STUDENT_GROUP_CREATED',
          actionDescription: `${actor.fullName} created student group "${created.name}" (${created.category})`,
          entityType: 'student_group',
          entityId: created.id,
        },
      });
      return created;
    });
  }

  async updateGroup(
    actor: AuthenticatedUser,
    groupId: string,
    dto: { name?: string; category?: string; description?: string },
  ) {
    await this.assertCanManageGroups(actor);
    const existing = await this.prisma.studentGroup.findFirst({
      where: { id: groupId, archivedAt: null },
    });
    if (!existing) {
      throw new NotFoundException(`Student group "${groupId}" not found.`);
    }
    if (actor.role === UserRole.CURATOR) {
      const createdLog = await this.prisma.activityLog.findFirst({
        where: {
          category: 'group',
          actionType: 'STUDENT_GROUP_CREATED',
          entityType: 'student_group',
          entityId: groupId,
        },
        select: { actorUserId: true },
      });
      if (!createdLog || createdLog.actorUserId !== actor.id) {
        throw new ForbiddenException(
          'Curators can only modify student groups they created.',
        );
      }
    }
    if (dto.name) {
      const dup = await this.prisma.studentGroup.findFirst({
        where: {
          id: { not: groupId },
          name: { equals: dto.name.trim(), mode: 'insensitive' },
        },
      });
      if (dup) {
        throw new ConflictException(
          `Student group "${dto.name.trim()}" already exists.`,
        );
      }
    }
    return this.prisma.studentGroup.update({
      where: { id: groupId },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.category !== undefined
          ? { category: dto.category.trim() || 'General' }
          : {}),
        ...(dto.description !== undefined
          ? { description: dto.description.trim() || null }
          : {}),
      },
    });
  }

  async deleteStudent(actor: AuthenticatedUser, studentId: string) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException(
        'Only Admin can permanently delete student accounts.',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.studentProfile.findUnique({
        where: { id: studentId },
        include: { user: { select: { id: true, fullName: true, email: true } } },
      });
      if (!existing) {
        throw new NotFoundException(`Student "${studentId}" not found.`);
      }

      const uid = existing.userId;

      await tx.reviewComment.deleteMany({
        where: {
          OR: [{ authorId: uid }, { assignment: { studentId } }],
        },
      });
      await tx.assignmentReview.deleteMany({
        where: { assignment: { studentId } },
      });
      await tx.assignmentSubmission.deleteMany({
        where: { studentId },
      });
      await tx.deadlineHistory.deleteMany({
        where: {
          OR: [
            { deadline: { studentId } },
            { assignment: { studentId } },
          ],
        },
      });
      await tx.deadline.deleteMany({ where: { studentId } });
      await tx.studentAssignment.deleteMany({ where: { studentId } });
      await tx.studentIssueHistory.deleteMany({
        where: { issue: { studentId } },
      });
      await tx.studentIssue.deleteMany({ where: { studentId } });
      await tx.curatorNote.deleteMany({ where: { studentId } });
      await tx.goalHistory.deleteMany({ where: { goal: { studentId } } });
      await tx.goal.deleteMany({ where: { studentId } });
      await tx.universityApplication.deleteMany({ where: { studentId } });
      await tx.academicRecordHistory.deleteMany({
        where: { record: { studentId } },
      });
      await tx.academicRecord.deleteMany({ where: { studentId } });
      await tx.studentSchool.deleteMany({ where: { studentId } });
      await tx.testScore.deleteMany({ where: { studentId } });
      await tx.studentActivity.deleteMany({ where: { studentId } });
      await tx.document.deleteMany({
        where: { OR: [{ studentId }, { uploadedById: uid }] },
      });
      await tx.studentGroupMembership.deleteMany({ where: { studentId } });
      await tx.studentInvitation.deleteMany({
        where: { OR: [{ studentId }, { userId: uid }] },
      });
      await tx.curatorStudentAssignment.deleteMany({ where: { studentId } });
      await tx.notification.deleteMany({
        where: { OR: [{ recipientUserId: uid }, { senderUserId: uid }] },
      });
      await tx.refreshToken.deleteMany({ where: { userId: uid } });
      await tx.activityLog.updateMany({
        where: { OR: [{ studentId }, { actorUserId: uid }] },
        data: { studentId: null, actorUserId: null },
      });

      await tx.studentProfile.delete({ where: { id: studentId } });
      await tx.user.delete({ where: { id: uid } });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          category: 'student',
          actionType: 'STUDENT_DELETED',
          actionDescription: `${actor.fullName} permanently deleted student ${existing.user.fullName} (${existing.user.email})`,
          entityType: 'student_profile',
          entityId: studentId,
        },
      });

      return { deleted: true, id: studentId };
    });
  }

  async archiveGroup(actor: AuthenticatedUser, groupId: string) {
    const existing = await this.prisma.studentGroup.findUnique({
      where: { id: groupId },
    });
    if (!existing) {
      throw new NotFoundException(`Student group "${groupId}" not found.`);
    }
    return this.prisma.studentGroup.update({
      where: { id: groupId },
      data: { archivedAt: new Date() },
    });
  }

  async addGroupMembers(
    actor: AuthenticatedUser,
    groupId: string,
    studentIds: string[],
  ) {
    const group = await this.prisma.studentGroup.findFirst({
      where: { id: groupId, archivedAt: null },
    });
    if (!group) {
      throw new NotFoundException(`Student group "${groupId}" not found.`);
    }

    const uniqueIds = Array.from(new Set(studentIds));
    for (const sid of uniqueIds) {
      await this.ownershipService.assertCanWriteStudent(actor, sid, false);
    }

    return this.prisma.$transaction(async (tx) => {
      let addedCount = 0;
      for (const sid of uniqueIds) {
        const existingActive = await tx.studentGroupMembership.findFirst({
          where: { groupId, studentId: sid, leftAt: null },
        });
        if (!existingActive) {
          await tx.studentGroupMembership.create({
            data: { groupId, studentId: sid, isPrimary: false },
          });
          addedCount += 1;
        }
      }
      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          curatorId: actor.curatorProfileId,
          category: 'group',
          actionType: 'STUDENT_GROUP_MEMBERS_ADDED',
          actionDescription: `${actor.fullName} added ${addedCount} student(s) to group "${group.name}"`,
          entityType: 'student_group',
          entityId: groupId,
        },
      });
      return { groupId, addedCount };
    });
  }

  async removeGroupMember(
    actor: AuthenticatedUser,
    groupId: string,
    studentId: string,
  ) {
    await this.ownershipService.assertCanWriteStudent(actor, studentId, false);
    const activeMembership = await this.prisma.studentGroupMembership.findFirst({
      where: { groupId, studentId, leftAt: null },
    });
    if (!activeMembership) {
      throw new NotFoundException('Active group membership not found.');
    }
    return this.prisma.studentGroupMembership.update({
      where: { id: activeMembership.id },
      data: { leftAt: new Date() },
    });
  }

  async getGroupHistory(actor: AuthenticatedUser, groupId: string) {
    const group = await this.prisma.studentGroup.findUnique({
      where: { id: groupId },
    });
    if (!group) {
      throw new NotFoundException(`Student group "${groupId}" not found.`);
    }

    let allowedIds: string[] | null = null;
    if (actor.role === UserRole.CURATOR) {
      if (!actor.curatorProfileId) return [];
      allowedIds = await this.ownershipService.getAssignedStudentIds(
        actor.curatorProfileId,
        false,
      );
    }

    return this.prisma.studentGroupMembership.findMany({
      where: {
        groupId,
        ...(allowedIds ? { studentId: { in: allowedIds } } : {}),
      },
      include: {
        student: {
          select: {
            id: true,
            user: { select: { fullName: true, email: true } },
          },
        },
      },
      orderBy: [{ joinedAt: 'desc' }],
    });
  }

  private async validateCuratorAvailableForPrimary(
    tx: Prisma.TransactionClient,
    curatorId: string,
  ) {
    const curator = await tx.curatorProfile.findUnique({
      where: { id: curatorId },
      include: {
        user: { select: { id: true, fullName: true, isActive: true } },
      },
    });

    if (
      !curator ||
      curator.archivedAt ||
      curator.status === CuratorStatus.INACTIVE ||
      !curator.user.isActive
    ) {
      throw new NotFoundException(`Active curator "${curatorId}" not found.`);
    }

    const activePrimaryCount = await tx.curatorStudentAssignment.count({
      where: {
        curatorId,
        assignmentRole: CuratorAssignmentRole.PRIMARY,
        isActive: true,
        student: { archivedAt: null },
      },
    });

    if (activePrimaryCount >= curator.capacity) {
      throw new ConflictException(
        `Curator "${curator.user.fullName}" has reached maximum primary capacity (${curator.capacity}).`,
      );
    }

    return curator;
  }
}
