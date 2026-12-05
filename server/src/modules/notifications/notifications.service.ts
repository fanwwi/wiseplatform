import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  findForUser(userId: string) {
    return this.prisma.notification.findMany({
      where: {
        recipientUserId: userId,
        archivedAt: null,
      },
      orderBy: { sentAt: 'desc' },
      take: 50,
    });
  }
}
