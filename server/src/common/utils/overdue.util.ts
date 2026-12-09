import { AssignmentStatus } from '@prisma/client';

/**
 * Canonical overdue status predicate: an assignment is overdue only when
 * it is NOT approved/submitted and either is marked OVERDUE or past currentDeadlineAt.
 */
export function isAssignmentOverdue(
  status: AssignmentStatus,
  currentDeadlineAt: Date,
  now = new Date(),
): boolean {
  if (
    status === AssignmentStatus.APPROVED ||
    status === AssignmentStatus.SUBMITTED
  ) {
    return false;
  }
  return (
    status === AssignmentStatus.OVERDUE || currentDeadlineAt.getTime() < now.getTime()
  );
}
