import { Injectable } from '@nestjs/common';
import { NotificationEventType, Prisma, UserRole } from '@prisma/client';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { OwnershipService } from '../../common/services/ownership.service';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { CreateCuratorNoteDto } from './dto/create-curator-note.dto';

@Injectable()
export class NotesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ownershipService: OwnershipService,
    private readonly notificationsService: NotificationsService,
  ) {}

  private buildVisibilityWhere(
    actor: AuthenticatedUser,
  ): Prisma.CuratorNoteWhereInput {
    if (actor.role === UserRole.ADMIN) {
      return {};
    }
    if (actor.role === UserRole.STUDENT) {
      // Students NEVER see adminOnly or curatorOnly notes
      return { adminOnly: false, curatorOnly: false };
    }
    // Curators and Mentors see normal notes, Admin's staff-only (curatorOnly) notes,
    // and their own adminOnly notes sent to Admin
    return {
      OR: [{ adminOnly: false }, { authorId: actor.id }],
    };
  }

  async findSharedByStudent(actor: AuthenticatedUser, studentId: string) {
    await this.ownershipService.assertCanReadStudent(actor, studentId);
    return this.prisma.curatorNote.findMany({
      where: {
        studentId,
        archivedAt: null,
        ...this.buildVisibilityWhere(actor),
      },
      include: {
        author: {
          select: { id: true, fullName: true, role: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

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
        ...this.buildVisibilityWhere(actor),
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

    // Curator can set adminOnly (notify Admin, hidden from Student).
    // Admin can set curatorOnly (notify Curator, hidden from Student) or adminOnly.
    const adminOnly = Boolean(dto.adminOnly);
    const curatorOnly =
      actor.role === UserRole.ADMIN && !adminOnly
        ? Boolean(dto.curatorOnly)
        : false;

    const note = await this.prisma.$transaction(async (tx) => {
      const created = await tx.curatorNote.create({
        data: {
          studentId,
          authorId: actor.id,
          category: dto.category?.trim() || 'General',
          body: dto.body.trim(),
          adminOnly,
          curatorOnly,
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
          mentorId: actor.mentorProfileId,
          category: 'feedback',
          actionType: 'INTERNAL_NOTE_CREATED',
          actionDescription: `${actor.fullName} added a note`,
          entityType: 'curator_note',
          entityId: created.id,
        },
      });

      await tx.studentProfile.update({
        where: { id: studentId },
        data: { lastCuratorActivityAt: new Date() },
      });

      return created;
    });

    const [student, admins] = await Promise.all([
      this.prisma.studentProfile.findUnique({
        where: { id: studentId },
        select: {
          userId: true,
          user: { select: { fullName: true } },
          curatorAssignments: {
            where: { isActive: true },
            select: {
              curator: { select: { userId: true } },
            },
          },
          mentorAssignments: {
            where: { isActive: true },
            select: {
              mentor: { select: { userId: true } },
            },
          },
        },
      }),
      this.prisma.user.findMany({
        where: { role: UserRole.ADMIN, isActive: true, archivedAt: null },
        select: { id: true },
      }),
    ]);

    const studentName = student?.user?.fullName || 'student';
    const curatorUserIds = (student?.curatorAssignments || [])
      .map((a) => a.curator?.userId)
      .filter((id): id is string => Boolean(id));
    const mentorUserIds = (student?.mentorAssignments || [])
      .map((a) => a.mentor?.userId)
      .filter((id): id is string => Boolean(id));
    const catLabel =
      note.category && note.category !== 'General' ? note.category : '';
    const catTag = catLabel ? `[${catLabel}] ` : '';
    const preview =
      note.body.length > 160 ? `${note.body.slice(0, 157)}...` : note.body;

    const dispatches: Promise<unknown>[] = [];

    if (note.adminOnly) {
      // Hidden from Student — notify Admin(s) only
      const prefix = catLabel ? `[Admin-only · ${catLabel}] ` : '[Admin-only] ';
      for (const adm of admins) {
        if (adm.id === actor.id) continue;
        dispatches.push(
          this.notificationsService.dispatch({
            recipientUserId: adm.id,
            senderUserId: actor.id,
            eventType: NotificationEventType.NEW_FEEDBACK,
            title: `${prefix}Note from ${actor.fullName} on ${studentName}`,
            message: preview,
            relatedEntityType: 'CuratorNote',
            relatedEntityId: note.id,
            targetHref: `/admin/students/${studentId}`,
            adminHref: `/admin/students/${studentId}`,
          }),
        );
      }
    } else if (note.curatorOnly) {
      // Hidden from Student — notify assigned Curator(s) and Mentor(s)
      const curatorPrefix = catLabel
        ? `[Curator-only · ${catLabel}] `
        : '[Curator-only] ';
      const mentorPrefix = catLabel
        ? `[Staff-only · ${catLabel}] `
        : '[Staff-only] ';
      for (const curUserId of new Set(curatorUserIds)) {
        if (curUserId === actor.id) continue;
        dispatches.push(
          this.notificationsService.dispatch({
            recipientUserId: curUserId,
            senderUserId: actor.id,
            eventType: NotificationEventType.NEW_FEEDBACK,
            title: `${curatorPrefix}Note from ${actor.fullName} on ${studentName}`,
            message: preview,
            relatedEntityType: 'CuratorNote',
            relatedEntityId: note.id,
            targetHref: `/curator/students/${studentId}`,
            adminHref: `/admin/students/${studentId}`,
          }),
        );
      }
      for (const mentorUserId of new Set(mentorUserIds)) {
        if (mentorUserId === actor.id) continue;
        dispatches.push(
          this.notificationsService.dispatch({
            recipientUserId: mentorUserId,
            senderUserId: actor.id,
            eventType: NotificationEventType.NEW_FEEDBACK,
            title: `${mentorPrefix}Note from ${actor.fullName} on ${studentName}`,
            message: preview,
            relatedEntityType: 'CuratorNote',
            relatedEntityId: note.id,
            targetHref: `/mentor/students/${studentId}`,
            adminHref: `/admin/students/${studentId}`,
          }),
        );
      }
    } else {
      // Shared individual student note — notify Student, plus Admin, Curator & Mentor
      if (student?.userId && student.userId !== actor.id) {
        dispatches.push(
          this.notificationsService.dispatch({
            recipientUserId: student.userId,
            senderUserId: actor.id,
            eventType: NotificationEventType.NEW_FEEDBACK,
            title: `${catTag}New note from ${actor.fullName}`,
            message: preview,
            relatedEntityType: 'CuratorNote',
            relatedEntityId: note.id,
            targetHref: '/student?tab=notes',
            adminHref: `/admin/students/${studentId}`,
          }),
        );
      }
      for (const adm of admins) {
        if (adm.id === actor.id) continue;
        dispatches.push(
          this.notificationsService.dispatch({
            recipientUserId: adm.id,
            senderUserId: actor.id,
            eventType: NotificationEventType.NEW_FEEDBACK,
            title: `${catTag}Note on ${studentName}`,
            message: preview,
            relatedEntityType: 'CuratorNote',
            relatedEntityId: note.id,
            targetHref: `/admin/students/${studentId}`,
            adminHref: `/admin/students/${studentId}`,
          }),
        );
      }
      for (const curUserId of new Set(curatorUserIds)) {
        if (curUserId === actor.id) continue;
        dispatches.push(
          this.notificationsService.dispatch({
            recipientUserId: curUserId,
            senderUserId: actor.id,
            eventType: NotificationEventType.NEW_FEEDBACK,
            title: `${catTag}Note on ${studentName}`,
            message: preview,
            relatedEntityType: 'CuratorNote',
            relatedEntityId: note.id,
            targetHref: `/curator/students/${studentId}`,
            adminHref: `/admin/students/${studentId}`,
          }),
        );
      }
      for (const mentorUserId of new Set(mentorUserIds)) {
        if (mentorUserId === actor.id) continue;
        dispatches.push(
          this.notificationsService.dispatch({
            recipientUserId: mentorUserId,
            senderUserId: actor.id,
            eventType: NotificationEventType.NEW_FEEDBACK,
            title: `${catTag}Note on ${studentName}`,
            message: preview,
            relatedEntityType: 'CuratorNote',
            relatedEntityId: note.id,
            targetHref: `/mentor/students/${studentId}`,
            adminHref: `/admin/students/${studentId}`,
          }),
        );
      }
    }

    if (dispatches.length > 0) {
      await Promise.all(dispatches);
    }

    return note;
  }
}
