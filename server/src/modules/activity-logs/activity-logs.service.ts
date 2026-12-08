import { Injectable } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class ActivityLogsService {
  constructor(private readonly prisma: PrismaService) {}

  findRecent(actor: AuthenticatedUser, limit = 30) {
    const safeLimit = Math.min(Math.max(limit, 1), 100);

    if (actor.role === UserRole.ADMIN) {
      return this.prisma.activityLog.findMany({
        orderBy: { createdAt: 'desc' },
        take: safeLimit,
      });
    }

    if (actor.role === UserRole.CURATOR && actor.curatorProfileId) {
      return this.prisma.activityLog.findMany({
        where: { curatorId: actor.curatorProfileId },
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
