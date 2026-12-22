import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  AvailabilityHostRole,
  CuratorAssignmentRole,
  MeetingStatus,
  NotificationEventType,
  Prisma,
  UserRole,
} from '@prisma/client';
import { SAFE_USER_SELECT } from '../../common/constants/prisma-selects';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { OwnershipService } from '../../common/services/ownership.service';
import { StudentWorkTrackerService } from '../../common/services/student-work-tracker.service';
import { buildPaginatedResponse } from '../../common/utils/pagination.util';
import { PrismaService } from '../../prisma/prisma.service';
import { GoogleCalendarService } from '../google-calendar/google-calendar.service';
import { NotificationsService } from '../notifications/notifications.service';
import { formatUtcSlotInTimezone, normalizeTimezone } from './availability-time.util';
import { AvailabilityService } from './availability.service';
import {
  CancelMeetingDto,
  CreateMeetingDto,
  GetAvailabilityQueryDto,
  ListMeetingsQueryDto,
  UpdateMeetingDto,
} from './dto/meetings.dto';

const MEETING_INCLUDE = {
  curator: {
    select: {
      id: true,
      userId: true,
      user: { select: SAFE_USER_SELECT },
    },
  },
  mentor: {
    select: {
      id: true,
      userId: true,
      user: { select: SAFE_USER_SELECT },
    },
  },
  student: {
    select: {
      id: true,
      userId: true,
      user: { select: SAFE_USER_SELECT },
    },
  },
  createdBy: { select: SAFE_USER_SELECT },
  cancelledBy: { select: SAFE_USER_SELECT },
  availabilitySlot: {
    select: {
      id: true,
      date: true,
      startAt: true,
      endAt: true,
      timezone: true,
      status: true,
    },
  },
} satisfies Prisma.MeetingInclude;

const STUDENT_CANCELLATION_MIN_LEAD_MS = 6 * 60 * 60 * 1000; // 6 hours

function formatSlotNotificationParts(
  startAt: Date,
  endAt: Date,
  timezone?: string | null,
) {
  const safeTz = normalizeTimezone(timezone, 'UTC');
  return formatUtcSlotInTimezone(startAt, endAt, safeTz);
}

function formatWhenForUser(date: Date, timezone?: string | null): string {
  const tz = timezone || 'UTC';
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
  }
}

@Injectable()
export class MeetingsService {
  private readonly availability: AvailabilityService;

  constructor(
    private readonly prisma: PrismaService,
    private readonly ownershipService: OwnershipService,
    private readonly notificationsService: NotificationsService,
    @Optional() private readonly workTracker?: StudentWorkTrackerService,
    @Optional() private readonly googleCalendar?: GoogleCalendarService,
    @Optional() availabilityService?: AvailabilityService,
  ) {
    this.availability = availabilityService ?? new AvailabilityService(prisma);
  }

  getAvailability(actor: AuthenticatedUser, query: GetAvailabilityQueryDto) {
    return this.availability.getAvailability(actor, query);
  }

  async findAll(actor: AuthenticatedUser, query: ListMeetingsQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 50;
    const skip = (page - 1) * limit;

    const where: Prisma.MeetingWhereInput = {
      archivedAt: null,
      ...(query.status ? { status: query.status } : {}),
      ...(query.from || query.to
        ? {
            scheduledStartAt: {
              ...(query.from ? { gte: new Date(query.from) } : {}),
              ...(query.to ? { lte: new Date(query.to) } : {}),
            },
          }
        : {}),
    };

    if (actor.role === UserRole.ADMIN) {
      if (query.curatorId) where.curatorId = query.curatorId;
      if (query.mentorId) where.mentorId = query.mentorId;
      if (query.hostRole === 'CURATOR') {
        where.curatorId = query.curatorId ?? { not: null };
      } else if (query.hostRole === 'MENTOR') {
        where.mentorId = query.mentorId ?? { not: null };
      }
      if (query.studentId) where.studentId = query.studentId;
    } else if (actor.role === UserRole.CURATOR) {
      if (!actor.curatorProfileId) {
        return buildPaginatedResponse([], 0, page, limit);
      }
      if (query.curatorId && query.curatorId !== actor.curatorProfileId) {
        throw new ForbiddenException(
          'Curators can only view their own meeting calendar.',
        );
      }
      if (query.hostRole === 'MENTOR' || query.mentorId) {
        return buildPaginatedResponse([], 0, page, limit);
      }
      where.curatorId = actor.curatorProfileId;
      if (query.studentId) {
        await this.ownershipService.assertCanReadStudent(actor, query.studentId);
        where.studentId = query.studentId;
      }
    } else if (actor.role === UserRole.MENTOR) {
      if (!actor.mentorProfileId) {
        return buildPaginatedResponse([], 0, page, limit);
      }
      if (query.mentorId && query.mentorId !== actor.mentorProfileId) {
        throw new ForbiddenException(
          'Mentors can only view their own meeting calendar.',
        );
      }
      if (query.hostRole === 'CURATOR' || query.curatorId) {
        return buildPaginatedResponse([], 0, page, limit);
      }
      where.mentorId = actor.mentorProfileId;
      if (query.studentId) {
        await this.ownershipService.assertCanReadStudent(actor, query.studentId);
        where.studentId = query.studentId;
      }
    } else if (actor.role === UserRole.STUDENT) {
      if (!actor.studentProfileId) {
        return buildPaginatedResponse([], 0, page, limit);
      }
      where.studentId = actor.studentProfileId;
      if (query.curatorId) where.curatorId = query.curatorId;
      if (query.mentorId) where.mentorId = query.mentorId;
      if (query.hostRole === 'CURATOR') {
        where.curatorId = query.curatorId ?? { not: null };
      } else if (query.hostRole === 'MENTOR') {
        where.mentorId = query.mentorId ?? { not: null };
      }
    } else {
      throw new ForbiddenException('Unsupported role.');
    }

    const [total, items] = await Promise.all([
      this.prisma.meeting.count({ where }),
      this.prisma.meeting.findMany({
        where,
        include: MEETING_INCLUDE,
        orderBy: [{ scheduledStartAt: 'asc' }, { id: 'asc' }],
        skip,
        take: limit,
      }),
    ]);

    return buildPaginatedResponse(items, total, page, limit);
  }

  /**
   * Shared transactional booking path for BOTH Curator and Mentor meetings.
   * Requires an explicitly published, unbooked, non-expired manual AvailabilitySlot,
   * uses deterministic row-level locking (host profile -> student profile),
   * and atomically transitions the slot from AVAILABLE -> BOOKED.
   */
  private async createMeetingInternal(
    actor: AuthenticatedUser,
    hostRole: AvailabilityHostRole,
    hostProfileId: string,
    studentId: string,
    dto: CreateMeetingDto,
  ) {
    let parsedStart: Date | undefined;
    if (dto.scheduledStartAt) {
      parsedStart = new Date(dto.scheduledStartAt);
      if (Number.isNaN(parsedStart.getTime())) {
        throw new BadRequestException('Invalid meeting start date/time.');
      }
    }
    const isMentor = hostRole === AvailabilityHostRole.MENTOR;

    const meeting = await this.prisma.$transaction(async (tx) => {
      // Deterministic lock order prevents race conditions & deadlocks
      if (isMentor) {
        await tx.$executeRaw`SELECT id FROM mentor_profiles WHERE id = ${hostProfileId}::uuid FOR UPDATE`;
      } else {
        await tx.$executeRaw`SELECT id FROM curator_profiles WHERE id = ${hostProfileId}::uuid FOR UPDATE`;
      }
      await tx.$executeRaw`SELECT id FROM student_profiles WHERE id = ${studentId}::uuid FOR UPDATE`;

      const student = await tx.studentProfile.findFirst({
        where: { id: studentId, archivedAt: null },
        include: { user: { select: SAFE_USER_SELECT } },
      });
      if (!student) {
        throw new NotFoundException(`Active student "${studentId}" not found.`);
      }

      // Final authoritative manual slot validation
      const resolved = await this.availability.validateAndResolveBookingSlotTx(
        tx,
        {
          hostRole,
          hostId: hostProfileId,
          studentId,
          slotId: dto.slotId,
          scheduledStartAt: parsedStart,
          durationMinutes: dto.durationMinutes,
        },
      );

      const created = await tx.meeting.create({
        data: {
          curatorId: isMentor ? null : hostProfileId,
          mentorId: isMentor ? hostProfileId : null,
          studentId,
          createdById: actor.id,
          title: dto.title.trim(),
          topic: dto.topic?.trim() || null,
          notes: dto.notes?.trim() || null,
          meetingUrl: dto.meetingUrl?.trim() || null,
          scheduledStartAt: resolved.startAt,
          scheduledEndAt: resolved.endAt,
          durationMinutes: resolved.durationMinutes,
          status: MeetingStatus.SCHEDULED,
        },
        include: MEETING_INCLUDE,
      });

      // Atomically mark the manual slot as BOOKED and link it to this meeting
      await this.availability.claimSlotForMeetingTx(
        tx,
        resolved.slot.id,
        created.id,
      );

      if (
        actor.role === UserRole.ADMIN ||
        actor.role === UserRole.CURATOR ||
        actor.role === UserRole.MENTOR
      ) {
        await tx.studentProfile.update({
          where: { id: studentId },
          data: { lastCuratorActivityAt: new Date() },
        });
      }

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId,
          curatorId: isMentor ? null : hostProfileId,
          mentorId: isMentor ? hostProfileId : null,
          category: 'meeting',
          actionType: 'MEETING_BOOKED',
          actionDescription: `${actor.fullName} booked ${isMentor ? 'mentor ' : ''}meeting "${created.title}" (${resolved.startAt.toISOString()})`,
          entityType: 'meeting',
          entityId: created.id,
        },
      });

      return created;
    });

    // Notify slot owner AND confirm to student (never duplicate)
    const hostUserId = meeting.curator?.userId ?? meeting.mentor?.userId;
    const hostUser = meeting.curator?.user ?? meeting.mentor?.user;
    const hostHref = isMentor ? '/mentor/meetings' : '/curator/meetings';
    const hostRoleLabel = isMentor ? 'Mentor' : 'Curator';
    const slotTz =
      (meeting as any).availabilitySlot?.timezone || hostUser?.timezone || 'UTC';
    const hostParts = formatSlotNotificationParts(
      meeting.scheduledStartAt,
      meeting.scheduledEndAt,
      hostUser?.timezone || slotTz,
    );
    const studentParts = formatSlotNotificationParts(
      meeting.scheduledStartAt,
      meeting.scheduledEndAt,
      meeting.student.user.timezone || slotTz,
    );

    if (actor.role === UserRole.STUDENT) {
      if (hostUserId && hostUser) {
        await this.notificationsService.dispatch({
          recipientUserId: hostUserId,
          senderUserId: actor.id,
          eventType: NotificationEventType.MEETING_BOOKED,
          title: `New Meeting Booked: ${meeting.title}`,
          message: `Student: ${meeting.student.user.fullName} | Date: ${hostParts.date} | Time: ${hostParts.startTime}–${hostParts.endTime} (${hostParts.timezone}) | Title: ${meeting.title}`,
          relatedEntityType: 'meeting',
          relatedEntityId: meeting.id,
          targetHref: hostHref,
          adminHref: '/admin/meetings',
          dedupeKey: `meeting-booked:${meeting.id}:${hostUserId}`,
          sendEmail: true,
        });
      }

      // Confirmation notification to the student
      await this.notificationsService.dispatch({
        recipientUserId: meeting.student.userId,
        senderUserId: actor.id,
        eventType: NotificationEventType.MEETING_BOOKED,
        title: `Meeting Confirmed: ${meeting.title}`,
        message: `${hostRoleLabel}: ${hostUser?.fullName || hostRoleLabel} | Date: ${studentParts.date} | Time: ${studentParts.startTime}–${studentParts.endTime} (${studentParts.timezone}) | Title: ${meeting.title}`,
        relatedEntityType: 'meeting',
        relatedEntityId: meeting.id,
        targetHref: '/student/meetings',
        adminHref: '/admin/meetings',
        dedupeKey: `meeting-booked:${meeting.id}:${meeting.student.userId}`,
        sendEmail: false,
      });
    } else {
      await this.notificationsService.dispatch({
        recipientUserId: meeting.student.userId,
        senderUserId: actor.id,
        eventType: NotificationEventType.MEETING_BOOKED,
        title: `New ${hostRoleLabel} Meeting Scheduled: ${meeting.title}`,
        message: `${hostRoleLabel}: ${hostUser?.fullName || actor.fullName} | Date: ${studentParts.date} | Time: ${studentParts.startTime}–${studentParts.endTime} (${studentParts.timezone}) | Title: ${meeting.title}`,
        relatedEntityType: 'meeting',
        relatedEntityId: meeting.id,
        targetHref: '/student/meetings',
        adminHref: '/admin/meetings',
        dedupeKey: `meeting-booked:${meeting.id}:${meeting.student.userId}`,
        sendEmail: true,
      });

      if (actor.role === UserRole.ADMIN && hostUserId && hostUser) {
        await this.notificationsService.dispatch({
          recipientUserId: hostUserId,
          senderUserId: actor.id,
          eventType: NotificationEventType.MEETING_BOOKED,
          title: `New ${hostRoleLabel} Meeting Scheduled: ${meeting.title}`,
          message: `Student: ${meeting.student.user.fullName} | Date: ${hostParts.date} | Time: ${hostParts.startTime}–${hostParts.endTime} (${hostParts.timezone}) | Title: ${meeting.title}`,
          relatedEntityType: 'meeting',
          relatedEntityId: meeting.id,
          targetHref: hostHref,
          adminHref: '/admin/meetings',
          dedupeKey: `meeting-booked:${meeting.id}:${hostUserId}`,
          sendEmail: true,
        });
      }
    }

    this.googleCalendar?.triggerNonBlockingSyncForUsers(
      [hostUserId, meeting.student.userId].filter((id): id is string =>
        Boolean(id),
      ),
    );

    return meeting;
  }

  async createMeeting(actor: AuthenticatedUser, dto: CreateMeetingDto) {
    let studentId = dto.studentId;
    let curatorId = dto.curatorId;

    if (actor.role === UserRole.STUDENT) {
      if (!actor.studentProfileId) {
        throw new ForbiddenException('Student profile is not linked.');
      }
      if (studentId && studentId !== actor.studentProfileId) {
        throw new ForbiddenException(
          'Students can only book meetings for themselves.',
        );
      }
      studentId = actor.studentProfileId;

      const [primary, assignedMentor] = await Promise.all([
        this.availability.findAssignedCuratorForStudent(studentId),
        this.availability.findAssignedMentorForStudent(studentId),
      ]);

      const wantsMentor =
        dto.hostRole === 'MENTOR' ||
        Boolean(dto.mentorId) ||
        (!dto.curatorId &&
          dto.hostRole !== 'CURATOR' &&
          !primary &&
          Boolean(assignedMentor));

      if (wantsMentor) {
        if (!assignedMentor) {
          throw new BadRequestException(
            'You do not have an assigned Mentor to book a meeting with.',
          );
        }
        if (dto.mentorId && dto.mentorId !== assignedMentor.mentorId) {
          throw new ForbiddenException(
            'Students can only book meetings with their assigned Mentor.',
          );
        }
        return this.createMeetingInternal(
          actor,
          AvailabilityHostRole.MENTOR,
          assignedMentor.mentorId,
          studentId,
          dto,
        );
      }

      if (!primary) {
        throw new BadRequestException(
          'You do not have an assigned Primary Curator or Mentor to book a meeting with.',
        );
      }
      if (curatorId && curatorId !== primary.curatorId) {
        throw new ForbiddenException(
          'Students can only book meetings with their assigned Primary Curator.',
        );
      }
      return this.createMeetingInternal(
        actor,
        AvailabilityHostRole.CURATOR,
        primary.curatorId,
        studentId,
        dto,
      );
    }

    if (actor.role === UserRole.CURATOR) {
      if (!actor.curatorProfileId) {
        throw new ForbiddenException('Curator profile is not linked.');
      }
      if (!studentId) {
        throw new BadRequestException('studentId is required.');
      }
      if (curatorId && curatorId !== actor.curatorProfileId) {
        throw new ForbiddenException(
          'Curators can only schedule meetings for themselves.',
        );
      }
      if (dto.mentorId || dto.hostRole === 'MENTOR') {
        throw new ForbiddenException(
          'Curators cannot book meetings on behalf of a Mentor.',
        );
      }
      await this.ownershipService.assertCanWriteStudent(actor, studentId, false);
      return this.createMeetingInternal(
        actor,
        AvailabilityHostRole.CURATOR,
        actor.curatorProfileId,
        studentId,
        dto,
      );
    }

    if (actor.role === UserRole.MENTOR) {
      if (!actor.mentorProfileId) {
        throw new ForbiddenException('Mentor profile is not linked.');
      }
      if (!studentId) {
        throw new BadRequestException('studentId is required.');
      }
      if (dto.curatorId || dto.hostRole === 'CURATOR') {
        throw new ForbiddenException(
          'Mentors cannot book meetings on behalf of a Curator.',
        );
      }
      if (dto.mentorId && dto.mentorId !== actor.mentorProfileId) {
        throw new ForbiddenException(
          'Mentors can only schedule meetings for themselves.',
        );
      }
      await this.ownershipService.assertCanWriteStudent(actor, studentId, false);
      return this.createMeetingInternal(
        actor,
        AvailabilityHostRole.MENTOR,
        actor.mentorProfileId,
        studentId,
        dto,
      );
    }

    if (actor.role === UserRole.ADMIN) {
      if (!studentId) {
        throw new BadRequestException('studentId is required.');
      }
      if (dto.mentorId || dto.hostRole === 'MENTOR') {
        let targetMentorId = dto.mentorId;
        if (!targetMentorId) {
          const assignedMentor =
            await this.prisma.mentorStudentAssignment.findFirst({
              where: { studentId, isActive: true },
              select: { mentorId: true },
            });
          targetMentorId = assignedMentor?.mentorId;
        }
        if (!targetMentorId) {
          throw new BadRequestException(
            'mentorId is required or student must have an assigned Mentor.',
          );
        }
        return this.createMeetingInternal(
          actor,
          AvailabilityHostRole.MENTOR,
          targetMentorId,
          studentId,
          dto,
        );
      }
      if (!curatorId) {
        const primary =
          await this.availability.findAssignedCuratorForStudent(studentId);
        curatorId = primary?.curatorId;
      }
      if (!curatorId) {
        throw new BadRequestException('curatorId is required.');
      }
      return this.createMeetingInternal(
        actor,
        AvailabilityHostRole.CURATOR,
        curatorId,
        studentId,
        dto,
      );
    }

    throw new ForbiddenException('Unsupported role.');
  }

  private async assertCanAccessMeeting(
    actor: AuthenticatedUser,
    meetingId: string,
    requireWrite = false,
  ) {
    const meeting = await this.prisma.meeting.findFirst({
      where: { id: meetingId, archivedAt: null },
      include: MEETING_INCLUDE,
    });
    if (!meeting) {
      throw new NotFoundException(`Meeting "${meetingId}" not found.`);
    }

    if (actor.role === UserRole.ADMIN) return meeting;
    if (actor.role === UserRole.CURATOR) {
      if (meeting.curatorId !== actor.curatorProfileId) {
        throw new ForbiddenException(
          'You do not have permission to access or modify another curator’s meeting.',
        );
      }
      if (requireWrite) {
        await this.ownershipService.assertCanWriteStudent(
          actor,
          meeting.studentId,
          false,
        );
      }
      return meeting;
    }
    if (actor.role === UserRole.MENTOR) {
      if (meeting.mentorId !== actor.mentorProfileId) {
        throw new ForbiddenException(
          'You do not have permission to access or modify another mentor’s meeting.',
        );
      }
      if (requireWrite) {
        await this.ownershipService.assertCanWriteStudent(
          actor,
          meeting.studentId,
          false,
        );
      }
      return meeting;
    }
    if (actor.role === UserRole.STUDENT) {
      if (meeting.studentId !== actor.studentProfileId) {
        throw new ForbiddenException(
          'You do not have permission to access another student’s meeting.',
        );
      }
      return meeting;
    }

    throw new ForbiddenException('Unsupported role.');
  }

  async findOne(actor: AuthenticatedUser, meetingId: string) {
    return this.assertCanAccessMeeting(actor, meetingId, false);
  }

  async updateMeeting(
    actor: AuthenticatedUser,
    meetingId: string,
    dto: UpdateMeetingDto,
  ) {
    const existing = await this.assertCanAccessMeeting(actor, meetingId, true);

    if (existing.status === MeetingStatus.CANCELLED) {
      throw new ConflictException('Cancelled meetings cannot be modified.');
    }
    if (
      existing.status === MeetingStatus.COMPLETED &&
      actor.role !== UserRole.ADMIN
    ) {
      throw new ConflictException('Completed meetings cannot be modified.');
    }
    if (
      actor.role === UserRole.STUDENT &&
      dto.status === MeetingStatus.COMPLETED
    ) {
      throw new ForbiddenException('Students cannot mark a meeting completed.');
    }

    let requestedStart: Date | undefined;
    if (dto.scheduledStartAt) {
      requestedStart = new Date(dto.scheduledStartAt);
      if (Number.isNaN(requestedStart.getTime())) {
        throw new BadRequestException('Invalid meeting start date/time.');
      }
    }

    const rescheduling =
      Boolean(dto.slotId) ||
      (requestedStart !== undefined &&
        requestedStart.getTime() !== existing.scheduledStartAt.getTime()) ||
      (dto.durationMinutes !== undefined &&
        dto.durationMinutes !== existing.durationMinutes);

    const nextStatus =
      dto.status ??
      (rescheduling ? MeetingStatus.RESCHEDULED : existing.status);

    const updated = await this.prisma.$transaction(async (tx) => {
      let nextStart = existing.scheduledStartAt;
      let nextEnd = existing.scheduledEndAt;
      let nextDuration = existing.durationMinutes;

      if (rescheduling) {
        const isMentor = Boolean(existing.mentorId);
        const hostId = isMentor ? existing.mentorId! : existing.curatorId!;
        const hostRole = isMentor
          ? AvailabilityHostRole.MENTOR
          : AvailabilityHostRole.CURATOR;

        if (isMentor) {
          await tx.$executeRaw`SELECT id FROM mentor_profiles WHERE id = ${hostId}::uuid FOR UPDATE`;
        } else {
          await tx.$executeRaw`SELECT id FROM curator_profiles WHERE id = ${hostId}::uuid FOR UPDATE`;
        }
        await tx.$executeRaw`SELECT id FROM student_profiles WHERE id = ${existing.studentId}::uuid FOR UPDATE`;

        const resolved = await this.availability.validateAndResolveBookingSlotTx(
          tx,
          {
            hostRole,
            hostId,
            studentId: existing.studentId,
            slotId: dto.slotId,
            scheduledStartAt: requestedStart,
            durationMinutes: dto.durationMinutes,
            excludeMeetingId: existing.id,
          },
        );

        nextStart = resolved.startAt;
        nextEnd = resolved.endAt;
        nextDuration = resolved.durationMinutes;

        // Release previously booked slot (if any) and claim the newly selected slot
        await this.availability.releaseSlotForMeetingTx(tx, existing.id);
        await this.availability.claimSlotForMeetingTx(
          tx,
          resolved.slot.id,
          existing.id,
        );
      }

      const row = await tx.meeting.update({
        where: { id: existing.id },
        data: {
          ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
          ...(dto.topic !== undefined
            ? { topic: dto.topic.trim() || null }
            : {}),
          ...(dto.notes !== undefined
            ? { notes: dto.notes.trim() || null }
            : {}),
          ...(dto.meetingUrl !== undefined
            ? { meetingUrl: dto.meetingUrl.trim() || null }
            : {}),
          ...(rescheduling
            ? {
                scheduledStartAt: nextStart,
                scheduledEndAt: nextEnd,
                durationMinutes: nextDuration,
              }
            : {}),
          status: nextStatus,
        },
        include: MEETING_INCLUDE,
      });

      if (
        actor.role === UserRole.ADMIN ||
        actor.role === UserRole.CURATOR ||
        actor.role === UserRole.MENTOR
      ) {
        await tx.studentProfile.update({
          where: { id: existing.studentId },
          data: { lastCuratorActivityAt: new Date() },
        });
      }

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId: existing.studentId,
          curatorId: existing.curatorId,
          mentorId: existing.mentorId,
          category: 'meeting',
          actionType: 'MEETING_UPDATED',
          actionDescription: `${actor.fullName} updated meeting "${row.title}" (${row.status})`,
          entityType: 'meeting',
          entityId: row.id,
        },
      });

      return row;
    });

    const hostUserId = updated.curator?.userId ?? updated.mentor?.userId;
    const hostUser = updated.curator?.user ?? updated.mentor?.user;
    const hostHref = updated.mentor ? '/mentor/meetings' : '/curator/meetings';
    const recipientUserIds = (
      actor.role === UserRole.STUDENT
        ? [hostUserId]
        : actor.role === UserRole.CURATOR || actor.role === UserRole.MENTOR
          ? [updated.student.userId]
          : [updated.student.userId, hostUserId]
    ).filter((id): id is string => Boolean(id));

    for (const rid of recipientUserIds) {
      const targetUser =
        rid === hostUserId && hostUser ? hostUser : updated.student.user;
      const rolePrefix = updated.mentor ? 'Mentor' : 'Curator';
      await this.notificationsService.dispatch({
        recipientUserId: rid,
        senderUserId: actor.id,
        eventType: NotificationEventType.MEETING_UPDATED,
        title: `${rolePrefix} Meeting Updated: ${updated.title}`,
        message: `${actor.fullName} updated the meeting for ${formatWhenForUser(updated.scheduledStartAt, targetUser.timezone)} (${updated.status}).`,
        relatedEntityType: 'meeting',
        relatedEntityId: updated.id,
        targetHref: rid === hostUserId ? hostHref : '/student/meetings',
        adminHref: '/admin/meetings',
        dedupeKey: `meeting-updated:${updated.id}:${updated.updatedAt.getTime()}:${rid}`,
      });
    }

    this.googleCalendar?.triggerNonBlockingSyncForUsers(
      [hostUserId, updated.student.userId].filter((id): id is string =>
        Boolean(id),
      ),
    );

    return updated;
  }

  async cancelMeeting(
    actor: AuthenticatedUser,
    meetingId: string,
    dto: CancelMeetingDto,
  ) {
    const existing = await this.assertCanAccessMeeting(actor, meetingId, true);

    const now = new Date();
    const trimmedReason = dto.reason?.trim() || '';
    const msUntilStart = existing.scheduledStartAt.getTime() - now.getTime();
    const withinSixHourWindow = msUntilStart < STUDENT_CANCELLATION_MIN_LEAD_MS;

    // 6-hour cancellation rule & mandatory reason for students (calculated from actual UTC timestamp)
    if (actor.role === UserRole.STUDENT) {
      if (withinSixHourWindow) {
        throw new BadRequestException(
          'Meetings can only be cancelled at least 6 hours before the scheduled start time. Cancellation is no longer permitted through the student interface.',
        );
      }
      if (!trimmedReason) {
        throw new BadRequestException(
          'A cancellation reason is required to cancel a meeting.',
        );
      }
    }

    const isAdminOverride =
      actor.role === UserRole.ADMIN && withinSixHourWindow;

    const cancelled = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.meeting.updateMany({
        where: {
          id: existing.id,
          archivedAt: null,
          status: { notIn: [MeetingStatus.CANCELLED, MeetingStatus.COMPLETED] },
        },
        data: {
          status: MeetingStatus.CANCELLED,
          cancelledReason: trimmedReason || null,
          cancelledAt: now,
          cancelledById: actor.id,
        },
      });
      if (claimed.count !== 1) {
        throw new ConflictException(
          'This meeting is already cancelled or completed.',
        );
      }

      // Restore linked slot to AVAILABLE ONLY if it still exists, is BOOKED, and is still in the future
      await this.availability.releaseSlotForMeetingTx(tx, existing.id, now);

      const row = await tx.meeting.findUniqueOrThrow({
        where: { id: existing.id },
        include: MEETING_INCLUDE,
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId: existing.studentId,
          curatorId: existing.curatorId,
          mentorId: existing.mentorId,
          category: 'meeting',
          actionType: isAdminOverride
            ? 'MEETING_CANCELLED_ADMIN_OVERRIDE'
            : 'MEETING_CANCELLED',
          actionDescription: isAdminOverride
            ? `${actor.fullName} (Admin Override within 6h window) cancelled meeting "${existing.title}"${trimmedReason ? ` — Reason: ${trimmedReason}` : ''}`
            : `${actor.fullName} cancelled meeting "${existing.title}"${trimmedReason ? ` — Reason: ${trimmedReason}` : ''}`,
          entityType: 'meeting',
          entityId: existing.id,
          ...(isAdminOverride
            ? {
                metadata: {
                  adminOverride: true,
                  withinSixHourWindow: true,
                  hoursBeforeStart: Number((msUntilStart / 3_600_000).toFixed(2)),
                  reason: trimmedReason || null,
                },
              }
            : {}),
        },
      });

      return row;
    });

    const hostUserId = cancelled.curator?.userId ?? cancelled.mentor?.userId;
    const hostUser = cancelled.curator?.user ?? cancelled.mentor?.user;
    const hostHref = cancelled.mentor ? '/mentor/meetings' : '/curator/meetings';
    const slotTz =
      (cancelled as any).availabilitySlot?.timezone || hostUser?.timezone || 'UTC';
    const recipientUserIds = (
      actor.role === UserRole.STUDENT
        ? [hostUserId]
        : actor.role === UserRole.CURATOR || actor.role === UserRole.MENTOR
          ? [cancelled.student.userId]
          : [cancelled.student.userId, hostUserId]
    ).filter((id): id is string => Boolean(id));

    for (const rid of recipientUserIds) {
      const targetUser =
        rid === hostUserId && hostUser ? hostUser : cancelled.student.user;
      const parts = formatSlotNotificationParts(
        cancelled.scheduledStartAt,
        cancelled.scheduledEndAt,
        targetUser.timezone || slotTz,
      );
      const rolePrefix = cancelled.mentor ? 'Mentor' : 'Curator';
      const reasonSegment = cancelled.cancelledReason
        ? ` | Reason: ${cancelled.cancelledReason}`
        : '';

      await this.notificationsService.dispatch({
        recipientUserId: rid,
        senderUserId: actor.id,
        eventType: NotificationEventType.MEETING_CANCELLED,
        title: `${rolePrefix} Meeting Cancelled: ${cancelled.title}`,
        message: `Student: ${cancelled.student.user.fullName} | Meeting: ${cancelled.title} | Original Date & Time: ${parts.date} ${parts.startTime}–${parts.endTime} (${parts.timezone})${reasonSegment}`,
        relatedEntityType: 'meeting',
        relatedEntityId: cancelled.id,
        targetHref: rid === hostUserId ? hostHref : '/student/meetings',
        adminHref: '/admin/meetings',
        dedupeKey: `meeting-cancelled:${cancelled.id}:${rid}`,
      });
    }

    this.googleCalendar?.triggerNonBlockingSyncForUsers(
      [hostUserId, cancelled.student.userId].filter((id): id is string =>
        Boolean(id),
      ),
    );

    return cancelled;
  }
}
