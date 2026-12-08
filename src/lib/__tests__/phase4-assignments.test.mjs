import test from "node:test";
import assert from "node:assert/strict";

import {
  mapAssignment,
  mapAssignmentCategory,
  mapAssignmentDistributionBatch,
  mapAssignmentHistory,
  mapAssignmentReview,
  mapAssignmentSubmission,
  mapAssignmentTemplate,
  mapReviewComment,
} from "../apiMappers.js";
import { assignmentsApi } from "../services/assignmentsApi.js";

function withMockFetch(handler, fn) {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    const body = init.body ? JSON.parse(init.body) : undefined;
    calls.push({
      url: String(url),
      method: init.method || "GET",
      body,
      credentials: init.credentials,
    });
    const payload = handler
      ? handler({ url: String(url), method: init.method || "GET", body })
      : {};
    return {
      ok: true,
      status: 200,
      headers: new Headers({ "content-type": "application/json" }),
      json: async () => payload,
      text: async () => JSON.stringify(payload),
    };
  };
  return Promise.resolve()
    .then(() => fn(calls))
    .finally(() => {
      globalThis.fetch = originalFetch;
    });
}

test("Phase 4.1 mappers normalize assignments, templates, categories, submissions, reviews, comments, and history", () => {
  const cat = mapAssignmentCategory({
    id: "cat-1",
    name: "Essay Writing",
    _count: { templates: 2, assignments: 5 },
  });
  assert.equal(cat.name, "Essay Writing");
  assert.equal(cat.templatesCount, 2);

  const tpl = mapAssignmentTemplate({
    id: "tpl-1",
    title: "Personal Statement",
    category: { id: "cat-1", name: "Essay Writing" },
    priority: "HIGH",
    defaultDays: 14,
    currentVersion: 3,
    createdBy: { id: "u-1", fullName: "Platform Administrator" },
  });
  assert.equal(tpl.priority, "High");
  assert.equal(tpl.currentVersion, 3);
  assert.equal(tpl.category, "Essay Writing");

  const mapped = mapAssignment({
    id: "asg-1",
    studentId: "stu-1",
    student: { id: "stu-1", user: { fullName: "Alex Morgan", email: "alex@wise.edu" } },
    curator: { id: "cur-1", user: { fullName: "Sarah Johnson" } },
    category: { id: "cat-1", name: "Essay Writing" },
    goal: { id: "goal-1", title: "Finish Essays" },
    title: "Personal Statement Draft 1",
    priority: "HIGH",
    status: "REVISION_REQUIRED",
    allowResubmission: true,
    initialDeadlineAt: "2027-01-10T23:59:59.000Z",
    currentDeadlineAt: "2027-01-15T23:59:59.000Z",
    rescheduleCount: 1,
    revisionCount: 1,
    assignmentRole: "PRIMARY",
    submissions: [
      {
        id: "sub-2",
        attemptNumber: 2,
        textContent: "Draft v2",
        structuredResponse: { wordCount: 640 },
        isLate: true,
        daysLate: 2,
        attachments: [
          {
            id: "att-1",
            documentId: "doc-1",
            fileName: "essay.pdf",
            mimeType: "application/pdf",
            fileSizeBytes: 2048,
          },
        ],
      },
    ],
    reviews: [
      {
        id: "rev-1",
        decision: "REVISION_REQUIRED",
        feedback: "Strengthen intro paragraph",
        reviewer: { id: "u-2", fullName: "Sarah Johnson", role: "CURATOR" },
        reviewedAt: "2027-01-16T10:00:00.000Z",
      },
    ],
    reviewComments: [
      {
        id: "cmt-1",
        body: "Working on revision!",
        author: { id: "u-3", fullName: "Alex Morgan", role: "STUDENT" },
      },
    ],
  });

  assert.equal(mapped.status, "Revision Required");
  assert.equal(mapped.priority, "High");
  assert.equal(mapped.studentName, "Alex Morgan");
  assert.equal(mapped.assignmentRole, "PRIMARY");
  assert.equal(mapped.submissions[0].attemptNumber, 2);
  assert.equal(mapped.submissions[0].structuredResponse.wordCount, 640);
  assert.equal(mapped.submissions[0].attachments[0].size, "2.0 KB");
  assert.equal(mapped.reviews[0].decision, "Revision Required");
  assert.equal(mapped.feedback, "Strengthen intro paragraph");
  assert.equal(mapped.comments[0].authorName, "Alex Morgan");

  const batch = mapAssignmentDistributionBatch({
    id: "batch-1",
    template: { id: "tpl-1", title: "Personal Statement" },
    assignedBy: { id: "u-1", fullName: "Admin" },
    targetLabel: "2 students",
    deadlineSummary: "2027-01-15",
    assignments: [{ id: "a1", title: "PS", studentId: "s1", status: "ASSIGNED" }],
  });
  assert.equal(batch.assignedCount, 1);
  assert.equal(batch.assignments[0].status, "Assigned");

  const hist = mapAssignmentHistory({
    assignmentId: "asg-1",
    activityLogs: [
      {
        id: "l-1",
        category: "assignment",
        actionType: "ASSIGNMENT_CREATED",
        actionDescription: "Created",
        actor: { fullName: "Admin" },
        createdAt: "2027-01-01T00:00:00.000Z",
      },
    ],
    deadlineHistory: [
      {
        id: "dh-1",
        previousDueAt: "2027-01-10T23:59:59.000Z",
        newDueAt: "2027-01-15T23:59:59.000Z",
        reason: "Extension",
        changedBy: { fullName: "Sarah Johnson" },
      },
    ],
    submissions: [],
    reviews: [],
  });
  assert.equal(hist.activityLogs[0].actorName, "Admin");
  assert.equal(hist.deadlineHistory[0].newDueAt, "2027-01-15");

  assert.equal(mapAssignmentSubmission(null), null);
  assert.equal(mapAssignmentReview(null), null);
  assert.equal(mapReviewComment(null), null);
});

test("assignmentsApi calls exact Phase 4.1 backend routes with credentials: include and clean payloads", async () => {
  await withMockFetch(
    ({ url }) => {
      if (url.includes("/assignments/distribute")) {
        return { batch: { id: "b-1", assignments: [] }, assignedCount: 2, assignments: [] };
      }
      if (url.includes("/assignments?") || url.endsWith("/assignments")) {
        return {
          data: [],
          meta: { page: 1, limit: 20, total: 0, totalPages: 1 },
          summary: { total: 0, assigned: 0, inProgress: 0, pendingReview: 0, approved: 0, overdue: 0 },
        };
      }
      return { id: "ok-1", submission: { id: "sub-1", attemptNumber: 1 }, assignmentStatus: "SUBMITTED" };
    },
    async (calls) => {
      await assignmentsApi.list({ page: 1, limit: 20, status: "SUBMITTED", search: "Essay" });
      await assignmentsApi.distribute({
        title: "Essay 1",
        defaultDeadlineAt: "2027-02-01",
        targets: [{ studentId: "stu-1", personalInstruction: "Focus on STEM" }],
      });
      await assignmentsApi.submitWork("asg-1", {
        textContent: "My draft",
        structuredResponse: { wordCount: 600 },
        documentIds: ["doc-1"],
      });
      await assignmentsApi.createReview("asg-1", {
        decision: "APPROVED",
        feedback: "Great job!",
      });
      await assignmentsApi.addComment("asg-1", { body: "Thank you!" });
      await assignmentsApi.start("asg-1");

      assert.ok(calls[0].url.includes("/assignments?"));
      assert.ok(calls[0].url.includes("status=SUBMITTED"));
      assert.equal(calls[0].credentials, "include");

      assert.equal(calls[1].method, "POST");
      assert.ok(calls[1].url.endsWith("/assignments/distribute"));
      assert.equal(calls[1].body.targets.length, 1);

      assert.equal(calls[2].method, "POST");
      assert.ok(calls[2].url.endsWith("/assignments/asg-1/submissions"));
      assert.deepEqual(calls[2].body.documentIds, ["doc-1"]);
      assert.equal(calls[2].body.structuredResponse.wordCount, 600);

      assert.equal(calls[3].method, "POST");
      assert.ok(calls[3].url.endsWith("/assignments/asg-1/reviews"));
      assert.equal(calls[3].body.decision, "APPROVED");

      assert.equal(calls[4].method, "POST");
      assert.ok(calls[4].url.endsWith("/assignments/asg-1/comments"));

      assert.equal(calls[5].method, "POST");
      assert.ok(calls[5].url.endsWith("/assignments/asg-1/start"));
    },
  );
});

test("mapAssignment computes isOverdue accurately for past-due vs submitted assignments", () => {
  const pastIso = new Date(Date.now() - 48 * 3600 * 1000).toISOString();
  const futureIso = new Date(Date.now() + 48 * 3600 * 1000).toISOString();

  const pastInProgress = mapAssignment({
    id: "a1",
    status: "IN_PROGRESS",
    currentDeadlineAt: pastIso,
  });
  assert.equal(pastInProgress.isOverdue, true);

  const pastSubmitted = mapAssignment({
    id: "a2",
    status: "SUBMITTED",
    currentDeadlineAt: pastIso,
  });
  assert.equal(pastSubmitted.isOverdue, false);

  const futureAssigned = mapAssignment({
    id: "a3",
    status: "ASSIGNED",
    currentDeadlineAt: futureIso,
  });
  assert.equal(futureAssigned.isOverdue, false);
});
