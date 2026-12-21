import { Injectable } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { OwnershipService } from '../../common/services/ownership.service';
import { PrismaService } from '../../prisma/prisma.service';

const STUDENT_SAFE_ACTION_TYPES = [
  'GOAL_CREATED',
  'GOAL_UPDATED',
  'GOAL_REVIEWED',
  'GOAL_ARCHIVED',
  'GOAL_MILESTONE_CREATED',
  'GOAL_MILESTONE_UPDATED',
  'GOAL_MILESTONE_ARCHIVED',
  'ASSIGNMENT_CREATED',
  'ASSIGNMENT_DISTRIBUTED',
  'ASSIGNMENT_UPDATED',
  'ASSIGNMENT_REVIEWED',
  'ASSIGNMENT_APPROVED',
  'ASSIGNMENT_REVISION_REQUESTED',
  'ASSIGNMENT_NOT_ACCEPTED',
  'ASSIGNMENT_SUBMITTED',
  'ASSIGNMENT_RESUBMITTED',
  'ASSIGNMENT_REVIEWER_REASSIGNED',
  'SUBMISSION_CREATED',
  'REVIEW_COMMENT_CREATED',
  'DEADLINE_CREATED',
  'DEADLINE_RESCHEDULED',
  'DEADLINE_COMPLETED',
  'DOCUMENT_UPLOADED',
  'DOCUMENT_VERIFIED',
  'DOCUMENT_ARCHIVED',
  'APPLICATION_CREATED',
  'APPLICATION_UPDATED',
  'REQUIREMENT_UPDATED',
  'COLLEGE_LIST_SUBMITTED',
  'COLLEGE_LIST_REVIEWED',
  'ACADEMIC_RECORD_CREATED',
  'ACADEMIC_RECORD_UPDATED',
  'ACADEMIC_RECORD_VERIFIED',
  'ACADEMIC_RECORD_ARCHIVED',
  'ACADEMIC_PROFILE_UPDATED',
  'SCHOOL_CREATED',
  'SCHOOL_UPDATED',
  'SCHOOL_ARCHIVED',
  'TEST_SCORE_CREATED',
  'TEST_SCORE_UPDATED',
  'TEST_SCORE_ARCHIVED',
  'ACTIVITY_CREATED',
  'ACTIVITY_UPDATED',
  'ACTIVITY_ARCHIVED',
  'STUDENT_REQUEST_CREATED',
  'STUDENT_REQUEST_RESUBMITTED',
  'STUDENT_REQUEST_REVIEWED',
  'STUDENT_REQUEST_DELETED',
];

const CURATOR_EXCLUDED_ACTION_TYPES = [
  'INTERNAL_NOTE_CREATED',
  'CURATOR_DELETED',
  'CREDENTIALS_VIEWED',
  'LOGIN_FAILED',
];

@Injectable()
export class ActivityLogsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ownershipService: OwnershipService,
  ) {}

  async findRecent(actor: AuthenticatedUser, limit = 30) {
    const safeLimit = Math.min(Math.max(limit, 1), 100);

    if (actor.role === UserRole.ADMIN) {
      return this.prisma.activityLog.findMany({
        orderBy: { createdAt: 'desc' },
        take: safeLimit,
      });
    }

    if (
      (actor.role === UserRole.CURATOR && actor.curatorProfileId) ||
      (actor.role === UserRole.MENTOR && actor.mentorProfileId)
    ) {
      // Respect current assignments: curators and mentors do not see unassigned students or admin-only confidential actions.
      const assignedIds = await this.ownershipService.getAccessibleStudentIds(
        actor,
        false,
      );
      return this.prisma.activityLog.findMany({
        where: {
          actionType: { notIn: CURATOR_EXCLUDED_ACTION_TYPES },
          OR: [
            { actorUserId: actor.id, studentId: null },
            ...(assignedIds.length > 0
              ? [{ studentId: { in: assignedIds } }]
              : []),
          ],
        },
        orderBy: { createdAt: 'desc' },
        take: safeLimit,
      });
    }

    if (actor.role === UserRole.STUDENT && actor.studentProfileId) {
      return this.prisma.activityLog.findMany({
        where: {
          studentId: actor.studentProfileId,
          actionType: { in: STUDENT_SAFE_ACTION_TYPES },
        },
        orderBy: { createdAt: 'desc' },
        take: safeLimit,
      });
    }

    return [];
  }
}
