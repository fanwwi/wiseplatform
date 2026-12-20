import { Injectable, Logger } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class StudentWorkTrackerService {
  private readonly logger = new Logger(StudentWorkTrackerService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Records meaningful curator/admin work on a student profile (e.g., assigning a task,
   * reviewing a submission, updating a goal/milestone, writing feedback/notes, or holding a meeting).
   * Passive reads/page views and student self-actions never reset curator inactivity tracking.
   */
  async recordMeaningfulWork(
    studentId: string | null | undefined,
    actorRole?: UserRole,
    at: Date = new Date(),
  ): Promise<void> {
    if (!studentId) return;
    if (
      actorRole !== undefined &&
      actorRole !== UserRole.ADMIN &&
      actorRole !== UserRole.CURATOR &&
      actorRole !== UserRole.MENTOR
    ) {
      return;
    }

    try {
      await this.prisma.studentProfile.updateMany({
        where: { id: studentId },
        data: { lastCuratorActivityAt: at },
      });
    } catch (err) {
      this.logger.debug(
        `Unable to update lastCuratorActivityAt for student ${studentId}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
}
