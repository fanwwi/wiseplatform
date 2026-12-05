import { ForbiddenException, Injectable } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { OwnershipService } from '../../common/services/ownership.service';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateCuratorNoteDto } from './dto/create-curator-note.dto';

@Injectable()
export class NotesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ownershipService: OwnershipService,
  ) {}

  async findByStudent(actor: AuthenticatedUser, studentId: string) {
    await this.ownershipService.assertCanAccessStaffOnlyStudentData(
      actor,
      studentId,
      false,
    );

    return this.prisma.curatorNote.findMany({
      where: {
        studentId,
        archivedAt: null,
        ...(actor.role === UserRole.ADMIN ? {} : { adminOnly: false }),
      },
      include: {
        author: {
          select: { id: true, fullName: true, role: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createForStudent(
    actor: AuthenticatedUser,
    studentId: string,
    dto: CreateCuratorNoteDto,
  ) {
    await this.ownershipService.assertCanAccessStaffOnlyStudentData(
      actor,
      studentId,
      true,
    );

    if (dto.adminOnly && actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException(
        'Only the Admin can create admin-only confidential notes.',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const note = await tx.curatorNote.create({
        data: {
          studentId,
          authorId: actor.id,
          body: dto.body.trim(),
          adminOnly: actor.role === UserRole.ADMIN ? Boolean(dto.adminOnly) : false,
        },
        include: {
          author: {
            select: { id: true, fullName: true, role: true },
          },
        },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId,
          curatorId: actor.curatorProfileId,
          category: 'feedback',
          actionType: 'INTERNAL_NOTE_CREATED',
          actionDescription: `${actor.fullName} added an internal note`,
          entityType: 'curator_note',
          entityId: note.id,
        },
      });

      return note;
    });
  }
}
