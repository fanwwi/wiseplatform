import { Injectable } from '@nestjs/common';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { OwnershipService } from '../../common/services/ownership.service';
import { PrismaService } from '../../prisma/prisma.service';
import { UpdateStudentAssignmentDto } from './dto/update-student-assignment.dto';

@Injectable()
export class AssignmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ownershipService: OwnershipService,
  ) {}

  findTemplates(includeArchived = false) {
    return this.prisma.assignmentTemplate.findMany({
      where: includeArchived ? undefined : { archivedAt: null },
      include: { category: true },
      orderBy: { updatedAt: 'desc' },
    });
  }

  findCategories() {
    return this.prisma.assignmentCategory.findMany({
      where: { archivedAt: null },
      orderBy: { name: 'asc' },
    });
  }

  async findByStudent(actor: AuthenticatedUser, studentId: string) {
    await this.ownershipService.assertCanReadStudent(actor, studentId);
    return this.prisma.studentAssignment.findMany({
      where: { studentId, archivedAt: null },
      include: {
        category: true,
        submissions: {
          include: { attachments: true },
          orderBy: { attemptNumber: 'desc' },
        },
        reviews: {
          orderBy: { reviewedAt: 'desc' },
        },
      },
      orderBy: { currentDeadlineAt: 'asc' },
    });
  }

  async updateAssignment(
    actor: AuthenticatedUser,
    assignmentId: string,
    dto: UpdateStudentAssignmentDto,
  ) {
    const existing = await this.ownershipService.assertCanAccessAssignment(
      actor,
      assignmentId,
      true,
    );

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.studentAssignment.update({
        where: { id: existing.id },
        data: {
          ...(dto.title !== undefined ? { title: dto.title } : {}),
          ...(dto.description !== undefined ? { description: dto.description } : {}),
          ...(dto.personalInstruction !== undefined
            ? { personalInstruction: dto.personalInstruction }
            : {}),
          ...(dto.priority !== undefined ? { priority: dto.priority } : {}),
          ...(dto.status !== undefined ? { status: dto.status } : {}),
          ...(dto.currentDeadlineAt !== undefined
            ? { currentDeadlineAt: new Date(dto.currentDeadlineAt) }
            : {}),
        },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId: existing.studentId,
          curatorId: actor.curatorProfileId,
          category: 'assignment',
          actionType: 'ASSIGNMENT_UPDATED',
          actionDescription: `${actor.fullName} updated assignment "${updated.title}"`,
          entityType: 'student_assignment',
          entityId: updated.id,
        },
      });

      return updated;
    });
  }
}
