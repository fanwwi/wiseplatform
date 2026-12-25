import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  ASSIGNMENT_STATUS_OPTIONS,
  ASSIGNMENT_STATUS_TO_UI,
  PREDEFINED_EXAM_PRESETS,
  REVIEW_DECISION_OPTIONS,
  buildExamHeadlineItems,
  mapAssignment,
  mapAssignmentReview,
  mapDeadline,
  mapGoal,
  mapNotification,
  mapStudentRequest,
  mapTestScore,
} from "../apiMappers.js";
import { academicProfileApi } from "../services/academicProfileApi.js";
import { assignmentsApi } from "../services/assignmentsApi.js";
import { deadlinesApi } from "../services/deadlinesApi.js";
import { meetingsApi } from "../services/meetingsApi.js";
import { requestsApi } from "../services/requestsApi.js";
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
    ["src/components/assignments/StudentAssignmentsPanel.jsx", "Curator Assignments"],
    ["src/components/assignments/StudentAssignmentsPanel.jsx", "Mentor Assignments"],
    ["src/components/assignments/AssignmentReviewModal.jsx", "NOT_ACCEPTED"],
    ["src/app/student/assignments/page.jsx", "Mentor Assignments"],
    ["src/app/student/page.jsx", "StudentSupportTeamCard"],
    ["src/app/student/dashboard/page.jsx", "My Mentor"],
    ["src/app/student/help/page.jsx", "My Mentor"],
    ["src/app/admin/students/[id]/page.jsx", "StudentSupportTeamCard"],
    ["src/app/curator/students/[id]/page.jsx", "StudentSupportTeamCard"],
    ["src/app/mentor/students/[id]/page.jsx", "StudentSupportTeamCard"],
    ["src/app/mentor/assignments/page.jsx", "StaffAssignmentsWorkspace"],
    ["src/components/assignments/StaffAssignmentsWorkspace/components/StudentAssignmentRow.jsx", "assignment.deadline"],
    ["src/components/statistics/StatisticsWorkspace.jsx", "MentorSelector"],
    ["src/app/admin/reports/page.jsx", "Mentor Workload"],
    ["src/components/goals/StudentGoalsPanel.jsx", "CreatorRoleBadge"],
    ["src/components/goals/MilestoneDetailModal.jsx", "CreatorRoleBadge"],
    ["src/app/curator/students/page.jsx", "Assigned Mentor"],
    ["src/app/mentor/students/page.jsx", "Assigned Curator"],
    ["src/app/admin/students/page.jsx", "removePrimaryCurator"],
    ["src/components/assignments/AssignmentHistoryModal.jsx", "Admin Override"],
    ["src/components/academic-profile/AcademicProfilePanel.jsx", "Other / Custom Exam"],
    ["src/components/academic-profile/AcademicProfilePanel.jsx", "Add Examination"],
    ["src/components/requests/StudentRequestsPanel.jsx", "Send Request To"],
    ["src/app/mentor/students/page.jsx", "Onboard New Student"],
    ["src/components/meetings/components/BookMeetingModal/BookMeetingModal.jsx", "Select Person"],
    ["src/components/meetings/MeetingsWorkspace.jsx", "Mentor Meetings"],
    ["src/components/deadlines/DeadlinesWorkspace.jsx", "Mentor Deadlines"],
    ["src/components/academic-profile/AcademicHeadlinesSection.jsx", "Academic Headlines & Exam Scores"],
    ["src/components/notifications/NotificationCenterWorkspace.jsx", "From Mentor"],
    ["src/app/student/dashboard/page.jsx", "Book with Mentor"],
    ["src/app/admin/mentors/[id]/page.jsx", "Mentor Meetings"],
    ["src/app/admin/mentors/[id]/page.jsx", "Mentor Deadlines"],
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

test("Flexible examination catalog, mappers, and API services support custom exams, Goal Mentor ownership, and Request routing", async () => {
  // Predefined presets include IELTS, SAT, TOEFL, ACT, Duolingo, PTE Academic, Cambridge English, CSCA, and CUSTOM
  const presetKeys = new Set(PREDEFINED_EXAM_PRESETS.map((p) => p.key));
  for (const key of ["IELTS", "SAT", "TOEFL", "ACT", "DUOLINGO", "PTE_ACADEMIC", "CAMBRIDGE_ENGLISH", "CSCA", "CUSTOM"]) {
    assert.ok(presetKeys.has(key), `Missing exam preset: ${key}`);
  }

  const mappedExam = mapTestScore({
    id: "ts-1",
    studentId: "stu-1",
    testType: "OTHER",
    name: "CSCA",
    examCategory: "Academic Entrance",
    score: "91%",
    maxScore: "100%",
    scoreFormat: "Percentage",
    resultStatus: "OFFICIAL",
    registrationDate: "2026-04-01T00:00:00.000Z",
    testDate: "2026-05-10T00:00:00.000Z",
    additionalDetails: { testCenter: "Bishkek", targetScore: "90%" },
    createdBy: { id: "u-men", fullName: "David Johnson", role: "MENTOR" },
    isVerified: true,
  });
  assert.equal(mappedExam.name, "CSCA");
  assert.equal(mappedExam.examCategory, "Academic Entrance");
  assert.equal(mappedExam.resultStatus, "Official");
  assert.equal(mappedExam.createdByRole, "MENTOR");
  assert.equal(mappedExam.createdByName, "David Johnson");

  const mappedMentorGoal = mapGoal({
    id: "g-1",
    studentId: "stu-1",
    title: "Mentor Research Goal",
    creatorRole: "MENTOR",
    mentorId: "men-1",
    curatorId: null,
    canManage: false,
    mentor: { id: "men-1", user: { fullName: "David Johnson" } },
    createdBy: { id: "u-men", fullName: "David Johnson", role: "MENTOR" },
  });
  assert.equal(mappedMentorGoal.creatorRole, "MENTOR");
  assert.equal(mappedMentorGoal.curatorId, null);
  assert.equal(mappedMentorGoal.mentorName, "David Johnson");
  assert.equal(mappedMentorGoal.canManage, false);

  const mappedReq = mapStudentRequest({
    id: "req-1",
    studentId: "stu-1",
    title: "Review essay",
    mentorId: "men-1",
    targetRole: "MENTOR",
    canReview: true,
    mentor: { id: "men-1", user: { fullName: "David Johnson" } },
    reviewedBy: { id: "u-men", fullName: "David Johnson", role: "MENTOR" },
  });
  assert.equal(mappedReq.targetRole, "MENTOR");
  assert.equal(mappedReq.mentorName, "David Johnson");
  assert.equal(mappedReq.reviewedByRole, "MENTOR");
  assert.equal(mappedReq.canReview, true);

  const calls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), method: init.method || "GET", body: init.body });
    return {
      ok: true,
      status: 200,
      headers: new Headers({ "content-type": "application/json" }),
      json: async () => ({ id: "ok" }),
      text: async () => "{}",
    };
  };
  try {
    await academicProfileApi.addTestScore("stu-1", {
      testType: "OTHER",
      name: "HSK Level 5",
      examCategory: "Language Proficiency",
      score: "",
      resultStatus: "PLANNED",
      registrationDate: "2026-08-01",
    });
    await requestsApi.create({
      categoryId: "cat-1",
      title: "Check portfolio",
      targetRole: "MENTOR",
    });
    const examBody = JSON.parse(calls[0].body);
    assert.equal(examBody.name, "HSK Level 5");
    assert.equal(examBody.resultStatus, "PLANNED");
    assert.equal(examBody.examCategory, "Language Proficiency");
    const reqBody = JSON.parse(calls[1].body);
    assert.equal(reqBody.targetRole, "MENTOR");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Academic Headlines builder, separate calendar mappers, and Mentor meeting/deadline/assignment APIs work cleanly", async () => {
  const headlines = buildExamHeadlineItems({
    satScore: "1520",
    ieltsScore: "7.5",
    testScores: [
      {
        id: "ts-ielts",
        name: "IELTS",
        testType: "IELTS",
        score: "7.5",
        maxScore: "9.0",
        rawResultStatus: "OFFICIAL",
        resultStatus: "Official",
      },
      {
        id: "ts-csca",
        name: "CSCA",
        testType: "OTHER",
        score: "92",
        maxScore: "100",
        rawResultStatus: "OFFICIAL",
        resultStatus: "Official",
      },
      {
        id: "ts-custom",
        name: "Custom Olympiad Exam",
        testType: "OTHER",
        score: "",
        maxScore: "Pass / Distinction",
        rawResultStatus: "PLANNED",
        resultStatus: "Planned",
        additionalDetails: { targetScore: "Distinction" },
      },
    ],
  });

  // Deduplicates IELTS while preserving legacy SAT and surfacing CSCA + Custom Exam in Academic Headlines!
  assert.deepEqual(
    headlines.map((h) => h.name),
    ["IELTS", "CSCA", "Custom Olympiad Exam", "SAT"],
  );
  assert.equal(headlines[2].targetScore, "Distinction");

  const mappedDl = mapDeadline({
    id: "dl-1",
    title: "Mentor Essay Draft",
    currentDueAt: "2026-12-30T10:00:00.000Z",
    ownerRole: "MENTOR",
    ownerName: "David Johnson",
    mentorId: "men-1",
  });
  assert.equal(mappedDl.ownerRole, "MENTOR");
  assert.equal(mappedDl.ownerName, "David Johnson");

  const mappedNotif = mapNotification({
    id: "n-1",
    title: "New Mentor Meeting Scheduled",
    message: "Mentor David Johnson scheduled a meeting.",
    sender: { id: "u-men", fullName: "David Johnson", role: "MENTOR" },
  });
  assert.equal(mappedNotif.senderRole, "MENTOR");
  assert.equal(mappedNotif.senderName, "David Johnson");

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
    await meetingsApi.list({ hostRole: "MENTOR", mentorId: "men-1" });
    await meetingsApi.create({
      hostRole: "MENTOR",
      mentorId: "men-1",
      title: "Mentor Catch-up",
      scheduledStartAt: "2026-12-30T10:00:00.000Z",
    });
    await deadlinesApi.list({ ownerRole: "MENTOR", mentorId: "men-1" });
    await assignmentsApi.createForStudent("stu-1", {
      title: "Mentor Research Brief",
      deadlineAt: "2026-12-30",
      ownerRole: "MENTOR",
    });

    assert.match(calls[0].url, /hostRole=MENTOR/);
    assert.match(calls[0].url, /mentorId=men-1/);
    const mtgBody = JSON.parse(calls[1].body);
    assert.equal(mtgBody.hostRole, "MENTOR");
    assert.equal(mtgBody.mentorId, "men-1");
    assert.match(calls[2].url, /ownerRole=MENTOR/);
    assert.match(calls[2].url, /mentorId=men-1/);
    const asgnBody = JSON.parse(calls[3].body);
    assert.equal(asgnBody.ownerRole, "MENTOR");
  } finally {
    globalThis.fetch = originalFetch;
  }
});
