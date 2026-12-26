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
  CuratorStatus,
  DigestFrequency,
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
import { PrismaService } from '../../prisma/prisma.service';
import { AuthService } from '../auth/auth.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PresenceService } from '../presence/presence.service';
import { AssignStudentsToCuratorDto } from './dto/assign-students-to-curator.dto';
import { CreateCuratorDto } from './dto/create-curator.dto';
import {
  CuratorSortField,
  ListCuratorsQueryDto,
  ListCuratorStudentsQueryDto,
} from './dto/list-curators-query.dto';
import { UpdateCuratorDto } from './dto/update-curator.dto';

const SAFE_CURATOR_USER_SELECT = {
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
export class CuratorsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ownershipService: OwnershipService,
    private readonly authService: AuthService,
    @Optional() private readonly notificationsService?: NotificationsService,
    @Optional() private readonly presenceService?: PresenceService,
  ) {}

  async createCurator(actor: AuthenticatedUser, dto: CreateCuratorDto) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Only Admin can create curator accounts.');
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
      throw new BadRequestException('Curator full name (or first & last name) is required.');
    }

    const hasCustomPassword = Boolean(dto.password && dto.password.trim().length > 0);
    const plainPassword = hasCustomPassword
      ? dto.password!.trim()
      : generateReadablePassword(dto.firstName || resolvedFullName);
    const passwordHash = await this.authService.hashPassword(plainPassword);
    const encryptedGeneratedPassword = !hasCustomPassword
      ? encryptGeneratedPassword(plainPassword)
      : null;

    return this.prisma.$transaction(async (tx) => {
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
          role: UserRole.CURATOR,
          fullName: resolvedFullName,
          initials: deriveInitials(resolvedFullName),
          phone: dto.phone ?? null,
          locale: dto.locale ?? SupportedLocale.EN,
          timezone,
          // Always allow login for initial activation flow; CuratorProfile starts as PENDING
          isActive: true,
          notificationPreference: {
            create: {
              newSubmissions: true,
              overdueAlerts: true,
              deadlineReminders: true,
              goalReviewRequests: true,
              assignmentUpdates: true,
              feedbackAlerts: true,
              digestFrequency: DigestFrequency.DAILY,
              emailEnabled: true,
              inAppEnabled: true,
            },
          },
        },
        select: SAFE_CURATOR_USER_SELECT,
      });

      const createdCurator = await tx.curatorProfile.create({
        data: {
          userId: createdUser.id,
          specialization: dto.specialization ?? null,
          region: dto.region ?? null,
          capacity: dto.capacity ?? 50,
          status: CuratorStatus.PENDING,
          activatedAt: null,
          bio: dto.bio ?? null,
        },
        include: {
          user: { select: SAFE_CURATOR_USER_SELECT },
        },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          curatorId: createdCurator.id,
          category: 'system',
          actionType: 'CURATOR_CREATED',
          actionDescription: `${actor.fullName} created curator ${createdUser.fullName}`,
          entityType: 'curator_profile',
          entityId: createdCurator.id,
        },
      });

      return {
        ...createdCurator,
        generatedCredentials: {
          email: createdUser.email,
          password: plainPassword,
          fullName: createdUser.fullName,
          role: UserRole.CURATOR,
        },
      };
    });
  }

  async activateSelf(actor: AuthenticatedUser) {
    if (actor.role !== UserRole.CURATOR || !actor.curatorProfileId) {
      throw new ForbiddenException('Only a curator can activate their own profile.');
    }

    const curatorId = actor.curatorProfileId;
    const now = new Date();

    const activated = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.curatorProfile.updateMany({
        where: {
          id: curatorId,
          userId: actor.id,
          status: CuratorStatus.PENDING,
          archivedAt: null,
        },
        data: {
          status: CuratorStatus.ACTIVE,
          activatedAt: now,
        },
      });

      if (claimed.count !== 1) {
        throw new ConflictException(
          'Curator profile is already active or cannot be activated.',
        );
      }

      await tx.user.update({
        where: { id: actor.id },
        data: { isActive: true, lastSeenAt: now },
      });

      const updated = await tx.curatorProfile.findUnique({
        where: { id: curatorId },
        include: { user: { select: SAFE_CURATOR_USER_SELECT } },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          curatorId,
          category: 'system',
          actionType: 'CURATOR_ACTIVATED',
          actionDescription: `${actor.fullName} activated their curator profile`,
          entityType: 'curator_profile',
          entityId: curatorId,
        },
      });

      return updated;
    });

    if (this.notificationsService && activated) {
      try {
        const admins = await this.prisma.user.findMany({
          where: { role: UserRole.ADMIN, isActive: true, archivedAt: null },
          select: { id: true },
        });
        for (const admin of admins) {
          await this.notificationsService.dispatch({
            recipientUserId: admin.id,
            senderUserId: actor.id,
            eventType: NotificationEventType.NEW_FEEDBACK,
            title: 'Curator Profile Activated',
            message: `${activated.user.fullName} (${activated.user.email}) confirmed activation and is now ACTIVE.`,
            relatedEntityType: 'curator_profile',
            relatedEntityId: curatorId,
            targetHref: '/admin/curators',
            adminHref: '/admin/curators',
            dedupeKey: `curator-activated:${curatorId}`,
          });
        }
      } catch {
        // Non-blocking notification
      }
    }

    return activated;
  }

  async findAll(actor: AuthenticatedUser, query: ListCuratorsQueryDto) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Only Admin can list all curators.');
    }

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const where: Prisma.CuratorProfileWhereInput = {};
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

    const orderBy: Prisma.CuratorProfileOrderByWithRelationInput =
      query.sortBy === CuratorSortField.FullName
        ? { user: { fullName: query.sortOrder } }
        : { [query.sortBy]: query.sortOrder };

    const [total, curators] = await Promise.all([
      this.prisma.curatorProfile.count({ where }),
      this.prisma.curatorProfile.findMany({
        where,
        skip,
        take: limit,
        orderBy,
        include: {
          user: { select: SAFE_CURATOR_USER_SELECT },
          studentAssignments: {
            where: { isActive: true, student: { archivedAt: null } },
            include: {
              student: {
                select: {
                  id: true,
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

    const curatorPresenceMap = this.presenceService
      ? await this.presenceService.computePresenceMap(curators.map((c) => c.user))
      : new Map();

    const enriched = curators.map(({ studentAssignments, ...curator }) => {
      const activePrimaryCount = studentAssignments.filter(
        (a) => a.assignmentRole === CuratorAssignmentRole.PRIMARY,
      ).length;
      const activeSecondaryCount = studentAssignments.filter(
        (a) => a.assignmentRole === CuratorAssignmentRole.SECONDARY,
      ).length;
      const activeStudentCount = studentAssignments.length;

      const progresses = studentAssignments.map((a) =>
        calculateWeightedGoalProgress(a.student.goals),
      );
      const averageStudentProgressPercent =
        progresses.length > 0
          ? Math.round(
              progresses.reduce((sum, val) => sum + val, 0) / progresses.length,
            )
          : 0;

      const workloadUtilizationPercent =
        curator.capacity > 0
          ? Math.round((activePrimaryCount / curator.capacity) * 100)
          : 0;

      return {
        ...curator,
        presence: curatorPresenceMap.get(curator.user.id) ?? null,
        workload: {
          activeStudentCount,
          activePrimaryCount,
          activeSecondaryCount,
          capacity: curator.capacity,
          workloadUtilizationPercent,
          averageStudentProgressPercent,
        },
      };
    });

    return buildPaginatedResponse(enriched, total, page, limit);
  }

  async findOneById(actor: AuthenticatedUser, curatorId: string) {
    this.ownershipService.assertCanAccessCurator(actor, curatorId);

    const curator = await this.prisma.curatorProfile.findUnique({
      where: { id: curatorId },
      include: {
        user: { select: SAFE_CURATOR_USER_SELECT },
        studentAssignments: {
          where: { isActive: true, student: { archivedAt: null } },
          include: {
            student: {
              include: {
                user: { select: SAFE_CURATOR_USER_SELECT },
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
      },
    });

    if (!curator) {
      throw new NotFoundException(`Curator profile "${curatorId}" not found.`);
    }

    const historicalAssignmentsCount =
      await this.prisma.curatorStudentAssignment.count({
        where: { curatorId, isActive: false },
      });

    const presenceMap = this.presenceService
      ? await this.presenceService.computePresenceMap([
          curator.user,
          ...curator.studentAssignments.map((a) => a.student.user),
        ])
      : new Map();

    const activeAssignments = curator.studentAssignments.map((assignment) => {
      const { goals, ...studentRest } = assignment.student;
      return {
        assignmentId: assignment.id,
        assignmentRole: assignment.assignmentRole,
        assignedAt: assignment.assignedAt,
        student: {
          ...studentRest,
          presence: presenceMap.get(studentRest.user.id) ?? null,
          weightedProgressPercent: calculateWeightedGoalProgress(goals),
        },
      };
    });

    const activePrimaryCount = activeAssignments.filter(
      (a) => a.assignmentRole === CuratorAssignmentRole.PRIMARY,
    ).length;
    const activeSecondaryCount = activeAssignments.filter(
      (a) => a.assignmentRole === CuratorAssignmentRole.SECONDARY,
    ).length;

    const averageStudentProgressPercent =
      activeAssignments.length > 0
        ? Math.round(
            activeAssignments.reduce(
              (sum, a) => sum + a.student.weightedProgressPercent,
              0,
            ) / activeAssignments.length,
          )
        : 0;

    return {
      ...curator,
      presence:
        actor.role === UserRole.ADMIN
          ? (presenceMap.get(curator.user.id) ?? null)
          : null,
      studentAssignments: activeAssignments,
      historicalAssignmentsCount,
      workload: {
        activeStudentCount: activeAssignments.length,
        activePrimaryCount,
        activeSecondaryCount,
        capacity: curator.capacity,
        workloadUtilizationPercent:
          curator.capacity > 0
            ? Math.round((activePrimaryCount / curator.capacity) * 100)
            : 0,
        averageStudentProgressPercent,
      },
    };
  }

  async updateCurator(
    actor: AuthenticatedUser,
    curatorId: string,
    dto: UpdateCuratorDto,
  ) {
    this.ownershipService.assertCanAccessCurator(actor, curatorId);

    if (dto.timezone && !isValidIanaTimezone(dto.timezone)) {
      throw new BadRequestException(`Invalid IANA timezone "${dto.timezone}".`);
    }

    if (actor.role !== UserRole.ADMIN) {
      if (
        dto.capacity !== undefined ||
        dto.status !== undefined ||
        dto.email !== undefined
      ) {
        throw new ForbiddenException(
          'Only Admin can change curator email, capacity, or account status.',
        );
      }
    }

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.curatorProfile.findUnique({
        where: { id: curatorId },
        include: { user: { select: { id: true, fullName: true, email: true } } },
      });
      if (!existing) {
        throw new NotFoundException(`Curator profile "${curatorId}" not found.`);
      }

      let emailChanged = false;
      const normalizedEmail =
        dto.email !== undefined ? dto.email.trim().toLowerCase() : undefined;
      if (
        actor.role === UserRole.ADMIN &&
        normalizedEmail &&
        normalizedEmail !== existing.user.email
      ) {
        const duplicateEmail = await tx.user.findFirst({
          where: { email: normalizedEmail, id: { not: existing.userId } },
          select: { id: true },
        });
        if (duplicateEmail) {
          throw new ConflictException(
            `A user account with email "${normalizedEmail}" already exists.`,
          );
        }
        emailChanged = true;
      }

      const userUpdate: Prisma.UserUpdateInput = {
        ...(emailChanged && normalizedEmail ? { email: normalizedEmail } : {}),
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
        ...(actor.role === UserRole.ADMIN && dto.status !== undefined
          ? { isActive: dto.status !== CuratorStatus.INACTIVE }
          : {}),
      };

      if (Object.keys(userUpdate).length > 0) {
        await tx.user.update({
          where: { id: existing.userId },
          data: userUpdate,
        });
      }

      if (
        emailChanged ||
        (actor.role === UserRole.ADMIN && dto.status === CuratorStatus.INACTIVE)
      ) {
        await tx.refreshToken.updateMany({
          where: { userId: existing.userId, revokedAt: null },
          data: {
            revokedAt: new Date(),
            revokedReason: emailChanged ? 'EMAIL_CHANGED' : 'CURATOR_DEACTIVATED',
          },
        });
      }

      const updated = await tx.curatorProfile.update({
        where: { id: curatorId },
        data: {
          ...(dto.specialization !== undefined
            ? { specialization: dto.specialization }
            : {}),
          ...(dto.region !== undefined ? { region: dto.region } : {}),
          ...(dto.bio !== undefined ? { bio: dto.bio } : {}),
          ...(actor.role === UserRole.ADMIN && dto.capacity !== undefined
            ? { capacity: dto.capacity }
            : {}),
          ...(actor.role === UserRole.ADMIN && dto.status !== undefined
            ? {
                status: dto.status,
                ...(dto.status === CuratorStatus.ACTIVE && !existing.activatedAt
                  ? { activatedAt: new Date() }
                  : {}),
              }
            : {}),
        },
        include: {
          user: { select: SAFE_CURATOR_USER_SELECT },
        },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          curatorId,
          category: 'system',
          actionType: 'CURATOR_UPDATED',
          actionDescription: `${actor.fullName} updated curator profile ${updated.user.fullName}`,
          entityType: 'curator_profile',
          entityId: curatorId,
        },
      });

      return updated;
    });
  }

  async archiveCurator(actor: AuthenticatedUser, curatorId: string) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Only Admin can archive curators.');
    }

    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.curatorProfile.findUnique({
        where: { id: curatorId },
        include: { user: { select: { id: true, fullName: true } } },
      });

      if (!existing) {
        throw new NotFoundException(`Curator profile "${curatorId}" not found.`);
      }

      if (existing.archivedAt) {
        throw new ConflictException('Curator is already archived.');
      }

      const activePrimaryLinks = await tx.curatorStudentAssignment.findMany({
        where: {
          curatorId,
          isActive: true,
          assignmentRole: CuratorAssignmentRole.PRIMARY,
        },
        select: { studentId: true },
      });

      // Preserve assignment history by marking active assignments inactive
      await tx.curatorStudentAssignment.updateMany({
        where: { curatorId, isActive: true },
        data: {
          isActive: false,
          unassignedAt: now,
          unassignReason: 'Curator archived by Admin',
        },
      });

      if (activePrimaryLinks.length > 0) {
        await tx.studentProfile.updateMany({
          where: {
            id: { in: activePrimaryLinks.map((l) => l.studentId) },
            OR: [{ attentionReason: null }, { attentionReason: '' }],
          },
          data: { attentionReason: 'No curator assigned' },
        });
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
          revokedReason: 'CURATOR_ARCHIVED',
        },
      });

      const archived = await tx.curatorProfile.update({
        where: { id: curatorId },
        data: {
          status: CuratorStatus.INACTIVE,
          archivedAt: now,
        },
        include: {
          user: { select: SAFE_CURATOR_USER_SELECT },
        },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          curatorId,
          category: 'system',
          actionType: 'CURATOR_ARCHIVED',
          actionDescription: `${actor.fullName} archived curator ${existing.user.fullName}`,
          entityType: 'curator_profile',
          entityId: curatorId,
        },
      });

      return archived;
    });
  }

  async assignStudents(
    actor: AuthenticatedUser,
    curatorId: string,
    dto: AssignStudentsToCuratorDto,
  ) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Only Admin can assign students to curators.');
    }

    const uniqueStudentIds = Array.from(new Set(dto.studentIds));
    const now = new Date();

    return this.prisma.$transaction(async (tx) => {
      const curator = await tx.curatorProfile.findUnique({
        where: { id: curatorId },
        include: { user: { select: { fullName: true, isActive: true } } },
      });

      if (
        !curator ||
        curator.archivedAt ||
        curator.status === CuratorStatus.INACTIVE ||
        curator.status === CuratorStatus.PENDING ||
        !curator.user.isActive
      ) {
        if (curator && curator.status === CuratorStatus.PENDING) {
          throw new ConflictException(
            'Curator profile is PENDING activation and cannot receive student assignments until activated.',
          );
        }
        throw new NotFoundException(`Active curator "${curatorId}" not found.`);
      }

      const students = await tx.studentProfile.findMany({
        where: {
          id: { in: uniqueStudentIds },
          archivedAt: null,
        },
        select: { id: true, attentionReason: true },
      });

      if (students.length !== uniqueStudentIds.length) {
        throw new NotFoundException(
          'One or more specified students do not exist or are archived.',
        );
      }

      if (dto.assignmentRole === CuratorAssignmentRole.PRIMARY) {
        const currentPrimaryCount = await tx.curatorStudentAssignment.count({
          where: {
            curatorId,
            assignmentRole: CuratorAssignmentRole.PRIMARY,
            isActive: true,
            student: { archivedAt: null },
          },
        });

        if (currentPrimaryCount + uniqueStudentIds.length > curator.capacity) {
          throw new ConflictException(
            `Assigning ${uniqueStudentIds.length} student(s) would exceed curator capacity (${curator.capacity}).`,
          );
        }
      }

      const createdAssignments = [];

      for (const student of students) {
        const existingActiveSamePair =
          await tx.curatorStudentAssignment.findFirst({
            where: {
              curatorId,
              studentId: student.id,
              isActive: true,
            },
          });

        if (dto.assignmentRole === CuratorAssignmentRole.SECONDARY) {
          if (existingActiveSamePair) {
            throw new ConflictException(
              `Curator is already actively assigned to student "${student.id}" as ${existingActiveSamePair.assignmentRole}.`,
            );
          }

          const created = await tx.curatorStudentAssignment.create({
            data: {
              curatorId,
              studentId: student.id,
              assignmentRole: CuratorAssignmentRole.SECONDARY,
              isActive: true,
              assignedAt: now,
              assignedById: actor.id,
            },
          });
          createdAssignments.push(created);
        } else {
          if (
            existingActiveSamePair &&
            existingActiveSamePair.assignmentRole ===
              CuratorAssignmentRole.PRIMARY
          ) {
            throw new ConflictException(
              `Curator is already the active Primary Curator for student "${student.id}".`,
            );
          }

          if (
            existingActiveSamePair &&
            existingActiveSamePair.assignmentRole ===
              CuratorAssignmentRole.SECONDARY
          ) {
            await tx.curatorStudentAssignment.update({
              where: { id: existingActiveSamePair.id },
              data: {
                isActive: false,
                unassignedAt: now,
                unassignReason: dto.reason || 'Promoted to Primary Curator',
              },
            });
          }

          await tx.curatorStudentAssignment.updateMany({
            where: {
              studentId: student.id,
              assignmentRole: CuratorAssignmentRole.PRIMARY,
              isActive: true,
            },
            data: {
              isActive: false,
              unassignedAt: now,
              unassignReason: dto.reason || 'Primary curator reassigned',
            },
          });

          const created = await tx.curatorStudentAssignment.create({
            data: {
              curatorId,
              studentId: student.id,
              assignmentRole: CuratorAssignmentRole.PRIMARY,
              isActive: true,
              assignedAt: now,
              assignedById: actor.id,
            },
          });
          createdAssignments.push(created);

          if (student.attentionReason === 'No curator assigned') {
            await tx.studentProfile.update({
              where: { id: student.id },
              data: { attentionReason: null },
            });
          }
        }
      }

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          curatorId,
          category: 'system',
          actionType: 'CURATOR_STUDENTS_ASSIGNED',
          actionDescription: `${actor.fullName} assigned ${createdAssignments.length} student(s) as ${dto.assignmentRole} to ${curator.user.fullName}`,
          entityType: 'curator_profile',
          entityId: curatorId,
        },
      });

      return {
        curatorId,
        assignmentRole: dto.assignmentRole,
        assignedCount: createdAssignments.length,
        assignments: createdAssignments,
      };
    });
  }

  async getAssignedStudents(
    actor: AuthenticatedUser,
    curatorId: string,
    query: ListCuratorStudentsQueryDto,
  ) {
    this.ownershipService.assertCanAccessCurator(actor, curatorId);

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    // Curators MUST ONLY see students currently assigned to them
    const includeHistory =
      actor.role === UserRole.ADMIN ? Boolean(query.includeHistory) : false;

    const where: Prisma.CuratorStudentAssignmentWhereInput = {
      curatorId,
      ...(includeHistory ? {} : { isActive: true, student: { archivedAt: null } }),
    };

    const [total, assignments] = await Promise.all([
      this.prisma.curatorStudentAssignment.count({ where }),
      this.prisma.curatorStudentAssignment.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ isActive: 'desc' }, { assignedAt: 'desc' }],
        include: {
          student: {
            include: {
              user: { select: SAFE_CURATOR_USER_SELECT },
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
        assignmentRole: assignment.assignmentRole,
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

  async getWorkload(actor: AuthenticatedUser, curatorId: string) {
    this.ownershipService.assertCanAccessCurator(actor, curatorId);

    const curator = await this.prisma.curatorProfile.findUnique({
      where: { id: curatorId },
      include: {
        user: { select: { id: true, fullName: true, email: true } },
        studentAssignments: {
          where: { isActive: true, student: { archivedAt: null } },
          include: {
            student: {
              select: {
                id: true,
                status: true,
                user: { select: { fullName: true, email: true } },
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

    if (!curator) {
      throw new NotFoundException(`Curator profile "${curatorId}" not found.`);
    }

    const assignedStudentIds = curator.studentAssignments.map(
      (a) => a.studentId,
    );

    const now = new Date();
    const curatorOwnedWhere = {
      studentId: { in: assignedStudentIds },
      archivedAt: null,
      OR: [
        { curatorId },
        { responsibleReviewerId: curator.user.id },
        { creatorRole: UserRole.CURATOR, assignedById: curator.user.id },
      ],
    };

    const [
      totalCreatedAssignments,
      pendingReviewsCount,
      acceptedAssignmentsCount,
      rejectedAssignmentsCount,
      overdueAssignmentsCount,
    ] =
      assignedStudentIds.length > 0
        ? await Promise.all([
            this.prisma.studentAssignment.count({
              where: curatorOwnedWhere,
            }),
            this.prisma.studentAssignment.count({
              where: {
                ...curatorOwnedWhere,
                status: {
                  in: [
                    AssignmentStatus.REQUIRES_CHECK,
                    AssignmentStatus.SUBMITTED,
                    AssignmentStatus.UNDER_REVIEW,
                  ],
                },
              },
            }),
            this.prisma.studentAssignment.count({
              where: {
                ...curatorOwnedWhere,
                status: AssignmentStatus.APPROVED,
              },
            }),
            this.prisma.studentAssignment.count({
              where: {
                ...curatorOwnedWhere,
                status: AssignmentStatus.NOT_ACCEPTED,
              },
            }),
            this.prisma.studentAssignment.count({
              where: {
                ...curatorOwnedWhere,
                AND: [
                  {
                    OR: [
                      { status: AssignmentStatus.OVERDUE },
                      {
                        currentDeadlineAt: { lt: now },
                        status: {
                          in: [
                            AssignmentStatus.ASSIGNED,
                            AssignmentStatus.IN_PROGRESS,
                            AssignmentStatus.REVISION_REQUIRED,
                          ],
                        },
                      },
                    ],
                  },
                ],
              },
            }),
          ])
        : [0, 0, 0, 0, 0];

    const students = curator.studentAssignments.map((a) => ({
      studentId: a.student.id,
      fullName: a.student.user.fullName,
      email: a.student.user.email,
      assignmentRole: a.assignmentRole,
      weightedProgressPercent: calculateWeightedGoalProgress(a.student.goals),
    }));

    const activePrimaryCount = students.filter(
      (s) => s.assignmentRole === CuratorAssignmentRole.PRIMARY,
    ).length;
    const activeSecondaryCount = students.filter(
      (s) => s.assignmentRole === CuratorAssignmentRole.SECONDARY,
    ).length;

    const averageStudentProgressPercent =
      students.length > 0
        ? Math.round(
            students.reduce((sum, s) => sum + s.weightedProgressPercent, 0) /
              students.length,
          )
        : 0;

    return {
      curatorId: curator.id,
      fullName: curator.user.fullName,
      email: curator.user.email,
      capacity: curator.capacity,
      activeStudentCount: students.length,
      activePrimaryCount,
      activeSecondaryCount,
      workloadUtilizationPercent:
        curator.capacity > 0
          ? Math.round((activePrimaryCount / curator.capacity) * 100)
          : 0,
      averageStudentProgressPercent,
      totalCreatedAssignments,
      pendingReviewsCount,
      acceptedAssignmentsCount,
      rejectedAssignmentsCount,
      overdueAssignmentsCount,
      students,
    };
  }

  async getCuratorCredentials(actor: AuthenticatedUser, curatorId: string) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Only Admin can view curator passwords.');
    }
    const curator = await this.prisma.curatorProfile.findUnique({
      where: { id: curatorId },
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
    if (!curator) {
      throw new NotFoundException(`Curator "${curatorId}" not found.`);
    }
    const password = decryptGeneratedPassword(
      curator.user.encryptedGeneratedPassword,
    );
    await this.prisma.activityLog.create({
      data: {
        actorUserId: actor.id,
        curatorId: curator.id,
        category: 'security',
        actionType: 'CREDENTIALS_VIEWED',
        actionDescription: `${actor.fullName} viewed generated credentials for curator ${curator.user.fullName}`,
        entityType: 'curator_profile',
        entityId: curator.id,
      },
    });
    return {
      curatorId: curator.id,
      email: curator.user.email,
      fullName: curator.user.fullName,
      role: curator.user.role,
      password,
      hasStoredPassword: Boolean(password),
    };
  }

  async restoreCurator(actor: AuthenticatedUser, curatorId: string) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Only Admin can restore archived curators.');
    }
    const existing = await this.prisma.curatorProfile.findUnique({
      where: { id: curatorId },
      include: { user: { select: { id: true, fullName: true } } },
    });
    if (!existing) {
      throw new NotFoundException(`Curator "${curatorId}" not found.`);
    }
    return this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: existing.userId },
        data: { archivedAt: null, isActive: true },
      });
      const restored = await tx.curatorProfile.update({
        where: { id: curatorId },
        data: { archivedAt: null, status: CuratorStatus.ACTIVE },
        include: { user: { select: SAFE_CURATOR_USER_SELECT } },
      });
      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          curatorId,
          category: 'system',
          actionType: 'CURATOR_RESTORED',
          actionDescription: `${actor.fullName} restored curator ${existing.user.fullName}`,
          entityType: 'curator_profile',
          entityId: curatorId,
        },
      });
      return restored;
    });
  }

  async deleteCurator(actor: AuthenticatedUser, curatorId: string) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Only Admin can permanently delete curators.');
    }

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.curatorProfile.findUnique({
        where: { id: curatorId },
        include: { user: { select: { id: true, fullName: true, email: true } } },
      });
      if (!existing) {
        throw new NotFoundException(`Curator "${curatorId}" not found.`);
      }

      const uid = existing.userId;

      await tx.curatorStudentAssignment.deleteMany({
        where: { OR: [{ curatorId }, { assignedById: uid }] },
      });
      await tx.goal.updateMany({
        where: { curatorId },
        data: { curatorId: null },
      });
      await tx.studentAssignment.updateMany({
        where: { curatorId },
        data: { curatorId: null },
      });
      await tx.reviewComment.deleteMany({ where: { authorId: uid } });
      await tx.assignmentReview.deleteMany({ where: { reviewerId: uid } });
      await tx.curatorNote.deleteMany({ where: { authorId: uid } });
      await tx.studentIssueHistory.deleteMany({ where: { changedById: uid } });
      await tx.studentIssue.deleteMany({ where: { reportedById: uid } });
      await tx.deadlineHistory.deleteMany({ where: { changedById: uid } });
      await tx.deadline.deleteMany({ where: { createdById: uid } });
      await tx.goalHistory.deleteMany({ where: { changedById: uid } });
      await tx.academicRecordHistory.updateMany({
        where: { changedById: uid },
        data: { changedById: actor.id },
      });
      await tx.goal.updateMany({
        where: { createdById: uid },
        data: { createdById: actor.id },
      });
      await tx.assignmentDistributionBatch.updateMany({
        where: { assignedById: uid },
        data: { assignedById: actor.id },
      });
      await tx.studentAssignment.updateMany({
        where: { assignedById: uid },
        data: { assignedById: actor.id },
      });
      await tx.assignmentTemplateVersion.updateMany({
        where: { createdById: uid },
        data: { createdById: actor.id },
      });
      await tx.assignmentTemplate.updateMany({
        where: { createdById: uid },
        data: { createdById: actor.id },
      });
      await tx.resource.updateMany({
        where: { createdById: uid },
        data: { createdById: actor.id },
      });
      await tx.document.updateMany({
        where: { uploadedById: uid },
        data: { uploadedById: actor.id },
      });
      await tx.notificationBroadcast.deleteMany({ where: { senderUserId: uid } });
      await tx.notification.deleteMany({
        where: { OR: [{ recipientUserId: uid }, { senderUserId: uid }] },
      });
      await tx.refreshToken.deleteMany({ where: { userId: uid } });
      await tx.activityLog.updateMany({
        where: { OR: [{ actorUserId: uid }, { curatorId }] },
        data: { actorUserId: null, curatorId: null },
      });

      await tx.curatorProfile.delete({ where: { id: curatorId } });
      await tx.user.delete({ where: { id: uid } });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          category: 'system',
          actionType: 'CURATOR_DELETED',
          actionDescription: `${actor.fullName} permanently deleted curator ${existing.user.fullName} (${existing.user.email})`,
          entityType: 'curator_profile',
          entityId: curatorId,
        },
      });

      return { deleted: true, id: curatorId };
    });
  }
}
