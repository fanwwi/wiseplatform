import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AdmissionCycleStatus, Prisma, UserRole } from '@prisma/client';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { OwnershipService } from '../../common/services/ownership.service';
import { isValidIanaTimezone } from '../../common/utils/date-time.util';
import { MailService } from '../../mail/mail.service';
import { PrismaService } from '../../prisma/prisma.service';
import { StorageService } from '../../storage/storage.service';
import { UpdateSystemSettingsDto } from './dto/settings.dto';

@Injectable()
export class SettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly mailService: MailService,
    private readonly storageService: StorageService,
    private readonly ownershipService: OwnershipService,
  ) {}

  getRuntimeStatus() {
    const mailProvider = this.mailService.getProviderName();
    const smtpConfigured =
      mailProvider === 'smtp' &&
      Boolean(this.configService.get<string>('SMTP_HOST'));
    const redisEnabled = Boolean(
      this.configService.get<boolean>('REDIS_ENABLED', false),
    );
    return {
      mailProvider,
      smtpConfigured,
      devMailboxEnabled: Boolean(
        this.configService.get<boolean>('DEV_MAILBOX_ENABLED', false),
      ),
      storageProvider: this.storageService.getProviderName(),
      storageConfigured: this.storageService.isConfigured(),
      redisEnabled,
      nodeEnv: this.configService.get<string>('NODE_ENV', 'development'),
    };
  }

  async getSystemSettings() {
    const [settings, cycles, groups, assignmentCategories, resourceCategories] =
      await Promise.all([
        this.prisma.systemSetting.upsert({
          where: { id: 'default' },
          create: { id: 'default' },
          update: {},
          include: { defaultCycle: true },
        }),
        this.prisma.admissionCycle.findMany({
          include: {
            _count: { select: { students: true, applications: true } },
          },
          orderBy: [{ archivedAt: 'asc' }, { status: 'asc' }, { name: 'desc' }],
        }),
        this.prisma.studentGroup.findMany({
          where: { archivedAt: null },
          include: {
            parentGroup: { select: { id: true, name: true, color: true } },
            _count: { select: { memberships: { where: { leftAt: null } } } },
          },
          orderBy: [{ parentGroupId: 'asc' }, { name: 'asc' }],
        }),
        this.prisma.assignmentCategory.findMany({
          where: { archivedAt: null },
          orderBy: { name: 'asc' },
        }),
        this.prisma.resourceCategory.findMany({
          where: { archivedAt: null },
          orderBy: { name: 'asc' },
        }),
      ]);

    return {
      settings,
      cycles: cycles.map((c) => ({
        ...c,
        isDefault: settings.defaultCycleId === c.id,
        studentCount: c._count.students,
        applicationCount: c._count.applications,
      })),
      groups,
      assignmentCategories,
      resourceCategories,
      runtime: this.getRuntimeStatus(),
    };
  }

  async getReferenceData(actor: AuthenticatedUser) {
    let curatorAssignedIds: string[] | null = null;
    let groupWhere: Prisma.StudentGroupWhereInput = { archivedAt: null };

    if (actor.role === UserRole.CURATOR || actor.role === UserRole.MENTOR) {
      if (
        (actor.role === UserRole.CURATOR && !actor.curatorProfileId) ||
        (actor.role === UserRole.MENTOR && !actor.mentorProfileId)
      ) {
        groupWhere = { id: { in: [] } };
      } else {
        curatorAssignedIds = await this.ownershipService.getAccessibleStudentIds(
          actor,
          false,
        );
        const createdLogs = await this.prisma.activityLog.findMany({
          where: {
            actorUserId: actor.id,
            category: 'group',
            actionType: 'STUDENT_GROUP_CREATED',
            entityType: 'student_group',
            entityId: { not: null },
          },
          select: { entityId: true },
        });
        const createdGroupIds = createdLogs
          .map((l) => l.entityId)
          .filter((id): id is string => Boolean(id));

        const orClauses: Prisma.StudentGroupWhereInput[] = [];
        if (curatorAssignedIds.length > 0) {
          orClauses.push({
            memberships: {
              some: { studentId: { in: curatorAssignedIds }, leftAt: null },
            },
          });
        }
        if (createdGroupIds.length > 0) {
          orClauses.push({ id: { in: createdGroupIds } });
        }
        groupWhere =
          orClauses.length > 0
            ? { archivedAt: null, OR: orClauses }
            : { id: { in: [] } };
      }
    } else if (actor.role !== UserRole.ADMIN) {
      groupWhere = {
        archivedAt: null,
        memberships: {
          some: {
            studentId: actor.studentProfileId ?? undefined,
            leftAt: null,
          },
        },
      };
    }

    const membershipCountWhere =
      actor.role === UserRole.ADMIN
        ? { leftAt: null }
        : actor.role === UserRole.CURATOR || actor.role === UserRole.MENTOR
          ? {
              leftAt: null,
              studentId: { in: curatorAssignedIds ?? [] },
            }
          : {
              leftAt: null,
              studentId: actor.studentProfileId ?? undefined,
            };

    const [
      settings,
      cycles,
      groups,
      assignmentCategories,
      resourceCategories,
      studentCountryRows,
    ] = await Promise.all([
      this.prisma.systemSetting.findUnique({
        where: { id: 'default' },
        select: {
          platformName: true,
          defaultCycleId: true,
          defaultTimezone: true,
        },
      }),
      this.prisma.admissionCycle.findMany({
        include: {
          _count: { select: { students: true, applications: true } },
        },
        orderBy: [{ archivedAt: 'asc' }, { status: 'asc' }, { name: 'desc' }],
      }),
      this.prisma.studentGroup.findMany({
        where: groupWhere,
        include: {
          parentGroup: { select: { id: true, name: true, color: true } },
          _count: { select: { memberships: { where: membershipCountWhere } } },
        },
        orderBy: [{ parentGroupId: 'asc' }, { name: 'asc' }],
      }),
      this.prisma.assignmentCategory.findMany({
        where: { archivedAt: null },
        orderBy: { name: 'asc' },
      }),
      this.prisma.resourceCategory.findMany({
        where: { archivedAt: null },
        orderBy: { name: 'asc' },
      }),
      this.prisma.studentProfile?.findMany
        ? this.prisma.studentProfile.findMany({
            where: {
              archivedAt: null,
              OR: [
                { targetCountry: { not: null } },
                { targetCountries: { isEmpty: false } },
              ],
            },
            select: {
              targetCountry: true,
              targetCountries: true,
            },
          })
        : Promise.resolve([]),
    ]);

    const targetCountrySet = new Set<string>();
    for (const row of studentCountryRows ?? []) {
      const primary = row.targetCountry?.trim();
      if (primary) targetCountrySet.add(primary);
      if (Array.isArray(row.targetCountries)) {
        for (const c of row.targetCountries) {
          const trimmed = String(c ?? '').trim();
          if (trimmed) targetCountrySet.add(trimmed);
        }
      }
    }
    const targetCountries = Array.from(targetCountrySet).sort((a, b) =>
      a.localeCompare(b),
    );

    return {
      platformName: settings?.platformName ?? 'WISE Admissions Platform',
      defaultCycleId: settings?.defaultCycleId ?? null,
      defaultTimezone: settings?.defaultTimezone ?? 'Asia/Bishkek',
      cycles,
      groups,
      assignmentCategories,
      resourceCategories,
      targetCountries,
    };
  }

  async updateSystemSettings(
    actor: AuthenticatedUser,
    dto: UpdateSystemSettingsDto,
  ) {
    if (dto.defaultTimezone && !isValidIanaTimezone(dto.defaultTimezone)) {
      throw new BadRequestException(
        `Invalid IANA timezone "${dto.defaultTimezone}".`,
      );
    }

    if (dto.defaultCycleId) {
      const cycle = await this.prisma.admissionCycle.findFirst({
        where: {
          id: dto.defaultCycleId,
          archivedAt: null,
          status: AdmissionCycleStatus.ACTIVE,
        },
      });
      if (!cycle) {
        throw new NotFoundException(
          `Active admission cycle "${dto.defaultCycleId}" not found.`,
        );
      }
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const setting = await tx.systemSetting.upsert({
        where: { id: 'default' },
        create: {
          id: 'default',
          platformName: dto.platformName ?? 'WISE Admissions Platform',
          defaultCycleId: dto.defaultCycleId ?? null,
          defaultTimezone: dto.defaultTimezone ?? 'Asia/Bishkek',
          autoDeadlineReminders: dto.autoDeadlineReminders ?? true,
          deadlineReminderDaysBefore: dto.deadlineReminderDaysBefore ?? 3,
          escalateOverdueTasks: dto.escalateOverdueTasks ?? true,
          allowStudentSelfArchive: dto.allowStudentSelfArchive ?? false,
          requireCuratorApproval: dto.requireCuratorApproval ?? true,
          notifyOnSubmission: dto.notifyOnSubmission ?? true,
          ...(dto.digestFrequency ? { digestFrequency: dto.digestFrequency } : {}),
          updatedById: actor.id,
        },
        update: {
          ...(dto.platformName !== undefined
            ? { platformName: dto.platformName }
            : {}),
          ...(dto.defaultCycleId !== undefined
            ? { defaultCycleId: dto.defaultCycleId }
            : {}),
          ...(dto.defaultTimezone !== undefined
            ? { defaultTimezone: dto.defaultTimezone }
            : {}),
          ...(dto.autoDeadlineReminders !== undefined
            ? { autoDeadlineReminders: dto.autoDeadlineReminders }
            : {}),
          ...(dto.deadlineReminderDaysBefore !== undefined
            ? { deadlineReminderDaysBefore: dto.deadlineReminderDaysBefore }
            : {}),
          ...(dto.escalateOverdueTasks !== undefined
            ? { escalateOverdueTasks: dto.escalateOverdueTasks }
            : {}),
          ...(dto.allowStudentSelfArchive !== undefined
            ? { allowStudentSelfArchive: dto.allowStudentSelfArchive }
            : {}),
          ...(dto.requireCuratorApproval !== undefined
            ? { requireCuratorApproval: dto.requireCuratorApproval }
            : {}),
          ...(dto.notifyOnSubmission !== undefined
            ? { notifyOnSubmission: dto.notifyOnSubmission }
            : {}),
          ...(dto.digestFrequency !== undefined
            ? { digestFrequency: dto.digestFrequency }
            : {}),
          updatedById: actor.id,
        },
        include: { defaultCycle: true },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          category: 'settings',
          actionType: 'SYSTEM_SETTINGS_UPDATED',
          actionDescription: `System settings updated by ${actor.fullName}.`,
          entityType: 'SystemSetting',
          entityId: 'default',
          metadata: dto as object,
        },
      });

      return setting;
    });

    return {
      settings: updated,
      runtime: this.getRuntimeStatus(),
    };
  }
}
