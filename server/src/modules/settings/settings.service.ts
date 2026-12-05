import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class SettingsService {
  constructor(private readonly prisma: PrismaService) {}

  async getSystemSettings() {
    const [settings, cycles, groups, assignmentCategories, resourceCategories] =
      await Promise.all([
        this.prisma.systemSetting.findUnique({
          where: { id: 'default' },
          include: { defaultCycle: true },
        }),
        this.prisma.admissionCycle.findMany({
          where: { archivedAt: null },
          orderBy: { name: 'desc' },
        }),
        this.prisma.studentGroup.findMany({
          where: { archivedAt: null },
          orderBy: { name: 'asc' },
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
      cycles,
      groups,
      assignmentCategories,
      resourceCategories,
    };
  }
}
