import { createHash } from 'crypto';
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
  PriorityLevel,
  StaffTaskStatus,
  StudentRequestStatus,
  UserRole,
} from '@prisma/client';
import { SAFE_USER_SELECT } from '../../common/constants/prisma-selects';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { OwnershipService } from '../../common/services/ownership.service';
import { StudentWorkTrackerService } from '../../common/services/student-work-tracker.service';
import { buildPaginatedResponse } from '../../common/utils/pagination.util';
import { PrismaService } from '../../prisma/prisma.service';
import { AssignmentsService } from '../assignments/assignments.service';
import { GoogleCalendarService } from '../google-calendar/google-calendar.service';
import { NotificationsService } from '../notifications/notifications.service';
import { formatUtcSlotInTimezone, normalizeTimezone } from './availability-time.util';
import { AvailabilityService } from './availability.service';
import {
  AdminCreateStaffTaskDto,
  AdminUpdateStaffTaskDto,
  CancelMeetingDto,
  CreateFollowUpTaskDto,
  CreateMeetingDto,
  CreateMeetingHomeworkDto,
  CreateMeetingStaffTaskDto,
  GetAvailabilityQueryDto,
  ListAdminStaffTasksQueryDto,
  ListMeetingsQueryDto,
  ListStaffTasksQueryDto,
  SaveMeetingNotesDto,
  UpdateFollowUpTaskDto,
  UpdateMeetingDto,
  UpdateMeetingHomeworkDto,
  UpdateMeetingStaffTaskDto,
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
  notesUpdatedBy: { select: SAFE_USER_SELECT },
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
  followUpTasks: {
    where: { archivedAt: null },
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    include: {
      createdBy: { select: SAFE_USER_SELECT },
    },
  },
  staffTasks: {
    where: { archivedAt: null },
    orderBy: [{ isCompleted: 'asc' }, { dueAt: 'asc' }, { createdAt: 'desc' }],
    include: {
      ownerUser: { select: SAFE_USER_SELECT },
    },
  },
  homeworkAssignments: {
    where: { archivedAt: null },
    orderBy: [{ createdAt: 'asc' }],
    select: {
      id: true,
      title: true,
      description: true,
      instructions: true,
      priority: true,
      status: true,
      initialDeadlineAt: true,
      currentDeadlineAt: true,
      creatorRole: true,
      createdAt: true,
      updatedAt: true,
      assignedBy: { select: SAFE_USER_SELECT },
    },
  },
} satisfies Prisma.MeetingInclude;

function hashNotePayload(input: Record<string, unknown>): string {
  return createHash('sha256')
    .update(JSON.stringify(input))
    .digest('hex')
    .slice(0, 16);
}

function normalizeNullableText(value: string | null | undefined): string | null {
  if (value === undefined || value === null) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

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
    @Optional() private readonly assignmentsService?: AssignmentsService,
  ) {
    this.availability =
      availabilityService ?? new AvailabilityService(prisma, ownershipService);
  }

  private sanitizeMeetingForActor<T extends Record<string, any>>(
    meeting: T,
    actor: AuthenticatedUser,
  ): T {
    if (!meeting) {
      return meeting;
    }

    if (actor.role !== UserRole.STUDENT) {
      if (Array.isArray(meeting.staffTasks)) {
        return {
          ...meeting,
          staffTasks: meeting.staffTasks.filter(
            (task: any) => !task?.archivedAt && task?.ownerUserId === actor.id,
          ),
        };
      }
      return meeting;
    }

    const sanitized: Record<string, any> = {
      ...meeting,
      // Private internal staff notes & advisor tasks must NEVER be exposed to students
      internalStaffNotes: undefined,
      staffTasks: undefined,
    };

    // Hide unpublished draft meeting notes and their edit metadata from students
    if (!meeting.notesPublished) {
      sanitized.meetingSummary = null;
      sanitized.topicsDiscussed = null;
      sanitized.studentProgress = null;
      sanitized.problemsOrQuestions = null;
      sanitized.additionalComments = null;
      sanitized.notesUpdatedAt = null;
      sanitized.notesUpdatedById = null;
      sanitized.notesUpdatedBy = null;
    }

    // Only expose published, non-archived follow-up tasks to students
    if (Array.isArray(meeting.followUpTasks)) {
      sanitized.followUpTasks = meeting.followUpTasks.filter(
        (task: any) => Boolean(task?.isPublished) && !task?.archivedAt,
      );
    }

    return sanitized as T;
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

    return buildPaginatedResponse(
      items.map((item) => this.sanitizeMeetingForActor(item, actor)),
      total,
      page,
      limit,
    );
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

    this.googleCalendar?.triggerNonBlockingSyncForMeeting({
      studentProfileId: meeting.studentId,
      hostUserIds: [hostUserId, meeting.student.userId],
      curatorId: meeting.curatorId,
      mentorId: meeting.mentorId,
    });

    return this.sanitizeMeetingForActor(meeting, actor);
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
      if (actor.role === UserRole.STUDENT && dto.meetingUrl !== undefined) {
        throw new ForbiddenException('Students cannot set meeting links.');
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
      if (actor.role === UserRole.STUDENT && dto.meetingUrl !== undefined) {
        throw new ForbiddenException('Students cannot set meeting links.');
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
            await this.availability.findAssignedMentorForStudent(studentId);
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
      if (!actor.curatorProfileId || meeting.curatorId !== actor.curatorProfileId) {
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
      if (!actor.mentorProfileId || meeting.mentorId !== actor.mentorProfileId) {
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
      if (!actor.studentProfileId || meeting.studentId !== actor.studentProfileId) {
        throw new ForbiddenException(
          'You do not have permission to access another student’s meeting.',
        );
      }
      return meeting;
    }

    throw new ForbiddenException('Unsupported role.');
  }

  async findOne(actor: AuthenticatedUser, meetingId: string) {
    const meeting = await this.assertCanAccessMeeting(actor, meetingId, false);
    return this.sanitizeMeetingForActor(meeting, actor);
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
      dto.status !== undefined
    ) {
      throw new ForbiddenException(
        'Students cannot directly change meeting status; use cancel or reschedule.',
      );
    }
    if (actor.role === UserRole.STUDENT && dto.notes !== undefined) {
      throw new ForbiddenException('Students cannot edit staff meeting notes.');
    }
    if (actor.role === UserRole.STUDENT && dto.meetingUrl !== undefined) {
      throw new ForbiddenException('Students cannot modify meeting links.');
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

    this.googleCalendar?.triggerNonBlockingSyncForMeeting({
      studentProfileId: updated.studentId,
      hostUserIds: [hostUserId, updated.student.userId],
      curatorId: updated.curatorId,
      mentorId: updated.mentorId,
    });

    return this.sanitizeMeetingForActor(updated, actor);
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
      if (tx.$executeRaw) {
        if (existing.mentorId) {
          await tx.$executeRaw`SELECT id FROM mentor_profiles WHERE id = ${existing.mentorId}::uuid FOR UPDATE`;
        } else if (existing.curatorId) {
          await tx.$executeRaw`SELECT id FROM curator_profiles WHERE id = ${existing.curatorId}::uuid FOR UPDATE`;
        }
      }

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

    this.googleCalendar?.triggerNonBlockingSyncForMeeting({
      studentProfileId: cancelled.studentId,
      hostUserIds: [hostUserId, cancelled.student.userId],
      curatorId: cancelled.curatorId,
      mentorId: cancelled.mentorId,
    });

    return this.sanitizeMeetingForActor(cancelled, actor);
  }

  // -------------------------------------------------------------------------
  // MEETING NOTES, FOLLOW-UP TASKS & HOMEWORK (REUSING ASSIGNMENTS SYSTEM)
  // -------------------------------------------------------------------------

  private async assertCanManageMeetingFollowUp(
    actor: AuthenticatedUser,
    meetingId: string,
  ) {
    if (actor.role === UserRole.STUDENT) {
      throw new ForbiddenException(
        'Students cannot create or modify staff meeting notes, tasks, or homework.',
      );
    }
    const meeting = await this.assertCanAccessMeeting(actor, meetingId, true);
    if (meeting.status === MeetingStatus.CANCELLED) {
      throw new ConflictException(
        'Cannot modify notes, tasks, or homework on a cancelled meeting.',
      );
    }
    return meeting;
  }

  async saveMeetingNotes(
    actor: AuthenticatedUser,
    meetingId: string,
    dto: SaveMeetingNotesDto,
  ) {
    const existing = await this.assertCanManageMeetingFollowUp(actor, meetingId);
    const now = new Date();

    const nextSummary =
      dto.meetingSummary !== undefined
        ? normalizeNullableText(dto.meetingSummary)
        : existing.meetingSummary ?? null;
    const nextTopics =
      dto.topicsDiscussed !== undefined
        ? normalizeNullableText(dto.topicsDiscussed)
        : existing.topicsDiscussed ?? null;
    const nextProgress =
      dto.studentProgress !== undefined
        ? normalizeNullableText(dto.studentProgress)
        : existing.studentProgress ?? null;
    const nextProblems =
      dto.problemsOrQuestions !== undefined
        ? normalizeNullableText(dto.problemsOrQuestions)
        : existing.problemsOrQuestions ?? null;
    const nextComments =
      dto.additionalComments !== undefined
        ? normalizeNullableText(dto.additionalComments)
        : existing.additionalComments ?? null;
    const nextInternal =
      dto.internalStaffNotes !== undefined
        ? normalizeNullableText(dto.internalStaffNotes)
        : existing.internalStaffNotes ?? null;

    const prevPublishedContent = {
      meetingSummary: existing.meetingSummary ?? null,
      topicsDiscussed: existing.topicsDiscussed ?? null,
      studentProgress: existing.studentProgress ?? null,
      problemsOrQuestions: existing.problemsOrQuestions ?? null,
      additionalComments: existing.additionalComments ?? null,
    };
    const nextPublishedContent = {
      meetingSummary: nextSummary,
      topicsDiscussed: nextTopics,
      studentProgress: nextProgress,
      problemsOrQuestions: nextProblems,
      additionalComments: nextComments,
    };

    const prevHash = hashNotePayload(prevPublishedContent);
    const nextHash = hashNotePayload(nextPublishedContent);
    const hasAnyStudentVisibleNote = Object.values(nextPublishedContent).some(
      (v) => Boolean(v),
    );

    const willBePublished =
      dto.publish === true
        ? true
        : dto.publish === false
          ? existing.notesPublished
          : existing.notesPublished;

    if (willBePublished && !hasAnyStudentVisibleNote) {
      throw new BadRequestException(
        'Please write at least one meeting note field before publishing to the student.',
      );
    }

    const firstTimePublish = !existing.notesPublished && willBePublished;
    const meaningfulPublishedUpdate =
      existing.notesPublished && willBePublished && prevHash !== nextHash;
    const shouldNotify =
      dto.publish === true && (firstTimePublish || meaningfulPublishedUpdate);

    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.meeting.update({
        where: { id: existing.id },
        data: {
          meetingSummary: nextSummary,
          topicsDiscussed: nextTopics,
          studentProgress: nextProgress,
          problemsOrQuestions: nextProblems,
          additionalComments: nextComments,
          internalStaffNotes: nextInternal,
          notesPublished: willBePublished,
          ...(firstTimePublish ? { notesPublishedAt: now } : {}),
          notesUpdatedAt: now,
          notesUpdatedById: actor.id,
        },
        include: MEETING_INCLUDE,
      });

      await tx.studentProfile.update({
        where: { id: existing.studentId },
        data: { lastCuratorActivityAt: now },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId: existing.studentId,
          curatorId: existing.curatorId,
          mentorId: existing.mentorId,
          category: 'meeting',
          actionType: firstTimePublish
            ? 'MEETING_NOTES_PUBLISHED'
            : meaningfulPublishedUpdate
              ? 'MEETING_NOTES_UPDATED'
              : 'MEETING_NOTES_DRAFT_SAVED',
          actionDescription: `${actor.fullName} ${
            firstTimePublish
              ? 'published meeting notes'
              : meaningfulPublishedUpdate
                ? 'updated published meeting notes'
                : 'saved meeting notes draft'
          } for "${existing.title}"`,
          entityType: 'meeting',
          entityId: existing.id,
        },
      });

      return row;
    });

    let notifiedStudent = false;
    if (shouldNotify) {
      const roleLabel = existing.mentorId
        ? 'Mentor'
        : existing.curatorId
          ? 'Curator'
          : 'Advisor';
      const dispatched = await this.notificationsService.dispatch({
        recipientUserId: updated.student.userId,
        senderUserId: actor.id,
        eventType: NotificationEventType.MEETING_NOTES_PUBLISHED,
        title: firstTimePublish
          ? `New Meeting Notes Available: ${updated.title}`
          : `Meeting Notes Updated: ${updated.title}`,
        message: `${actor.fullName} (${roleLabel}) ${
          firstTimePublish
            ? 'published notes and summary'
            : 'updated the published notes'
        } for your meeting "${updated.title}".`,
        relatedEntityType: 'meeting',
        relatedEntityId: updated.id,
        targetHref: `/student/meetings?meetingId=${updated.id}&tab=notes`,
        adminHref: `/admin/meetings?meetingId=${updated.id}`,
        dedupeKey: `meeting-notes:${updated.id}:${firstTimePublish ? 'pub' : 'upd'}:${nextHash}`,
        sendEmail: true,
      });
      notifiedStudent = Boolean(dispatched);
    }

    return {
      meeting: updated,
      notifiedStudent,
    };
  }

  async publishMeetingWorkspace(
    actor: AuthenticatedUser,
    meetingId: string,
  ) {
    const existing = await this.assertCanManageMeetingFollowUp(actor, meetingId);
    const now = new Date();

    const txResult = await this.prisma.$transaction(async (tx) => {
      const fresh = tx.meeting?.findFirst
        ? await tx.meeting.findFirst({
            where: { id: existing.id, archivedAt: null },
            include: MEETING_INCLUDE,
          })
        : existing;
      if (!fresh || fresh.status === MeetingStatus.CANCELLED) {
        throw new ConflictException(
          'Cannot publish notes or tasks on a cancelled meeting.',
        );
      }

      const hasNotesContent = Boolean(
        fresh.meetingSummary ||
          fresh.topicsDiscussed ||
          fresh.studentProgress ||
          fresh.problemsOrQuestions ||
          fresh.additionalComments,
      );
      const draftTasks = (fresh.followUpTasks ?? []).filter(
        (t) => !t.isPublished && !t.archivedAt,
      );
      const draftTaskIds = draftTasks.map((t) => t.id);

      const publishingNotes = !fresh.notesPublished && hasNotesContent;
      const publishingTasksCount = draftTaskIds.length;

      if (!publishingNotes && publishingTasksCount === 0) {
        return {
          meeting: fresh,
          publishingNotes: false,
          publishingTasksCount: 0,
          draftTaskIds: [] as string[],
        };
      }

      if (publishingNotes) {
        await tx.meeting.update({
          where: { id: fresh.id },
          data: {
            notesPublished: true,
            notesPublishedAt: now,
            notesUpdatedAt: now,
            notesUpdatedById: actor.id,
          },
        });
      }
      if (publishingTasksCount > 0) {
        await tx.meetingFollowUpTask.updateMany({
          where: {
            id: { in: draftTaskIds },
            meetingId: fresh.id,
            isPublished: false,
            archivedAt: null,
          },
          data: {
            isPublished: true,
            publishedAt: now,
          },
        });
      }

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId: fresh.studentId,
          curatorId: fresh.curatorId,
          mentorId: fresh.mentorId,
          category: 'meeting',
          actionType: 'MEETING_WORKSPACE_PUBLISHED',
          actionDescription: `${actor.fullName} published meeting follow-up for "${fresh.title}" (notes: ${publishingNotes}, tasks: ${publishingTasksCount})`,
          entityType: 'meeting',
          entityId: fresh.id,
        },
      });

      const updated = await tx.meeting.findUniqueOrThrow({
        where: { id: fresh.id },
        include: MEETING_INCLUDE,
      });

      return {
        meeting: updated,
        publishingNotes,
        publishingTasksCount,
        draftTaskIds,
      };
    });

    if (!txResult.publishingNotes && txResult.publishingTasksCount === 0) {
      return {
        meeting: txResult.meeting,
        publishedNotes: false,
        publishedTasksCount: 0,
        notifiedStudent: false,
      };
    }

    // Send a single consolidated, deduplicated notification for this publish operation
    const batchHash = hashNotePayload({
      notes: txResult.publishingNotes,
      taskIds: [...txResult.draftTaskIds].sort(),
    });
    const summaryParts: string[] = [];
    if (txResult.publishingNotes) summaryParts.push('meeting notes');
    if (txResult.publishingTasksCount > 0) {
      summaryParts.push(`${txResult.publishingTasksCount} follow-up task(s)`);
    }

    const dispatched = await this.notificationsService.dispatch({
      recipientUserId: txResult.meeting.student.userId,
      senderUserId: actor.id,
      eventType: txResult.publishingNotes
        ? NotificationEventType.MEETING_NOTES_PUBLISHED
        : NotificationEventType.MEETING_FOLLOWUP_CREATED,
      title: `Meeting Follow-up Ready: ${txResult.meeting.title}`,
      message: `${actor.fullName} published ${summaryParts.join(' and ')} for your meeting "${txResult.meeting.title}".`,
      relatedEntityType: 'meeting',
      relatedEntityId: txResult.meeting.id,
      targetHref: `/student/meetings?meetingId=${txResult.meeting.id}&tab=${txResult.publishingNotes ? 'notes' : 'tasks'}`,
      adminHref: `/admin/meetings?meetingId=${txResult.meeting.id}`,
      dedupeKey: `meeting-publish:${txResult.meeting.id}:${batchHash}`,
      sendEmail: true,
    });

    this.googleCalendar?.triggerNonBlockingSyncForStudent(
      txResult.meeting.studentId,
    );

    return {
      meeting: txResult.meeting,
      publishedNotes: txResult.publishingNotes,
      publishedTasksCount: txResult.publishingTasksCount,
      notifiedStudent: Boolean(dispatched),
    };
  }

  async createFollowUpTask(
    actor: AuthenticatedUser,
    meetingId: string,
    dto: CreateFollowUpTaskDto,
  ) {
    const existing = await this.assertCanManageMeetingFollowUp(actor, meetingId);
    const now = new Date();
    const deadlineAt = dto.deadlineAt ? new Date(dto.deadlineAt) : null;
    if (deadlineAt && Number.isNaN(deadlineAt.getTime())) {
      throw new BadRequestException('Invalid follow-up task deadline.');
    }
    const isPublished = Boolean(dto.isPublished);

    const task = await this.prisma.$transaction(async (tx) => {
      const existingCount = await tx.meetingFollowUpTask.count({
        where: { meetingId: existing.id, archivedAt: null },
      });

      const created = await tx.meetingFollowUpTask.create({
        data: {
          meetingId: existing.id,
          studentId: existing.studentId,
          createdById: actor.id,
          title: dto.title.trim(),
          description: normalizeNullableText(dto.description),
          additionalInstructions: normalizeNullableText(
            dto.additionalInstructions,
          ),
          deadlineAt,
          priority: dto.priority ?? PriorityLevel.MEDIUM,
          isPublished,
          publishedAt: isPublished ? now : null,
          sortOrder: existingCount,
        },
        include: {
          createdBy: { select: SAFE_USER_SELECT },
        },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId: existing.studentId,
          curatorId: existing.curatorId,
          mentorId: existing.mentorId,
          category: 'meeting',
          actionType: 'MEETING_FOLLOWUP_TASK_CREATED',
          actionDescription: `${actor.fullName} created follow-up task "${created.title}" on meeting "${existing.title}"`,
          entityType: 'meeting_follow_up_task',
          entityId: created.id,
        },
      });

      return created;
    });

    let notifiedStudent = false;
    if (isPublished) {
      const dispatched = await this.notificationsService.dispatch({
        recipientUserId: existing.student.userId,
        senderUserId: actor.id,
        eventType: NotificationEventType.MEETING_FOLLOWUP_CREATED,
        title: `New Follow-up Task: ${task.title}`,
        message: `${actor.fullName} added a follow-up task "${task.title}" from your meeting "${existing.title}".`,
        relatedEntityType: 'meeting_follow_up_task',
        relatedEntityId: task.id,
        targetHref: `/student/meetings?meetingId=${existing.id}&tab=tasks`,
        adminHref: `/admin/meetings?meetingId=${existing.id}`,
        dedupeKey: `meeting-task-pub:${task.id}`,
        sendEmail: true,
      });
      notifiedStudent = Boolean(dispatched);
    }

    if (isPublished) {
      this.googleCalendar?.triggerNonBlockingSyncForStudent(existing.studentId);
    }

    return {
      task,
      notifiedStudent,
    };
  }

  async updateFollowUpTask(
    actor: AuthenticatedUser,
    meetingId: string,
    taskId: string,
    dto: UpdateFollowUpTaskDto,
  ) {
    const meeting = await this.assertCanAccessMeeting(
      actor,
      meetingId,
      actor.role !== UserRole.STUDENT,
    );

    if (meeting.status === MeetingStatus.CANCELLED) {
      throw new ConflictException('Cannot update tasks on a cancelled meeting.');
    }

    const existingTask = await this.prisma.meetingFollowUpTask.findFirst({
      where: { id: taskId, meetingId: meeting.id, archivedAt: null },
    });
    if (!existingTask) {
      throw new NotFoundException('Follow-up task not found.');
    }

    // Students may ONLY toggle completion on published tasks
    if (actor.role === UserRole.STUDENT) {
      if (!existingTask.isPublished) {
        throw new NotFoundException('Follow-up task not found.');
      }
      if (
        dto.title !== undefined ||
        dto.description !== undefined ||
        dto.additionalInstructions !== undefined ||
        dto.deadlineAt !== undefined ||
        dto.priority !== undefined ||
        dto.isPublished !== undefined
      ) {
        throw new ForbiddenException(
          'Students cannot edit staff-created follow-up tasks.',
        );
      }
      if (dto.isCompleted === undefined) {
        return { task: existingTask, notifiedStudent: false };
      }
      const toggled = await this.prisma.meetingFollowUpTask.update({
        where: { id: taskId },
        data: {
          isCompleted: dto.isCompleted,
          completedAt: dto.isCompleted ? new Date() : null,
        },
        include: {
          createdBy: { select: SAFE_USER_SELECT },
        },
      });
      return { task: toggled, notifiedStudent: false };
    }

    const now = new Date();
    const nextDeadline =
      dto.deadlineAt === undefined
        ? existingTask.deadlineAt
        : dto.deadlineAt === null
          ? null
          : new Date(dto.deadlineAt);
    if (nextDeadline && Number.isNaN(nextDeadline.getTime())) {
      throw new BadRequestException('Invalid follow-up task deadline.');
    }

    const nextTitle =
      dto.title !== undefined ? dto.title.trim() : existingTask.title;
    const nextDesc =
      dto.description !== undefined
        ? normalizeNullableText(dto.description)
        : existingTask.description;
    const nextInstr =
      dto.additionalInstructions !== undefined
        ? normalizeNullableText(dto.additionalInstructions)
        : existingTask.additionalInstructions;
    const nextPriority = dto.priority ?? existingTask.priority;
    const nextPublished =
      dto.isPublished !== undefined ? dto.isPublished : existingTask.isPublished;

    const prevContentHash = hashNotePayload({
      title: existingTask.title,
      description: existingTask.description,
      additionalInstructions: existingTask.additionalInstructions,
      deadlineAt: existingTask.deadlineAt?.toISOString() ?? null,
      priority: existingTask.priority,
    });
    const nextContentHash = hashNotePayload({
      title: nextTitle,
      description: nextDesc,
      additionalInstructions: nextInstr,
      deadlineAt: nextDeadline?.toISOString() ?? null,
      priority: nextPriority,
    });

    const neverPublishedBefore = !existingTask.publishedAt;
    const firstTimePublish = !existingTask.isPublished && nextPublished && neverPublishedBefore;
    const meaningfulPublishedUpdate =
      nextPublished && !firstTimePublish && prevContentHash !== nextContentHash;

    const updatedTask = await this.prisma.meetingFollowUpTask.update({
      where: { id: taskId },
      data: {
        title: nextTitle,
        description: nextDesc,
        additionalInstructions: nextInstr,
        deadlineAt: nextDeadline,
        priority: nextPriority,
        isPublished: nextPublished,
        ...(firstTimePublish ? { publishedAt: now } : {}),
        ...(dto.isCompleted !== undefined
          ? {
              isCompleted: dto.isCompleted,
              completedAt: dto.isCompleted ? now : null,
            }
          : {}),
      },
      include: {
        createdBy: { select: SAFE_USER_SELECT },
      },
    });

    let notifiedStudent = false;
    if (firstTimePublish || meaningfulPublishedUpdate) {
      const dispatched = await this.notificationsService.dispatch({
        recipientUserId: meeting.student.userId,
        senderUserId: actor.id,
        eventType: NotificationEventType.MEETING_FOLLOWUP_CREATED,
        title: firstTimePublish
          ? `New Follow-up Task: ${updatedTask.title}`
          : `Follow-up Task Updated: ${updatedTask.title}`,
        message: `${actor.fullName} ${
          firstTimePublish ? 'published' : 'updated'
        } follow-up task "${updatedTask.title}" for your meeting "${meeting.title}".`,
        relatedEntityType: 'meeting_follow_up_task',
        relatedEntityId: updatedTask.id,
        targetHref: `/student/meetings?meetingId=${meeting.id}&tab=tasks`,
        adminHref: `/admin/meetings?meetingId=${meeting.id}`,
        dedupeKey: firstTimePublish
          ? `meeting-task-pub:${updatedTask.id}`
          : `meeting-task-upd:${updatedTask.id}:${nextContentHash}`,
        sendEmail: true,
      });
      notifiedStudent = Boolean(dispatched);
    }

    if (updatedTask.isPublished || existingTask.isPublished) {
      this.googleCalendar?.triggerNonBlockingSyncForStudent(meeting.studentId);
    }

    return {
      task: updatedTask,
      notifiedStudent,
    };
  }

  async deleteFollowUpTask(
    actor: AuthenticatedUser,
    meetingId: string,
    taskId: string,
  ) {
    const meeting = await this.assertCanManageMeetingFollowUp(actor, meetingId);
    const existingTask = await this.prisma.meetingFollowUpTask.findFirst({
      where: { id: taskId, meetingId: meeting.id, archivedAt: null },
    });
    if (!existingTask) {
      throw new NotFoundException('Follow-up task not found.');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.meetingFollowUpTask.update({
        where: { id: taskId },
        data: { archivedAt: new Date() },
      });
      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId: meeting.studentId,
          curatorId: meeting.curatorId,
          mentorId: meeting.mentorId,
          category: 'meeting',
          actionType: 'MEETING_FOLLOWUP_TASK_DELETED',
          actionDescription: `${actor.fullName} removed follow-up task "${existingTask.title}" from meeting "${meeting.title}"`,
          entityType: 'meeting_follow_up_task',
          entityId: taskId,
        },
      });
    });

    this.googleCalendar?.triggerNonBlockingSyncForStudent(meeting.studentId);

    return { deleted: true, id: taskId };
  }

  async createMeetingHomework(
    actor: AuthenticatedUser,
    meetingId: string,
    dto: CreateMeetingHomeworkDto,
  ) {
    const meeting = await this.assertCanManageMeetingFollowUp(actor, meetingId);
    if (!this.assignmentsService) {
      throw new BadRequestException(
        'Assignments integration is unavailable.',
      );
    }

    const ownerRole: 'CURATOR' | 'MENTOR' | 'ADMIN' | undefined =
      actor.role === UserRole.ADMIN
        ? meeting.mentorId
          ? 'MENTOR'
          : meeting.curatorId
            ? 'CURATOR'
            : 'ADMIN'
        : undefined;

    const assignment = await this.assignmentsService.createForStudent(
      actor,
      meeting.studentId,
      {
        title: dto.title.trim(),
        description: dto.description?.trim() || undefined,
        instructions: dto.instructions?.trim() || undefined,
        deadlineAt: dto.deadlineAt,
        priority: dto.priority ?? PriorityLevel.MEDIUM,
        meetingId: meeting.id,
        ...(ownerRole ? { ownerRole } : {}),
      },
    );

    return {
      homework: assignment,
      meetingId: meeting.id,
    };
  }

  async updateMeetingHomework(
    actor: AuthenticatedUser,
    meetingId: string,
    assignmentId: string,
    dto: UpdateMeetingHomeworkDto,
  ) {
    const meeting = await this.assertCanManageMeetingFollowUp(actor, meetingId);
    if (!this.assignmentsService) {
      throw new BadRequestException(
        'Assignments integration is unavailable.',
      );
    }

    const existingAssignment = await this.prisma.studentAssignment.findFirst({
      where: {
        id: assignmentId,
        meetingId: meeting.id,
        studentId: meeting.studentId,
        archivedAt: null,
      },
      select: { id: true, currentDeadlineAt: true },
    });
    if (!existingAssignment) {
      throw new NotFoundException(
        'Homework assignment linked to this meeting was not found.',
      );
    }

    const updated = await this.assignmentsService.updateAssignment(actor, assignmentId, {
      ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
      ...(dto.description !== undefined
        ? { description: dto.description ?? '' }
        : {}),
      ...(dto.instructions !== undefined
        ? { instructions: dto.instructions ?? '' }
        : {}),
      ...(dto.priority !== undefined ? { priority: dto.priority } : {}),
      ...(dto.deadlineAt !== undefined
        ? {
            currentDeadlineAt: dto.deadlineAt,
            rescheduleReason: `Updated from meeting "${meeting.title}"`,
          }
        : {}),
    });

    return {
      homework: updated,
      meetingId: meeting.id,
    };
  }

  // -------------------------------------------------------------------------
  // PRIVATE PERSONAL STAFF TASKS ("MY TASKS" WORKSPACE — CURATOR / MENTOR / ADMIN)
  // -------------------------------------------------------------------------

  private async resolveStaffProfileIds(actor: AuthenticatedUser): Promise<{
    curatorProfileId: string | null;
    mentorProfileId: string | null;
  }> {
    let curatorProfileId = actor.curatorProfileId ?? null;
    let mentorProfileId = actor.mentorProfileId ?? null;

    if (
      actor.role === UserRole.CURATOR &&
      !curatorProfileId &&
      typeof this.prisma.curatorProfile?.findFirst === 'function'
    ) {
      const profile = await this.prisma.curatorProfile.findFirst({
        where: { userId: actor.id, archivedAt: null },
        select: { id: true },
      });
      curatorProfileId = profile?.id ?? null;
    }

    if (
      actor.role === UserRole.MENTOR &&
      !mentorProfileId &&
      typeof this.prisma.mentorProfile?.findFirst === 'function'
    ) {
      const profile = await this.prisma.mentorProfile.findFirst({
        where: { userId: actor.id, archivedAt: null },
        select: { id: true },
      });
      mentorProfileId = profile?.id ?? null;
    }

    return { curatorProfileId, mentorProfileId };
  }

  private resolveStaffTaskStatus(task: {
    status?: StaffTaskStatus | null;
    isCompleted?: boolean | null;
  }): StaffTaskStatus {
    if (task.status) return task.status;
    return task.isCompleted ? StaffTaskStatus.COMPLETED : StaffTaskStatus.PENDING;
  }

  private mapStudentRequestStatusToTaskStatus(
    status: StudentRequestStatus,
  ): StaffTaskStatus {
    if (status === StudentRequestStatus.APPROVED) {
      return StaffTaskStatus.COMPLETED;
    }
    if (
      status === StudentRequestStatus.RESUBMITTED ||
      status === StudentRequestStatus.REVISION_REQUIRED
    ) {
      return StaffTaskStatus.IN_PROGRESS;
    }
    return StaffTaskStatus.PENDING;
  }

  async getPersonalTasksWorkspace(
    actor: AuthenticatedUser,
    query: ListStaffTasksQueryDto = {},
  ) {
    if (actor.role === UserRole.STUDENT) {
      throw new ForbiddenException(
        'Personal staff tasks are private to staff accounts.',
      );
    }

    const now = new Date();
    const upcomingThresholdMs = 72 * 60 * 60 * 1000;
    const weekAheadMs = 7 * 24 * 60 * 60 * 1000;
    const { curatorProfileId, mentorProfileId } =
      await this.resolveStaffProfileIds(actor);

    const personalTasksPromise = this.prisma.meetingStaffTask.findMany({
      where: {
        archivedAt: null,
        ownerUserId: actor.id,
        ...(query.meetingId ? { meetingId: query.meetingId } : {}),
      },
      orderBy: [{ isCompleted: 'asc' }, { dueAt: 'asc' }, { createdAt: 'desc' }],
      include: {
        ownerUser: { select: SAFE_USER_SELECT },
        meeting: {
          select: {
            id: true,
            title: true,
            scheduledStartAt: true,
            status: true,
            student: {
              select: {
                id: true,
                user: { select: SAFE_USER_SELECT },
              },
            },
          },
        },
        student: {
          select: {
            id: true,
            user: { select: SAFE_USER_SELECT },
          },
        },
      },
    });

    // Query ONLY Student Requests explicitly assigned to THIS authenticated staff member.
    // Never aggregate other staff members' requests into an individual employee's workspace,
    // and keep Curator vs Mentor classification strictly non-overlapping.
    let requestWhere: Prisma.StudentRequestWhereInput | null = null;
    if (actor.role === UserRole.CURATOR) {
      if (curatorProfileId) {
        requestWhere = {
          archivedAt: null,
          curatorId: curatorProfileId,
          OR: [{ targetRole: UserRole.CURATOR }, { targetRole: null }],
        };
      }
    } else if (actor.role === UserRole.MENTOR) {
      if (mentorProfileId) {
        requestWhere = {
          archivedAt: null,
          mentorId: mentorProfileId,
          OR: [
            { targetRole: UserRole.MENTOR },
            { targetRole: null, curatorId: null },
          ],
        };
      }
    } else if (actor.role === UserRole.ADMIN) {
      requestWhere = {
        archivedAt: null,
        OR: [
          { targetRole: UserRole.ADMIN },
          { targetRole: null, curatorId: null, mentorId: null },
        ],
      };
    }

    const studentRequestsPromise =
      requestWhere &&
      typeof this.prisma.studentRequest?.findMany === 'function' &&
      !query.meetingId
        ? this.prisma.studentRequest.findMany({
            where: requestWhere,
            orderBy: [{ deadlineAt: 'asc' }, { createdAt: 'desc' }],
            include: {
              student: {
                select: {
                  id: true,
                  user: { select: SAFE_USER_SELECT },
                },
              },
              category: {
                select: {
                  id: true,
                  nameEn: true,
                  nameRu: true,
                  color: true,
                },
              },
              reviewedBy: { select: SAFE_USER_SELECT },
            },
          })
        : Promise.resolve([]);

    const [rawPersonalTasks, rawStudentRequests] = await Promise.all([
      personalTasksPromise,
      studentRequestsPromise,
    ]);

    const roleBasePath =
      actor.role === UserRole.CURATOR
        ? '/curator'
        : actor.role === UserRole.MENTOR
          ? '/mentor'
          : '/admin';

    type UnifiedStaffTaskItem = {
      id: string;
      taskId: string | null;
      requestId: string | null;
      sourceType: 'STUDENT_REQUEST' | 'MEETING_FOLLOW_UP' | 'PERSONAL';
      ownerUserId: string;
      title: string;
      description: string | null;
      notes: string | null;
      status: StaffTaskStatus;
      rawStatus: string;
      isCompleted: boolean;
      isOverdue: boolean;
      isUpcoming: boolean;
      priority: PriorityLevel;
      deadlineAt: string | null;
      studentId: string | null;
      studentName: string | null;
      studentEmail: string | null;
      meetingId: string | null;
      meetingTitle: string | null;
      meetingStartAt: string | null;
      requestType: string | null;
      requestCategoryName: string | null;
      requestCategoryNameRu: string | null;
      requestCategoryColor: string | null;
      requestLinks: Array<{ title?: string; url: string }>;
      requestFeedback: string | null;
      revisionCount: number;
      requestHref: string | null;
      canEdit: boolean;
      canDelete: boolean;
      canToggleStatus: boolean;
      canReviewRequest: boolean;
      createdAt: string;
      updatedAt: string;
      completedAt: string | null;
    };

    const allItems: UnifiedStaffTaskItem[] = [];

    for (const task of rawPersonalTasks) {
      const effectiveStatus = this.resolveStaffTaskStatus(task);
      const isCompleted = effectiveStatus === StaffTaskStatus.COMPLETED;
      const dueMs = task.dueAt ? task.dueAt.getTime() : null;
      const isOverdue = !isCompleted && dueMs !== null && dueMs < now.getTime();
      const isUpcoming =
        !isCompleted &&
        !isOverdue &&
        dueMs !== null &&
        dueMs - now.getTime() <= upcomingThresholdMs;

      const studentId = task.studentId ?? task.meeting?.student?.id ?? null;
      const studentUser = task.student?.user ?? task.meeting?.student?.user ?? null;

      allItems.push({
        id: task.id,
        taskId: task.id,
        requestId: null,
        sourceType: task.meetingId ? 'MEETING_FOLLOW_UP' : 'PERSONAL',
        ownerUserId: task.ownerUserId,
        title: task.title,
        description: task.description ?? null,
        notes: task.notes ?? null,
        status: effectiveStatus,
        rawStatus: effectiveStatus,
        isCompleted,
        isOverdue,
        isUpcoming,
        priority: task.priority ?? PriorityLevel.MEDIUM,
        deadlineAt: task.dueAt ? task.dueAt.toISOString() : null,
        studentId,
        studentName: studentUser?.fullName ?? null,
        studentEmail: studentUser?.email ?? null,
        meetingId: task.meetingId ?? null,
        meetingTitle: task.meeting?.title ?? null,
        meetingStartAt: task.meeting?.scheduledStartAt
          ? task.meeting.scheduledStartAt.toISOString()
          : null,
        requestType: null,
        requestCategoryName: null,
        requestCategoryNameRu: null,
        requestCategoryColor: null,
        requestLinks: [],
        requestFeedback: null,
        revisionCount: 0,
        requestHref: null,
        canEdit: true,
        canDelete: true,
        canToggleStatus: true,
        canReviewRequest: false,
        createdAt: task.createdAt.toISOString(),
        updatedAt: task.updatedAt.toISOString(),
        completedAt: task.completedAt ? task.completedAt.toISOString() : null,
      });
    }

    for (const req of rawStudentRequests) {
      const mappedStatus = this.mapStudentRequestStatusToTaskStatus(req.status);
      const isCompleted = mappedStatus === StaffTaskStatus.COMPLETED;
      const dueMs = req.deadlineAt ? req.deadlineAt.getTime() : null;
      const isOverdue = !isCompleted && dueMs !== null && dueMs < now.getTime();
      const isUpcoming =
        !isCompleted &&
        !isOverdue &&
        dueMs !== null &&
        dueMs - now.getTime() <= upcomingThresholdMs;
      const derivedPriority =
        isOverdue || isUpcoming ? PriorityLevel.HIGH : PriorityLevel.MEDIUM;

      allItems.push({
        id: `request:${req.id}`,
        taskId: null,
        requestId: req.id,
        sourceType: 'STUDENT_REQUEST',
        ownerUserId: actor.id,
        title: req.title,
        description: req.description ?? null,
        notes: req.feedback ?? null,
        status: mappedStatus,
        rawStatus: req.status,
        isCompleted,
        isOverdue,
        isUpcoming,
        priority: derivedPriority,
        deadlineAt: req.deadlineAt ? req.deadlineAt.toISOString() : null,
        studentId: req.studentId,
        studentName: req.student?.user?.fullName ?? null,
        studentEmail: req.student?.user?.email ?? null,
        meetingId: null,
        meetingTitle: null,
        meetingStartAt: null,
        requestType: req.requestType ?? null,
        requestCategoryName: req.category?.nameEn ?? null,
        requestCategoryNameRu: req.category?.nameRu ?? null,
        requestCategoryColor: req.category?.color ?? null,
        requestLinks: Array.isArray(req.links)
          ? (req.links as Array<{ title?: string; url: string }>)
          : [],
        requestFeedback: req.feedback ?? null,
        revisionCount: Number(req.revisionCount ?? 0),
        requestHref: `${roleBasePath}/students/${req.studentId}?tab=requests`,
        canEdit: false,
        canDelete: false,
        canToggleStatus: false,
        canReviewRequest: req.status !== StudentRequestStatus.APPROVED,
        createdAt: req.createdAt.toISOString(),
        updatedAt: req.updatedAt.toISOString(),
        completedAt:
          isCompleted && req.reviewedAt ? req.reviewedAt.toISOString() : null,
      });
    }

    const summary = {
      total: allItems.length,
      open: allItems.filter((i) => !i.isCompleted).length,
      bySource: {
        STUDENT_REQUEST: allItems.filter((i) => i.sourceType === 'STUDENT_REQUEST')
          .length,
        MEETING_FOLLOW_UP: allItems.filter(
          (i) => i.sourceType === 'MEETING_FOLLOW_UP',
        ).length,
        PERSONAL: allItems.filter((i) => i.sourceType === 'PERSONAL').length,
      },
      byStatus: {
        PENDING: allItems.filter((i) => i.status === StaffTaskStatus.PENDING)
          .length,
        IN_PROGRESS: allItems.filter(
          (i) => i.status === StaffTaskStatus.IN_PROGRESS,
        ).length,
        COMPLETED: allItems.filter((i) => i.status === StaffTaskStatus.COMPLETED)
          .length,
        OVERDUE: allItems.filter((i) => i.isOverdue).length,
      },
      upcoming: allItems.filter((i) => i.isUpcoming).length,
      dueThisWeek: allItems.filter((i) => {
        if (i.isCompleted || i.isOverdue || !i.deadlineAt) return false;
        const ms = new Date(i.deadlineAt).getTime();
        return ms >= now.getTime() && ms - now.getTime() <= weekAheadMs;
      }).length,
    };

    const sourceFilter = query.source ?? 'ALL';
    const statusFilter = query.status ?? 'ALL';
    const searchTerm = (query.search ?? '').trim().toLowerCase();

    const filtered = allItems.filter((item) => {
      if (sourceFilter !== 'ALL' && item.sourceType !== sourceFilter) {
        return false;
      }
      if (statusFilter === 'OPEN' && item.isCompleted) return false;
      if (statusFilter === 'PENDING' && item.status !== StaffTaskStatus.PENDING) {
        return false;
      }
      if (
        statusFilter === 'IN_PROGRESS' &&
        item.status !== StaffTaskStatus.IN_PROGRESS
      ) {
        return false;
      }
      if (
        statusFilter === 'COMPLETED' &&
        item.status !== StaffTaskStatus.COMPLETED
      ) {
        return false;
      }
      if (statusFilter === 'OVERDUE' && !item.isOverdue) {
        return false;
      }
      if (searchTerm) {
        const hay = [
          item.title,
          item.description,
          item.notes,
          item.studentName,
          item.meetingTitle,
          item.requestCategoryName,
          item.requestCategoryNameRu,
          item.requestType,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(searchTerm)) return false;
      }
      return true;
    });

    const priorityRank: Record<string, number> = {
      HIGH: 0,
      MEDIUM: 1,
      LOW: 2,
    };
    const sortBy = query.sortBy ?? 'deadline';
    filtered.sort((a, b) => {
      if (a.isCompleted !== b.isCompleted) {
        return a.isCompleted ? 1 : -1;
      }
      if (sortBy === 'priority') {
        const pr = (priorityRank[a.priority] ?? 1) - (priorityRank[b.priority] ?? 1);
        if (pr !== 0) return pr;
      }
      if (sortBy === 'createdAt') {
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      }
      const aDue = a.deadlineAt ? new Date(a.deadlineAt).getTime() : Number.MAX_SAFE_INTEGER;
      const bDue = b.deadlineAt ? new Date(b.deadlineAt).getTime() : Number.MAX_SAFE_INTEGER;
      if (aDue !== bDue) return aDue - bDue;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });

    return { items: filtered, summary };
  }

  async listStaffTasks(
    actor: AuthenticatedUser,
    query: ListStaffTasksQueryDto = {},
  ) {
    if (actor.role === UserRole.STUDENT) {
      throw new ForbiddenException(
        'Advisor tasks and notes are private to staff accounts.',
      );
    }

    if (query.meetingId) {
      await this.assertCanAccessMeeting(actor, query.meetingId, false);
    }

    const where: Prisma.MeetingStaffTaskWhereInput = {
      archivedAt: null,
      ownerUserId: actor.id,
      ...(query.meetingId ? { meetingId: query.meetingId } : {}),
      ...(query.status === 'OPEN'
        ? { isCompleted: false }
        : query.status === 'PENDING'
          ? { status: StaffTaskStatus.PENDING }
          : query.status === 'IN_PROGRESS'
            ? { status: StaffTaskStatus.IN_PROGRESS }
            : query.status === 'COMPLETED'
              ? { isCompleted: true }
              : {}),
    };

    const items = await this.prisma.meetingStaffTask.findMany({
      where,
      orderBy: [{ isCompleted: 'asc' }, { dueAt: 'asc' }, { createdAt: 'desc' }],
      include: {
        ownerUser: { select: SAFE_USER_SELECT },
        meeting: {
          select: {
            id: true,
            title: true,
            scheduledStartAt: true,
            status: true,
            student: {
              select: {
                id: true,
                user: { select: SAFE_USER_SELECT },
              },
            },
          },
        },
        student: {
          select: {
            id: true,
            user: { select: SAFE_USER_SELECT },
          },
        },
      },
    });

    return { items };
  }

  async getStaffTaskById(actor: AuthenticatedUser, taskId: string) {
    if (actor.role === UserRole.STUDENT) {
      throw new ForbiddenException(
        'Advisor tasks and notes are private to staff accounts.',
      );
    }

    const existing = await this.prisma.meetingStaffTask.findFirst({
      where: { id: taskId, archivedAt: null },
      include: {
        ownerUser: { select: SAFE_USER_SELECT },
        meeting: {
          select: {
            id: true,
            title: true,
            scheduledStartAt: true,
            status: true,
          },
        },
        student: {
          select: {
            id: true,
            user: { select: SAFE_USER_SELECT },
          },
        },
      },
    });
    if (!existing) {
      throw new NotFoundException('Personal staff task not found.');
    }
    if (existing.ownerUserId !== actor.id) {
      throw new ForbiddenException(
        'You can only view your own personal staff tasks.',
      );
    }
    return { task: existing };
  }

  async createStaffTask(
    actor: AuthenticatedUser,
    dto: CreateMeetingStaffTaskDto,
  ) {
    if (actor.role === UserRole.STUDENT) {
      throw new ForbiddenException(
        'Advisor tasks and notes are private to staff accounts.',
      );
    }

    let resolvedStudentId: string | null = dto.studentId ?? null;
    let resolvedMeetingId: string | null = null;
    let meetingCuratorId: string | null = null;
    let meetingMentorId: string | null = null;

    if (dto.meetingId) {
      const meeting = await this.assertCanAccessMeeting(actor, dto.meetingId, false);
      resolvedMeetingId = meeting.id;
      resolvedStudentId = meeting.studentId;
      meetingCuratorId = meeting.curatorId ?? null;
      meetingMentorId = meeting.mentorId ?? null;
    } else if (resolvedStudentId) {
      await this.ownershipService.assertCanReadStudent(actor, resolvedStudentId);
    }

    const dueAt = dto.dueAt ? new Date(dto.dueAt) : null;
    if (dueAt && Number.isNaN(dueAt.getTime())) {
      throw new BadRequestException('Invalid due date for advisor task.');
    }

    const resolvedStatus = dto.status ?? StaffTaskStatus.PENDING;
    const isCompleted = resolvedStatus === StaffTaskStatus.COMPLETED;
    const now = new Date();

    // Private personal staff task: NEVER creates student homework and NEVER sends a student notification.
    const created = await this.prisma.$transaction(async (tx) => {
      const task = await tx.meetingStaffTask.create({
        data: {
          meetingId: resolvedMeetingId,
          ownerUserId: actor.id,
          studentId: resolvedStudentId,
          title: dto.title.trim(),
          description: normalizeNullableText(dto.description),
          notes: normalizeNullableText(dto.notes),
          dueAt,
          priority: dto.priority ?? PriorityLevel.MEDIUM,
          status: resolvedStatus,
          isCompleted,
          completedAt: isCompleted ? now : null,
        },
        include: {
          ownerUser: { select: SAFE_USER_SELECT },
          meeting: {
            select: {
              id: true,
              title: true,
              scheduledStartAt: true,
              status: true,
            },
          },
          student: {
            select: {
              id: true,
              user: { select: SAFE_USER_SELECT },
            },
          },
        },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId: resolvedStudentId,
          curatorId: meetingCuratorId,
          mentorId: meetingMentorId,
          category: 'meeting',
          actionType: 'MEETING_STAFF_TASK_CREATED',
          actionDescription: `${actor.fullName} added a personal task "${task.title}"`,
          entityType: 'meeting_staff_task',
          entityId: task.id,
        },
      });

      return task;
    });

    this.googleCalendar?.triggerNonBlockingSyncForStaffTask(
      actor.id,
      created.meetingId ? 'STAFF_MEETING_FOLLOW_UP' : 'STAFF_PERSONAL_TASK',
    );
    return { task: created };
  }

  async updateStaffTask(
    actor: AuthenticatedUser,
    taskId: string,
    dto: UpdateMeetingStaffTaskDto,
  ) {
    if (actor.role === UserRole.STUDENT) {
      throw new ForbiddenException(
        'Advisor tasks and notes are private to staff accounts.',
      );
    }

    const existing = await this.prisma.meetingStaffTask.findFirst({
      where: { id: taskId, archivedAt: null },
    });
    if (!existing) {
      throw new NotFoundException('Advisor task not found.');
    }
    // Strictly owner-only for ALL roles (including Admin on personal tasks)
    if (existing.ownerUserId !== actor.id) {
      throw new ForbiddenException(
        'You can only edit your own personal tasks and notes.',
      );
    }

    if (dto.studentId !== undefined && dto.studentId !== null) {
      await this.ownershipService.assertCanReadStudent(actor, dto.studentId);
    }

    const nextDueAt =
      dto.dueAt === undefined
        ? existing.dueAt
        : dto.dueAt === null
          ? null
          : new Date(dto.dueAt);
    if (nextDueAt && Number.isNaN(nextDueAt.getTime())) {
      throw new BadRequestException('Invalid due date for advisor task.');
    }

    const now = new Date();
    let statusPatch: {
      status?: StaffTaskStatus;
      isCompleted?: boolean;
      completedAt?: Date | null;
    } = {};

    if (dto.status !== undefined) {
      const done = dto.status === StaffTaskStatus.COMPLETED;
      statusPatch = {
        status: dto.status,
        isCompleted: done,
        completedAt: done ? (existing.completedAt ?? now) : null,
      };
    } else if (dto.isCompleted !== undefined) {
      statusPatch = {
        status: dto.isCompleted
          ? StaffTaskStatus.COMPLETED
          : StaffTaskStatus.PENDING,
        isCompleted: dto.isCompleted,
        completedAt: dto.isCompleted ? now : null,
      };
    }

    const updated = await this.prisma.meetingStaffTask.update({
      where: { id: taskId },
      data: {
        ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
        ...(dto.description !== undefined
          ? { description: normalizeNullableText(dto.description) }
          : {}),
        ...(dto.notes !== undefined
          ? { notes: normalizeNullableText(dto.notes) }
          : {}),
        ...(dto.dueAt !== undefined ? { dueAt: nextDueAt } : {}),
        ...(dto.studentId !== undefined ? { studentId: dto.studentId } : {}),
        ...(dto.priority !== undefined ? { priority: dto.priority } : {}),
        ...statusPatch,
      },
      include: {
        ownerUser: { select: SAFE_USER_SELECT },
        meeting: {
          select: {
            id: true,
            title: true,
            scheduledStartAt: true,
            status: true,
          },
        },
        student: {
          select: {
            id: true,
            user: { select: SAFE_USER_SELECT },
          },
        },
      },
    });

    this.googleCalendar?.triggerNonBlockingSyncForStaffTask(
      existing.ownerUserId,
      updated.meetingId ? 'STAFF_MEETING_FOLLOW_UP' : 'STAFF_PERSONAL_TASK',
    );
    return { task: updated };
  }

  async deleteStaffTask(actor: AuthenticatedUser, taskId: string) {
    if (actor.role === UserRole.STUDENT) {
      throw new ForbiddenException(
        'Advisor tasks and notes are private to staff accounts.',
      );
    }

    const existing = await this.prisma.meetingStaffTask.findFirst({
      where: { id: taskId, archivedAt: null },
    });
    if (!existing) {
      throw new NotFoundException('Advisor task not found.');
    }
    // Strictly owner-only for ALL roles (including Admin on personal tasks)
    if (existing.ownerUserId !== actor.id) {
      throw new ForbiddenException(
        'You can only delete your own personal tasks and notes.',
      );
    }

    await this.prisma.meetingStaffTask.update({
      where: { id: taskId },
      data: { archivedAt: new Date() },
    });

    this.googleCalendar?.triggerNonBlockingSyncForStaffTask(
      existing.ownerUserId,
      existing.meetingId ? 'STAFF_MEETING_FOLLOW_UP' : 'STAFF_PERSONAL_TASK',
    );
    return { deleted: true, id: taskId };
  }

  // -------------------------------------------------------------------------
  // CENTRALIZED ADMIN STAFF TASKS (CURATOR TASKS & MENTOR TASKS TABS)
  // Strictly separate from Student Assignments (student_assignments) and
  // Admin private personal tasks. Strictly ADMIN-only.
  // -------------------------------------------------------------------------

  private assertAdminActor(actor: AuthenticatedUser) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException(
        'Only administrators can access centralized staff operational tasks.',
      );
    }
  }

  private buildAdminRoleRequestWhere(
    targetRole: 'CURATOR' | 'MENTOR',
    filter?: { ownerUserId?: string; profileId?: string },
  ): Prisma.StudentRequestWhereInput {
    // Deterministic, strictly non-overlapping ownership rule:
    // - CURATOR: targetRole = CURATOR (with curatorId) OR legacy targetRole = null (with curatorId)
    // - MENTOR:  targetRole = MENTOR (with mentorId) OR legacy targetRole = null with curatorId = null (with mentorId)
    if (targetRole === UserRole.CURATOR) {
      const curatorFilter: Prisma.StudentRequestWhereInput = filter?.profileId
        ? { curatorId: filter.profileId }
        : filter?.ownerUserId
          ? { curator: { userId: filter.ownerUserId } }
          : { curatorId: { not: null } };
      return {
        archivedAt: null,
        AND: [
          curatorFilter,
          { OR: [{ targetRole: UserRole.CURATOR }, { targetRole: null }] },
        ],
      };
    }

    const mentorFilter: Prisma.StudentRequestWhereInput = filter?.profileId
      ? { mentorId: filter.profileId }
      : filter?.ownerUserId
        ? { mentor: { userId: filter.ownerUserId } }
        : { mentorId: { not: null } };
    return {
      archivedAt: null,
      AND: [
        mentorFilter,
        {
          OR: [
            { targetRole: UserRole.MENTOR },
            { targetRole: null, curatorId: null },
          ],
        },
      ],
    };
  }

  private async fetchNormalizedAdminStaffTasks(
    targetRole: 'CURATOR' | 'MENTOR',
    ownerFilter?: { ownerUserId?: string; profileId?: string },
  ) {
    const now = new Date();
    const upcomingThresholdMs = 72 * 60 * 60 * 1000;
    const weekAheadMs = 7 * 24 * 60 * 60 * 1000;

    // Resolve profileId -> userId when curatorId or mentorId filter is supplied
    let resolvedOwnerUserId = ownerFilter?.ownerUserId ?? undefined;
    let resolvedProfileId = ownerFilter?.profileId ?? undefined;

    if (resolvedProfileId && !resolvedOwnerUserId) {
      if (
        targetRole === UserRole.CURATOR &&
        typeof this.prisma.curatorProfile?.findFirst === 'function'
      ) {
        const cp = await this.prisma.curatorProfile.findFirst({
          where: { id: resolvedProfileId },
          select: { id: true, userId: true },
        });
        if (!cp) {
          return { items: [], summary: this.buildEmptyAdminStaffTaskSummary() };
        }
        resolvedOwnerUserId = cp.userId;
      } else if (
        targetRole === UserRole.MENTOR &&
        typeof this.prisma.mentorProfile?.findFirst === 'function'
      ) {
        const mp = await this.prisma.mentorProfile.findFirst({
          where: { id: resolvedProfileId },
          select: { id: true, userId: true },
        });
        if (!mp) {
          return { items: [], summary: this.buildEmptyAdminStaffTaskSummary() };
        }
        resolvedOwnerUserId = mp.userId;
      }
    } else if (resolvedOwnerUserId && !resolvedProfileId) {
      if (
        targetRole === UserRole.CURATOR &&
        typeof this.prisma.curatorProfile?.findFirst === 'function'
      ) {
        const cp = await this.prisma.curatorProfile.findFirst({
          where: { userId: resolvedOwnerUserId },
          select: { id: true },
        });
        resolvedProfileId = cp?.id ?? undefined;
      } else if (
        targetRole === UserRole.MENTOR &&
        typeof this.prisma.mentorProfile?.findFirst === 'function'
      ) {
        const mp = await this.prisma.mentorProfile.findFirst({
          where: { userId: resolvedOwnerUserId },
          select: { id: true },
        });
        resolvedProfileId = mp?.id ?? undefined;
      }
    }

    const staffTaskWhere: Prisma.MeetingStaffTaskWhereInput = {
      archivedAt: null,
      ownerUser: { role: targetRole },
      ...(resolvedOwnerUserId ? { ownerUserId: resolvedOwnerUserId } : {}),
    };

    const requestWhere = this.buildAdminRoleRequestWhere(targetRole, {
      ownerUserId: resolvedOwnerUserId,
      profileId: resolvedProfileId,
    });

    const [rawStaffTasks, rawRequests] = await Promise.all([
      this.prisma.meetingStaffTask.findMany({
        where: staffTaskWhere,
        orderBy: [{ isCompleted: 'asc' }, { dueAt: 'asc' }, { createdAt: 'desc' }],
        include: {
          ownerUser: {
            select: {
              ...SAFE_USER_SELECT,
              curatorProfile: { select: { id: true } },
              mentorProfile: { select: { id: true } },
            },
          },
          meeting: {
            select: {
              id: true,
              title: true,
              scheduledStartAt: true,
              status: true,
              student: {
                select: {
                  id: true,
                  user: { select: SAFE_USER_SELECT },
                },
              },
            },
          },
          student: {
            select: {
              id: true,
              user: { select: SAFE_USER_SELECT },
            },
          },
        },
      }),
      typeof this.prisma.studentRequest?.findMany === 'function'
        ? this.prisma.studentRequest.findMany({
            where: requestWhere,
            orderBy: [{ deadlineAt: 'asc' }, { createdAt: 'desc' }],
            include: {
              student: {
                select: {
                  id: true,
                  user: { select: SAFE_USER_SELECT },
                },
              },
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
              category: {
                select: {
                  id: true,
                  nameEn: true,
                  nameRu: true,
                  color: true,
                },
              },
              reviewedBy: { select: SAFE_USER_SELECT },
            },
          })
        : Promise.resolve([]),
    ]);

    type AdminStaffTaskItem = {
      id: string;
      sourceType: 'PERSONAL' | 'MEETING_FOLLOW_UP' | 'STUDENT_REQUEST';
      sourceId: string;
      taskId: string | null;
      requestId: string | null;
      title: string;
      description: string | null;
      notes: string | null;
      ownerUserId: string;
      ownerProfileId: string | null;
      ownerName: string;
      ownerInitials: string | null;
      ownerEmail: string | null;
      ownerRole: 'CURATOR' | 'MENTOR';
      relatedStudentId: string | null;
      studentId: string | null;
      studentName: string | null;
      studentEmail: string | null;
      relatedMeetingId: string | null;
      meetingId: string | null;
      meetingTitle: string | null;
      meetingStartAt: string | null;
      deadline: string | null;
      deadlineAt: string | null;
      priority: PriorityLevel;
      status: StaffTaskStatus;
      rawStatus: string;
      isCompleted: boolean;
      isOverdue: boolean;
      isUpcoming: boolean;
      requestType: string | null;
      requestCategoryName: string | null;
      requestCategoryNameRu: string | null;
      requestCategoryColor: string | null;
      requestLinks: Array<{ title?: string; url: string }>;
      requestFeedback: string | null;
      revisionCount: number;
      requestHref: string | null;
      canEdit: boolean;
      canDelete: boolean;
      canReviewRequest: boolean;
      createdAt: string;
      updatedAt: string;
      completedAt: string | null;
    };

    const items: AdminStaffTaskItem[] = [];
    const seenIds = new Set<string>();

    for (const task of rawStaffTasks) {
      // Defensive role guard (protects against in-memory mock misses or Admin tasks)
      if (task.ownerUser?.role && task.ownerUser.role !== targetRole) {
        continue;
      }
      const stableId = `task:${task.id}`;
      if (seenIds.has(stableId)) continue;
      seenIds.add(stableId);

      const effectiveStatus = this.resolveStaffTaskStatus(task);
      const isCompleted = effectiveStatus === StaffTaskStatus.COMPLETED;
      const dueMs = task.dueAt ? task.dueAt.getTime() : null;
      const isOverdue = !isCompleted && dueMs !== null && dueMs < now.getTime();
      const isUpcoming =
        !isCompleted &&
        !isOverdue &&
        dueMs !== null &&
        dueMs - now.getTime() <= upcomingThresholdMs;

      const studentId = task.studentId ?? task.meeting?.student?.id ?? null;
      const studentUser = task.student?.user ?? task.meeting?.student?.user ?? null;
      const ownerProfileId =
        targetRole === UserRole.CURATOR
          ? ((task.ownerUser as { curatorProfile?: { id: string } | null })?.curatorProfile?.id ?? null)
          : ((task.ownerUser as { mentorProfile?: { id: string } | null })?.mentorProfile?.id ?? null);
      const isoDue = task.dueAt ? task.dueAt.toISOString() : null;

      items.push({
        id: stableId,
        sourceType: task.meetingId ? 'MEETING_FOLLOW_UP' : 'PERSONAL',
        sourceId: task.id,
        taskId: task.id,
        requestId: null,
        title: task.title,
        description: task.description ?? null,
        notes: task.notes ?? null,
        ownerUserId: task.ownerUserId,
        ownerProfileId,
        ownerName: task.ownerUser?.fullName ?? (targetRole === UserRole.CURATOR ? 'Curator' : 'Mentor'),
        ownerInitials: task.ownerUser?.initials ?? null,
        ownerEmail: task.ownerUser?.email ?? null,
        ownerRole: targetRole,
        relatedStudentId: studentId,
        studentId,
        studentName: studentUser?.fullName ?? null,
        studentEmail: studentUser?.email ?? null,
        relatedMeetingId: task.meetingId ?? null,
        meetingId: task.meetingId ?? null,
        meetingTitle: task.meeting?.title ?? null,
        meetingStartAt: task.meeting?.scheduledStartAt
          ? task.meeting.scheduledStartAt.toISOString()
          : null,
        deadline: isoDue,
        deadlineAt: isoDue,
        priority: task.priority ?? PriorityLevel.MEDIUM,
        status: effectiveStatus,
        rawStatus: effectiveStatus,
        isCompleted,
        isOverdue,
        isUpcoming,
        requestType: null,
        requestCategoryName: null,
        requestCategoryNameRu: null,
        requestCategoryColor: null,
        requestLinks: [],
        requestFeedback: null,
        revisionCount: 0,
        requestHref: null,
        canEdit: true,
        canDelete: true,
        canReviewRequest: false,
        createdAt: task.createdAt.toISOString(),
        updatedAt: task.updatedAt.toISOString(),
        completedAt: task.completedAt ? task.completedAt.toISOString() : null,
      });
    }

    for (const req of rawRequests) {
      // Defensive non-overlapping ownership check
      if (targetRole === UserRole.CURATOR) {
        if (!req.curatorId) continue;
        if (req.targetRole && req.targetRole !== UserRole.CURATOR) continue;
      } else {
        if (!req.mentorId) continue;
        if (req.targetRole && req.targetRole !== UserRole.MENTOR) continue;
        if (!req.targetRole && req.curatorId) continue;
      }

      const ownerProfile =
        targetRole === UserRole.CURATOR ? req.curator : req.mentor;
      const ownerUserId = ownerProfile?.userId ?? ownerProfile?.user?.id ?? null;
      if (!ownerUserId) continue;
      if (resolvedOwnerUserId && ownerUserId !== resolvedOwnerUserId) continue;

      const stableId = `request:${req.id}`;
      if (seenIds.has(stableId)) continue;
      seenIds.add(stableId);

      const mappedStatus = this.mapStudentRequestStatusToTaskStatus(req.status);
      const isCompleted = mappedStatus === StaffTaskStatus.COMPLETED;
      const dueMs = req.deadlineAt ? req.deadlineAt.getTime() : null;
      const isOverdue = !isCompleted && dueMs !== null && dueMs < now.getTime();
      const isUpcoming =
        !isCompleted &&
        !isOverdue &&
        dueMs !== null &&
        dueMs - now.getTime() <= upcomingThresholdMs;
      const derivedPriority =
        isOverdue || isUpcoming ? PriorityLevel.HIGH : PriorityLevel.MEDIUM;
      const isoDue = req.deadlineAt ? req.deadlineAt.toISOString() : null;

      items.push({
        id: stableId,
        sourceType: 'STUDENT_REQUEST',
        sourceId: req.id,
        taskId: null,
        requestId: req.id,
        title: req.title,
        description: req.description ?? null,
        notes: req.feedback ?? null,
        ownerUserId,
        ownerProfileId: ownerProfile?.id ?? null,
        ownerName:
          ownerProfile?.user?.fullName ??
          (targetRole === UserRole.CURATOR ? 'Curator' : 'Mentor'),
        ownerInitials: ownerProfile?.user?.initials ?? null,
        ownerEmail: ownerProfile?.user?.email ?? null,
        ownerRole: targetRole,
        relatedStudentId: req.studentId,
        studentId: req.studentId,
        studentName: req.student?.user?.fullName ?? null,
        studentEmail: req.student?.user?.email ?? null,
        relatedMeetingId: null,
        meetingId: null,
        meetingTitle: null,
        meetingStartAt: null,
        deadline: isoDue,
        deadlineAt: isoDue,
        priority: derivedPriority,
        status: mappedStatus,
        rawStatus: req.status,
        isCompleted,
        isOverdue,
        isUpcoming,
        requestType: req.requestType ?? null,
        requestCategoryName: req.category?.nameEn ?? null,
        requestCategoryNameRu: req.category?.nameRu ?? null,
        requestCategoryColor: req.category?.color ?? null,
        requestLinks: Array.isArray(req.links)
          ? (req.links as Array<{ title?: string; url: string }>)
          : [],
        requestFeedback: req.feedback ?? null,
        revisionCount: Number(req.revisionCount ?? 0),
        requestHref: `/admin/students/${req.studentId}?tab=requests`,
        canEdit: false,
        canDelete: false,
        canReviewRequest: req.status !== StudentRequestStatus.APPROVED,
        createdAt: req.createdAt.toISOString(),
        updatedAt: req.updatedAt.toISOString(),
        completedAt:
          isCompleted && req.reviewedAt ? req.reviewedAt.toISOString() : null,
      });
    }

    const summary = {
      total: items.length,
      open: items.filter((i) => !i.isCompleted).length,
      overdue: items.filter((i) => i.isOverdue).length,
      upcoming: items.filter((i) => i.isUpcoming).length,
      dueThisWeek: items.filter((i) => {
        if (i.isCompleted || i.isOverdue || !i.deadlineAt) return false;
        const ms = new Date(i.deadlineAt).getTime();
        return ms >= now.getTime() && ms - now.getTime() <= weekAheadMs;
      }).length,
      bySource: {
        STUDENT_REQUEST: items.filter((i) => i.sourceType === 'STUDENT_REQUEST')
          .length,
        MEETING_FOLLOW_UP: items.filter(
          (i) => i.sourceType === 'MEETING_FOLLOW_UP',
        ).length,
        PERSONAL: items.filter((i) => i.sourceType === 'PERSONAL').length,
      },
      byStatus: {
        PENDING: items.filter((i) => i.status === StaffTaskStatus.PENDING)
          .length,
        IN_PROGRESS: items.filter(
          (i) => i.status === StaffTaskStatus.IN_PROGRESS,
        ).length,
        COMPLETED: items.filter((i) => i.status === StaffTaskStatus.COMPLETED)
          .length,
        OVERDUE: items.filter((i) => i.isOverdue).length,
      },
    };

    return { items, summary };
  }

  private buildEmptyAdminStaffTaskSummary() {
    return {
      total: 0,
      open: 0,
      overdue: 0,
      upcoming: 0,
      dueThisWeek: 0,
      bySource: { STUDENT_REQUEST: 0, MEETING_FOLLOW_UP: 0, PERSONAL: 0 },
      byStatus: { PENDING: 0, IN_PROGRESS: 0, COMPLETED: 0, OVERDUE: 0 },
    };
  }

  async getAdminAssignmentsSummary(actor: AuthenticatedUser) {
    this.assertAdminActor(actor);

    const [studentAssignmentsCount, curatorData, mentorData] =
      await Promise.all([
        typeof this.prisma.studentAssignment?.count === 'function'
          ? this.prisma.studentAssignment.count({
              where: { archivedAt: null },
            })
          : Promise.resolve(0),
        this.fetchNormalizedAdminStaffTasks(UserRole.CURATOR),
        this.fetchNormalizedAdminStaffTasks(UserRole.MENTOR),
      ]);

    return {
      students: studentAssignmentsCount,
      curatorTasks: curatorData.summary,
      mentorTasks: mentorData.summary,
    };
  }

  async listAdminStaffTasks(
    actor: AuthenticatedUser,
    targetRole: 'CURATOR' | 'MENTOR',
    query: ListAdminStaffTasksQueryDto = {} as ListAdminStaffTasksQueryDto,
  ) {
    this.assertAdminActor(actor);

    const profileId =
      targetRole === UserRole.CURATOR ? query.curatorId : query.mentorId;
    const { items, summary } = await this.fetchNormalizedAdminStaffTasks(
      targetRole,
      {
        ownerUserId: query.ownerUserId,
        profileId,
      },
    );

    const sourceFilter = query.source ?? 'ALL';
    const statusFilter = query.status ?? 'ALL';
    const priorityFilter = query.priority;
    const overdueOnly = Boolean(query.overdueOnly) || statusFilter === 'OVERDUE';
    const searchTerm = (query.search ?? '').trim().toLowerCase();

    let fromMs: number | null = null;
    if (query.deadlineFrom) {
      const raw = query.deadlineFrom.trim();
      const parsed = /^\d{4}-\d{2}-\d{2}$/.test(raw)
        ? new Date(`${raw}T00:00:00.000Z`)
        : new Date(raw);
      if (!Number.isNaN(parsed.getTime())) fromMs = parsed.getTime();
    }
    let toMs: number | null = null;
    if (query.deadlineTo) {
      const raw = query.deadlineTo.trim();
      const parsed = /^\d{4}-\d{2}-\d{2}$/.test(raw)
        ? new Date(`${raw}T23:59:59.999Z`)
        : new Date(raw);
      if (!Number.isNaN(parsed.getTime())) toMs = parsed.getTime();
    }

    const filtered = items.filter((item) => {
      if (sourceFilter !== 'ALL' && item.sourceType !== sourceFilter) {
        return false;
      }
      if (priorityFilter && item.priority !== priorityFilter) {
        return false;
      }
      if (overdueOnly && !item.isOverdue) {
        return false;
      }
      if (statusFilter === 'OPEN' && item.isCompleted) return false;
      if (statusFilter === 'PENDING' && item.status !== StaffTaskStatus.PENDING) {
        return false;
      }
      if (
        statusFilter === 'IN_PROGRESS' &&
        item.status !== StaffTaskStatus.IN_PROGRESS
      ) {
        return false;
      }
      if (
        statusFilter === 'COMPLETED' &&
        item.status !== StaffTaskStatus.COMPLETED
      ) {
        return false;
      }
      if (fromMs !== null || toMs !== null) {
        if (!item.deadlineAt) return false;
        const ms = new Date(item.deadlineAt).getTime();
        if (fromMs !== null && ms < fromMs) return false;
        if (toMs !== null && ms > toMs) return false;
      }
      if (searchTerm) {
        const hay = [
          item.title,
          item.description,
          item.notes,
          item.ownerName,
          item.ownerEmail,
          item.studentName,
          item.meetingTitle,
          item.requestCategoryName,
          item.requestCategoryNameRu,
          item.requestType,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(searchTerm)) return false;
      }
      return true;
    });

    const priorityRank: Record<string, number> = {
      HIGH: 0,
      MEDIUM: 1,
      LOW: 2,
    };
    const statusRank: Record<string, number> = {
      IN_PROGRESS: 0,
      PENDING: 1,
      COMPLETED: 2,
    };
    const sortBy = query.sortBy ?? 'deadline';
    const sortDir = query.sortOrder === 'desc' ? -1 : 1;

    filtered.sort((a, b) => {
      if (sortBy === 'ownerName') {
        return a.ownerName.localeCompare(b.ownerName) * sortDir;
      }
      if (sortBy === 'status') {
        const sr = (statusRank[a.status] ?? 1) - (statusRank[b.status] ?? 1);
        if (sr !== 0) return sr * sortDir;
      }
      if (a.isCompleted !== b.isCompleted && sortBy === 'deadline') {
        return a.isCompleted ? 1 : -1;
      }
      if (sortBy === 'priority') {
        const pr =
          (priorityRank[a.priority] ?? 1) - (priorityRank[b.priority] ?? 1);
        if (pr !== 0) return pr * sortDir;
      }
      if (sortBy === 'createdAt') {
        return (
          (new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()) *
          sortDir
        );
      }
      const aDue = a.deadlineAt
        ? new Date(a.deadlineAt).getTime()
        : Number.MAX_SAFE_INTEGER;
      const bDue = b.deadlineAt
        ? new Date(b.deadlineAt).getTime()
        : Number.MAX_SAFE_INTEGER;
      if (aDue !== bDue) return (aDue - bDue) * sortDir;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const total = filtered.length;
    const start = (page - 1) * limit;
    const paged = filtered.slice(start, start + limit);

    return {
      ...buildPaginatedResponse(paged, total, page, limit),
      summary,
    };
  }

  async getAdminStaffTaskById(actor: AuthenticatedUser, taskId: string) {
    this.assertAdminActor(actor);

    const existing = await this.prisma.meetingStaffTask.findFirst({
      where: { id: taskId, archivedAt: null },
      include: {
        ownerUser: { select: SAFE_USER_SELECT },
        meeting: {
          select: {
            id: true,
            title: true,
            scheduledStartAt: true,
            status: true,
          },
        },
        student: {
          select: {
            id: true,
            user: { select: SAFE_USER_SELECT },
          },
        },
      },
    });
    if (!existing) {
      throw new NotFoundException('Staff operational task not found.');
    }
    if (
      existing.ownerUser?.role !== UserRole.CURATOR &&
      existing.ownerUser?.role !== UserRole.MENTOR
    ) {
      throw new ForbiddenException(
        'Only Curator and Mentor operational tasks are managed here.',
      );
    }
    return { task: existing };
  }

  async createAdminStaffTask(
    actor: AuthenticatedUser,
    dto: AdminCreateStaffTaskDto,
  ) {
    this.assertAdminActor(actor);

    const targetOwner = await this.prisma.user.findFirst({
      where: { id: dto.ownerUserId, archivedAt: null },
      select: { id: true, fullName: true, role: true },
    });
    if (!targetOwner) {
      throw new NotFoundException('Target staff user not found.');
    }
    if (targetOwner.role !== dto.ownerRole) {
      throw new BadRequestException(
        `Selected user does not have the ${dto.ownerRole} role.`,
      );
    }

    let resolvedStudentId: string | null = dto.studentId ?? null;
    let resolvedMeetingId: string | null = null;
    if (dto.meetingId) {
      const meeting = await this.prisma.meeting.findFirst({
        where: { id: dto.meetingId, archivedAt: null },
        select: { id: true, studentId: true },
      });
      if (!meeting) {
        throw new NotFoundException('Related meeting not found.');
      }
      resolvedMeetingId = meeting.id;
      resolvedStudentId = resolvedStudentId ?? meeting.studentId;
    } else if (resolvedStudentId) {
      const student = await this.prisma.studentProfile.findFirst({
        where: { id: resolvedStudentId, archivedAt: null },
        select: { id: true },
      });
      if (!student) {
        throw new NotFoundException('Related student not found.');
      }
    }

    const dueAt = dto.dueAt ? new Date(dto.dueAt) : null;
    if (dueAt && Number.isNaN(dueAt.getTime())) {
      throw new BadRequestException('Invalid due date for staff task.');
    }

    const resolvedStatus = dto.status ?? StaffTaskStatus.PENDING;
    const isCompleted = resolvedStatus === StaffTaskStatus.COMPLETED;
    const now = new Date();

    const created = await this.prisma.$transaction(async (tx) => {
      const task = await tx.meetingStaffTask.create({
        data: {
          meetingId: resolvedMeetingId,
          ownerUserId: targetOwner.id,
          studentId: resolvedStudentId,
          title: dto.title.trim(),
          description: normalizeNullableText(dto.description),
          notes: normalizeNullableText(dto.notes),
          dueAt,
          priority: dto.priority ?? PriorityLevel.MEDIUM,
          status: resolvedStatus,
          isCompleted,
          completedAt: isCompleted ? now : null,
        },
        include: {
          ownerUser: { select: SAFE_USER_SELECT },
          meeting: {
            select: {
              id: true,
              title: true,
              scheduledStartAt: true,
              status: true,
            },
          },
          student: {
            select: {
              id: true,
              user: { select: SAFE_USER_SELECT },
            },
          },
        },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId: resolvedStudentId,
          category: 'meeting',
          actionType: 'ADMIN_STAFF_TASK_CREATED',
          actionDescription: `${actor.fullName} created ${targetOwner.role.toLowerCase()} task "${task.title}" for ${targetOwner.fullName}`,
          entityType: 'meeting_staff_task',
          entityId: task.id,
        },
      });

      return task;
    });

    this.googleCalendar?.triggerNonBlockingSyncForStaffTask(
      targetOwner.id,
      created.meetingId ? 'STAFF_MEETING_FOLLOW_UP' : 'STAFF_PERSONAL_TASK',
    );
    return { task: created };
  }

  async updateAdminStaffTask(
    actor: AuthenticatedUser,
    taskId: string,
    dto: AdminUpdateStaffTaskDto,
  ) {
    this.assertAdminActor(actor);

    const existing = await this.prisma.meetingStaffTask.findFirst({
      where: { id: taskId, archivedAt: null },
      include: { ownerUser: { select: { id: true, fullName: true, role: true } } },
    });
    if (!existing) {
      throw new NotFoundException('Staff operational task not found.');
    }
    if (
      existing.ownerUser?.role !== UserRole.CURATOR &&
      existing.ownerUser?.role !== UserRole.MENTOR
    ) {
      throw new ForbiddenException(
        'Only Curator and Mentor operational tasks can be updated from this endpoint.',
      );
    }

    const nextDueAt =
      dto.dueAt === undefined
        ? existing.dueAt
        : dto.dueAt === null
          ? null
          : new Date(dto.dueAt);
    if (nextDueAt && Number.isNaN(nextDueAt.getTime())) {
      throw new BadRequestException('Invalid due date for staff task.');
    }

    const now = new Date();
    let statusPatch: {
      status?: StaffTaskStatus;
      isCompleted?: boolean;
      completedAt?: Date | null;
    } = {};

    if (dto.status !== undefined) {
      const done = dto.status === StaffTaskStatus.COMPLETED;
      statusPatch = {
        status: dto.status,
        isCompleted: done,
        completedAt: done ? (existing.completedAt ?? now) : null,
      };
    } else if (dto.isCompleted !== undefined) {
      statusPatch = {
        status: dto.isCompleted
          ? StaffTaskStatus.COMPLETED
          : StaffTaskStatus.PENDING,
        isCompleted: dto.isCompleted,
        completedAt: dto.isCompleted ? now : null,
      };
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const task = await tx.meetingStaffTask.update({
        where: { id: taskId },
        data: {
          ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
          ...(dto.description !== undefined
            ? { description: normalizeNullableText(dto.description) }
            : {}),
          ...(dto.notes !== undefined
            ? { notes: normalizeNullableText(dto.notes) }
            : {}),
          ...(dto.dueAt !== undefined ? { dueAt: nextDueAt } : {}),
          ...(dto.studentId !== undefined ? { studentId: dto.studentId } : {}),
          ...(dto.priority !== undefined ? { priority: dto.priority } : {}),
          ...statusPatch,
        },
        include: {
          ownerUser: { select: SAFE_USER_SELECT },
          meeting: {
            select: {
              id: true,
              title: true,
              scheduledStartAt: true,
              status: true,
            },
          },
          student: {
            select: {
              id: true,
              user: { select: SAFE_USER_SELECT },
            },
          },
        },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId: task.studentId,
          category: 'meeting',
          actionType: 'ADMIN_STAFF_TASK_UPDATED',
          actionDescription: `${actor.fullName} updated staff task "${task.title}" (${existing.ownerUser?.fullName ?? existing.ownerUserId})`,
          entityType: 'meeting_staff_task',
          entityId: task.id,
        },
      });

      return task;
    });

    this.googleCalendar?.triggerNonBlockingSyncForStaffTask(
      existing.ownerUserId,
      updated.meetingId ? 'STAFF_MEETING_FOLLOW_UP' : 'STAFF_PERSONAL_TASK',
    );
    return { task: updated };
  }

  async deleteAdminStaffTask(actor: AuthenticatedUser, taskId: string) {
    this.assertAdminActor(actor);

    const existing = await this.prisma.meetingStaffTask.findFirst({
      where: { id: taskId, archivedAt: null },
      include: { ownerUser: { select: { id: true, fullName: true, role: true } } },
    });
    if (!existing) {
      throw new NotFoundException('Staff operational task not found.');
    }
    if (
      existing.ownerUser?.role !== UserRole.CURATOR &&
      existing.ownerUser?.role !== UserRole.MENTOR
    ) {
      throw new ForbiddenException(
        'Only Curator and Mentor operational tasks can be archived from this endpoint.',
      );
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.meetingStaffTask.update({
        where: { id: taskId },
        data: { archivedAt: new Date() },
      });
      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId: existing.studentId,
          category: 'meeting',
          actionType: 'ADMIN_STAFF_TASK_DELETED',
          actionDescription: `${actor.fullName} archived staff task "${existing.title}" (${existing.ownerUser?.fullName ?? existing.ownerUserId})`,
          entityType: 'meeting_staff_task',
          entityId: taskId,
        },
      });
    });

    this.googleCalendar?.triggerNonBlockingSyncForStaffTask(
      existing.ownerUserId,
      existing.meetingId ? 'STAFF_MEETING_FOLLOW_UP' : 'STAFF_PERSONAL_TASK',
    );
    return { deleted: true, id: taskId };
  }
}
