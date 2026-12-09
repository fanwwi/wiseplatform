import test from "node:test";
import assert from "node:assert/strict";

import {
  mapAcademicRecord,
  mapAcademicRecordHistoryEntry,
  mapActivityLog,
  mapCatalogUniversity,
  mapFullAcademicProfile,
  mapGoal,
  mapGoalHistoryEntry,
  mapUniversityApplication,
  normalizePaginatedResponse,
} from "../apiMappers.js";
import { academicProfileApi } from "../services/academicProfileApi.js";
import { goalsApi } from "../services/goalsApi.js";
import { universitiesApi } from "../services/universitiesApi.js";
import { applicationsApi } from "../services/applicationsApi.js";
import { curatorsApi } from "../services/curatorsApi.js";
import { reportsApi } from "../services/reportsApi.js";

function withMockFetch(handler, fn) {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    const body = init.body ? JSON.parse(init.body) : undefined;
    calls.push({ url: String(url), method: init.method || "GET", body, credentials: init.credentials });
    const payload = handler ? handler({ url: String(url), method: init.method || "GET", body }) : {};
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

test("mapFullAcademicProfile normalizes summary, schools, records with history, scores, and activities", () => {
  const mapped = mapFullAcademicProfile({
    id: "stu-uuid-1",
    grade: "Grade 11",
    graduationYear: 2027,
    major: "Computer Science",
    academicProfile: {
      gpa: "3.94 / 4.0",
      gradingScale: "4.0 Unweighted",
      satScore: "1520",
      actScore: "34",
      ieltsScore: "8.0",
      toeflScore: "114",
      intendedMajors: ["Computer Science", "Mathematics"],
      academicSummary: "STEM honors",
    },
    schools: [{ id: "sch-1", name: "STEM Lyceum", isCurrent: true }],
    academicRecords: [
      {
        id: "rec-1",
        term: "Grade 11 Fall",
        gpa: "3.95",
        verificationStatus: "VERIFIED",
        history: [
          {
            id: "h-1",
            term: "Grade 11 Fall",
            academicYear: "2026-2027",
            gpa: "3.90",
            classRank: "2 / 120",
            verificationStatus: "PENDING",
            changeReason: "Transcript verified",
            changedBy: { id: "u-1", fullName: "Platform Administrator", role: "ADMIN" },
            createdAt: "2026-12-05T10:00:00.000Z",
          },
        ],
      },
    ],
    testScores: [{ id: "ts-1", testType: "SAT", name: "Digital SAT", score: "1520", isVerified: true }],
    activities: [{ id: "act-1", category: "AWARD_HONOR", title: "IOI Silver" }],
  });

  assert.equal(mapped.gpa, "3.94 / 4.0");
  assert.equal(mapped.actScore, "34");
  assert.deepEqual(mapped.intendedMajors, ["Computer Science", "Mathematics"]);
  assert.equal(mapped.schools[0].name, "STEM Lyceum");
  assert.equal(mapped.academicRecords[0].verificationStatus, "Verified");
  assert.equal(mapped.academicRecords[0].history.length, 1);
  assert.equal(mapped.academicRecords[0].history[0].term, "Grade 11 Fall");
  assert.equal(mapped.academicRecords[0].history[0].gpa, "3.90");
  assert.equal(mapped.academicRecords[0].history[0].classRank, "2 / 120");
  assert.equal(mapped.academicRecords[0].history[0].verificationStatus, "Pending");
  assert.equal(mapped.academicRecords[0].history[0].changedByName, "Platform Administrator");
  assert.equal(mapped.testScores[0].isVerified, true);
  assert.equal(mapped.activities[0].category, "Award / Honor");
});

test("mapGoal and mapUniversityApplication normalize milestones, requirement progress, and strip internalNotes when absent", () => {
  const goal = mapGoal({
    id: "goal-1",
    studentId: "stu-1",
    title: "Personal Statement",
    stage: "ESSAYS_DOCS",
    priority: "HIGH",
    weight: 30,
    status: "READY_FOR_REVIEW",
    progressPercent: 85,
    planVersion: 2,
    milestones: [{ id: "m-1", title: "Draft 1", isCompleted: true, dueAt: "2026-12-10T00:00:00.000Z" }],
  });

  assert.equal(goal.stage, "Essays & Docs");
  assert.equal(goal.status, "Ready for Review");
  assert.equal(goal.milestones[0].completed, true);
  assert.equal(goal.milestones[0].dueDate, "2026-12-10");

  const appStudentView = mapUniversityApplication({
    id: "app-1",
    studentId: "stu-1",
    universityId: "uni-1",
    university: { id: "uni-1", name: "MIT", country: "USA", city: "Cambridge" },
    intendedProgramName: "Course 6-3",
    applicationType: "EARLY_ACTION",
    status: "APPLYING",
    readinessStatus: "READY_FOR_REVIEW",
    deadlineAt: "2026-11-01T23:59:59.000Z",
    requirements: [
      { id: "r-1", title: "Transcript", requirementType: "TRANSCRIPT", status: "COMPLETED", reviewStatus: "APPROVED" },
      { id: "r-2", title: "Essay", requirementType: "ESSAY", status: "SUBMITTED", reviewStatus: "PENDING_REVIEW" },
    ],
  });

  assert.equal(appStudentView.name, "MIT");
  assert.equal(appStudentView.applicationType, "Early Action");
  assert.equal(appStudentView.readinessStatus, "Ready for Review");
  assert.equal(appStudentView.internalNotes, undefined);
  assert.equal(appStudentView.requirementProgress.completed, 1);
  assert.equal(appStudentView.requirementProgress.total, 2);
  assert.equal(appStudentView.requirementProgress.completionPercent, 50);

  const catalogUni = mapCatalogUniversity({
    id: "uni-1",
    name: "MIT",
    country: "USA",
    city: "Cambridge",
    financialAidAvailable: true,
    programs: [{ id: "p-1", name: "CS" }],
    _count: { applications: 3 },
  });
  assert.equal(catalogUni.applicationsCount, 3);
  assert.equal(catalogUni.programs.length, 1);

  const act = mapActivityLog({ id: "l-1", category: "goals", actionType: "GOAL_APPROVED", actionDescription: "Approved", createdAt: "2026-12-05T10:00:00.000Z" });
  assert.equal(act.date, "2026-12-05");

  const pag = normalizePaginatedResponse({
    data: [{ id: "1" }],
    meta: { page: 2, limit: 20, total: 45, totalPages: 3, hasNextPage: true, hasPreviousPage: true },
  });
  assert.equal(pag.meta.total, 45);
  assert.equal(pag.meta.hasNextPage, true);
});

test("academicProfileApi omits staff verification fields for students and includes them when allowVerification=true", async () => {
  await withMockFetch(
    () => ({ id: "rec-1", term: "Fall", gpa: "3.9", verificationStatus: "PENDING" }),
    async (calls) => {
      await academicProfileApi.addRecord(
        "stu-1",
        { term: "Fall", gpa: "3.9", verificationStatus: "VERIFIED" },
        { allowVerification: false },
      );
      await academicProfileApi.addRecord(
        "stu-1",
        { term: "Fall", gpa: "3.9", verificationStatus: "VERIFIED" },
        { allowVerification: true },
      );
      await academicProfileApi.addTestScore(
        "stu-1",
        { testType: "SAT", name: "SAT", score: "1500", isVerified: true },
        { allowVerification: false },
      );

      assert.equal(calls[0].credentials, "include");
      assert.equal(calls[0].body.verificationStatus, undefined);
      assert.equal(calls[1].body.verificationStatus, "VERIFIED");
      assert.equal(calls[2].body.isVerified, undefined);
    },
  );
});

test("goalsApi, universitiesApi, applicationsApi, and reportsApi call exact backend routes with RBAC field filtering", async () => {
  await withMockFetch(
    () => ({ data: [], meta: { page: 1, limit: 20, total: 0, totalPages: 1 }, goals: [], weightedProgressPercent: 0 }),
    async (calls) => {
      await goalsApi.update("goal-1", { title: "Updated", status: "COMPLETED", weight: 25 });
      await goalsApi.review("goal-1", { decision: "APPROVED", feedback: "Great!" });
      await universitiesApi.list({ page: 1, limit: 12, search: "MIT", financialAidAvailable: true });
      await applicationsApi.update(
        "app-1",
        { status: "APPLYING", deadlineAt: "2027-01-01", internalNotes: "Secret", notes: "Student note" },
        { isStudent: true },
      );
      await reportsApi.getOverview();

      // PATCH /goals/:id never sends COMPLETED
      assert.equal(calls[0].method, "PATCH");
      assert.ok(calls[0].url.endsWith("/goals/goal-1"));
      assert.equal(calls[0].body.status, undefined);

      // POST /goals/:id/review
      assert.equal(calls[1].method, "POST");
      assert.ok(calls[1].url.endsWith("/goals/goal-1/review"));

      // GET /universities?page=1&limit=12&search=MIT&financialAidAvailable=true
      assert.ok(calls[2].url.includes("/universities?"));
      assert.ok(calls[2].url.includes("financialAidAvailable=true"));

      // PATCH /applications/:id for Student strips internalNotes while allowing self-service fields
      assert.equal(calls[3].method, "PATCH");
      assert.equal(calls[3].body.deadlineAt, "2027-01-01T23:59:59.000Z");
      assert.equal(calls[3].body.internalNotes, undefined);
      assert.equal(calls[3].body.notes, "Student note");

      // GET /reports/overview
      assert.ok(calls[4].url.endsWith("/reports/overview"));
      assert.equal(calls[4].credentials, "include");
    },
  );
});

test("mapAcademicRecord preserves null-safe defaults", () => {
  const rec = mapAcademicRecord({ id: "r1", term: "Term 1", gpa: "4.0" });
  assert.equal(rec.verificationStatus, "Pending");
  assert.deepEqual(rec.history, []);
});

test("academicProfileApi.getRecordHistory and goalsApi.getHistory normalize real backend history contracts", async () => {
  await withMockFetch(
    ({ url }) => {
      if (url.includes("/academic/records/")) {
        return [
          {
            id: "rh-1",
            term: "Grade 10 Spring",
            academicYear: "2025-2026",
            gpa: "3.85",
            classRank: "Top 5%",
            verificationStatus: "VERIFIED",
            changeReason: "Official transcript received",
            changedBy: { id: "u-admin", fullName: "Admin User", role: "ADMIN" },
            createdAt: "2026-12-01T12:00:00.000Z",
          },
        ];
      }
      return [
        {
          id: "gh-1",
          goalId: "goal-1",
          planVersion: 3,
          actionType: "APPROVED",
          previousStatus: "READY_FOR_REVIEW",
          newStatus: "COMPLETED",
          previousWeight: 20,
          newWeight: 25,
          feedback: "Excellent essay draft!",
          changedBy: { id: "u-cur", fullName: "Primary Curator", role: "CURATOR" },
          createdAt: "2026-12-02T15:30:00.000Z",
        },
      ];
    },
    async () => {
      const recHistory = await academicProfileApi.getRecordHistory("stu-1", "rec-1");
      assert.equal(recHistory.length, 1);
      assert.equal(recHistory[0].term, "Grade 10 Spring");
      assert.equal(recHistory[0].gpa, "3.85");
      assert.equal(recHistory[0].verificationStatus, "Verified");
      assert.equal(recHistory[0].changedByName, "Admin User");

      const goalHistory = await goalsApi.getHistory("goal-1");
      assert.equal(goalHistory.length, 1);
      assert.equal(goalHistory[0].planVersion, 3);
      assert.equal(goalHistory[0].action, "Approved");
      assert.equal(goalHistory[0].previousStatus, "Ready for Review");
      assert.equal(goalHistory[0].newStatus, "Completed");
      assert.equal(goalHistory[0].feedback, "Excellent essay draft!");
      assert.equal(goalHistory[0].changedByName, "Primary Curator");

      const directRec = mapAcademicRecordHistoryEntry({ id: "x", term: "T1", gpa: "3.9" });
      assert.equal(directRec.term, "T1");
      const directGoal = mapGoalHistoryEntry({ id: "y", actionType: "REVISION_REQUESTED", feedback: "Add details" });
      assert.equal(directGoal.action, "Revision Requested");
      assert.equal(directGoal.feedback, "Add details");
    },
  );
});

test("applicationsApi.updateRequirement and submitRequirement enforce student RBAC restrictions", async () => {
  await withMockFetch(
    () => ({
      id: "req-1",
      applicationId: "app-1",
      title: "Personal Statement",
      requirementType: "ESSAY",
      status: "IN_PROGRESS",
      reviewStatus: "NOT_SUBMITTED",
    }),
    async (calls) => {
      await applicationsApi.updateRequirement(
        "app-1",
        "req-1",
        {
          title: "Attempted rename",
          requirementType: "TRANSCRIPT",
          dueAt: "2027-02-01",
          responsibleName: "Hacker",
          status: "WAIVED",
          notes: "Working on draft 2",
        },
        { isStudent: true },
      );

      await applicationsApi.updateRequirement(
        "app-1",
        "req-1",
        {
          title: "Updated Essay",
          status: "COMPLETED",
          notes: "Curator note",
        },
        { isStudent: false },
      );

      await applicationsApi.submitRequirement("app-1", "req-1", {
        notes: "Ready for curator check",
      });

      // Student update strips staff-only fields and forbidden WAIVED status
      assert.equal(calls[0].method, "PATCH");
      assert.equal(calls[0].body.title, undefined);
      assert.equal(calls[0].body.requirementType, undefined);
      assert.equal(calls[0].body.dueAt, undefined);
      assert.equal(calls[0].body.responsibleName, undefined);
      assert.equal(calls[0].body.status, undefined);
      assert.equal(calls[0].body.notes, "Working on draft 2");

      // Staff update never sends COMPLETED directly (must use /review)
      assert.equal(calls[1].body.title, "Updated Essay");
      assert.equal(calls[1].body.status, undefined);

      // Submit sends POST /submit with notes and credentials: include
      assert.equal(calls[2].method, "POST");
      assert.ok(calls[2].url.endsWith("/applications/app-1/requirements/req-1/submit"));
      assert.equal(calls[2].body.notes, "Ready for curator check");
      assert.equal(calls[2].credentials, "include");
    },
  );
});

test("curatorsApi self-profile endpoints use /curators/me/* and omit protected fields when not provided", async () => {
  await withMockFetch(
    ({ url }) => {
      if (url.endsWith("/curators/me/workload")) {
        return {
          curatorId: "cur-1",
          capacity: 8,
          activeStudentCount: 3,
          activePrimaryCount: 2,
          activeSecondaryCount: 1,
          workloadUtilizationPercent: 25,
          averageStudentProgressPercent: 60,
          pendingReviewsCount: 1,
          overdueAssignmentsCount: 0,
          students: [],
        };
      }
      if (url.includes("/curators/me/students")) {
        return { data: [], meta: { page: 1, limit: 20, total: 0, totalPages: 1 } };
      }
      return { id: "cur-1", user: { id: "u-1", fullName: "Curator A", email: "c@wise.edu" } };
    },
    async (calls) => {
      const workload = await curatorsApi.getMyWorkload();
      assert.equal(workload.activePrimaryCount, 2);
      assert.equal(workload.workloadUtilizationPercent, 25);

      await curatorsApi.getMyStudents({ page: 1, limit: 20 });
      await curatorsApi.update("cur-1", {
        fullName: "Curator A Updated",
        bio: "STEM admissions",
        region: "North America",
      });

      assert.ok(calls[0].url.endsWith("/curators/me/workload"));
      assert.ok(calls[1].url.includes("/curators/me/students"));
      assert.equal(calls[2].method, "PATCH");
      assert.equal(calls[2].body.capacity, undefined);
      assert.equal(calls[2].body.status, undefined);
      assert.equal(calls[2].credentials, "include");
    },
  );
});

test("goalsApi milestones preserve links, document attachments, and completion checkbox", async () => {
  await withMockFetch(
    () => ({
      id: "ms-1",
      goalId: "goal-1",
      title: "Draft Essay",
      isCompleted: true,
      links: [{ title: "Google Doc", url: "https://docs.google.com/document/d/1" }],
      attachments: [
        {
          id: "att-1",
          documentId: "doc-1",
          document: {
            id: "doc-1",
            title: "Outline.pdf",
            originalFileName: "Outline.pdf",
            mimeType: "application/pdf",
            fileSizeBytes: 2048,
          },
        },
      ],
    }),
    async (calls) => {
      const added = await goalsApi.addMilestone("goal-1", {
        title: "Draft Essay",
        isCompleted: true,
        links: [{ title: "Google Doc", url: "https://docs.google.com/document/d/1" }],
        documentIds: ["doc-1"],
      });

      assert.equal(calls[0].method, "POST");
      assert.ok(calls[0].url.endsWith("/goals/goal-1/milestones"));
      assert.equal(calls[0].body.isCompleted, true);
      assert.equal(calls[0].body.links.length, 1);
      assert.deepEqual(calls[0].body.documentIds, ["doc-1"]);

      assert.equal(added.completed, true);
      assert.equal(added.links[0].url, "https://docs.google.com/document/d/1");
      assert.equal(added.attachments[0].documentId, "doc-1");
      assert.equal(added.attachments[0].title, "Outline.pdf");

      await goalsApi.updateMilestone("goal-1", "ms-1", {
        isCompleted: false,
        links: [],
        documentIds: [],
      });
      assert.equal(calls[1].method, "PATCH");
      assert.deepEqual(calls[1].body.links, []);
      assert.deepEqual(calls[1].body.documentIds, []);
    },
  );
});
