import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(includeArchived = false) {
    return this.prisma.user.findMany({
      where: includeArchived ? undefined : { archivedAt: null },
      select: {
        id: true,
        email: true,
        role: true,
        fullName: true,
        initials: true,
        locale: true,
        timezone: true,
        isActive: true,
        lastLoginAt: true,
        archivedAt: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  }
}
