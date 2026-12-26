import assert from 'node:assert/strict';
import test from 'node:test';
import { mapAssignment, mapDeadline } from '../apiMappers.js';
import { getDeadlineUrgency } from '../deadlineUtils.js';

test('mapDeadline does not mark an assignment deadline overdue when student already submitted before deadline', () => {
  const pastDue = new Date(Date.now() - 48 * 3_600_000).toISOString();

  for (const status of ['REQUIRES_CHECK', 'SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'NOT_ACCEPTED']) {
    const mapped = mapDeadline({
      id: `dl-${status}`,
      title: 'Essay Draft',
      currentDueAt: pastDue,
      isCompleted: false,
      assignmentId: `asg-${status}`,
      assignment: { id: `asg-${status}`, title: 'Essay Draft', status },
    });
    assert.equal(mapped.isOverdue, false, `Expected isOverdue=false for linked status ${status}`);
    assert.equal(mapped.isSubmittedAwaitingReview, true);
  }

  // Unsubmitted past-due assignment deadline IS overdue
  const unsubmitted = mapDeadline({
    id: 'dl-open',
    title: 'Unsubmitted Essay',
    currentDueAt: pastDue,
    isCompleted: false,
    assignmentId: 'asg-open',
    assignment: { id: 'asg-open', title: 'Unsubmitted Essay', status: 'IN_PROGRESS' },
  });
  assert.equal(unsubmitted.isOverdue, true);
});

test('mapAssignment and getDeadlineUrgency never mark submitted or on-time revision assignments as overdue', () => {
  const pastDue = new Date(Date.now() - 24 * 3_600_000).toISOString();
  const submittedBefore = new Date(Date.now() - 30 * 3_600_000).toISOString();
  const futureDue = new Date(Date.now() + 72 * 3_600_000).toISOString();

  // Submitted on time (even if stale isOverdue: true was passed)
  const submitted = mapAssignment({
    id: 'a-1',
    title: 'On-time Submission',
    status: 'REQUIRES_CHECK',
    currentDeadlineAt: pastDue,
    actualSubmittedAt: submittedBefore,
    isOverdue: true,
  });
  assert.equal(submitted.isOverdue, false);
  assert.equal(getDeadlineUrgency(submitted).isOverdue, false);

  // Revision requested after on-time first submission
  const revision = mapAssignment({
    id: 'a-2',
    title: 'Revision After On-Time Submit',
    status: 'REVISION_REQUIRED',
    currentDeadlineAt: pastDue,
    actualSubmittedAt: submittedBefore,
  });
  assert.equal(revision.isOverdue, false);
  assert.equal(getDeadlineUrgency(revision).isOverdue, false);

  // Stale OVERDUE status whose deadline was moved into the future
  const rescheduled = mapAssignment({
    id: 'a-3',
    title: 'Rescheduled Forward',
    status: 'OVERDUE',
    currentDeadlineAt: futureDue,
  });
  assert.equal(rescheduled.isOverdue, false);
  assert.equal(getDeadlineUrgency(rescheduled).isOverdue, false);
});
