import { Injectable } from '@nestjs/common';
import { ResourceVisibility, UserRole } from '@prisma/client';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class ResourcesService {
  constructor(private readonly prisma: PrismaService) {}

  findVisible(actor: AuthenticatedUser, includeArchived = false) {
    const isStaffAdmin = actor.role === UserRole.ADMIN;
    return this.prisma.resource.findMany({
      where: {
        ...(isStaffAdmin && includeArchived ? {} : { archivedAt: null }),
        ...(isStaffAdmin ? {} : { visibility: ResourceVisibility.PUBLISHED }),
      },
      include: { category: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  findCategories() {
    return this.prisma.resourceCategory.findMany({
      where: { archivedAt: null },
      orderBy: { name: 'asc' },
    });
  }
}
