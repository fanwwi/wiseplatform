import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CuratorAssignmentRole,
  IssueSeverity,
  IssueStatus,
  NotificationEventType,
  Prisma,
  UserRole,
} from '@prisma/client';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { OwnershipService } from '../../common/services/ownership.service';
import { buildPaginatedResponse } from '../../common/utils/pagination.util';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import {
  CreateIssueDto,
  ListIssuesQueryDto,
  UpdateIssueDto,
} from './dto/issues.dto';

const SAFE_USER = {
  id: true,
  fullName: true,
  email: true,
  role: true,
} as const;

const ISSUE_INCLUDE = {
  student: {
    select: {
      id: true,
      user: { select: SAFE_USER },
    },
  },
  reportedBy: { select: SAFE_USER },
  resolvedBy: { select: SAFE_USER },
  history: {
    include: { changedBy: { select: SAFE_USER } },
    orderBy: { createdAt: 'desc' as const },
  },
} satisfies Prisma.StudentIssueInclude;

@Injectable()
export class IssuesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ownershipService: OwnershipService,
    private readonly notificationsService: NotificationsService,
  ) {}

  async findSharedByStudent(actor: AuthenticatedUser, studentId: string) {
    if (actor.role === UserRole.STUDENT) {
      throw new ForbiddenException(
        'Student issues are strictly restricted to Admin, assigned Curators, and assigned Mentors.',
      );
    }
    await this.ownershipService.assertCanAccessStaffOnlyStudentData(
      actor,
      studentId,
      false,
    );
    return this.prisma.studentIssue.findMany({
      where: { studentId, archivedAt: null },
      include: ISSUE_INCLUDE,
      orderBy: { createdAt: 'desc' },
    });
  }

  async findAll(actor: AuthenticatedUser, query: ListIssuesQueryDto) {
    if (actor.role === UserRole.STUDENT) {
      throw new ForbiddenException(
        'Student issues are strictly restricted to Admin, assigned Curators, and assigned Mentors.',
      );
    }

    let roleMap: Map<string, CuratorAssignmentRole> | null = null;
    const scopeWhere: Prisma.StudentIssueWhereInput = { archivedAt: null };

    if (actor.role === UserRole.CURATOR) {
      if (!actor.curatorProfileId) {
        return {
          ...buildPaginatedResponse([], 0, query.page ?? 1, query.limit ?? 20),
          summary: { open: 0, inProgress: 0, resolved: 0, closed: 0 },
        };
      }
      roleMap = await this.ownershipService.getAssignedStudentRoleMap(
        actor.curatorProfileId,
      );
      const assignedIds = Array.from(roleMap.keys());
      if (assignedIds.length === 0) {
        return {
          ...buildPaginatedResponse([], 0, query.page ?? 1, query.limit ?? 20),
          summary: { open: 0, inProgress: 0, resolved: 0, closed: 0 },
        };
      }
      if (query.studentId) {
        if (!roleMap.has(query.studentId)) {
          throw new ForbiddenException(
            'You do not have permission to view issues for this student.',
          );
        }
        scopeWhere.studentId = query.studentId;
      } else {
        scopeWhere.studentId = { in: assignedIds };
      }
    } else if (actor.role === UserRole.MENTOR) {
      if (!actor.mentorProfileId) {
        return {
          ...buildPaginatedResponse([], 0, query.page ?? 1, query.limit ?? 20),
          summary: { open: 0, inProgress: 0, resolved: 0, closed: 0 },
        };
      }
      const assignedIds = await this.ownershipService.getMentorAssignedStudentIds(
        actor.mentorProfileId,
      );
      if (assignedIds.length === 0) {
        return {
          ...buildPaginatedResponse([], 0, query.page ?? 1, query.limit ?? 20),
          summary: { open: 0, inProgress: 0, resolved: 0, closed: 0 },
        };
      }
      if (query.studentId) {
        if (!assignedIds.includes(query.studentId)) {
          throw new ForbiddenException(
            'You do not have permission to view issues for this student.',
          );
        }
        scopeWhere.studentId = query.studentId;
      } else {
        scopeWhere.studentId = { in: assignedIds };
      }
    } else if (query.studentId) {
      scopeWhere.studentId = query.studentId;
    }

    const filterWhere: Prisma.StudentIssueWhereInput = {
      ...scopeWhere,
      ...(query.category ? { category: query.category } : {}),
      ...(query.severity ? { severity: query.severity } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.search?.trim()
        ? {
            OR: [
              { title: { contains: query.search.trim(), mode: 'insensitive' } },
              {
                description: {
                  contains: query.search.trim(),
                  mode: 'insensitive',
                },
              },
            ],
          }
        : {}),
    };

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const [rows, total, groups] = await Promise.all([
      this.prisma.studentIssue.findMany({
        where: filterWhere,
        include: ISSUE_INCLUDE,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.studentIssue.count({ where: filterWhere }),
      this.prisma.studentIssue.groupBy({
        by: ['status'],
        where: scopeWhere,
        _count: { _all: true },
      }),
    ]);

    const mapCount = new Map(groups.map((g) => [g.status, g._count._all]));

    return {
      ...buildPaginatedResponse(
        rows.map((r) => ({
          ...r,
          assignmentRole: roleMap ? (roleMap.get(r.studentId) ?? null) : null,
        })),
        total,
        page,
        limit,
      ),
      summary: {
        open: mapCount.get(IssueStatus.OPEN) ?? 0,
        inProgress: mapCount.get(IssueStatus.IN_PROGRESS) ?? 0,
        resolved: mapCount.get(IssueStatus.RESOLVED) ?? 0,
        closed: mapCount.get(IssueStatus.CLOSED) ?? 0,
      },
    };
  }

  async findByStudent(actor: AuthenticatedUser, studentId: string) {
    await this.ownershipService.assertCanAccessStaffOnlyStudentData(
      actor,
      studentId,
      false,
    );
    return this.prisma.studentIssue.findMany({
      where: { studentId, archivedAt: null },
      include: ISSUE_INCLUDE,
      orderBy: { createdAt: 'desc' },
    });
  }

  async create(actor: AuthenticatedUser, dto: CreateIssueDto) {
    await this.ownershipService.assertCanAccessStaffOnlyStudentData(
      actor,
      dto.studentId,
      true,
    );

    const severity = dto.severity ?? IssueSeverity.MEDIUM;

    const issue = await this.prisma.$transaction(async (tx) => {
      if (dto.relatedAssignmentId) {
        const assignment = await tx.studentAssignment.findFirst({
          where: { id: dto.relatedAssignmentId, studentId: dto.studentId },
          select: { id: true },
        });
        if (!assignment) {
          throw new BadRequestException(
            'Related assignment does not exist or does not belong to the target student.',
          );
        }
      }

      if (dto.relatedDeadlineId) {
        const deadline = await tx.deadline.findFirst({
          where: { id: dto.relatedDeadlineId, studentId: dto.studentId },
          select: { id: true },
        });
        if (!deadline) {
          throw new BadRequestException(
            'Related deadline does not exist or does not belong to the target student.',
          );
        }
      }

      const created = await tx.studentIssue.create({
        data: {
          studentId: dto.studentId,
          reportedById: actor.id,
          category: dto.category,
          title: dto.title.trim(),
          description: dto.description?.trim() || null,
          severity,
          status: IssueStatus.OPEN,
          curatorComment: dto.curatorComment?.trim() || null,
          nextAction: dto.nextAction?.trim() || null,
          relatedAssignmentId: dto.relatedAssignmentId ?? null,
          relatedDeadlineId: dto.relatedDeadlineId ?? null,
          history: {
            create: {
              changedById: actor.id,
              previousStatus: null,
              newStatus: IssueStatus.OPEN,
              previousSeverity: null,
              newSeverity: severity,
              comment: 'Incident logged',
            },
          },
        },
        include: ISSUE_INCLUDE,
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId: dto.studentId,
          curatorId: actor.curatorProfileId,
          category: 'issue',
          actionType: 'STUDENT_ISSUE_LOGGED',
          actionDescription: `${actor.fullName} logged issue "${created.title}" (${created.category})`,
          entityType: 'student_issue',
          entityId: created.id,
        },
      });

      return created;
    });

    // Notify both the student AND admins
    const [student, admins] = await Promise.all([
      this.prisma.studentProfile.findUnique({
        where: { id: dto.studentId },
        select: { userId: true, user: { select: { fullName: true } } },
      }),
      this.prisma.user.findMany({
        where: { role: UserRole.ADMIN, isActive: true, archivedAt: null },
        select: { id: true },
      }),
    ]);

    const recipients = new Set<string>();
    if (student?.userId && student.userId !== actor.id) {
      recipients.add(student.userId);
    }
    for (const adm of admins) {
      if (adm.id !== actor.id) recipients.add(adm.id);
    }

    await Promise.all(
      Array.from(recipients).map((recipientUserId) =>
        this.notificationsService.dispatch({
          recipientUserId,
          senderUserId: actor.id,
          eventType: NotificationEventType.NEW_FEEDBACK,
          title:
            recipientUserId === student?.userId
              ? `Advisor feedback: ${issue.title}`
              : `Student issue (${student?.user?.fullName || 'student'}): ${issue.title}`,
          message:
            issue.nextAction
              ? `${issue.description || issue.title} — Next action: ${issue.nextAction}`
              : issue.description || issue.title,
          relatedEntityType: 'StudentIssue',
          relatedEntityId: issue.id,
          targetHref: '/student',
          adminHref: `/admin/students/${dto.studentId}`,
        }),
      ),
    );

    return issue;
  }

  async update(actor: AuthenticatedUser, issueId: string, dto: UpdateIssueDto) {
    const existing = await this.prisma.studentIssue.findUnique({
      where: { id: issueId },
    });
    if (!existing || existing.archivedAt) {
      throw new NotFoundException(`Issue "${issueId}" not found.`);
    }

    await this.ownershipService.assertCanAccessStaffOnlyStudentData(
      actor,
      existing.studentId,
      true,
    );

    const nextStatus = dto.status ?? existing.status;
    const nextSeverity = dto.severity ?? existing.severity;
    const isResolvedNow =
      nextStatus === IssueStatus.RESOLVED || nextStatus === IssueStatus.CLOSED;

    return this.prisma.$transaction(async (tx) => {
      await tx.studentIssueHistory.create({
        data: {
          issueId: existing.id,
          changedById: actor.id,
          previousStatus: existing.status,
          newStatus: nextStatus,
          previousSeverity: existing.severity,
          newSeverity: nextSeverity,
          comment:
            dto.historyComment?.trim() ||
            dto.curatorComment?.trim() ||
            `Updated status to ${nextStatus}`,
        },
      });

      const updated = await tx.studentIssue.update({
        where: { id: issueId },
        data: {
          ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
          ...(dto.description !== undefined
            ? { description: dto.description.trim() || null }
            : {}),
          ...(dto.category !== undefined ? { category: dto.category } : {}),
          severity: nextSeverity,
          status: nextStatus,
          ...(dto.curatorComment !== undefined
            ? { curatorComment: dto.curatorComment.trim() || null }
            : {}),
          ...(dto.nextAction !== undefined
            ? { nextAction: dto.nextAction.trim() || null }
            : {}),
          resolvedById: isResolvedNow ? actor.id : null,
          resolvedAt: isResolvedNow ? (existing.resolvedAt ?? new Date()) : null,
        },
        include: ISSUE_INCLUDE,
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId: existing.studentId,
          curatorId: actor.curatorProfileId,
          category: 'issue',
          actionType: isResolvedNow
            ? 'STUDENT_ISSUE_RESOLVED'
            : 'STUDENT_ISSUE_UPDATED',
          actionDescription: `${actor.fullName} updated issue "${updated.title}" (${nextStatus})`,
          entityType: 'student_issue',
          entityId: updated.id,
        },
      });

      return updated;
    });
  }

  async archive(actor: AuthenticatedUser, issueId: string) {
    const existing = await this.prisma.studentIssue.findUnique({
      where: { id: issueId },
    });
    if (!existing || existing.archivedAt) {
      throw new NotFoundException(`Issue "${issueId}" not found.`);
    }
    await this.ownershipService.assertCanAccessStaffOnlyStudentData(
      actor,
      existing.studentId,
      true,
    );

    return this.prisma.studentIssue.update({
      where: { id: issueId },
      data: { archivedAt: new Date() },
    });
  }
}
