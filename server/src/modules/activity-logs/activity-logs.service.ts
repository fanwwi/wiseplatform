import { Injectable } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { OwnershipService } from '../../common/services/ownership.service';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class ActivityLogsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ownershipService: OwnershipService,
  ) {}

  async findRecent(actor: AuthenticatedUser, limit = 30) {
    const safeLimit = Math.min(Math.max(limit, 1), 100);

    if (actor.role === UserRole.ADMIN) {
      return this.prisma.activityLog.findMany({
        orderBy: { createdAt: 'desc' },
        take: safeLimit,
      });
    }

    if (actor.role === UserRole.CURATOR && actor.curatorProfileId) {
      // Respect current assignments: curators do not see student activity after unassignment
      const assignedIds = await this.ownershipService.getAssignedStudentIds(
        actor.curatorProfileId,
        false,
      );
      return this.prisma.activityLog.findMany({
        where: {
          OR: [
            { actorUserId: actor.id },
            ...(assignedIds.length > 0
              ? [{ studentId: { in: assignedIds } }]
              : []),
          ],
        },
        orderBy: { createdAt: 'desc' },
        take: safeLimit,
      });
    }

    if (actor.role === UserRole.STUDENT && actor.studentProfileId) {
      return this.prisma.activityLog.findMany({
        where: {
          studentId: actor.studentProfileId,
          actionType: {
            notIn: [
              'INTERNAL_NOTE_CREATED',
              'STUDENT_ISSUE_LOGGED',
              'STUDENT_ISSUE_UPDATED',
              'STUDENT_ISSUE_ARCHIVED',
              'CURATOR_ASSIGNED',
              'CURATOR_UNASSIGNED',
              'SECONDARY_CURATOR_ASSIGNED',
              'SECONDARY_CURATOR_REMOVED',
              'CREDENTIALS_VIEWED',
              'LOGIN_FAILED',
              'PASSWORD_CHANGED',
            ],
          },
        },
        orderBy: { createdAt: 'desc' },
        take: safeLimit,
      });
    }

    return [];
  }
}
