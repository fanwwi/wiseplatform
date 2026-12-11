import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AdmissionCycleStatus, Prisma, UserRole } from '@prisma/client';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { buildPaginatedResponse } from '../../common/utils/pagination.util';
import { PrismaService } from '../../prisma/prisma.service';
import {
  CreateAdmissionCycleDto,
  CreateUniversityDto,
  CreateUniversityProgramDto,
  ListUniversitiesQueryDto,
  UpdateAdmissionCycleDto,
  UpdateUniversityDto,
  UpdateUniversityProgramDto,
} from './dto/universities.dto';

@Injectable()
export class UniversitiesService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(actor: AuthenticatedUser, query: ListUniversitiesQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const includeArchived =
      actor.role === UserRole.ADMIN ? Boolean(query.includeArchived) : false;

    const where: Prisma.UniversityWhereInput = {
      ...(includeArchived ? {} : { archivedAt: null }),
      ...(query.country
        ? { country: { contains: query.country.trim(), mode: 'insensitive' } }
        : {}),
      ...(query.financialAidAvailable !== undefined
        ? { financialAidAvailable: query.financialAidAvailable }
        : {}),
      ...(query.search && query.search.trim().length > 0
        ? {
            OR: [
              { name: { contains: query.search.trim(), mode: 'insensitive' } },
              { country: { contains: query.search.trim(), mode: 'insensitive' } },
              { city: { contains: query.search.trim(), mode: 'insensitive' } },
              {
                description: {
                  contains: query.search.trim(),
                  mode: 'insensitive',
                },
              },
            ],
          }
        : {}),
    };

    const [total, items] = await Promise.all([
      this.prisma.university.count({ where }),
      this.prisma.university.findMany({
        where,
        skip,
        take: limit,
        include: {
          programs: { where: { archivedAt: null }, orderBy: { name: 'asc' } },
          _count: {
            select: { applications: { where: { archivedAt: null } } },
          },
        },
        orderBy: { [query.sortBy]: query.sortOrder },
      }),
    ]);

    return buildPaginatedResponse(items, total, page, limit);
  }

  async findOneById(universityId: string) {
    const university = await this.prisma.university.findUnique({
      where: { id: universityId },
      include: {
        programs: { where: { archivedAt: null }, orderBy: { name: 'asc' } },
        _count: {
          select: { applications: { where: { archivedAt: null } } },
        },
      },
    });
    if (!university) {
      throw new NotFoundException(`University "${universityId}" not found.`);
    }
    return university;
  }

  async createUniversity(actor: AuthenticatedUser, dto: CreateUniversityDto) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Only Admin can manage the university catalog.');
    }

    const name = dto.name.trim();
    const country = dto.country.trim();

    return this.prisma.$transaction(async (tx) => {
      const duplicate = await tx.university.findFirst({
        where: {
          name: { equals: name, mode: 'insensitive' },
          country: { equals: country, mode: 'insensitive' },
        },
        select: { id: true },
      });

      if (duplicate) {
        throw new ConflictException(
          `University "${name}" in "${country}" already exists in the catalog.`,
        );
      }

      const university = await tx.university.create({
        data: {
          name,
          country,
          city: dto.city ?? null,
          website: dto.website ?? null,
          description: dto.description ?? null,
          universityType: dto.universityType ?? null,
          applicationFee: dto.applicationFee ?? null,
          tuitionInfo: dto.tuitionInfo ?? null,
          financialAidAvailable: Boolean(dto.financialAidAvailable),
          financialAidInfo: dto.financialAidInfo ?? null,
          englishProficiencyReq: dto.englishProficiencyReq ?? null,
          standardizedTestPolicy: dto.standardizedTestPolicy ?? null,
          applicationDeadlines:
            dto.applicationDeadlines !== undefined
              ? (dto.applicationDeadlines as Prisma.InputJsonValue)
              : undefined,
          admissionRequirements:
            dto.admissionRequirements !== undefined
              ? (dto.admissionRequirements as Prisma.InputJsonValue)
              : undefined,
        },
        include: { programs: true },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          category: 'university',
          actionType: 'UNIVERSITY_CREATED',
          actionDescription: `${actor.fullName} added university "${university.name}" (${university.country})`,
          entityType: 'university',
          entityId: university.id,
        },
      });

      return university;
    });
  }

  async findOrCreateCustomUniversity(
    actor: AuthenticatedUser,
    dto: CreateUniversityDto,
  ) {
    const name = dto.name.trim();
    const country = dto.country.trim();
    const existing = await this.prisma.university.findFirst({
      where: {
        name: { equals: name, mode: 'insensitive' },
        country: { equals: country, mode: 'insensitive' },
        archivedAt: null,
      },
      include: {
        programs: { where: { archivedAt: null } },
      },
    });
    if (existing) {
      return existing;
    }

    return this.prisma.$transaction(async (tx) => {
      const created = await tx.university.create({
        data: {
          name,
          country,
          city: dto.city?.trim() || null,
          website: dto.website?.trim() || null,
          description: dto.description?.trim() || null,
          universityType: dto.universityType?.trim() || 'University',
          applicationFee: dto.applicationFee?.trim() || null,
          tuitionInfo: dto.tuitionInfo?.trim() || null,
          financialAidAvailable: Boolean(dto.financialAidAvailable),
          financialAidInfo: dto.financialAidInfo?.trim() || null,
          englishProficiencyReq: dto.englishProficiencyReq?.trim() || null,
          standardizedTestPolicy: dto.standardizedTestPolicy?.trim() || null,
        },
        include: {
          programs: { where: { archivedAt: null } },
        },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId: actor.studentProfileId,
          curatorId: actor.curatorProfileId,
          category: 'university',
          actionType: 'CUSTOM_UNIVERSITY_ADDED',
          actionDescription: `${actor.fullName} added "${created.name}" (${created.country})`,
          entityType: 'university',
          entityId: created.id,
        },
      });

      return created;
    });
  }

  async updateUniversity(
    actor: AuthenticatedUser,
    universityId: string,
    dto: UpdateUniversityDto,
  ) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Only Admin can update universities.');
    }

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.university.findUnique({
        where: { id: universityId },
      });
      if (!existing) {
        throw new NotFoundException(`University "${universityId}" not found.`);
      }

      const nextName = dto.name !== undefined ? dto.name.trim() : existing.name;
      const nextCountry =
        dto.country !== undefined ? dto.country.trim() : existing.country;

      if (
        nextName.toLowerCase() !== existing.name.toLowerCase() ||
        nextCountry.toLowerCase() !== existing.country.toLowerCase()
      ) {
        const duplicate = await tx.university.findFirst({
          where: {
            id: { not: universityId },
            name: { equals: nextName, mode: 'insensitive' },
            country: { equals: nextCountry, mode: 'insensitive' },
          },
          select: { id: true },
        });
        if (duplicate) {
          throw new ConflictException(
            `University "${nextName}" in "${nextCountry}" already exists.`,
          );
        }
      }

      return tx.university.update({
        where: { id: universityId },
        data: {
          ...(dto.name !== undefined ? { name: nextName } : {}),
          ...(dto.country !== undefined ? { country: nextCountry } : {}),
          ...(dto.city !== undefined ? { city: dto.city } : {}),
          ...(dto.website !== undefined ? { website: dto.website } : {}),
          ...(dto.description !== undefined
            ? { description: dto.description }
            : {}),
          ...(dto.universityType !== undefined
            ? { universityType: dto.universityType }
            : {}),
          ...(dto.applicationFee !== undefined
            ? { applicationFee: dto.applicationFee }
            : {}),
          ...(dto.tuitionInfo !== undefined
            ? { tuitionInfo: dto.tuitionInfo }
            : {}),
          ...(dto.financialAidAvailable !== undefined
            ? { financialAidAvailable: dto.financialAidAvailable }
            : {}),
          ...(dto.financialAidInfo !== undefined
            ? { financialAidInfo: dto.financialAidInfo }
            : {}),
          ...(dto.englishProficiencyReq !== undefined
            ? { englishProficiencyReq: dto.englishProficiencyReq }
            : {}),
          ...(dto.standardizedTestPolicy !== undefined
            ? { standardizedTestPolicy: dto.standardizedTestPolicy }
            : {}),
          ...(dto.applicationDeadlines !== undefined
            ? {
                applicationDeadlines:
                  dto.applicationDeadlines as Prisma.InputJsonValue,
              }
            : {}),
          ...(dto.admissionRequirements !== undefined
            ? {
                admissionRequirements:
                  dto.admissionRequirements as Prisma.InputJsonValue,
              }
            : {}),
        },
        include: { programs: { where: { archivedAt: null } } },
      });
    });
  }

  async archiveUniversity(actor: AuthenticatedUser, universityId: string) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Only Admin can archive universities.');
    }

    const existing = await this.prisma.university.findUnique({
      where: { id: universityId },
    });
    if (!existing) {
      throw new NotFoundException(`University "${universityId}" not found.`);
    }
    if (existing.archivedAt) {
      throw new ConflictException('University is already archived.');
    }

    return this.prisma.university.update({
      where: { id: universityId },
      data: { archivedAt: new Date() },
    });
  }

  // --- Programs ---

  async addProgram(
    actor: AuthenticatedUser,
    universityId: string,
    dto: CreateUniversityProgramDto,
  ) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Only Admin can manage university programs.');
    }

    const university = await this.prisma.university.findFirst({
      where: { id: universityId, archivedAt: null },
      select: { id: true },
    });
    if (!university) {
      throw new NotFoundException(`Active university "${universityId}" not found.`);
    }

    const name = dto.name.trim();
    const duplicate = await this.prisma.universityProgram.findFirst({
      where: {
        universityId,
        name: { equals: name, mode: 'insensitive' },
      },
      select: { id: true },
    });
    if (duplicate) {
      throw new ConflictException(
        `Program "${name}" already exists for this university.`,
      );
    }

    return this.prisma.universityProgram.create({
      data: {
        universityId,
        name,
        degreeLevel: dto.degreeLevel ?? null,
        major: dto.major ?? null,
        description: dto.description ?? null,
        tuitionInfo: dto.tuitionInfo ?? null,
        admissionRequirements: dto.admissionRequirements ?? null,
        applicationDeadlineAt: dto.applicationDeadlineAt
          ? new Date(dto.applicationDeadlineAt)
          : null,
      },
    });
  }

  async updateProgram(
    actor: AuthenticatedUser,
    universityId: string,
    programId: string,
    dto: UpdateUniversityProgramDto,
  ) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Only Admin can update university programs.');
    }

    const existing = await this.prisma.universityProgram.findFirst({
      where: { id: programId, universityId, archivedAt: null },
    });
    if (!existing) {
      throw new NotFoundException(`Program "${programId}" not found.`);
    }

    return this.prisma.universityProgram.update({
      where: { id: programId },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.degreeLevel !== undefined ? { degreeLevel: dto.degreeLevel } : {}),
        ...(dto.major !== undefined ? { major: dto.major } : {}),
        ...(dto.description !== undefined ? { description: dto.description } : {}),
        ...(dto.tuitionInfo !== undefined ? { tuitionInfo: dto.tuitionInfo } : {}),
        ...(dto.admissionRequirements !== undefined
          ? { admissionRequirements: dto.admissionRequirements }
          : {}),
        ...(dto.applicationDeadlineAt !== undefined
          ? { applicationDeadlineAt: new Date(dto.applicationDeadlineAt) }
          : {}),
      },
    });
  }

  async archiveProgram(
    actor: AuthenticatedUser,
    universityId: string,
    programId: string,
  ) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Only Admin can archive university programs.');
    }

    const existing = await this.prisma.universityProgram.findFirst({
      where: { id: programId, universityId, archivedAt: null },
    });
    if (!existing) {
      throw new NotFoundException(`Program "${programId}" not found.`);
    }

    return this.prisma.universityProgram.update({
      where: { id: programId },
      data: { archivedAt: new Date() },
    });
  }

  // --- Admission Cycles ---

  private assertValidCycleDateRange(
    startDate?: Date | null,
    endDate?: Date | null,
  ) {
    if (startDate && endDate && endDate.getTime() < startDate.getTime()) {
      throw new BadRequestException(
        'Admission cycle endDate cannot be earlier than startDate.',
      );
    }
  }

  async listAdmissionCycles(includeArchived = false) {
    const [cycles, setting] = await Promise.all([
      this.prisma.admissionCycle.findMany({
        where: includeArchived ? undefined : { archivedAt: null },
        include: {
          _count: {
            select: {
              students: true,
              applications: true,
            },
          },
        },
        orderBy: [{ status: 'asc' }, { startDate: 'desc' }, { name: 'desc' }],
      }),
      this.prisma.systemSetting.findUnique({
        where: { id: 'default' },
        select: { defaultCycleId: true },
      }),
    ]);

    return cycles.map((c) => ({
      ...c,
      isDefault: setting?.defaultCycleId === c.id,
      studentCount: c._count.students,
      applicationCount: c._count.applications,
    }));
  }

  async createAdmissionCycle(
    actor: AuthenticatedUser,
    dto: CreateAdmissionCycleDto,
  ) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Only Admin can create admission cycles.');
    }

    const name = dto.name.trim();
    const startDate = dto.startDate ? new Date(dto.startDate) : null;
    const endDate = dto.endDate ? new Date(dto.endDate) : null;
    const deadlineAt = dto.deadlineAt ? new Date(dto.deadlineAt) : null;
    this.assertValidCycleDateRange(startDate, endDate);

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.admissionCycle.findFirst({
        where: { name: { equals: name, mode: 'insensitive' } },
        select: { id: true },
      });
      if (existing) {
        throw new ConflictException(`Admission cycle "${name}" already exists.`);
      }

      const status = dto.status ?? AdmissionCycleStatus.ACTIVE;
      const created = await tx.admissionCycle.create({
        data: {
          name,
          status,
          startDate,
          endDate,
          deadlineAt,
          description: dto.description?.trim() || null,
        },
        include: {
          _count: { select: { students: true, applications: true } },
        },
      });

      let isDefault = false;
      if (dto.setAsDefault && status === AdmissionCycleStatus.ACTIVE) {
        await tx.systemSetting.upsert({
          where: { id: 'default' },
          create: { id: 'default', defaultCycleId: created.id, updatedById: actor.id },
          update: { defaultCycleId: created.id, updatedById: actor.id },
        });
        isDefault = true;
      }

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          category: 'settings',
          actionType: 'ADMISSION_CYCLE_CREATED',
          actionDescription: `${actor.fullName} created admission cycle "${created.name}"`,
          entityType: 'admission_cycle',
          entityId: created.id,
        },
      });

      return {
        ...created,
        isDefault,
        studentCount: created._count.students,
        applicationCount: created._count.applications,
      };
    });
  }

  async updateAdmissionCycle(
    actor: AuthenticatedUser,
    cycleId: string,
    dto: UpdateAdmissionCycleDto,
  ) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Only Admin can update admission cycles.');
    }

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.admissionCycle.findUnique({
        where: { id: cycleId },
      });
      if (!existing) {
        throw new NotFoundException(`Admission cycle "${cycleId}" not found.`);
      }

      const nextName = dto.name !== undefined ? dto.name.trim() : existing.name;
      if (nextName.toLowerCase() !== existing.name.toLowerCase()) {
        const duplicate = await tx.admissionCycle.findFirst({
          where: {
            id: { not: cycleId },
            name: { equals: nextName, mode: 'insensitive' },
          },
          select: { id: true },
        });
        if (duplicate) {
          throw new ConflictException(`Admission cycle "${nextName}" already exists.`);
        }
      }

      const nextStartDate =
        dto.startDate !== undefined
          ? dto.startDate
            ? new Date(dto.startDate)
            : null
          : existing.startDate;
      const nextEndDate =
        dto.endDate !== undefined
          ? dto.endDate
            ? new Date(dto.endDate)
            : null
          : existing.endDate;
      this.assertValidCycleDateRange(nextStartDate, nextEndDate);

      const updated = await tx.admissionCycle.update({
        where: { id: cycleId },
        data: {
          ...(dto.name !== undefined ? { name: nextName } : {}),
          ...(dto.status !== undefined ? { status: dto.status } : {}),
          ...(dto.startDate !== undefined ? { startDate: nextStartDate } : {}),
          ...(dto.endDate !== undefined ? { endDate: nextEndDate } : {}),
          ...(dto.deadlineAt !== undefined
            ? { deadlineAt: dto.deadlineAt ? new Date(dto.deadlineAt) : null }
            : {}),
          ...(dto.description !== undefined
            ? { description: dto.description?.trim() || null }
            : {}),
        },
        include: {
          _count: { select: { students: true, applications: true } },
        },
      });

      if (dto.status === AdmissionCycleStatus.CLOSED) {
        await tx.systemSetting.updateMany({
          where: { id: 'default', defaultCycleId: cycleId },
          data: { defaultCycleId: null, updatedById: actor.id },
        });
      }

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          category: 'settings',
          actionType: 'ADMISSION_CYCLE_UPDATED',
          actionDescription: `${actor.fullName} updated admission cycle "${updated.name}"`,
          entityType: 'admission_cycle',
          entityId: cycleId,
        },
      });

      const setting = await tx.systemSetting.findUnique({
        where: { id: 'default' },
        select: { defaultCycleId: true },
      });

      return {
        ...updated,
        isDefault: setting?.defaultCycleId === updated.id,
        studentCount: updated._count.students,
        applicationCount: updated._count.applications,
      };
    });
  }

  async activateAdmissionCycle(
    actor: AuthenticatedUser,
    cycleId: string,
    setAsDefault = false,
  ) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Only Admin can activate admission cycles.');
    }

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.admissionCycle.findUnique({
        where: { id: cycleId },
      });
      if (!existing) {
        throw new NotFoundException(`Admission cycle "${cycleId}" not found.`);
      }

      const updated = await tx.admissionCycle.update({
        where: { id: cycleId },
        data: { status: AdmissionCycleStatus.ACTIVE, archivedAt: null },
        include: {
          _count: { select: { students: true, applications: true } },
        },
      });

      if (setAsDefault) {
        await tx.systemSetting.upsert({
          where: { id: 'default' },
          create: { id: 'default', defaultCycleId: cycleId, updatedById: actor.id },
          update: { defaultCycleId: cycleId, updatedById: actor.id },
        });
      }

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          category: 'settings',
          actionType: 'ADMISSION_CYCLE_ACTIVATED',
          actionDescription: `${actor.fullName} activated admission cycle "${updated.name}"${setAsDefault ? ' as default' : ''}`,
          entityType: 'admission_cycle',
          entityId: cycleId,
        },
      });

      const setting = await tx.systemSetting.findUnique({
        where: { id: 'default' },
        select: { defaultCycleId: true },
      });

      return {
        ...updated,
        isDefault: setting?.defaultCycleId === updated.id,
        studentCount: updated._count.students,
        applicationCount: updated._count.applications,
      };
    });
  }

  async deactivateAdmissionCycle(actor: AuthenticatedUser, cycleId: string) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Only Admin can deactivate admission cycles.');
    }

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.admissionCycle.findUnique({
        where: { id: cycleId },
      });
      if (!existing) {
        throw new NotFoundException(`Admission cycle "${cycleId}" not found.`);
      }

      const updated = await tx.admissionCycle.update({
        where: { id: cycleId },
        data: { status: AdmissionCycleStatus.CLOSED },
        include: {
          _count: { select: { students: true, applications: true } },
        },
      });

      await tx.systemSetting.updateMany({
        where: { id: 'default', defaultCycleId: cycleId },
        data: { defaultCycleId: null, updatedById: actor.id },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          category: 'settings',
          actionType: 'ADMISSION_CYCLE_DEACTIVATED',
          actionDescription: `${actor.fullName} deactivated admission cycle "${updated.name}"`,
          entityType: 'admission_cycle',
          entityId: cycleId,
        },
      });

      return {
        ...updated,
        isDefault: false,
        studentCount: updated._count.students,
        applicationCount: updated._count.applications,
      };
    });
  }

  async archiveAdmissionCycle(actor: AuthenticatedUser, cycleId: string) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Only Admin can archive admission cycles.');
    }

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.admissionCycle.findUnique({
        where: { id: cycleId },
      });
      if (!existing) {
        throw new NotFoundException(`Admission cycle "${cycleId}" not found.`);
      }

      const updated = await tx.admissionCycle.update({
        where: { id: cycleId },
        data: { archivedAt: new Date(), status: AdmissionCycleStatus.CLOSED },
        include: {
          _count: { select: { students: true, applications: true } },
        },
      });

      await tx.systemSetting.updateMany({
        where: { id: 'default', defaultCycleId: cycleId },
        data: { defaultCycleId: null, updatedById: actor.id },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          category: 'settings',
          actionType: 'ADMISSION_CYCLE_ARCHIVED',
          actionDescription: `${actor.fullName} archived admission cycle "${updated.name}"`,
          entityType: 'admission_cycle',
          entityId: cycleId,
        },
      });

      return {
        ...updated,
        isDefault: false,
        studentCount: updated._count.students,
        applicationCount: updated._count.applications,
      };
    });
  }

  async restoreAdmissionCycle(actor: AuthenticatedUser, cycleId: string) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Only Admin can restore admission cycles.');
    }

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.admissionCycle.findUnique({
        where: { id: cycleId },
      });
      if (!existing) {
        throw new NotFoundException(`Admission cycle "${cycleId}" not found.`);
      }

      const updated = await tx.admissionCycle.update({
        where: { id: cycleId },
        data: { archivedAt: null, status: AdmissionCycleStatus.ACTIVE },
        include: {
          _count: { select: { students: true, applications: true } },
        },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          category: 'settings',
          actionType: 'ADMISSION_CYCLE_RESTORED',
          actionDescription: `${actor.fullName} restored admission cycle "${updated.name}"`,
          entityType: 'admission_cycle',
          entityId: cycleId,
        },
      });

      const setting = await tx.systemSetting.findUnique({
        where: { id: 'default' },
        select: { defaultCycleId: true },
      });

      return {
        ...updated,
        isDefault: setting?.defaultCycleId === updated.id,
        studentCount: updated._count.students,
        applicationCount: updated._count.applications,
      };
    });
  }

  async deleteAdmissionCycle(actor: AuthenticatedUser, cycleId: string) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Only Admin can delete admission cycles.');
    }

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.admissionCycle.findUnique({
        where: { id: cycleId },
        include: {
          _count: { select: { students: true, applications: true, systemSettings: true } },
        },
      });
      if (!existing) {
        throw new NotFoundException(`Admission cycle "${cycleId}" not found.`);
      }

      if (
        existing._count.students > 0 ||
        existing._count.applications > 0 ||
        existing._count.systemSettings > 0
      ) {
        throw new ConflictException(
          `Cannot delete admission cycle "${existing.name}" because it is linked to ${existing._count.students} student(s), ${existing._count.applications} application(s), or default platform settings. Deactivate or archive it instead.`,
        );
      }

      await tx.admissionCycle.delete({ where: { id: cycleId } });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          category: 'settings',
          actionType: 'ADMISSION_CYCLE_DELETED',
          actionDescription: `${actor.fullName} deleted unused admission cycle "${existing.name}"`,
          entityType: 'admission_cycle',
          entityId: cycleId,
        },
      });

      return { deleted: true, id: cycleId };
    });
  }
}
