import { Injectable } from '@nestjs/common';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { OwnershipService } from '../../common/services/ownership.service';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class DeadlinesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ownershipService: OwnershipService,
  ) {}

  async findByStudent(actor: AuthenticatedUser, studentId: string) {
    await this.ownershipService.assertCanReadStudent(actor, studentId);
    return this.prisma.deadline.findMany({
      where: { studentId, archivedAt: null },
      include: {
        history: {
          orderBy: { changedAt: 'desc' },
        },
      },
      orderBy: { currentDueAt: 'asc' },
    });
  }
}
