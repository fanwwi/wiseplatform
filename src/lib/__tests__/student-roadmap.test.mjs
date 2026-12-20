import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { mapStudentDetail, mapStudentListItem } from "../apiMappers.js";
import { studentsApi } from "../services/studentsApi.js";
import { toSafeExternalUrl } from "../urlSafety.js";

function withMockedFetch(fn) {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push({
      url: String(url),
      method: init.method || "GET",
      body: init.body ? JSON.parse(init.body) : null,
    });
    return {
      ok: true,
      status: 200,
      headers: new Headers({ "content-type": "application/json" }),
      json: async () => ({
        id: "stu-1",
        roadmapUrl: init.body ? JSON.parse(init.body).roadmapUrl ?? null : null,
        user: { id: "u-1", fullName: "Amina", email: "a@wise.edu" },
      }),
      text: async () => "{}",
    };
  };
  return Promise.resolve()
    .then(() => fn(calls))
    .finally(() => {
      globalThis.fetch = originalFetch;
    });
}

test("mapStudentListItem and mapStudentDetail safely map valid, missing, and unsafe roadmapUrl values", () => {
  const withValid = mapStudentListItem({
    id: "stu-1",
    roadmapUrl: "https://notion.so/wise/student-roadmap",
    user: { id: "u-1", fullName: "Amina", email: "a@wise.edu" },
  });
  assert.equal(withValid.roadmapUrl, "https://notion.so/wise/student-roadmap");
  assert.equal(withValid.hasRoadmap, true);

  const withoutRoadmap = mapStudentListItem({
    id: "stu-2",
    roadmapUrl: null,
    user: { id: "u-2", fullName: "Timur", email: "t@wise.edu" },
  });
  assert.equal(withoutRoadmap.roadmapUrl, null);
  assert.equal(withoutRoadmap.hasRoadmap, false);

  const withUnsafe = mapStudentDetail({
    id: "stu-3",
    roadmapUrl: "javascript:alert(1)",
    user: { id: "u-3", fullName: "Test", email: "test@wise.edu" },
  });
  assert.equal(withUnsafe.roadmapUrl, null);
  assert.equal(withUnsafe.hasRoadmap, false);
});

test("toSafeExternalUrl accepts http/https and blocks unsafe schemes", () => {
  assert.equal(
    toSafeExternalUrl("https://docs.google.com/document/d/123"),
    "https://docs.google.com/document/d/123",
  );
  assert.equal(
    toSafeExternalUrl("http://roadmap.wise.edu/plan"),
    "http://roadmap.wise.edu/plan",
  );
  assert.equal(toSafeExternalUrl("javascript:alert(1)"), null);
  assert.equal(toSafeExternalUrl("data:text/html,hi"), null);
  assert.equal(toSafeExternalUrl("ftp://example.com/file"), null);
  assert.equal(toSafeExternalUrl("https://user:pass@example.com"), null);
  assert.equal(toSafeExternalUrl("not-a-url"), null);
});

test("studentsApi.update sends roadmapUrl for add/edit/remove and omits it when untouched", async () => {
  await withMockedFetch(async (calls) => {
    await studentsApi.update("stu-1", {
      roadmapUrl: "https://notion.so/wise/plan-1",
    });
    await studentsApi.update("stu-1", { roadmapUrl: null });
    await studentsApi.update("stu-1", { roadmapUrl: "   " });
    await studentsApi.update("stu-1", { major: "Physics" });

    assert.equal(calls[0].method, "PATCH");
    assert.equal(calls[0].body.roadmapUrl, "https://notion.so/wise/plan-1");
    assert.equal(calls[1].body.roadmapUrl, null);
    assert.equal(calls[2].body.roadmapUrl, null);
    assert.equal("roadmapUrl" in calls[3].body, false);
    assert.equal(calls[3].body.major, "Physics");
  });
});

test("Admin & Curator lists/profiles integrate Roadmap management while Student views remain strictly read-only", () => {
  const root = process.cwd();

  const adminList = fs.readFileSync(
    path.join(root, "src/app/admin/students/page.jsx"),
    "utf8",
  );
  const curatorList = fs.readFileSync(
    path.join(root, "src/app/curator/students/page.jsx"),
    "utf8",
  );
  const adminProfile = fs.readFileSync(
    path.join(root, "src/app/admin/students/[id]/page.jsx"),
    "utf8",
  );
  const curatorProfile = fs.readFileSync(
    path.join(root, "src/app/curator/students/[id]/page.jsx"),
    "utf8",
  );
  const studentSelfPage = fs.readFileSync(
    path.join(root, "src/app/student/page.jsx"),
    "utf8",
  );
  const studentPlanPage = fs.readFileSync(
    path.join(root, "src/app/student/profile/page.jsx"),
    "utf8",
  );
  const studentDashPage = fs.readFileSync(
    path.join(root, "src/app/student/dashboard/page.jsx"),
    "utf8",
  );

  for (const listContent of [adminList, curatorList]) {
    assert.match(listContent, /RoadmapStatusBadge/);
    assert.match(listContent, /showAction/);
  }

  for (const profileContent of [adminProfile, curatorProfile]) {
    assert.match(profileContent, /RoadmapStatusBadge/);
    assert.match(profileContent, /ViewRoadmapButton/);
    assert.match(profileContent, /StudentRoadmapSection/);
    assert.match(profileContent, /handleRoadmapSaved/);
  }

  // Curator profile enforces Primary Curator permission for editing
  assert.match(curatorProfile, /canEdit=\{isPrimaryCurator && !student\.isArchived\}/);

  // Student self-profile renders Roadmap strictly read-only and never puts roadmapUrl in editForm
  assert.match(studentSelfPage, /StudentRoadmapSection/);
  assert.match(studentSelfPage, /canEdit=\{false\}/);
  assert.doesNotMatch(studentSelfPage, /editForm\.roadmapUrl/);
  assert.match(studentPlanPage, /RoadmapStatusBadge/);
  assert.match(studentDashPage, /RoadmapStatusBadge/);
});
