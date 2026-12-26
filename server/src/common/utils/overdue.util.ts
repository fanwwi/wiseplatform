import { AssignmentStatus, CuratorAssignmentRole, UserRole } from '@prisma/client';
import { AuthenticatedUser } from '../interfaces/authenticated-user.interface';

export const NON_OVERDUE_ASSIGNMENT_STATUSES: readonly AssignmentStatus[] = [
  AssignmentStatus.APPROVED,
  AssignmentStatus.NOT_ACCEPTED,
  AssignmentStatus.REQUIRES_CHECK,
  AssignmentStatus.SUBMITTED,
  AssignmentStatus.UNDER_REVIEW,
];

/**
 * Canonical overdue status predicate:
 * - Never overdue once submitted for review, approved, or explicitly rejected (NOT_ACCEPTED).
 * - Never overdue if currentDeadlineAt is in the future (even if a stale OVERDUE status remained).
 * - Never overdue in REVISION_REQUIRED if the student already submitted on time before currentDeadlineAt.
 * Overdue and Not Accepted remain strictly distinct states.
 */
export function isAssignmentOverdue(
  status: AssignmentStatus,
  currentDeadlineAt: Date,
  now = new Date(),
  actualSubmittedAt?: Date | null,
): boolean {
  if (
    status === AssignmentStatus.APPROVED ||
    status === AssignmentStatus.NOT_ACCEPTED ||
    status === AssignmentStatus.REQUIRES_CHECK ||
    status === AssignmentStatus.SUBMITTED ||
    status === AssignmentStatus.UNDER_REVIEW
  ) {
    return false;
  }

  const deadlineMs = currentDeadlineAt.getTime();
  // If deadline was rescheduled to the future, assignment is not currently overdue
  if (deadlineMs >= now.getTime()) {
    return false;
  }

  // If student already submitted before the deadline and reviewer later requested revisions
  // without extending the deadline, do not falsely brand the student as overdue.
  if (
    status === AssignmentStatus.REVISION_REQUIRED &&
    actualSubmittedAt &&
    actualSubmittedAt.getTime() <= deadlineMs
  ) {
    return false;
  }

  return status === AssignmentStatus.OVERDUE || deadlineMs < now.getTime();
}

export interface AssignmentOwnershipSubject {
  curatorId?: string | null;
  mentorId?: string | null;
  assignedById?: string | null;
  creatorRole?: UserRole | null;
  responsibleReviewerId?: string | null;
  assignedBy?: { id?: string; role?: UserRole | null } | null;
}

/**
 * Resolves the authoritative creator/owner role of an assignment without ever
 * substituting the student's assigned Curator for a Mentor-created assignment.
 */
export function resolveAssignmentOwnerRole(
  assignment: AssignmentOwnershipSubject,
): UserRole {
  if (assignment.creatorRole) {
    return assignment.creatorRole;
  }
  if (assignment.assignedBy?.role) {
    return assignment.assignedBy.role;
  }
  if (assignment.mentorId && !assignment.curatorId) {
    return UserRole.MENTOR;
  }
  if (assignment.curatorId) {
    return UserRole.CURATOR;
  }
  return UserRole.ADMIN;
}

/**
 * Pure ownership predicate enforcing strict separation between Curator and Mentor:
 * - ADMIN: always permitted (marked as admin override when acting on another owner's assignment).
 * - CURATOR (must be active PRIMARY on the student): permitted ONLY on Curator-owned assignments
 *   they created/own or where they are explicitly assigned as responsibleReviewerId.
 * - MENTOR (must be actively assigned to the student): permitted ONLY on Mentor-owned assignments
 *   they created/own or where they are explicitly assigned as responsibleReviewerId.
 * - STUDENT / SECONDARY CURATOR: never permitted to manage or review assignments.
 */
export function evaluateAssignmentManagementAccess(
  actor: AuthenticatedUser,
  assignment: AssignmentOwnershipSubject,
  options?: {
    curatorAssignmentRole?: CuratorAssignmentRole | null;
    isAssignedMentor?: boolean;
  },
): {
  allowed: boolean;
  isAdminOverride: boolean;
  ownerRole: UserRole;
  reason?: string;
} {
  const ownerRole = resolveAssignmentOwnerRole(assignment);
  const responsibleId =
    assignment.responsibleReviewerId ?? assignment.assignedById ?? null;

  if (actor.role === UserRole.ADMIN) {
    const isAdminOverride =
      ownerRole !== UserRole.ADMIN &&
      responsibleId !== actor.id &&
      assignment.assignedById !== actor.id;
    return { allowed: true, isAdminOverride, ownerRole };
  }

  if (actor.role === UserRole.STUDENT) {
    return {
      allowed: false,
      isAdminOverride: false,
      ownerRole,
      reason: 'Students cannot modify, review, accept, or reject assignments.',
    };
  }

  if (actor.role === UserRole.CURATOR) {
    if (options?.curatorAssignmentRole !== CuratorAssignmentRole.PRIMARY) {
      return {
        allowed: false,
        isAdminOverride: false,
        ownerRole,
        reason:
          options?.curatorAssignmentRole === CuratorAssignmentRole.SECONDARY
            ? 'Secondary curators have read-only advisory access and cannot manage or review assignments.'
            : 'You are not actively assigned as Primary Curator for this student.',
      };
    }

    if (responsibleId && responsibleId === actor.id) {
      return { allowed: true, isAdminOverride: false, ownerRole };
    }

    if (ownerRole === UserRole.MENTOR || Boolean(assignment.mentorId)) {
      return {
        allowed: false,
        isAdminOverride: false,
        ownerRole,
        reason:
          'Curators cannot manage, review, accept, or reject Mentor-owned assignments.',
      };
    }

    if (ownerRole === UserRole.ADMIN) {
      return {
        allowed: false,
        isAdminOverride: false,
        ownerRole,
        reason:
          'Only the responsible reviewer or an Admin can manage this Admin-owned assignment.',
      };
    }

    // Curator-owned assignment: allow creating curator or owning curator profile (when not reassigned elsewhere)
    const isOwnerCurator =
      assignment.assignedById === actor.id ||
      (Boolean(actor.curatorProfileId) &&
        assignment.curatorId === actor.curatorProfileId);
    if (
      isOwnerCurator &&
      (!assignment.responsibleReviewerId ||
        assignment.responsibleReviewerId === actor.id ||
        assignment.responsibleReviewerId === assignment.assignedById)
    ) {
      return { allowed: true, isAdminOverride: false, ownerRole };
    }

    return {
      allowed: false,
      isAdminOverride: false,
      ownerRole,
      reason:
        'Only the responsible Curator who owns this assignment can manage or review it.',
    };
  }

  if (actor.role === UserRole.MENTOR) {
    if (!options?.isAssignedMentor) {
      return {
        allowed: false,
        isAdminOverride: false,
        ownerRole,
        reason: 'You are not actively assigned as Mentor for this student.',
      };
    }

    if (responsibleId && responsibleId === actor.id) {
      return { allowed: true, isAdminOverride: false, ownerRole };
    }

    if (ownerRole === UserRole.CURATOR || Boolean(assignment.curatorId)) {
      return {
        allowed: false,
        isAdminOverride: false,
        ownerRole,
        reason:
          'Mentors cannot manage, review, accept, or reject Curator-owned assignments.',
      };
    }

    if (ownerRole === UserRole.ADMIN) {
      return {
        allowed: false,
        isAdminOverride: false,
        ownerRole,
        reason:
          'Only the responsible reviewer or an Admin can manage this Admin-owned assignment.',
      };
    }

    const isOwnerMentor =
      assignment.assignedById === actor.id ||
      (Boolean(actor.mentorProfileId) &&
        assignment.mentorId === actor.mentorProfileId);
    if (
      isOwnerMentor &&
      (!assignment.responsibleReviewerId ||
        assignment.responsibleReviewerId === actor.id ||
        assignment.responsibleReviewerId === assignment.assignedById)
    ) {
      return { allowed: true, isAdminOverride: false, ownerRole };
    }

    return {
      allowed: false,
      isAdminOverride: false,
      ownerRole,
      reason:
        'Only the responsible Mentor who owns this assignment can manage or review it.',
    };
  }

  return {
    allowed: false,
    isAdminOverride: false,
    ownerRole,
    reason: 'Access denied.',
  };
}

/**
 * Strict read-scope predicate enforcing personal staff workspace isolation:
 * - ADMIN: always permitted.
 * - STUDENT: permitted when the assignment belongs to the student (checked by OwnershipService).
 * - CURATOR: must be actively assigned to the student AND own the assignment
 *   (created/owned by this curator or explicitly assigned as responsibleReviewerId).
 *   Never exposes Mentor-owned assignments or another Curator's exclusive assignments.
 * - MENTOR: must be actively assigned to the student AND own the assignment
 *   (created/owned by this mentor or explicitly assigned as responsibleReviewerId).
 *   Never exposes Curator-owned assignments or another Mentor's exclusive assignments.
 */
export function evaluateAssignmentReadAccess(
  actor: AuthenticatedUser,
  assignment: AssignmentOwnershipSubject,
  options?: {
    curatorAssignmentRole?: CuratorAssignmentRole | null;
    isAssignedMentor?: boolean;
  },
): {
  allowed: boolean;
  ownerRole: UserRole;
  reason?: string;
} {
  const ownerRole = resolveAssignmentOwnerRole(assignment);
  const responsibleId =
    assignment.responsibleReviewerId ?? assignment.assignedById ?? null;

  if (actor.role === UserRole.ADMIN) {
    return { allowed: true, ownerRole };
  }

  if (actor.role === UserRole.STUDENT) {
    return { allowed: true, ownerRole };
  }

  if (actor.role === UserRole.CURATOR) {
    if (!options?.curatorAssignmentRole) {
      return {
        allowed: false,
        ownerRole,
        reason: 'You are not actively assigned to this student.',
      };
    }

    if (responsibleId && responsibleId === actor.id) {
      return { allowed: true, ownerRole };
    }

    if (ownerRole === UserRole.MENTOR || Boolean(assignment.mentorId)) {
      return {
        allowed: false,
        ownerRole,
        reason: 'Curators cannot access Mentor-owned assignments.',
      };
    }

    if (ownerRole === UserRole.ADMIN) {
      return {
        allowed: false,
        ownerRole,
        reason:
          'Only the responsible reviewer or an Admin can access this Admin-owned assignment.',
      };
    }

    const isOwnerCurator =
      assignment.assignedById === actor.id ||
      (Boolean(actor.curatorProfileId) &&
        assignment.curatorId === actor.curatorProfileId);
    if (
      isOwnerCurator &&
      (!assignment.responsibleReviewerId ||
        assignment.responsibleReviewerId === actor.id ||
        assignment.responsibleReviewerId === assignment.assignedById)
    ) {
      return { allowed: true, ownerRole };
    }

    return {
      allowed: false,
      ownerRole,
      reason:
        'You do not have permission to access another curator’s assignment.',
    };
  }

  if (actor.role === UserRole.MENTOR) {
    if (!options?.isAssignedMentor) {
      return {
        allowed: false,
        ownerRole,
        reason: 'You are not actively assigned as Mentor for this student.',
      };
    }

    if (responsibleId && responsibleId === actor.id) {
      return { allowed: true, ownerRole };
    }

    if (ownerRole === UserRole.CURATOR || Boolean(assignment.curatorId)) {
      return {
        allowed: false,
        ownerRole,
        reason: 'Mentors cannot access Curator-owned assignments.',
      };
    }

    if (ownerRole === UserRole.ADMIN) {
      return {
        allowed: false,
        ownerRole,
        reason:
          'Only the responsible reviewer or an Admin can access this Admin-owned assignment.',
      };
    }

    const isOwnerMentor =
      assignment.assignedById === actor.id ||
      (Boolean(actor.mentorProfileId) &&
        assignment.mentorId === actor.mentorProfileId);
    if (
      isOwnerMentor &&
      (!assignment.responsibleReviewerId ||
        assignment.responsibleReviewerId === actor.id ||
        assignment.responsibleReviewerId === assignment.assignedById)
    ) {
      return { allowed: true, ownerRole };
    }

    return {
      allowed: false,
      ownerRole,
      reason:
        'You do not have permission to access another mentor’s assignment.',
    };
  }

  return {
    allowed: false,
    ownerRole,
    reason: 'Access denied.',
  };
}
