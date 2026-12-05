import test from "node:test";
import assert from "node:assert/strict";

import {
  mapAcademicRecord,
  mapActivityLog,
  mapCatalogUniversity,
  mapFullAcademicProfile,
  mapGoal,
  mapUniversityApplication,
  normalizePaginatedResponse,
} from "../apiMappers.js";
import { academicProfileApi } from "../services/academicProfileApi.js";
import { goalsApi } from "../services/goalsApi.js";
import { universitiesApi } from "../services/universitiesApi.js";
import { applicationsApi } from "../services/applicationsApi.js";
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
        history: [{ id: "h-1", previousTerm: "Grade 11 Fall", previousGpa: "3.90", changeReason: "Update" }],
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

      // PATCH /applications/:id for Student strips staff-only fields
      assert.equal(calls[3].method, "PATCH");
      assert.equal(calls[3].body.deadlineAt, undefined);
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
