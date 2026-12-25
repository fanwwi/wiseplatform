import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { assignmentsApi } from "../services/assignmentsApi.js";
import { learningApi } from "../services/learningApi.js";

test("assignmentsApi.update sends multiline description, supports clearing description, and preserves existing description when omitted", async () => {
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
        id: "asg-1",
        title: "Essay Draft",
        description: init.body ? JSON.parse(init.body).description ?? "Kept" : "Kept",
        status: "ASSIGNED",
        priority: "MEDIUM",
      }),
    };
  };

  try {
    // 1. Multiline description preserved
    await assignmentsApi.update("asg-1", {
      title: "Essay Draft",
      description: "Line 1\nLine 2\n\nLine 3",
      priority: "HIGH",
    });

    // 2. Explicitly clearing description sends empty string (not stripped)
    await assignmentsApi.update("asg-1", {
      title: "Essay Draft",
      description: "",
    });

    // 3. Partial edit without description omits description so backend preserves existing value
    await assignmentsApi.update("asg-1", {
      title: "Essay Draft Renamed",
      status: "IN_PROGRESS",
    });
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.equal(calls.length, 3);
  assert.equal(calls[0].method, "PATCH");
  assert.equal(calls[0].body.description, "Line 1\nLine 2\n\nLine 3");
  assert.equal(calls[0].body.priority, "HIGH");

  assert.equal(Object.prototype.hasOwnProperty.call(calls[1].body, "description"), true);
  assert.equal(calls[1].body.description, "");

  assert.equal(Object.prototype.hasOwnProperty.call(calls[2].body, "description"), false);
  assert.equal(calls[2].body.title, "Essay Draft Renamed");
});

test("learningApi calls Admin staff access endpoints for modules, stages, and lessons", async () => {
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
      json: async () => ({ curators: [], mentors: [], modules: [] }),
    };
  };

  try {
    await learningApi.getStaffAccess();
    await learningApi.updateModuleStaffAccess("mod-1", ["cur-u1", "men-u1"]);
    await learningApi.updateStageStaffAccess("stg-1", ["cur-u1"]);
    await learningApi.updateLessonStaffAccess("les-1", ["men-u1"]);
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.equal(calls.length, 4);
  assert.match(calls[0].url, /\/learning\/staff-access$/);
  assert.equal(calls[0].method, "GET");

  assert.match(calls[1].url, /\/learning\/modules\/mod-1\/staff-access$/);
  assert.equal(calls[1].method, "PUT");
  assert.deepEqual(calls[1].body, { staffUserIds: ["cur-u1", "men-u1"] });

  assert.match(calls[2].url, /\/learning\/stages\/stg-1\/staff-access$/);
  assert.equal(calls[2].method, "PUT");
  assert.deepEqual(calls[2].body, { staffUserIds: ["cur-u1"] });

  assert.match(calls[3].url, /\/learning\/lessons\/les-1\/staff-access$/);
  assert.equal(calls[3].method, "PUT");
  assert.deepEqual(calls[3].body, { staffUserIds: ["men-u1"] });
});

test("UI components include description editing in Admin, Curator, Mentor, and StudentAssignmentsPanel modals and empty state in LessonsWorkspace", () => {
  const root = process.cwd();
  const editFiles = [
    "src/components/assignments/StudentAssignmentsPanel.jsx",
    "src/app/admin/assignments/page.jsx",
    "src/components/assignments/StaffAssignmentsWorkspace/components/AssignmentEditModal.jsx",
  ];

  for (const rel of editFiles) {
    const content = fs.readFileSync(path.join(root, rel), "utf8");
    assert.match(content, /value=\{editForm\.description\}/, `${rel} must render editForm.description textarea`);
    assert.match(content, /whiteSpace:\s*"pre-wrap"/, `${rel} must preserve multiline descriptions`);
  }

  const studentPage = fs.readFileSync(
    path.join(root, "src/app/student/assignments/page.jsx"),
    "utf8",
  );
  assert.match(studentPage, /whiteSpace:\s*"pre-wrap"/);

  const lessonsWorkspace = fs.readFileSync(
    path.join(root, "src/components/learning/LessonsWorkspace.jsx"),
    "utf8",
  );
  assert.match(lessonsWorkspace, /No learning modules available yet\./);
  assert.match(
    lessonsWorkspace,
    /Your administrator has not granted you access to any learning modules yet\./,
  );
  assert.match(lessonsWorkspace, /StaffLearningAccessPanel/);
});
