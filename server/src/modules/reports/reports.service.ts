import { Injectable } from '@nestjs/common';
import { AssignmentStatus, StudentStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async getPlatformOverview() {
    const [activeStudents, activeCurators, overdueAssignments] =
      await Promise.all([
        this.prisma.studentProfile.count({
          where: { status: StudentStatus.ACTIVE, archivedAt: null },
        }),
        this.prisma.curatorProfile.count({
          where: { archivedAt: null },
        }),
        this.prisma.studentAssignment.count({
          where: { status: AssignmentStatus.OVERDUE, archivedAt: null },
        }),
      ]);

    return {
      activeStudents,
      activeCurators,
      overdueAssignments,
      generatedAt: new Date().toISOString(),
    };
  }
}
