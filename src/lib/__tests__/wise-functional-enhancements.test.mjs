import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { mapStudentListItem } from "../apiMappers.js";
import { assignmentsApi } from "../services/assignmentsApi.js";
import { learningApi } from "../services/learningApi.js";
import { studentsApi } from "../services/studentsApi.js";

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
      json: async () => ({ data: [], meta: { total: 0, page: 1, limit: 20, totalPages: 1 } }),
      text: async () => "{}",
    };
  };
  return Promise.resolve()
    .then(() => fn(calls))
    .finally(() => {
      globalThis.fetch = originalFetch;
    });
}

test("mapStudentListItem preserves colorTag and defaults cleanly when absent", () => {
  const mappedWithTag = mapStudentListItem({
    id: "stu-1",
    colorTag: "RED",
    user: { id: "u-1", fullName: "Amina", email: "a@wise.edu" },
  });
  assert.equal(mappedWithTag.colorTag, "RED");

  const mappedWithoutTag = mapStudentListItem({
    id: "stu-2",
    user: { id: "u-2", fullName: "Timur", email: "t@wise.edu" },
  });
  assert.equal(mappedWithoutTag.colorTag, null);
});

test("studentsApi sends colorTag filter and colorTag update/clear payloads", async () => {
  await withMockedFetch(async (calls) => {
    await studentsApi.list({ colorTag: "GREEN" });
    await studentsApi.update("stu-1", { colorTag: "PURPLE" });
    await studentsApi.update("stu-1", { colorTag: null });

    assert.match(calls[0].url, /colorTag=GREEN/);
    assert.equal(calls[1].method, "PATCH");
    assert.equal(calls[1].body.colorTag, "PURPLE");
    assert.equal(calls[2].body.colorTag, null);
  });
});

test("learningApi supports archivedOnly, restoreModule, deleteImpact, deleteModule, student access, and group access", async () => {
  await withMockedFetch(async (calls) => {
    await learningApi.getModules({ archivedOnly: true });
    await learningApi.restoreModule("mod-1");
    await learningApi.getModuleDeleteImpact("mod-1");
    await learningApi.deleteModule("mod-1");
    await learningApi.getStudentAccess("stu-1");
    await learningApi.setStudentModuleAccess("stu-1", "mod-1", "DENY");
    await learningApi.setStudentLessonAccess("stu-1", "les-1", "ALLOW");
    await learningApi.getGroupAccess("grp-1");
    await learningApi.updateGroupAccess("grp-1", {
      moduleIds: ["mod-1"],
      lessonIds: ["les-1"],
    });

    assert.match(calls[0].url, /\/learning\/modules\?archivedOnly=true/);
    assert.equal(calls[1].method, "POST");
    assert.match(calls[1].url, /\/learning\/modules\/mod-1\/restore$/);
    assert.match(calls[2].url, /\/learning\/modules\/mod-1\/delete-impact$/);
    assert.equal(calls[3].method, "DELETE");
    assert.match(calls[3].url, /\/learning\/modules\/mod-1$/);
    assert.match(calls[4].url, /\/learning\/students\/stu-1\/access$/);
    assert.equal(calls[5].method, "PUT");
    assert.deepEqual(calls[5].body, { action: "DENY" });
    assert.equal(calls[6].method, "PUT");
    assert.deepEqual(calls[6].body, { action: "ALLOW" });
    assert.match(calls[7].url, /\/learning\/groups\/grp-1\/access$/);
    assert.equal(calls[8].method, "PUT");
    assert.deepEqual(calls[8].body, { moduleIds: ["mod-1"], lessonIds: ["les-1"] });
  });
});

test("assignmentsApi forwards inline newMilestone in createForStudent and distribute", async () => {
  await withMockedFetch(async (calls) => {
    await assignmentsApi.createForStudent("stu-1", {
      templateId: "tpl-1",
      title: "Essay Draft",
      deadlineAt: "2027-02-01",
      goalId: "goal-1",
      newMilestone: {
        goalId: "goal-1",
        title: "Milestone A",
        description: "First draft milestone",
      },
    });

    await assignmentsApi.distribute({
      mode: "INDIVIDUAL",
      studentIds: ["stu-1"],
      templateId: "tpl-1",
      title: "Essay Draft",
      defaultDeadlineAt: "2027-02-01",
      goalId: "goal-1",
      newMilestone: {
        goalId: "goal-1",
        title: "Milestone B",
      },
    });

    assert.equal(calls[0].body.newMilestone.goalId, "goal-1");
    assert.equal(calls[0].body.newMilestone.title, "Milestone A");
    assert.equal(calls[1].body.newMilestone.goalId, "goal-1");
    assert.equal(calls[1].body.newMilestone.title, "Milestone B");
  });
});

test("Student self-profile page does not render parentPhone and staff profiles include privacy badges & learning access tab", () => {
  const root = process.cwd();
  const studentPage = fs.readFileSync(
    path.join(root, "src/app/student/page.jsx"),
    "utf8",
  );
  assert.equal(
    studentPage.includes("parentPhone"),
    false,
    "Student self-profile page must not render parentPhone",
  );

  const adminStudentProfile = fs.readFileSync(
    path.join(root, "src/app/admin/students/[id]/page.jsx"),
    "utf8",
  );
  const curatorStudentProfile = fs.readFileSync(
    path.join(root, "src/app/curator/students/[id]/page.jsx"),
    "utf8",
  );

  const fieldVisibilityBadge = fs.readFileSync(
    path.join(root, "src/components/common/FieldVisibilityBadge.jsx"),
    "utf8",
  );
  assert.match(fieldVisibilityBadge, /Visible only to curator, mentor & admin/);
  assert.match(fieldVisibilityBadge, /Видно только куратору, ментору и администратору/);

  for (const content of [adminStudentProfile, curatorStudentProfile]) {
    assert.match(content, /FieldVisibilityBadge/);
    assert.match(content, /visibility="staff_only"/);
    assert.match(content, /StudentColorTagPicker/);
    assert.match(content, /StudentLearningAccessPanel/);
  }
});
