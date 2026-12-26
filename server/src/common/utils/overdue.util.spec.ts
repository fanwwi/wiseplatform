import { AssignmentStatus } from '@prisma/client';
import { isAssignmentOverdue } from './overdue.util';

describe('isAssignmentOverdue — on-time submission & edge cases', () => {
  const now = new Date('2026-12-26T12:00:00.000Z');
  const pastDeadline = new Date('2026-12-25T23:59:59.000Z');
  const futureDeadline = new Date('2026-12-30T23:59:59.000Z');
  const submittedBeforeDeadline = new Date('2026-12-25T18:00:00.000Z');
  const submittedAfterDeadline = new Date('2026-12-26T04:00:00.000Z');

  it('never marks submitted, under-review, requires-check, approved, or not-accepted assignments as overdue', () => {
    for (const status of [
      AssignmentStatus.REQUIRES_CHECK,
      AssignmentStatus.SUBMITTED,
      AssignmentStatus.UNDER_REVIEW,
      AssignmentStatus.APPROVED,
      AssignmentStatus.NOT_ACCEPTED,
    ]) {
      expect(isAssignmentOverdue(status, pastDeadline, now, submittedBeforeDeadline)).toBe(false);
    }
  });

  it('does not mark an assignment as overdue when its deadline was extended into the future even if stale OVERDUE status remained', () => {
    expect(isAssignmentOverdue(AssignmentStatus.OVERDUE, futureDeadline, now, null)).toBe(false);
    expect(isAssignmentOverdue(AssignmentStatus.IN_PROGRESS, futureDeadline, now, null)).toBe(false);
  });

  it('does not falsely mark REVISION_REQUIRED as overdue when the student submitted before the deadline', () => {
    expect(
      isAssignmentOverdue(
        AssignmentStatus.REVISION_REQUIRED,
        pastDeadline,
        now,
        submittedBeforeDeadline,
      ),
    ).toBe(false);
  });

  it('still marks unsubmitted or late-submitted past-deadline active assignments as overdue', () => {
    expect(isAssignmentOverdue(AssignmentStatus.ASSIGNED, pastDeadline, now, null)).toBe(true);
    expect(isAssignmentOverdue(AssignmentStatus.IN_PROGRESS, pastDeadline, now, null)).toBe(true);
    expect(isAssignmentOverdue(AssignmentStatus.OVERDUE, pastDeadline, now, null)).toBe(true);
    expect(
      isAssignmentOverdue(
        AssignmentStatus.REVISION_REQUIRED,
        pastDeadline,
        now,
        submittedAfterDeadline,
      ),
    ).toBe(true);
  });
});
