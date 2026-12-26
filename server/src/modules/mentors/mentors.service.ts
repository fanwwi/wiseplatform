import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  DigestFrequency,
  MentorStatus,
  NotificationEventType,
  Prisma,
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
import { NotificationsService } from '../notifications/notifications.service';
import { PresenceService } from '../presence/presence.service';
import { AssignStudentsToMentorDto } from './dto/assign-students-to-mentor.dto';
import { CreateMentorDto } from './dto/create-mentor.dto';
import {
  ListMentorsQueryDto,
  ListMentorStudentsQueryDto,
  MentorSortField,
} from './dto/list-mentors-query.dto';
import { UpdateMentorDto } from './dto/update-mentor.dto';

const SAFE_MENTOR_USER_SELECT = {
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
  lastSeenAt: true,
  archivedAt: true,
  createdAt: true,
} as const;

@Injectable()
export class MentorsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ownershipService: OwnershipService,
    @Optional() private readonly notificationsService?: NotificationsService,
    @Optional() private readonly presenceService?: PresenceService,
  ) {}

  async createMentor(actor: AuthenticatedUser, dto: CreateMentorDto) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Only Admin can create mentor accounts.');
    }

    const timezone = dto.timezone || 'Asia/Bishkek';
    if (!isValidIanaTimezone(timezone)) {
      throw new BadRequestException(`Invalid IANA timezone "${timezone}".`);
    }

    const resolvedFullName = (
      dto.fullName?.trim() ||
      [dto.firstName, dto.lastName].filter(Boolean).join(' ').trim()
    );
    if (!resolvedFullName) {
      throw new BadRequestException(
        'Mentor full name (or first & last name) is required.',
      );
    }

    const hasCustomPassword = Boolean(dto.password && dto.password.trim().length > 0);
    const plainPassword =
      dto.password?.trim() ||
      generateReadablePassword(dto.firstName || resolvedFullName);
    const passwordHash = await hashPasswordArgon2id(plainPassword);
    const encryptedGeneratedPassword = !hasCustomPassword
      ? encryptGeneratedPassword(plainPassword)
      : null;

    const initialStatus = dto.status ?? MentorStatus.PENDING;
    const now = new Date();

    const mentor = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.user.findUnique({
        where: { email: dto.email },
        select: { id: true },
      });

      if (existing) {
        throw new ConflictException(
          `A user account with email "${dto.email}" already exists.`,
        );
      }

      const createdUser = await tx.user.create({
        data: {
          email: dto.email,
          passwordHash,
          encryptedGeneratedPassword,
          role: UserRole.MENTOR,
          fullName: resolvedFullName,
          initials: deriveInitials(resolvedFullName),
          phone: dto.phone ?? null,
          locale: dto.locale ?? SupportedLocale.EN,
          timezone,
          isActive: initialStatus !== MentorStatus.INACTIVE,
          notificationPreference: {
            create: {
              newSubmissions: true,
              overdueAlerts: true,
              deadlineReminders: true,
              goalReviewRequests: true,
              assignmentUpdates: true,
              feedbackAlerts: true,
              digestFrequency: DigestFrequency.IMMEDIATE,
              emailEnabled: true,
              inAppEnabled: true,
            },
          },
        },
        select: SAFE_MENTOR_USER_SELECT,
      });

      const createdMentor = await tx.mentorProfile.create({
        data: {
          userId: createdUser.id,
          specialization: dto.specialization ?? null,
          region: dto.region ?? null,
          capacity: dto.capacity ?? 50,
          status: initialStatus,
          activatedAt: initialStatus === MentorStatus.ACTIVE ? now : null,
          bio: dto.bio ?? null,
        },
        include: {
          user: { select: SAFE_MENTOR_USER_SELECT },
        },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          mentorId: createdMentor.id,
          category: 'mentor',
          actionType: 'MENTOR_CREATED',
          actionDescription: `${actor.fullName} created mentor account for ${createdUser.fullName}`,
          entityType: 'mentor_profile',
          entityId: createdMentor.id,
        },
      });

      return createdMentor;
    });

    return {
      mentor,
      generatedCredentials: {
        email: mentor.user.email,
        password: plainPassword,
        fullName: mentor.user.fullName,
        role: UserRole.MENTOR,
      },
    };
  }

  async findAll(actor: AuthenticatedUser, query: ListMentorsQueryDto) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Only Admin can list all mentors.');
    }

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const where: Prisma.MentorProfileWhereInput = {};
    if (!query.includeArchived) {
      where.archivedAt = null;
    }
    if (query.status) {
      where.status = query.status;
    }
    if (query.region) {
      where.region = { contains: query.region, mode: 'insensitive' };
    }
    if (query.search && query.search.trim().length > 0) {
      const term = query.search.trim();
      where.OR = [
        { user: { fullName: { contains: term, mode: 'insensitive' } } },
        { user: { email: { contains: term, mode: 'insensitive' } } },
        { specialization: { contains: term, mode: 'insensitive' } },
        { region: { contains: term, mode: 'insensitive' } },
      ];
    }

    const orderBy: Prisma.MentorProfileOrderByWithRelationInput =
      query.sortBy === MentorSortField.FullName
        ? { user: { fullName: query.sortOrder } }
        : { [query.sortBy]: query.sortOrder };

    const [total, mentors] = await Promise.all([
      this.prisma.mentorProfile.count({ where }),
      this.prisma.mentorProfile.findMany({
        where,
        skip,
        take: limit,
        orderBy,
        include: {
          user: { select: SAFE_MENTOR_USER_SELECT },
          studentAssignments: {
            where: { isActive: true, student: { archivedAt: null } },
            include: {
              student: {
                select: {
                  id: true,
                  cachedProgressPercent: true,
                  goals: {
                    where: { archivedAt: null },
                    select: {
                      id: true,
                      weight: true,
                      status: true,
                      archivedAt: true,
                      milestones: {
                        where: { archivedAt: null },
                        select: {
                          id: true,
                          status: true,
                          archivedAt: true,
                          assignments: {
                            where: { archivedAt: null },
                            select: { id: true, status: true, archivedAt: true },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      }),
    ]);

    const presenceMap = this.presenceService
      ? await this.presenceService.computePresenceMap(mentors.map((m) => m.user))
      : new Map();

    const items = mentors.map((mentor) => {
      const activeStudentCount = mentor.studentAssignments.length;
      const avgProgress =
        activeStudentCount > 0
          ? Math.round(
              mentor.studentAssignments.reduce(
                (sum, a) => sum + calculateWeightedGoalProgress(a.student.goals),
                0,
              ) / activeStudentCount,
            )
          : 0;
      const utilizationPercent =
        mentor.capacity > 0
          ? Math.round((activeStudentCount / mentor.capacity) * 100)
          : 0;

      return {
        ...mentor,
        presence: presenceMap.get(mentor.user.id) ?? null,
        workload: {
          activeStudentCount,
          capacity: mentor.capacity,
          workloadUtilizationPercent: utilizationPercent,
          averageStudentProgressPercent: avgProgress,
        },
      };
    });

    return buildPaginatedResponse(items, total, page, limit);
  }

  async findOneById(actor: AuthenticatedUser, mentorId: string) {
    this.ownershipService.assertCanAccessMentor(actor, mentorId);

    const mentor = await this.prisma.mentorProfile.findUnique({
      where: { id: mentorId },
      include: {
        user: { select: SAFE_MENTOR_USER_SELECT },
        studentAssignments: {
          where: { isActive: true, student: { archivedAt: null } },
          include: {
            student: {
              include: {
                user: { select: SAFE_MENTOR_USER_SELECT },
                admissionCycle: true,
                goals: {
                  where: { archivedAt: null },
                  select: {
                    id: true,
                    weight: true,
                    status: true,
                    archivedAt: true,
                    milestones: {
                      where: { archivedAt: null },
                      select: {
                        id: true,
                        status: true,
                        archivedAt: true,
                        assignments: {
                          where: { archivedAt: null },
                          select: { id: true, status: true, archivedAt: true },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
          orderBy: { assignedAt: 'desc' },
        },
        activityLogs: {
          orderBy: { createdAt: 'desc' },
          take: 25,
          include: {
            actor: { select: { id: true, fullName: true, role: true } },
            student: {
              select: { id: true, user: { select: { fullName: true } } },
            },
          },
        },
      },
    });

    if (!mentor) {
      throw new NotFoundException(`Mentor profile "${mentorId}" not found.`);
    }

    const historicalCount = await this.prisma.mentorStudentAssignment.count({
      where: { mentorId, isActive: false },
    });

    const activeStudentCount = mentor.studentAssignments.length;
    const enrichedAssignments = mentor.studentAssignments.map((a) => {
      const { goals, ...studentRest } = a.student;
      return {
        ...a,
        student: {
          ...studentRest,
          weightedProgressPercent: calculateWeightedGoalProgress(goals),
        },
      };
    });
    const avgProgress =
      activeStudentCount > 0
        ? Math.round(
            enrichedAssignments.reduce(
              (sum, a) => sum + a.student.weightedProgressPercent,
              0,
            ) / activeStudentCount,
          )
        : 0;

    const presence =
      actor.role === UserRole.ADMIN && this.presenceService
        ? (await this.presenceService.computePresenceMap([mentor.user])).get(
            mentor.user.id,
          ) ?? null
        : undefined;

    return {
      ...mentor,
      ...(actor.role === UserRole.ADMIN ? { presence } : {}),
      studentAssignments: enrichedAssignments,
      historicalAssignmentsCount: historicalCount,
      workload: {
        activeStudentCount,
        capacity: mentor.capacity,
        workloadUtilizationPercent:
          mentor.capacity > 0
            ? Math.round((activeStudentCount / mentor.capacity) * 100)
            : 0,
        averageStudentProgressPercent: avgProgress,
      },
    };
  }

  async updateMentor(
    actor: AuthenticatedUser,
    mentorId: string,
    dto: UpdateMentorDto,
  ) {
    this.ownershipService.assertCanAccessMentor(actor, mentorId);

    if (dto.timezone && !isValidIanaTimezone(dto.timezone)) {
      throw new BadRequestException(`Invalid IANA timezone "${dto.timezone}".`);
    }

    if (actor.role !== UserRole.ADMIN) {
      if (
        dto.email !== undefined ||
        dto.capacity !== undefined ||
        dto.status !== undefined
      ) {
        throw new ForbiddenException(
          'Mentors cannot modify email, student capacity, or account status. Contact Admin.',
        );
      }
    }

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.mentorProfile.findUnique({
        where: { id: mentorId },
        include: { user: { select: { id: true, email: true, fullName: true } } },
      });

      if (!existing) {
        throw new NotFoundException(`Mentor profile "${mentorId}" not found.`);
      }

      if (dto.email && dto.email !== existing.user.email) {
        const emailConflict = await tx.user.findUnique({
          where: { email: dto.email },
          select: { id: true },
        });
        if (emailConflict && emailConflict.id !== existing.userId) {
          throw new ConflictException(
            `Email "${dto.email}" is already in use.`,
          );
        }
      }

      const now = new Date();
      const userUpdate: Prisma.UserUpdateInput = {
        ...(dto.email !== undefined ? { email: dto.email } : {}),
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
        ...(dto.status === MentorStatus.INACTIVE ? { isActive: false } : {}),
        ...(dto.status === MentorStatus.ACTIVE ? { isActive: true } : {}),
      };

      if (Object.keys(userUpdate).length > 0) {
        await tx.user.update({
          where: { id: existing.userId },
          data: userUpdate,
        });
      }

      if (
        dto.status === MentorStatus.INACTIVE ||
        (dto.email && dto.email !== existing.user.email)
      ) {
        await tx.refreshToken.updateMany({
          where: { userId: existing.userId, revokedAt: null },
          data: {
            revokedAt: now,
            revokedReason:
              dto.status === MentorStatus.INACTIVE
                ? 'MENTOR_DEACTIVATED'
                : 'EMAIL_CHANGED',
          },
        });
      }

      const updated = await tx.mentorProfile.update({
        where: { id: mentorId },
        data: {
          ...(dto.specialization !== undefined
            ? { specialization: dto.specialization }
            : {}),
          ...(dto.region !== undefined ? { region: dto.region } : {}),
          ...(dto.capacity !== undefined ? { capacity: dto.capacity } : {}),
          ...(dto.status !== undefined
            ? {
                status: dto.status,
                ...(dto.status === MentorStatus.ACTIVE && !existing.activatedAt
                  ? { activatedAt: now }
                  : {}),
              }
            : {}),
          ...(dto.bio !== undefined ? { bio: dto.bio } : {}),
        },
        include: {
          user: { select: SAFE_MENTOR_USER_SELECT },
        },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          mentorId,
          category: 'mentor',
          actionType: 'MENTOR_UPDATED',
          actionDescription: `${actor.fullName} updated mentor profile for ${updated.user.fullName}`,
          entityType: 'mentor_profile',
          entityId: mentorId,
        },
      });

      return updated;
    });
  }

  async activateMentor(actor: AuthenticatedUser, mentorId: string) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Only Admin can activate mentor accounts.');
    }

    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.mentorProfile.findUnique({
        where: { id: mentorId },
        include: { user: { select: { id: true, fullName: true } } },
      });

      if (!existing || existing.archivedAt) {
        throw new NotFoundException(`Mentor profile "${mentorId}" not found.`);
      }

      await tx.user.update({
        where: { id: existing.userId },
        data: { isActive: true },
      });

      const updated = await tx.mentorProfile.update({
        where: { id: mentorId },
        data: {
          status: MentorStatus.ACTIVE,
          activatedAt: existing.activatedAt ?? now,
        },
        include: { user: { select: SAFE_MENTOR_USER_SELECT } },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          mentorId,
          category: 'mentor',
          actionType: 'MENTOR_ACTIVATED',
          actionDescription: `${actor.fullName} activated mentor ${updated.user.fullName}`,
          entityType: 'mentor_profile',
          entityId: mentorId,
        },
      });

      return updated;
    });
  }

  async deactivateMentor(actor: AuthenticatedUser, mentorId: string) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Only Admin can deactivate mentor accounts.');
    }

    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.mentorProfile.findUnique({
        where: { id: mentorId },
        include: { user: { select: { id: true, fullName: true } } },
      });

      if (!existing || existing.archivedAt) {
        throw new NotFoundException(`Mentor profile "${mentorId}" not found.`);
      }

      await tx.user.update({
        where: { id: existing.userId },
        data: { isActive: false },
      });

      await tx.refreshToken.updateMany({
        where: { userId: existing.userId, revokedAt: null },
        data: {
          revokedAt: now,
          revokedReason: 'MENTOR_DEACTIVATED',
        },
      });

      const updated = await tx.mentorProfile.update({
        where: { id: mentorId },
        data: { status: MentorStatus.INACTIVE },
        include: { user: { select: SAFE_MENTOR_USER_SELECT } },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          mentorId,
          category: 'mentor',
          actionType: 'MENTOR_DEACTIVATED',
          actionDescription: `${actor.fullName} deactivated mentor ${updated.user.fullName}`,
          entityType: 'mentor_profile',
          entityId: mentorId,
        },
      });

      return updated;
    });
  }

  async activateSelf(actor: AuthenticatedUser) {
    if (actor.role !== UserRole.MENTOR || !actor.mentorProfileId) {
      throw new ForbiddenException(
        'Only a mentor account can activate its own profile.',
      );
    }

    const mentorId = actor.mentorProfileId;
    const now = new Date();

    const updated = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.mentorProfile.updateMany({
        where: {
          id: mentorId,
          status: MentorStatus.PENDING,
          archivedAt: null,
        },
        data: {
          status: MentorStatus.ACTIVE,
          activatedAt: now,
        },
      });

      if (claimed.count === 0) {
        const existing = await tx.mentorProfile.findUnique({
          where: { id: mentorId },
          select: { status: true, archivedAt: true },
        });
        if (!existing || existing.archivedAt) {
          throw new NotFoundException('Mentor profile not found.');
        }
        throw new ConflictException(
          `Mentor profile cannot be activated from status "${existing.status}".`,
        );
      }

      const fresh = await tx.mentorProfile.findUniqueOrThrow({
        where: { id: mentorId },
        include: { user: { select: SAFE_MENTOR_USER_SELECT } },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          mentorId,
          category: 'mentor',
          actionType: 'MENTOR_ACTIVATED',
          actionDescription: `${fresh.user.fullName} activated their mentor profile`,
          entityType: 'mentor_profile',
          entityId: mentorId,
        },
      });

      return fresh;
    });

    if (this.notificationsService) {
      const admins = await this.prisma.user.findMany({
        where: { role: UserRole.ADMIN, isActive: true, archivedAt: null },
        select: { id: true },
      });
      await Promise.all(
        admins.map((admin) =>
          this.notificationsService!.dispatch({
            recipientUserId: admin.id,
            senderUserId: actor.id,
            eventType: NotificationEventType.NEW_PLAN_VERSION,
            title: `Mentor activated: ${updated.user.fullName}`,
            message: `${updated.user.fullName} confirmed and activated their mentor profile and is now available for student assignments.`,
            relatedEntityType: 'MentorProfile',
            relatedEntityId: mentorId,
            targetHref: `/admin/mentors/${mentorId}`,
            adminHref: `/admin/mentors/${mentorId}`,
          }),
        ),
      );
    }

    return updated;
  }

  async getMentorCredentials(actor: AuthenticatedUser, mentorId: string) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Only Admin can view mentor passwords.');
    }

    const mentor = await this.prisma.mentorProfile.findUnique({
      where: { id: mentorId },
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

    if (!mentor) {
      throw new NotFoundException(`Mentor "${mentorId}" not found.`);
    }

    const password = decryptGeneratedPassword(
      mentor.user.encryptedGeneratedPassword,
    );

    await this.prisma.activityLog.create({
      data: {
        actorUserId: actor.id,
        mentorId: mentor.id,
        category: 'security',
        actionType: 'CREDENTIALS_VIEWED',
        actionDescription: `${actor.fullName} viewed generated credentials for mentor ${mentor.user.fullName}`,
        entityType: 'mentor_profile',
        entityId: mentor.id,
      },
    });

    return {
      mentorId: mentor.id,
      email: mentor.user.email,
      fullName: mentor.user.fullName,
      role: mentor.user.role,
      password,
      hasStoredPassword: Boolean(password),
    };
  }

  async assignStudents(
    actor: AuthenticatedUser,
    mentorId: string,
    dto: AssignStudentsToMentorDto,
  ) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Only Admin can assign students to mentors.');
    }

    const uniqueStudentIds = Array.from(new Set(dto.studentIds));
    const now = new Date();

    const { results, mentorUserId } = await this.prisma.$transaction(
      async (tx) => {
        const mentor = await tx.mentorProfile.findUnique({
          where: { id: mentorId },
          include: { user: { select: { id: true, fullName: true, isActive: true } } },
        });

        if (!mentor || mentor.archivedAt) {
          throw new NotFoundException(`Mentor "${mentorId}" not found.`);
        }
        if (mentor.status === MentorStatus.PENDING) {
          throw new ConflictException(
            'Mentor profile is PENDING activation and cannot be assigned students yet.',
          );
        }
        if (mentor.status === MentorStatus.INACTIVE || !mentor.user.isActive) {
          throw new ConflictException(
            'Inactive mentor cannot be assigned students.',
          );
        }

        const students = await tx.studentProfile.findMany({
          where: { id: { in: uniqueStudentIds }, archivedAt: null },
          include: { user: { select: { id: true, fullName: true } } },
        });

        if (students.length !== uniqueStudentIds.length) {
          throw new NotFoundException(
            'One or more specified students were not found or are archived.',
          );
        }

        const existingForThisMentor = await tx.mentorStudentAssignment.findMany({
          where: {
            mentorId,
            studentId: { in: uniqueStudentIds },
            isActive: true,
          },
          select: { studentId: true },
        });
        const alreadyAssignedSet = new Set(
          existingForThisMentor.map((r) => r.studentId),
        );

        const currentActiveCount = await tx.mentorStudentAssignment.count({
          where: {
            mentorId,
            isActive: true,
            student: { archivedAt: null },
          },
        });
        const newAssignmentsNeeded = uniqueStudentIds.filter(
          (sid) => !alreadyAssignedSet.has(sid),
        ).length;

        if (currentActiveCount + newAssignmentsNeeded > mentor.capacity) {
          throw new ConflictException(
            `Assigning ${newAssignmentsNeeded} student(s) would exceed mentor capacity (${currentActiveCount}/${mentor.capacity}).`,
          );
        }

        const createdAssignments = [];

        for (const student of students) {
          if (alreadyAssignedSet.has(student.id)) {
            continue;
          }

          // Close any previous active mentor assignment for this student (preserving history)
          // IMPORTANT: Curator assignments are completely independent and NEVER modified.
          await tx.mentorStudentAssignment.updateMany({
            where: {
              studentId: student.id,
              isActive: true,
            },
            data: {
              isActive: false,
              unassignedAt: now,
              unassignReason: dto.reason || 'Reassigned to another mentor',
            },
          });

          const created = await tx.mentorStudentAssignment.create({
            data: {
              mentorId,
              studentId: student.id,
              isActive: true,
              assignedAt: now,
              assignedById: actor.id,
            },
            include: {
              student: {
                include: {
                  user: { select: { id: true, fullName: true, email: true } },
                },
              },
            },
          });

          await tx.activityLog.create({
            data: {
              actorUserId: actor.id,
              studentId: student.id,
              mentorId,
              category: 'mentor',
              actionType: 'MENTOR_ASSIGNED',
              actionDescription: `${actor.fullName} assigned ${student.user.fullName} to mentor ${mentor.user.fullName}`,
              entityType: 'mentor_student_assignment',
              entityId: created.id,
            },
          });

          createdAssignments.push(created);
        }

        return {
          results: createdAssignments,
          mentorUserId: mentor.userId,
        };
      },
    );

    if (this.notificationsService && results.length > 0) {
      await Promise.all(
        results.map((assignment) =>
          this.notificationsService!.dispatch({
            recipientUserId: mentorUserId,
            senderUserId: actor.id,
            eventType: NotificationEventType.NEW_PLAN_VERSION,
            title: `New student assigned: ${assignment.student.user.fullName}`,
            message: `${actor.fullName} assigned ${assignment.student.user.fullName} to your mentorship roster.`,
            relatedEntityType: 'StudentProfile',
            relatedEntityId: assignment.studentId,
            targetHref: `/mentor/students/${assignment.studentId}`,
            adminHref: `/admin/students/${assignment.studentId}`,
          }),
        ),
      );
    }

    return {
      assignedCount: results.length,
      assignments: results,
    };
  }

  async unassignStudent(
    actor: AuthenticatedUser,
    mentorId: string,
    studentId: string,
    reason?: string,
  ) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException(
        'Only Admin can remove students from a mentor.',
      );
    }

    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.mentorStudentAssignment.findFirst({
        where: { mentorId, studentId, isActive: true },
        include: {
          mentor: { include: { user: { select: { fullName: true } } } },
          student: { include: { user: { select: { fullName: true } } } },
        },
      });

      if (!existing) {
        throw new NotFoundException(
          'Active mentor assignment for this student was not found.',
        );
      }

      const updated = await tx.mentorStudentAssignment.update({
        where: { id: existing.id },
        data: {
          isActive: false,
          unassignedAt: now,
          unassignReason: reason || 'Removed by Admin',
        },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId,
          mentorId,
          category: 'mentor',
          actionType: 'MENTOR_UNASSIGNED',
          actionDescription: `${actor.fullName} removed ${existing.student.user.fullName} from mentor ${existing.mentor.user.fullName}`,
          entityType: 'mentor_student_assignment',
          entityId: existing.id,
        },
      });

      return updated;
    });
  }

  async getAssignedStudents(
    actor: AuthenticatedUser,
    mentorId: string,
    query: ListMentorStudentsQueryDto,
  ) {
    this.ownershipService.assertCanAccessMentor(actor, mentorId);

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    // Mentors MUST ONLY see students currently assigned to them
    const includeHistory =
      actor.role === UserRole.ADMIN ? Boolean(query.includeHistory) : false;

    const where: Prisma.MentorStudentAssignmentWhereInput = {
      mentorId,
      ...(includeHistory ? {} : { isActive: true, student: { archivedAt: null } }),
    };

    const [total, assignments] = await Promise.all([
      this.prisma.mentorStudentAssignment.count({ where }),
      this.prisma.mentorStudentAssignment.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ isActive: 'desc' }, { assignedAt: 'desc' }],
        include: {
          student: {
            include: {
              user: { select: SAFE_MENTOR_USER_SELECT },
              admissionCycle: true,
              groupMemberships: {
                where: { leftAt: null, group: { archivedAt: null } },
                include: {
                  group: {
                    include: {
                      parentGroup: {
                        select: { id: true, name: true, color: true, category: true },
                      },
                    },
                  },
                },
                orderBy: [{ isPrimary: 'desc' }, { joinedAt: 'asc' }],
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
              mentorAssignments: {
                where: { isActive: true },
                include: {
                  mentor: {
                    include: {
                      user: { select: { id: true, fullName: true, email: true } },
                    },
                  },
                },
              },
              goals: {
                where: { archivedAt: null },
                select: {
                  id: true,
                  weight: true,
                  status: true,
                  archivedAt: true,
                  milestones: {
                    where: { archivedAt: null },
                    select: {
                      id: true,
                      status: true,
                      archivedAt: true,
                      assignments: {
                        where: { archivedAt: null },
                        select: { id: true, status: true, archivedAt: true },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      }),
    ]);

    const studentPresenceMap = this.presenceService
      ? await this.presenceService.computePresenceMap(
          assignments.map((a) => a.student.user),
        )
      : new Map();

    const data = assignments.map((assignment) => {
      const { goals, ...student } = assignment.student;
      return {
        assignmentId: assignment.id,
        isActive: assignment.isActive,
        assignedAt: assignment.assignedAt,
        unassignedAt: assignment.unassignedAt,
        unassignReason: assignment.unassignReason,
        student: {
          ...student,
          parentPhone: undefined,
          presence: studentPresenceMap.get(student.user.id) ?? null,
          weightedProgressPercent: calculateWeightedGoalProgress(goals),
        },
      };
    });

    return buildPaginatedResponse(data, total, page, limit);
  }

  async getWorkload(actor: AuthenticatedUser, mentorId: string) {
    this.ownershipService.assertCanAccessMentor(actor, mentorId);

    const mentor = await this.prisma.mentorProfile.findUnique({
      where: { id: mentorId },
      include: {
        user: { select: { id: true, fullName: true, email: true } },
        studentAssignments: {
          where: { isActive: true, student: { archivedAt: null } },
          include: {
            student: {
              select: {
                id: true,
                status: true,
                cachedProgressPercent: true,
                roadmapUrl: true,
                user: { select: { fullName: true } },
                goals: {
                  where: { archivedAt: null },
                  select: {
                    id: true,
                    weight: true,
                    status: true,
                    archivedAt: true,
                    milestones: {
                      where: { archivedAt: null },
                      select: {
                        id: true,
                        status: true,
                        archivedAt: true,
                        assignments: {
                          where: { archivedAt: null },
                          select: { id: true, status: true, archivedAt: true },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!mentor) {
      throw new NotFoundException(`Mentor "${mentorId}" not found.`);
    }

    const assignedStudentIds = mentor.studentAssignments.map((a) => a.studentId);
    const now = new Date();
    const mentorOwnedWhere = {
      studentId: { in: assignedStudentIds },
      archivedAt: null,
      OR: [
        { mentorId },
        { responsibleReviewerId: mentor.user.id },
        { creatorRole: UserRole.MENTOR, assignedById: mentor.user.id },
      ],
    };

    const [
      totalCreatedAssignments,
      pendingReviewsCount,
      acceptedAssignmentsCount,
      rejectedAssignmentsCount,
      overdueAssignmentsCount,
      upcomingMeetingsCount,
    ] =
      assignedStudentIds.length > 0
        ? await Promise.all([
            this.prisma.studentAssignment.count({
              where: mentorOwnedWhere,
            }),
            this.prisma.studentAssignment.count({
              where: {
                ...mentorOwnedWhere,
                status: { in: ['SUBMITTED', 'UNDER_REVIEW', 'REQUIRES_CHECK'] },
              },
            }),
            this.prisma.studentAssignment.count({
              where: {
                ...mentorOwnedWhere,
                status: 'APPROVED',
              },
            }),
            this.prisma.studentAssignment.count({
              where: {
                ...mentorOwnedWhere,
                status: 'NOT_ACCEPTED',
              },
            }),
            this.prisma.studentAssignment.count({
              where: {
                ...mentorOwnedWhere,
                AND: [
                  {
                    OR: [
                      { status: 'OVERDUE' },
                      {
                        currentDeadlineAt: { lt: now },
                        status: {
                          in: ['ASSIGNED', 'IN_PROGRESS', 'REVISION_REQUIRED'],
                        },
                      },
                    ],
                  },
                ],
              },
            }),
            this.prisma.meeting.count({
              where: {
                mentorId,
                archivedAt: null,
                status: { in: ['SCHEDULED', 'RESCHEDULED'] },
                scheduledStartAt: { gte: now },
              },
            }),
          ])
        : [0, 0, 0, 0, 0, 0];

    const studentsBreakdown = mentor.studentAssignments.map((a) => ({
      studentId: a.studentId,
      fullName: a.student.user.fullName,
      status: a.student.status,
      roadmapUrl: a.student.roadmapUrl ?? null,
      progressPercent: calculateWeightedGoalProgress(a.student.goals),
    }));

    const activeStudentCount = studentsBreakdown.length;
    const averageStudentProgressPercent =
      activeStudentCount > 0
        ? Math.round(
            studentsBreakdown.reduce((sum, s) => sum + s.progressPercent, 0) /
              activeStudentCount,
          )
        : 0;

    return {
      mentorId: mentor.id,
      mentorName: mentor.user.fullName,
      status: mentor.status,
      capacity: mentor.capacity,
      activeStudentCount,
      workloadUtilizationPercent:
        mentor.capacity > 0
          ? Math.round((activeStudentCount / mentor.capacity) * 100)
          : 0,
      averageStudentProgressPercent,
      totalCreatedAssignments,
      pendingReviewsCount,
      acceptedAssignmentsCount,
      rejectedAssignmentsCount,
      overdueAssignmentsCount,
      upcomingMeetingsCount,
      students: studentsBreakdown,
    };
  }

  async archiveMentor(actor: AuthenticatedUser, mentorId: string) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Only Admin can archive mentors.');
    }

    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.mentorProfile.findUnique({
        where: { id: mentorId },
        include: { user: { select: { id: true, fullName: true } } },
      });

      if (!existing) {
        throw new NotFoundException(`Mentor "${mentorId}" not found.`);
      }
      if (existing.archivedAt) {
        throw new ConflictException('Mentor is already archived.');
      }

      await tx.mentorStudentAssignment.updateMany({
        where: { mentorId, isActive: true },
        data: {
          isActive: false,
          unassignedAt: now,
          unassignReason: 'Mentor archived by Admin',
        },
      });

      await tx.user.update({
        where: { id: existing.userId },
        data: { isActive: false, archivedAt: now },
      });

      await tx.refreshToken.updateMany({
        where: { userId: existing.userId, revokedAt: null },
        data: { revokedAt: now, revokedReason: 'MENTOR_ARCHIVED' },
      });

      const archived = await tx.mentorProfile.update({
        where: { id: mentorId },
        data: {
          status: MentorStatus.INACTIVE,
          archivedAt: now,
        },
        include: { user: { select: SAFE_MENTOR_USER_SELECT } },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          mentorId,
          category: 'mentor',
          actionType: 'MENTOR_ARCHIVED',
          actionDescription: `${actor.fullName} archived mentor ${existing.user.fullName}`,
          entityType: 'mentor_profile',
          entityId: mentorId,
        },
      });

      return archived;
    });
  }

  async restoreMentor(actor: AuthenticatedUser, mentorId: string) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Only Admin can restore mentors.');
    }

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.mentorProfile.findUnique({
        where: { id: mentorId },
        include: { user: { select: { id: true, fullName: true } } },
      });

      if (!existing) {
        throw new NotFoundException(`Mentor "${mentorId}" not found.`);
      }
      if (!existing.archivedAt) {
        throw new ConflictException('Mentor is not archived.');
      }

      await tx.user.update({
        where: { id: existing.userId },
        data: { isActive: true, archivedAt: null },
      });

      const restored = await tx.mentorProfile.update({
        where: { id: mentorId },
        data: {
          status: MentorStatus.ACTIVE,
          activatedAt: existing.activatedAt ?? new Date(),
          archivedAt: null,
        },
        include: { user: { select: SAFE_MENTOR_USER_SELECT } },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          mentorId,
          category: 'mentor',
          actionType: 'MENTOR_RESTORED',
          actionDescription: `${actor.fullName} restored mentor ${existing.user.fullName}`,
          entityType: 'mentor_profile',
          entityId: mentorId,
        },
      });

      return restored;
    });
  }

  async deleteMentor(actor: AuthenticatedUser, mentorId: string) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException(
        'Only Admin can permanently delete a mentor.',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.mentorProfile.findUnique({
        where: { id: mentorId },
        include: { user: { select: { id: true, fullName: true, email: true } } },
      });

      if (!existing) {
        throw new NotFoundException(`Mentor "${mentorId}" not found.`);
      }

      const uid = existing.userId;

      await tx.mentorStudentAssignment.deleteMany({ where: { mentorId } });
      await tx.mentorAvailability.deleteMany({ where: { mentorId } });
      await tx.meeting.deleteMany({ where: { mentorId } });
      await tx.activityLog.updateMany({
        where: { mentorId },
        data: { mentorId: null },
      });

      // Reassign authored educational entities to deleting Admin so student data is preserved
      await tx.goal.updateMany({ where: { mentorId }, data: { mentorId: null } });
      await tx.goalMilestone.updateMany({ where: { mentorId }, data: { mentorId: null } });
      await tx.goalMilestone.updateMany({ where: { createdById: uid }, data: { createdById: null } });
      await tx.studentRequest.updateMany({ where: { mentorId }, data: { mentorId: null } });
      await tx.testScore.updateMany({ where: { createdById: uid }, data: { createdById: null } });
      await tx.studentAssignment.updateMany({ where: { mentorId }, data: { mentorId: null } });
      await tx.goal.updateMany({ where: { createdById: uid }, data: { createdById: actor.id } });
      await tx.goal.updateMany({ where: { confirmedById: uid }, data: { confirmedById: null } });
      await tx.goalHistory.updateMany({ where: { changedById: uid }, data: { changedById: actor.id } });
      await tx.academicRecordHistory.updateMany({ where: { changedById: uid }, data: { changedById: actor.id } });
      await tx.assignmentTemplate.updateMany({ where: { createdById: uid }, data: { createdById: actor.id } });
      await tx.assignmentTemplateVersion.updateMany({ where: { createdById: uid }, data: { createdById: actor.id } });
      await tx.assignmentDistributionBatch.updateMany({ where: { assignedById: uid }, data: { assignedById: actor.id } });
      await tx.studentAssignment.updateMany({ where: { assignedById: uid }, data: { assignedById: actor.id } });
      await tx.assignmentReview.deleteMany({ where: { reviewerId: uid } });
      await tx.reviewComment.deleteMany({ where: { authorId: uid } });
      await tx.deadline.updateMany({ where: { createdById: uid }, data: { createdById: actor.id } });
      await tx.deadlineHistory.updateMany({ where: { changedById: uid }, data: { changedById: actor.id } });
      await tx.document.updateMany({ where: { uploadedById: uid }, data: { uploadedById: actor.id } });
      await tx.resource.updateMany({ where: { createdById: uid }, data: { createdById: actor.id } });
      await tx.notification.deleteMany({ where: { recipientUserId: uid } });
      await tx.notificationBroadcast.updateMany({ where: { senderUserId: uid }, data: { senderUserId: actor.id } });
      await tx.studentIssue.updateMany({ where: { reportedById: uid }, data: { reportedById: actor.id } });
      await tx.studentIssueHistory.updateMany({ where: { changedById: uid }, data: { changedById: actor.id } });
      await tx.curatorNote.deleteMany({ where: { authorId: uid } });
      await tx.milestoneReview.updateMany({ where: { actorId: uid }, data: { actorId: actor.id } });
      await tx.meeting.updateMany({ where: { createdById: uid }, data: { createdById: actor.id } });

      await tx.mentorProfile.delete({ where: { id: mentorId } });
      await tx.user.delete({ where: { id: uid } });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          category: 'mentor',
          actionType: 'MENTOR_DELETED',
          actionDescription: `${actor.fullName} permanently deleted mentor ${existing.user.fullName} (${existing.user.email})`,
          entityType: 'mentor_profile',
          entityId: mentorId,
        },
      });

      return { deleted: true, mentorId };
    });
  }
}
