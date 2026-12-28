import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  AdmissionCycleStatus,
  CuratorAssignmentRole,
  CuratorStatus,
  DigestFrequency,
  MentorStatus,
  NotificationEventType,
  Prisma,
  StudentRequestStatus,
  StudentStatus,
  SupportedLocale,
  UserRole,
} from '@prisma/client';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { OwnershipService } from '../../common/services/ownership.service';
import { StudentWorkTrackerService } from '../../common/services/student-work-tracker.service';
import { isValidIanaTimezone } from '../../common/utils/date-time.util';
import { calculateWeightedGoalProgress } from '../../common/utils/goal-progress.util';
import {
  isAssignmentOverdue,
  resolveAssignmentOwnerRole,
} from '../../common/utils/overdue.util';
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
import { isSafeHttpUrl } from '../../common/validators/safe-url.validator';
import { PrismaService } from '../../prisma/prisma.service';
import { LearningAccessCacheService } from '../../redis/learning-access-cache.service';
import { GoogleCalendarService } from '../google-calendar/google-calendar.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PresenceService } from '../presence/presence.service';
import { StudentGroupsService } from './student-groups.service';
import {
  AssignPrimaryCuratorDto,
  AssignSecondaryCuratorDto,
} from './dto/assign-curator.dto';
import { AssignMentorDto } from './dto/assign-mentor.dto';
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
  lastSeenAt: true,
  archivedAt: true,
  createdAt: true,
} as const;

@Injectable()
export class StudentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ownershipService: OwnershipService,
    private readonly notificationsService: NotificationsService,
    @Optional() private readonly groupsService?: StudentGroupsService,
    @Optional() private readonly presenceService?: PresenceService,
    @Optional() private readonly workTracker?: StudentWorkTrackerService,
    @Optional() private readonly learningAccessCache?: LearningAccessCacheService,
    @Optional() private readonly googleCalendar?: GoogleCalendarService,
  ) {}

  private normalizeRoadmapUrl(
    value: string | null | undefined,
  ): string | null | undefined {
    if (value === undefined) return undefined;
    if (value === null) return null;
    if (typeof value !== 'string') {
      throw new BadRequestException(
        'roadmapUrl must be a valid http:// or https:// URL without embedded credentials.',
      );
    }
    const trimmed = value.trim();
    if (trimmed === '') return null;
    if (!isSafeHttpUrl(trimmed)) {
      throw new BadRequestException(
        'roadmapUrl must be a valid http:// or https:// URL without embedded credentials.',
      );
    }
    return trimmed;
  }

  private normalizeCitizenships(
    citizenships?: string[],
    citizenship?: string,
  ): string[] | undefined {
    if (citizenships === undefined && citizenship === undefined) {
      return undefined;
    }
    const raw =
      citizenships !== undefined
        ? citizenships
        : citizenship
          ? citizenship.split(',').map((c) => c.trim())
          : [];
    return Array.from(
      new Set(raw.map((c) => String(c || '').trim()).filter(Boolean)),
    );
  }

  private sanitizeStudentForRole<
    T extends {
      attentionReason?: string | null;
      parentPhone?: string | null;
      colorTag?: string | null;
      lastCuratorActivityAt?: Date | string | null;
      presence?: unknown;
    },
  >(
    actor: AuthenticatedUser,
    student: T,
    options?: { isList?: boolean },
  ): T {
    if (actor.role === UserRole.STUDENT) {
      return {
        ...student,
        attentionReason: null,
        parentPhone: undefined,
        colorTag: undefined,
        lastCuratorActivityAt: undefined,
        presence: undefined,
      };
    }
    if (options?.isList) {
      return { ...student, parentPhone: undefined };
    }
    return student;
  }

  async createStudent(actor: AuthenticatedUser, dto: CreateStudentDto) {
    if (
      actor.role !== UserRole.ADMIN &&
      actor.role !== UserRole.CURATOR &&
      actor.role !== UserRole.MENTOR
    ) {
      throw new ForbiddenException(
        'Only Admin, active Curators, and active Mentors can create student accounts.',
      );
    }

    let resolvedPrimaryCuratorId = dto.primaryCuratorId ?? null;
    let resolvedMentorId = dto.mentorId ?? null;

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
    } else if (actor.role === UserRole.MENTOR) {
      if (!actor.mentorProfileId) {
        throw new ForbiddenException('Mentor profile is not linked.');
      }
      if (dto.mentorId && dto.mentorId !== actor.mentorProfileId) {
        throw new ForbiddenException(
          'Mentors can only onboard students assigned to themselves as Mentor.',
        );
      }
      resolvedMentorId = actor.mentorProfileId;
      // Mentors never silently assign themselves or someone else as Curator
      resolvedPrimaryCuratorId = null;
    }

    const timezone = dto.timezone || 'Asia/Bishkek';
    if (!isValidIanaTimezone(timezone)) {
      throw new BadRequestException(`Invalid IANA timezone "${timezone}".`);
    }

    const resolvedStartRaw = dto.programStartDate ?? dto.startDate;
    const resolvedEndRaw = dto.programEndDate ?? dto.endDate;
    const resolvedStartDate = resolvedStartRaw ? new Date(resolvedStartRaw) : null;
    const resolvedEndDate = resolvedEndRaw ? new Date(resolvedEndRaw) : null;
    if (
      resolvedStartDate &&
      resolvedEndDate &&
      resolvedEndDate.getTime() < resolvedStartDate.getTime()
    ) {
      throw new BadRequestException(
        'Expected end date cannot be earlier than start date.',
      );
    }
    const normalizedCitizenships =
      this.normalizeCitizenships(dto.citizenships, dto.citizenship) ?? [];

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

    const normalizedRoadmapUrl = this.normalizeRoadmapUrl(dto.roadmapUrl);

    const hasCustomPassword = Boolean(dto.password && dto.password.trim().length > 0);
    const plainPassword =
      dto.password?.trim() || generateReadablePassword(dto.firstName || resolvedFullName);
    const hashedPassword = await hashPasswordArgon2id(plainPassword);
    const encryptedGeneratedPassword = !hasCustomPassword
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
          where: {
            id: dto.admissionCycleId,
            archivedAt: null,
            status: AdmissionCycleStatus.ACTIVE,
          },
          select: { id: true },
        });
        if (!cycle) {
          throw new BadRequestException(
            `Active admission cycle "${dto.admissionCycleId}" not found.`,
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
        if (actor.role !== UserRole.ADMIN) {
          const createdLog = await tx.activityLog.findFirst({
            where: {
              category: 'group',
              actionType: 'STUDENT_GROUP_CREATED',
              entityType: 'student_group',
              entityId: dto.groupId,
            },
            select: { actorUserId: true },
          });
          if (!createdLog || createdLog.actorUserId !== actor.id) {
            throw new ForbiddenException(
              'You can only assign new students to groups you created.',
            );
          }
        }
      }

      if (resolvedPrimaryCuratorId) {
        await this.validateCuratorAvailableForPrimary(tx, resolvedPrimaryCuratorId);
      }

      if (resolvedMentorId) {
        const mentor = await tx.mentorProfile.findUnique({
          where: { id: resolvedMentorId },
          include: { user: { select: { isActive: true } } },
        });
        if (!mentor || mentor.archivedAt || !mentor.user.isActive) {
          throw new NotFoundException(`Active mentor "${resolvedMentorId}" not found.`);
        }
        if (mentor.status === 'PENDING') {
          throw new ConflictException(
            'Mentor profile is PENDING activation and cannot onboard students until activated.',
          );
        }
        if (mentor.status === 'INACTIVE') {
          throw new ConflictException('Inactive mentor cannot be assigned students.');
        }
        const activeMentorCount = await tx.mentorStudentAssignment.count({
          where: {
            mentorId: resolvedMentorId,
            isActive: true,
            student: { archivedAt: null },
          },
        });
        if (activeMentorCount >= mentor.capacity) {
          throw new ConflictException(
            `Mentor has reached maximum active student capacity (${mentor.capacity}).`,
          );
        }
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
          isActive: true,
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
          citizenships: normalizedCitizenships,
          parentPhone: dto.parentPhone ?? null,
          programStartDate: resolvedStartDate,
          programEndDate: resolvedEndDate,
          status: StudentStatus.ACTIVE,
          colorTag: dto.colorTag ?? null,
          roadmapUrl: normalizedRoadmapUrl ?? null,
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
          ...(resolvedMentorId
            ? {
                mentorAssignments: {
                  create: {
                    mentorId: resolvedMentorId,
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
          },
          curatorAssignments: {
            where: { isActive: true, curator: { archivedAt: null } },
            include: {
              curator: {
                include: {
                  user: { select: { id: true, fullName: true, email: true } },
                },
              },
            },
            orderBy: { assignedAt: 'desc' },
          },
          mentorAssignments: {
            where: { isActive: true, mentor: { archivedAt: null } },
            include: {
              mentor: {
                include: {
                  user: { select: { id: true, fullName: true, email: true } },
                },
              },
            },
            orderBy: { assignedAt: 'desc' },
          },
        },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId: createdStudent.id,
          curatorId: resolvedPrimaryCuratorId,
          mentorId: resolvedMentorId,
          category: 'student',
          actionType: 'STUDENT_CREATED',
          actionDescription: `${actor.fullName} created student ${createdUser.fullName}`,
          entityType: 'student_profile',
          entityId: createdStudent.id,
        },
      });

      return createdStudent;
    });

    return {
      student,
      generatedCredentials: {
        email: student.user.email,
        password: plainPassword,
        fullName: student.user.fullName,
        role: UserRole.STUDENT,
      },
    };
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

    if (query.colorTag) {
      where.colorTag = query.colorTag;
    }

    if (
      query.groupId ||
      query.groupCategory ||
      query.mainGroupId ||
      query.subgroupId ||
      query.subgroupColor ||
      query.subgroupSearch
    ) {
      const groupFilterConditions: Prisma.StudentGroupMembershipWhereInput[] = [];
      if (query.groupId) {
        groupFilterConditions.push({
          OR: [
            { groupId: query.groupId },
            { group: { parentGroupId: query.groupId, archivedAt: null } },
          ],
        });
      }
      if (query.mainGroupId) {
        groupFilterConditions.push({
          OR: [
            { groupId: query.mainGroupId },
            { group: { parentGroupId: query.mainGroupId, archivedAt: null } },
          ],
        });
      }
      if (query.subgroupId) {
        groupFilterConditions.push({
          groupId: query.subgroupId,
          group: { archivedAt: null },
        });
      }
      if (query.subgroupColor) {
        groupFilterConditions.push({
          group: {
            archivedAt: null,
            parentGroupId: { not: null },
            color: query.subgroupColor,
          },
        });
      }
      if (query.subgroupSearch) {
        groupFilterConditions.push({
          group: {
            archivedAt: null,
            parentGroupId: { not: null },
            name: { contains: query.subgroupSearch.trim(), mode: 'insensitive' },
          },
        });
      }
      if (query.groupCategory) {
        groupFilterConditions.push({
          group: {
            archivedAt: null,
            category: {
              equals: query.groupCategory.trim(),
              mode: 'insensitive',
            },
          },
        });
      }
      where.AND = [
        ...(Array.isArray(where.AND) ? where.AND : []),
        ...groupFilterConditions.map((cond) => ({
          groupMemberships: {
            some: {
              leftAt: null,
              ...cond,
            },
          },
        })),
      ];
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
      if (query.mentorId) {
        where.mentorAssignments = {
          some: { mentorId: query.mentorId, isActive: true },
        };
      } else if (query.unassignedMentorOnly) {
        where.mentorAssignments = {
          none: {
            isActive: true,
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
    } else if (actor.role === UserRole.MENTOR) {
      if (!actor.mentorProfileId) {
        return buildPaginatedResponse([], 0, page, limit);
      }
      where.mentorAssignments = {
        some: {
          mentorId: actor.mentorProfileId,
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
          },
          curatorAssignments: {
            where: { isActive: true, curator: { archivedAt: null } },
            include: {
              curator: {
                include: {
                  user: { select: { id: true, fullName: true, email: true } },
                },
              },
            },
            orderBy: { assignedAt: 'desc' },
          },
          mentorAssignments: {
            where: { isActive: true, mentor: { archivedAt: null } },
            include: {
              mentor: {
                include: {
                  user: { select: { id: true, fullName: true, email: true } },
                },
              },
            },
            orderBy: { assignedAt: 'desc' },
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
      }),
    ]);

    const canViewPresence =
      actor.role === UserRole.ADMIN ||
      actor.role === UserRole.CURATOR ||
      actor.role === UserRole.MENTOR;
    const presenceMap =
      canViewPresence && this.presenceService
        ? await this.presenceService.computePresenceMap(items.map((s) => s.user))
        : new Map();

    const enriched = items.map(({ goals, ...student }) =>
      this.sanitizeStudentForRole(
        actor,
        {
          ...student,
          ...(canViewPresence
            ? { presence: presenceMap.get(student.user.id) ?? null }
            : {}),
          weightedProgressPercent: calculateWeightedGoalProgress(goals),
        },
        { isList: true },
      ),
    );

    return buildPaginatedResponse(enriched, total, page, limit);
  }

  async findOneById(actor: AuthenticatedUser, studentId: string) {
    await this.ownershipService.assertCanReadStudent(actor, studentId);

    const isStaff =
      actor.role === UserRole.ADMIN ||
      actor.role === UserRole.CURATOR ||
      actor.role === UserRole.MENTOR;

    const student = await this.prisma.studentProfile.findUnique({
      where: { id: studentId },
      include: {
        user: { select: SAFE_USER_SELECT },
        admissionCycle: true,
        collegeListReviewedBy: {
          select: { id: true, fullName: true, role: true },
        },
        academicProfile: true,
        schools: { where: { archivedAt: null }, orderBy: { createdAt: 'desc' } },
        academicRecords: {
          where: { archivedAt: null },
          orderBy: { createdAt: 'desc' },
        },
        testScores: {
          where: { archivedAt: null },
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
          orderBy: { createdAt: 'desc' },
        },
        activities: {
          where: { archivedAt: null },
          orderBy: { createdAt: 'desc' },
        },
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
        },
        curatorAssignments: {
          where: { isActive: true, curator: { archivedAt: null } },
          include: {
            curator: {
              select: {
                id: true,
                specialization: true,
                region: true,
                status: true,
                bio: true,
                joinedAt: true,
                archivedAt: true,
                user: {
                  select: {
                    id: true,
                    fullName: true,
                    initials: true,
                    email: true,
                    phone: true,
                    photoUrl: true,
                    isActive: true,
                    archivedAt: true,
                    lastSeenAt: true,
                  },
                },
              },
            },
          },
          orderBy: { assignedAt: 'desc' },
        },
        mentorAssignments: {
          where: { isActive: true, mentor: { archivedAt: null } },
          include: {
            mentor: {
              select: {
                id: true,
                specialization: true,
                region: true,
                status: true,
                bio: true,
                joinedAt: true,
                archivedAt: true,
                user: {
                  select: {
                    id: true,
                    fullName: true,
                    initials: true,
                    email: true,
                    phone: true,
                    photoUrl: true,
                    isActive: true,
                    archivedAt: true,
                    lastSeenAt: true,
                  },
                },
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
              include: {
                assignments: {
                  where: { archivedAt: null },
                  select: { id: true, status: true, archivedAt: true },
                },
              },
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
            milestone: { select: { id: true, title: true, status: true, dueAt: true } },
            curator: {
              select: {
                id: true,
                user: { select: { id: true, fullName: true, initials: true, role: true, email: true } },
              },
            },
            mentor: {
              select: {
                id: true,
                user: { select: { id: true, fullName: true, initials: true, role: true, email: true } },
              },
            },
            assignedBy: {
              select: { id: true, fullName: true, initials: true, role: true, email: true },
            },
            responsibleReviewer: {
              select: { id: true, fullName: true, initials: true, role: true, email: true },
            },
            rejectedBy: {
              select: { id: true, fullName: true, initials: true, role: true, email: true },
            },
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
    const presence =
      isStaff && this.presenceService
        ? (await this.presenceService.computePresenceMap([student.user])).get(
            student.user.id,
          ) ?? null
        : undefined;

    const now = new Date();
    const makeRoleBucket = () => ({
      total: 0,
      pending: 0,
      underReview: 0,
      revisionRequired: 0,
      accepted: 0,
      notAccepted: 0,
      overdue: 0,
      missedDeadlines: 0,
    });
    const assignmentOverview = {
      curator: makeRoleBucket(),
      mentor: makeRoleBucket(),
      admin: makeRoleBucket(),
      overall: {
        total: 0,
        accepted: 0,
        pending: 0,
        underReview: 0,
        revisionRequired: 0,
        overdue: 0,
        notAccepted: 0,
        missedDeadlines: 0,
        repeatedMissedDeadlines: false,
      },
    };

    const enrichedAssignments = (student.assignments || []).map((a) => {
      const ownerRole = resolveAssignmentOwnerRole(a);
      const overdue = isAssignmentOverdue(a.status, a.currentDeadlineAt, now);
      const missedCount = Math.max(
        Number((a as { missedDeadlineCount?: number }).missedDeadlineCount ?? 0),
        overdue ? 1 : 0,
      );
      const bucket =
        ownerRole === UserRole.CURATOR
          ? assignmentOverview.curator
          : ownerRole === UserRole.MENTOR
            ? assignmentOverview.mentor
            : assignmentOverview.admin;

      bucket.total += 1;
      assignmentOverview.overall.total += 1;

      if (overdue) {
        bucket.overdue += 1;
        assignmentOverview.overall.overdue += 1;
      }
      bucket.missedDeadlines += missedCount;
      assignmentOverview.overall.missedDeadlines += missedCount;

      if (a.status === 'APPROVED') {
        bucket.accepted += 1;
        assignmentOverview.overall.accepted += 1;
      } else if (a.status === 'NOT_ACCEPTED') {
        bucket.notAccepted += 1;
        assignmentOverview.overall.notAccepted += 1;
      } else if (a.status === 'REVISION_REQUIRED') {
        bucket.revisionRequired += 1;
        assignmentOverview.overall.revisionRequired += 1;
      } else if (
        a.status === 'REQUIRES_CHECK' ||
        a.status === 'SUBMITTED' ||
        a.status === 'UNDER_REVIEW'
      ) {
        bucket.underReview += 1;
        assignmentOverview.overall.underReview += 1;
      } else {
        bucket.pending += 1;
        assignmentOverview.overall.pending += 1;
      }

      return {
        ...a,
        creatorRole: ownerRole,
        ownerRole,
        isOverdue: overdue,
      };
    });

    assignmentOverview.overall.repeatedMissedDeadlines =
      assignmentOverview.overall.missedDeadlines >= 2 ||
      assignmentOverview.overall.overdue >= 2;

    return {
      ...student,
      assignments: enrichedAssignments,
      assignmentOverview,
      ...(isStaff
        ? { presence }
        : {
            attentionReason: null,
            parentPhone: undefined,
            colorTag: undefined,
            lastCuratorActivityAt: undefined,
            presence: undefined,
          }),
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
          missedDeadlineCount: true,
          actualSubmittedAt: true,
          creatorRole: true,
          curatorId: true,
          mentorId: true,
          assignedBy: { select: { role: true } },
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
    const currentOverdueCount = assignments.filter((a) =>
      isAssignmentOverdue(a.status, a.currentDeadlineAt, now, a.actualSubmittedAt),
    ).length;
    const notAcceptedCount = assignments.filter(
      (a) => a.status === 'NOT_ACCEPTED',
    ).length;

    const firstSubByAssignment = new Map<string, (typeof submissions)[number]>();
    const latestSubByAssignment = new Map<string, (typeof submissions)[number]>();
    for (const sub of submissions) {
      const prevFirst = firstSubByAssignment.get(sub.assignmentId);
      if (!prevFirst || sub.attemptNumber < prevFirst.attemptNumber) {
        firstSubByAssignment.set(sub.assignmentId, sub);
      }
      const prevLatest = latestSubByAssignment.get(sub.assignmentId);
      if (!prevLatest || sub.attemptNumber > prevLatest.attemptNumber) {
        latestSubByAssignment.set(sub.assignmentId, sub);
      }
    }

    let onTimeCount = 0;
    let lateCount = 0;
    let totalDelayDays = 0;
    for (const sub of firstSubByAssignment.values()) {
      if (sub.isLate || sub.daysLate > 0) {
        lateCount += 1;
        totalDelayDays += Math.max(0, sub.daysLate);
      } else {
        onTimeCount += 1;
      }
    }

    const missedDeadlineCount = assignments.reduce((sum, a) => {
      const overdueNow = isAssignmentOverdue(
        a.status,
        a.currentDeadlineAt,
        now,
        a.actualSubmittedAt,
      );
      const firstSub = firstSubByAssignment.get(a.id);
      const recorded = Number(a.missedDeadlineCount ?? 0);
      const inferred = overdueNow || firstSub?.isLate ? 1 : 0;
      return sum + Math.max(recorded, inferred);
    }, 0);

    const makeRoleStats = () => ({
      total: 0,
      accepted: 0,
      pending: 0,
      underReview: 0,
      revisionRequired: 0,
      notAccepted: 0,
      overdue: 0,
      missedDeadlines: 0,
    });
    const curatorStats = makeRoleStats();
    const mentorStats = makeRoleStats();
    for (const a of assignments) {
      const ownerRole = resolveAssignmentOwnerRole(a);
      const target =
        ownerRole === UserRole.CURATOR
          ? curatorStats
          : ownerRole === UserRole.MENTOR
            ? mentorStats
            : null;
      if (!target) continue;
      const overdueNow = isAssignmentOverdue(
        a.status,
        a.currentDeadlineAt,
        now,
        a.actualSubmittedAt,
      );
      const firstSub = firstSubByAssignment.get(a.id);
      target.total += 1;
      if (overdueNow) target.overdue += 1;
      target.missedDeadlines += Math.max(
        Number(a.missedDeadlineCount ?? 0),
        overdueNow || firstSub?.isLate ? 1 : 0,
      );
      if (a.status === 'APPROVED') target.accepted += 1;
      else if (a.status === 'NOT_ACCEPTED') target.notAccepted += 1;
      else if (a.status === 'REVISION_REQUIRED') target.revisionRequired += 1;
      else if (
        a.status === 'REQUIRES_CHECK' ||
        a.status === 'SUBMITTED' ||
        a.status === 'UNDER_REVIEW'
      )
        target.underReview += 1;
      else target.pending += 1;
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
      missedDeadlineCount,
      notAcceptedCount,
      repeatedMissedDeadlines:
        missedDeadlineCount >= 2 || currentOverdueCount >= 2,
      averageDelayDays,
      rescheduleCount,
      revisionCount,
      averageAttemptsToApproval,
      onTimeRatePercent,
      curatorStats,
      mentorStats,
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
          dto.colorTag !== undefined ||
          dto.roadmapUrl !== undefined ||
          dto.programStartDate !== undefined ||
          dto.startDate !== undefined ||
          dto.programEndDate !== undefined ||
          dto.endDate !== undefined ||
          dto.citizenship !== undefined ||
          dto.citizenships !== undefined ||
          dto.parentPhone !== undefined ||
          dto.gpa !== undefined ||
          dto.gradingScale !== undefined ||
          dto.satScore !== undefined ||
          dto.ieltsScore !== undefined ||
          dto.toeflScore !== undefined
        ) {
          throw new ForbiddenException(
            'Students cannot modify internal flags, roadmap links, program dates, citizenship, parent contact, or verified academic summary scores.',
          );
        }
      }
    }

    const normalizedRoadmapUrl = this.normalizeRoadmapUrl(dto.roadmapUrl);

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.studentProfile.findUnique({
        where: { id: studentId },
        include: { user: { select: { id: true, fullName: true } } },
      });

      if (!existing) {
        throw new NotFoundException(`Student profile "${studentId}" not found.`);
      }

      if (dto.admissionCycleId && dto.admissionCycleId !== existing.admissionCycleId) {
        const cycle = await tx.admissionCycle.findFirst({
          where: {
            id: dto.admissionCycleId,
            archivedAt: null,
            status: AdmissionCycleStatus.ACTIVE,
          },
          select: { id: true },
        });
        if (!cycle) {
          throw new BadRequestException(
            `Active admission cycle "${dto.admissionCycleId}" not found.`,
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
          ? dto.targetCountry.trim() || null
          : dto.targetCountries && dto.targetCountries.length > 0
            ? dto.targetCountries[0]
            : undefined;
      const targetCountriesDerived =
        dto.targetCountries !== undefined
          ? dto.targetCountries
          : dto.targetCountry !== undefined
            ? targetCountryDerived
              ? [targetCountryDerived]
              : []
            : undefined;

      const rawStartInput =
        dto.programStartDate !== undefined ? dto.programStartDate : dto.startDate;
      const rawEndInput =
        dto.programEndDate !== undefined ? dto.programEndDate : dto.endDate;
      const nextStartDate =
        rawStartInput !== undefined
          ? rawStartInput
            ? new Date(rawStartInput)
            : null
          : existing.programStartDate;
      const nextEndDate =
        rawEndInput !== undefined
          ? rawEndInput
            ? new Date(rawEndInput)
            : null
          : existing.programEndDate;
      if (
        nextStartDate &&
        nextEndDate &&
        nextEndDate.getTime() < nextStartDate.getTime()
      ) {
        throw new BadRequestException(
          'Expected end date cannot be earlier than start date.',
        );
      }

      const normalizedCitizenships = this.normalizeCitizenships(
        dto.citizenships,
        dto.citizenship,
      );

      const updated = await tx.studentProfile.update({
        where: { id: studentId },
        data: {
          ...(dto.country !== undefined ? { country: dto.country } : {}),
          ...(dto.city !== undefined ? { city: dto.city } : {}),
          ...(targetCountryDerived !== undefined
            ? { targetCountry: targetCountryDerived }
            : {}),
          ...(targetCountriesDerived !== undefined
            ? { targetCountries: targetCountriesDerived }
            : {}),
          ...(normalizedCitizenships !== undefined
            ? { citizenships: normalizedCitizenships }
            : {}),
          ...(dto.parentPhone !== undefined
            ? { parentPhone: dto.parentPhone }
            : {}),
          ...(dto.major !== undefined ? { major: dto.major } : {}),
          ...(dto.grade !== undefined ? { grade: dto.grade } : {}),
          ...(dto.graduationYear !== undefined
            ? { graduationYear: dto.graduationYear }
            : {}),
          ...(rawStartInput !== undefined
            ? { programStartDate: nextStartDate }
            : {}),
          ...(rawEndInput !== undefined
            ? { programEndDate: nextEndDate }
            : {}),
          ...(dto.admissionCycleId !== undefined
            ? { admissionCycleId: dto.admissionCycleId }
            : {}),
          ...(dto.status !== undefined ? { status: dto.status } : {}),
          ...(dto.colorTag !== undefined ? { colorTag: dto.colorTag } : {}),
          ...(normalizedRoadmapUrl !== undefined
            ? { roadmapUrl: normalizedRoadmapUrl }
            : {}),
          ...(dto.attentionReason !== undefined
            ? { attentionReason: dto.attentionReason }
            : {}),
        },
        include: {
          user: { select: SAFE_USER_SELECT },
          admissionCycle: true,
          academicProfile: true,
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
          },
        },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId,
          curatorId: actor.curatorProfileId,
          mentorId: actor.mentorProfileId ?? null,
          category: 'student',
          actionType: 'STUDENT_UPDATED',
          actionDescription: `${actor.fullName} updated student profile for ${updated.user.fullName}`,
          entityType: 'student_profile',
          entityId: studentId,
        },
      });

      if (
        actor.role === UserRole.ADMIN ||
        actor.role === UserRole.CURATOR ||
        actor.role === UserRole.MENTOR
      ) {
        await tx.studentProfile.update({
          where: { id: studentId },
          data: { lastCuratorActivityAt: new Date() },
        });
      }

      return this.sanitizeStudentForRole(actor, updated);
    }).then(async (res) => {
      if (dto.groupId !== undefined || dto.status !== undefined) {
        await this.learningAccessCache?.invalidateStudentAccess(studentId);
      }
      return res;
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
    if (actor.role === UserRole.CURATOR || actor.role === UserRole.MENTOR) {
      await this.ownershipService.assertCanWriteStudent(actor, studentId, false);
    } else if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Only Admin or assigned Curator/Mentor can archive students.');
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
    }).then(async (archived) => {
      await this.learningAccessCache?.invalidateStudentAccess(studentId);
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
    const { assignment, curatorUserId, studentName, previousCuratorIds } =
      await this.prisma.$transaction(
      async (tx) => {
        const student = await tx.studentProfile.findUnique({
          where: { id: studentId },
          include: {
            user: {
              select: {
                id: true,
                fullName: true,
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

        // Capture previous active Primary Curators so calendar sync can clean up reassigned requests
        const previousPrimaryCurators = tx.curatorStudentAssignment.findMany
          ? await tx.curatorStudentAssignment.findMany({
              where: {
                studentId,
                assignmentRole: CuratorAssignmentRole.PRIMARY,
                isActive: true,
              },
              select: { curatorId: true },
            })
          : [];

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

        // Keep open Curator-targeted Student Requests synchronized with the new Primary Curator
        if (tx.studentRequest?.updateMany) {
          await tx.studentRequest.updateMany({
            where: {
              studentId,
              archivedAt: null,
              status: { not: StudentRequestStatus.APPROVED },
              OR: [{ targetRole: UserRole.CURATOR }, { targetRole: null }],
            },
            data: { curatorId: dto.curatorId },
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

        return {
          assignment: created,
          curatorUserId: curator.userId,
          studentName: student.user.fullName,
          previousCuratorIds: previousPrimaryCurators.map((c) => c.curatorId),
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

    await this.learningAccessCache?.invalidateStudentAccess(studentId);
    this.googleCalendar?.triggerNonBlockingSyncForStaffProfiles({
      curatorIds: [...previousCuratorIds, dto.curatorId],
      includeAdmins: false,
    });
    return { assignment };
  }

  async removePrimaryCurator(
    actor: AuthenticatedUser,
    studentId: string,
    reason?: string,
  ) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException(
        'Only Admin can remove a student Primary Curator.',
      );
    }

    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      const active = await tx.curatorStudentAssignment.findFirst({
        where: {
          studentId,
          assignmentRole: CuratorAssignmentRole.PRIMARY,
          isActive: true,
        },
        include: {
          curator: { include: { user: { select: { fullName: true } } } },
          student: { include: { user: { select: { fullName: true } } } },
        },
      });

      if (!active) {
        throw new NotFoundException(
          'No active Primary Curator assignment found for this student.',
        );
      }

      // Deactivate only the Curator assignment; Mentor assignment is completely independent and NEVER touched.
      const updated = await tx.curatorStudentAssignment.update({
        where: { id: active.id },
        data: {
          isActive: false,
          unassignedAt: now,
          unassignReason: reason || 'Primary curator removed by Admin',
        },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId,
          curatorId: active.curatorId,
          category: 'student',
          actionType: 'PRIMARY_CURATOR_REMOVED',
          actionDescription: `${actor.fullName} removed Primary Curator ${active.curator.user.fullName} from ${active.student.user.fullName}`,
          entityType: 'curator_student_assignment',
          entityId: active.id,
        },
      });

      return updated;
    }).then(async (res) => {
      await this.learningAccessCache?.invalidateStudentAccess(studentId);
      this.googleCalendar?.triggerNonBlockingSyncForStaffProfiles({
        curatorIds: [res.curatorId],
        includeAdmins: false,
      });
      return res;
    });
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
        curator.status === CuratorStatus.PENDING ||
        !curator.user.isActive
      ) {
        if (curator && curator.status === CuratorStatus.PENDING) {
          throw new ConflictException(
            'Curator profile is PENDING activation and cannot be assigned students.',
          );
        }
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
    }).then((res) => {
      this.googleCalendar?.triggerNonBlockingSyncForStaffProfiles({
        curatorIds: [dto.curatorId],
        includeAdmins: false,
      });
      return res;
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
    }).then((res) => {
      this.googleCalendar?.triggerNonBlockingSyncForStaffProfiles({
        curatorIds: [curatorId],
        includeAdmins: false,
      });
      return res;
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

  async assignMentor(
    actor: AuthenticatedUser,
    studentId: string,
    dto: AssignMentorDto,
  ) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Only Admin can assign a Mentor.');
    }

    const now = new Date();
    const { assignment, mentorUserId, studentName, previousMentorIds } =
      await this.prisma.$transaction(async (tx) => {
        const student = await tx.studentProfile.findUnique({
          where: { id: studentId },
          include: { user: { select: { id: true, fullName: true } } },
        });

        if (!student || student.archivedAt) {
          throw new NotFoundException(`Active student "${studentId}" not found.`);
        }

        const mentor = await tx.mentorProfile.findUnique({
          where: { id: dto.mentorId },
          include: {
            user: { select: { id: true, fullName: true, isActive: true } },
          },
        });

        if (
          !mentor ||
          mentor.archivedAt ||
          mentor.status === MentorStatus.INACTIVE ||
          mentor.status === MentorStatus.PENDING ||
          !mentor.user.isActive
        ) {
          if (mentor && mentor.status === MentorStatus.PENDING) {
            throw new ConflictException(
              'Mentor profile is PENDING activation and cannot be assigned students.',
            );
          }
          throw new NotFoundException(
            `Active mentor "${dto.mentorId}" not found.`,
          );
        }

        const existingSameActive = await tx.mentorStudentAssignment.findFirst({
          where: { studentId, mentorId: dto.mentorId, isActive: true },
        });
        if (existingSameActive) {
          throw new ConflictException(
            'This mentor is already actively assigned to this student.',
          );
        }

        const currentActiveCount = await tx.mentorStudentAssignment.count({
          where: {
            mentorId: dto.mentorId,
            isActive: true,
            student: { archivedAt: null },
          },
        });
        if (currentActiveCount >= mentor.capacity) {
          throw new ConflictException(
            `Mentor has reached maximum student capacity (${currentActiveCount}/${mentor.capacity}).`,
          );
        }

        const previousActiveMentors = tx.mentorStudentAssignment.findMany
          ? await tx.mentorStudentAssignment.findMany({
              where: { studentId, isActive: true },
              select: { mentorId: true },
            })
          : [];

        // Deactivate any previous active mentor assignment (preserving history).
        // Curator assignments are completely independent and NEVER touched.
        await tx.mentorStudentAssignment.updateMany({
          where: { studentId, isActive: true },
          data: {
            isActive: false,
            unassignedAt: now,
            unassignReason: dto.reason || 'Mentor changed',
          },
        });

        const created = await tx.mentorStudentAssignment.create({
          data: {
            studentId,
            mentorId: dto.mentorId,
            isActive: true,
            assignedAt: now,
            assignedById: actor.id,
          },
          include: {
            mentor: {
              include: {
                user: { select: { id: true, fullName: true, email: true } },
              },
            },
          },
        });

        // Keep open Mentor-targeted Student Requests synchronized with the new Mentor
        if (tx.studentRequest?.updateMany) {
          await tx.studentRequest.updateMany({
            where: {
              studentId,
              archivedAt: null,
              status: { not: StudentRequestStatus.APPROVED },
              OR: [{ targetRole: UserRole.MENTOR }, { targetRole: null }],
            },
            data: { mentorId: dto.mentorId },
          });
        }

        await tx.activityLog.create({
          data: {
            actorUserId: actor.id,
            studentId,
            mentorId: dto.mentorId,
            category: 'mentor',
            actionType: 'MENTOR_ASSIGNED',
            actionDescription: `${actor.fullName} assigned ${mentor.user.fullName} as Mentor for ${student.user.fullName}`,
            entityType: 'mentor_student_assignment',
            entityId: created.id,
          },
        });

        return {
          assignment: created,
          mentorUserId: mentor.userId,
          studentName: student.user.fullName,
          previousMentorIds: previousActiveMentors.map((m) => m.mentorId),
        };
      });

    await this.notificationsService.dispatch({
      recipientUserId: mentorUserId,
      senderUserId: actor.id,
      eventType: NotificationEventType.NEW_PLAN_VERSION,
      title: `New student assigned: ${studentName}`,
      message: `${actor.fullName} assigned ${studentName} to you as Mentor.`,
      relatedEntityType: 'StudentProfile',
      relatedEntityId: studentId,
      targetHref: `/mentor/students/${studentId}`,
      adminHref: `/admin/students/${studentId}`,
    });

    await this.learningAccessCache?.invalidateStudentAccess(studentId);
    this.googleCalendar?.triggerNonBlockingSyncForStaffProfiles({
      mentorIds: [...previousMentorIds, dto.mentorId],
      includeAdmins: false,
    });
    return { assignment };
  }

  async removeMentor(
    actor: AuthenticatedUser,
    studentId: string,
    reason?: string,
  ) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Only Admin can remove a student Mentor.');
    }

    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      const active = await tx.mentorStudentAssignment.findFirst({
        where: { studentId, isActive: true },
        include: {
          mentor: { include: { user: { select: { fullName: true } } } },
          student: { include: { user: { select: { fullName: true } } } },
        },
      });

      if (!active) {
        throw new NotFoundException(
          'No active Mentor assignment found for this student.',
        );
      }

      const updated = await tx.mentorStudentAssignment.update({
        where: { id: active.id },
        data: {
          isActive: false,
          unassignedAt: now,
          unassignReason: reason || 'Mentor removed by Admin',
        },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId,
          mentorId: active.mentorId,
          category: 'mentor',
          actionType: 'MENTOR_UNASSIGNED',
          actionDescription: `${actor.fullName} removed Mentor ${active.mentor.user.fullName} from ${active.student.user.fullName}`,
          entityType: 'mentor_student_assignment',
          entityId: active.id,
        },
      });

      return updated;
    }).then(async (res) => {
      await this.learningAccessCache?.invalidateStudentAccess(studentId);
      this.googleCalendar?.triggerNonBlockingSyncForStaffProfiles({
        mentorIds: [res.mentorId],
        includeAdmins: false,
      });
      return res;
    });
  }

  async getMentorAssignmentHistory(
    actor: AuthenticatedUser,
    studentId: string,
  ) {
    await this.ownershipService.assertCanAccessStaffOnlyStudentData(
      actor,
      studentId,
      false,
    );

    return this.prisma.mentorStudentAssignment.findMany({
      where: { studentId },
      include: {
        mentor: {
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
    } else if (actor.role === UserRole.MENTOR) {
      if (!actor.mentorProfileId) {
        throw new ForbiddenException('Mentor profile is not linked.');
      }
      const linked = await this.prisma.mentorStudentAssignment.findFirst({
        where: {
          studentId,
          mentorId: actor.mentorProfileId,
          isActive: true,
        },
        select: { id: true },
      });
      if (!linked) {
        throw new ForbiddenException('You can only restore your own assigned students.');
      }
    } else if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Only Admin or assigned Curator/Mentor can restore archived students.');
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
    }).then(async (restored) => {
      await this.learningAccessCache?.invalidateStudentAccess(studentId);
      return restored;
    });
  }

  // ===========================================================================
  // STUDENT GROUPS (delegated to modular StudentGroupsService)
  // ===========================================================================

  createGroup(
    actor: AuthenticatedUser,
    dto: { name: string; category?: string; description?: string },
  ) {
    const svc =
      this.groupsService ??
      new StudentGroupsService(this.prisma, this.ownershipService);
    return svc.createGroup(actor, dto);
  }

  updateGroup(
    actor: AuthenticatedUser,
    groupId: string,
    dto: { name?: string; category?: string; description?: string },
  ) {
    const svc =
      this.groupsService ??
      new StudentGroupsService(this.prisma, this.ownershipService);
    return svc.updateGroup(actor, groupId, dto);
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
      await tx.studentRequest.deleteMany({ where: { studentId } });
      await tx.curatorStudentAssignment.deleteMany({ where: { studentId } });
      await tx.mentorStudentAssignment.deleteMany({ where: { studentId } });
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
    }).then(async (res) => {
      await this.learningAccessCache?.invalidateStudentAccess(studentId);
      return res;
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
      curator.status === CuratorStatus.PENDING ||
      !curator.user.isActive
    ) {
      if (curator && curator.status === CuratorStatus.PENDING) {
        throw new ConflictException(
          'Curator profile is PENDING activation and cannot be assigned students.',
        );
      }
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
