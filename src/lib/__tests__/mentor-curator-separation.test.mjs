import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  ASSIGNMENT_STATUS_OPTIONS,
  ASSIGNMENT_STATUS_TO_UI,
  REVIEW_DECISION_OPTIONS,
  mapAssignment,
  mapAssignmentReview,
} from "../apiMappers.js";
import { assignmentsApi } from "../services/assignmentsApi.js";
import { studentsApi } from "../services/studentsApi.js";

const ROOT = path.resolve(process.cwd());

test("mapAssignment accurately preserves Mentor vs Curator ownership, NOT_ACCEPTED status, and never misattributes creator to student Curator", () => {
  const mentorAssignment = mapAssignment({
    id: "a-mentor-1",
    title: "Mentor Research Essay",
    status: "NOT_ACCEPTED",
    creatorRole: "MENTOR",
    curatorId: null,
    mentorId: "men-1",
    assignedById: "u-men-1",
    assignedBy: { id: "u-men-1", fullName: "Marco Mentor", role: "MENTOR" },
    responsibleReviewerId: "u-men-1",
    responsibleReviewer: { id: "u-men-1", fullName: "Marco Mentor", role: "MENTOR" },
    rejectedById: "u-men-1",
    rejectedBy: { id: "u-men-1", fullName: "Marco Mentor", role: "MENTOR" },
    rejectionReason: "Repeatedly missed deadlines",
    missedDeadlineCount: 2,
    canManage: false,
    canReview: false,
    currentDeadlineAt: "2026-01-01T00:00:00.000Z",
    student: {
      id: "stu-1",
      user: { fullName: "Sofia Student" },
      curatorAssignments: [
        {
          assignmentRole: "PRIMARY",
          curatorId: "cur-1",
          curator: { id: "cur-1", user: { fullName: "Clara Curator" } },
        },
      ],
      mentorAssignments: [
        {
          mentorId: "men-1",
          mentor: { id: "men-1", user: { fullName: "Marco Mentor" } },
        },
      ],
    },
  });

  assert.equal(mentorAssignment.creatorRole, "MENTOR");
  assert.equal(mentorAssignment.assignedByName, "Marco Mentor");
  assert.equal(mentorAssignment.mentorId, "men-1");
  assert.equal(mentorAssignment.curatorId, null);
  assert.equal(mentorAssignment.curatorName, "");
  assert.equal(mentorAssignment.studentCuratorName, "Clara Curator");
  assert.equal(mentorAssignment.studentMentorName, "Marco Mentor");
  assert.equal(mentorAssignment.status, "Not Accepted");
  assert.equal(mentorAssignment.rawStatus, "NOT_ACCEPTED");
  assert.equal(mentorAssignment.rejectionReason, "Repeatedly missed deadlines");
  assert.equal(mentorAssignment.missedDeadlineCount, 2);
  assert.equal(mentorAssignment.isOverdue, false);
  assert.equal(mentorAssignment.canManage, false);
  assert.equal(mentorAssignment.canReview, false);

  assert.equal(ASSIGNMENT_STATUS_TO_UI.NOT_ACCEPTED, "Not Accepted");
  assert.ok(ASSIGNMENT_STATUS_OPTIONS.some((o) => o.value === "NOT_ACCEPTED"));
  assert.ok(REVIEW_DECISION_OPTIONS.some((o) => o.value === "NOT_ACCEPTED"));

  const mappedRev = mapAssignmentReview({
    id: "rev-1",
    decision: "NOT_ACCEPTED",
    rejectionReason: "Missing bibliography",
    isAdminOverride: true,
    overrideReason: "Admin coverage",
    reviewer: { id: "u-admin", fullName: "Platform Admin", role: "ADMIN" },
  });
  assert.equal(mappedRev.decision, "Not Accepted");
  assert.equal(mappedRev.rejectionReason, "Missing bibliography");
  assert.equal(mappedRev.isAdminOverride, true);
  assert.equal(mappedRev.overrideReason, "Admin coverage");
});

test("assignmentsApi & studentsApi serialize ownerRole, mentorId, rejectionReason, overrideReason, and removePrimaryCurator", async () => {
  const calls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), method: init.method || "GET", body: init.body });
    return {
      ok: true,
      status: 200,
      headers: new Headers({ "content-type": "application/json" }),
      json: async () => ({ data: [], meta: { total: 0, page: 1, limit: 20, totalPages: 1 } }),
      text: async () => "{}",
    };
  };

  try {
    await assignmentsApi.list({ ownerRole: "MENTOR", mentorId: "men-1", overdueOnly: true });
    await assignmentsApi.createReview("assign-1", {
      decision: "NOT_ACCEPTED",
      rejectionReason: "Did not meet requirements",
      overrideReason: "Admin override",
    });
    await assignmentsApi.reassignReviewer("assign-1", {
      responsibleReviewerId: "u-admin",
      reason: "Coverage",
    });
    await studentsApi.removePrimaryCurator("stu-1", "Rebalancing");

    assert.match(calls[0].url, /ownerRole=MENTOR/);
    assert.match(calls[0].url, /mentorId=men-1/);
    assert.match(calls[0].url, /overdueOnly=true/);

    const reviewBody = JSON.parse(calls[1].body);
    assert.equal(reviewBody.decision, "NOT_ACCEPTED");
    assert.equal(reviewBody.rejectionReason, "Did not meet requirements");
    assert.equal(reviewBody.overrideReason, "Admin override");

    assert.equal(calls[2].method, "PATCH");
    assert.match(calls[2].url, /\/assignments\/assign-1\/reassign-reviewer$/);

    assert.equal(calls[3].method, "DELETE");
    assert.match(calls[3].url, /\/students\/stu-1\/primary-curator$/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Student profiles, homework tabs, Mentor/Curator pages, and Statistics UI wire independent Curator & Mentor separation", () => {
  const checks = [
    ["src/components/common/CreatorRoleBadge.jsx", "Mentor"],
    ["src/components/common/StudentSupportTeamCard.jsx", "Assigned Curator & Mentor"],
    ["src/components/common/StudentAssignmentOverviewCard.jsx", "Unified Assignment Overview"],
    ["src/components/phase4/StudentAssignmentsPanel.jsx", "Curator Assignments"],
    ["src/components/phase4/StudentAssignmentsPanel.jsx", "Mentor Assignments"],
    ["src/components/assignments/AssignmentReviewModal.jsx", "NOT_ACCEPTED"],
    ["src/app/student/assignments/page.jsx", "Mentor Assignments"],
    ["src/app/student/page.jsx", "StudentSupportTeamCard"],
    ["src/app/student/dashboard/page.jsx", "My Mentor"],
    ["src/app/student/help/page.jsx", "My Mentor"],
    ["src/app/admin/students/[id]/page.jsx", "StudentSupportTeamCard"],
    ["src/app/curator/students/[id]/page.jsx", "StudentSupportTeamCard"],
    ["src/app/mentor/students/[id]/page.jsx", "StudentSupportTeamCard"],
    ["src/app/mentor/assignments/page.jsx", "task.deadline"],
    ["src/components/statistics/StatisticsWorkspace.jsx", "MentorSelector"],
    ["src/app/admin/reports/page.jsx", "Mentor Workload"],
    ["src/components/phase3/StudentGoalsPanel.jsx", "CreatorRoleBadge"],
    ["src/components/goals/MilestoneDetailModal.jsx", "CreatorRoleBadge"],
    ["src/app/curator/students/page.jsx", "Assigned Mentor"],
    ["src/app/mentor/students/page.jsx", "Assigned Curator"],
    ["src/app/admin/students/page.jsx", "removePrimaryCurator"],
    ["src/components/assignments/AssignmentHistoryModal.jsx", "Admin Override"],
  ];

  for (const [relPath, expectedText] of checks) {
    const content = fs.readFileSync(path.join(ROOT, relPath), "utf8");
    assert.ok(
      content.includes(expectedText),
      `Expected "${expectedText}" in ${relPath}`,
    );
  }

  // Confirm mentor assignments page no longer references broken task.dueDate or task.categoryName
  const mentorAssignContent = fs.readFileSync(
    path.join(ROOT, "src/app/mentor/assignments/page.jsx"),
    "utf8",
  );
  assert.ok(!mentorAssignContent.includes("task.dueDate"));
  assert.ok(!mentorAssignContent.includes("task.categoryName"));
});
