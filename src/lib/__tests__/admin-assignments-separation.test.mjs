import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { adminAssignmentsApi } from "../services/adminAssignmentsApi.js";
import { requestsApi } from "../services/requestsApi.js";
import { translations } from "../../i18n/translations.js";

const ROOT = process.cwd();

test("adminAssignmentsApi targets separated /admin/assignments/* endpoints and requestsApi.reassign targets PATCH /requests/:id/reassign", async () => {
  const calls = [];
  const originalFetch = globalThis.fetch;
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
        students: 12,
        curatorTasks: { total: 5, open: 3, overdue: 1 },
        mentorTasks: { total: 4, open: 2, overdue: 0 },
        data: [],
        meta: { page: 1, limit: 20, total: 0, totalPages: 1 },
        summary: { total: 0, open: 0, overdue: 0 },
      }),
    };
  };

  try {
    const sum = await adminAssignmentsApi.getSummary();
    assert.equal(sum.students, 12);
    assert.equal(sum.curatorTasks.total, 5);
    assert.equal(sum.mentorTasks.total, 4);

    await adminAssignmentsApi.listStudents({ page: 1, limit: 20, studentId: "stu-1", ownerRole: "CURATOR" });
    await adminAssignmentsApi.listCuratorTasks({ page: 1, limit: 20, curatorId: "cur-1", source: "STUDENT_REQUEST" });
    await adminAssignmentsApi.listMentorTasks({ page: 1, limit: 20, mentorId: "men-1", priority: "HIGH" });
    await adminAssignmentsApi.createStaffTask({
      ownerUserId: "u-cur-1",
      ownerRole: "CURATOR",
      title: "Review shortlist",
      priority: "HIGH",
    });
    await requestsApi.reassign("req-1", {
      targetRole: "MENTOR",
      mentorId: "men-1",
      reason: "Transfer to mentor",
    });

    assert.match(calls[0].url, /\/admin\/assignments\/summary$/);
    assert.match(calls[1].url, /\/admin\/assignments\/students\?/);
    assert.match(calls[1].url, /studentId=stu-1/);
    assert.match(calls[2].url, /\/admin\/assignments\/curator-tasks\?/);
    assert.match(calls[2].url, /curatorId=cur-1/);
    assert.match(calls[2].url, /source=STUDENT_REQUEST/);
    assert.match(calls[3].url, /\/admin\/assignments\/mentor-tasks\?/);
    assert.match(calls[3].url, /mentorId=men-1/);
    assert.match(calls[3].url, /priority=HIGH/);
    assert.match(calls[4].url, /\/admin\/assignments\/staff-tasks$/);
    assert.equal(calls[4].method, "POST");
    assert.equal(calls[4].body.ownerRole, "CURATOR");
    assert.match(calls[5].url, /\/requests\/req-1\/reassign$/);
    assert.equal(calls[5].method, "PATCH");
    assert.equal(calls[5].body.targetRole, "MENTOR");
    assert.equal(calls[5].body.mentorId, "men-1");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Admin Assignments workspace has exactly 3 separated primary tabs, reusable StaffTasksPanel, exact empty states, responsive CSS, and EN/RU translations", () => {
  const pageSrc = fs.readFileSync(
    path.join(ROOT, "src/app/admin/assignments/page.jsx"),
    "utf8",
  );
  assert.match(pageSrc, /AdminAssignmentsWorkspace/);

  const workspaceSrc = fs.readFileSync(
    path.join(
      ROOT,
      "src/components/assignments/AdminAssignmentsWorkspace/AdminAssignmentsWorkspace.jsx",
    ),
    "utf8",
  );
  // Exactly three primary tabs (Students, Curator Tasks, Mentor Tasks)
  const roleTabMatches = workspaceSrc.match(/role="tab"/g) || [];
  assert.equal(roleTabMatches.length, 3, "Admin Assignments must render exactly 3 primary tabs");
  assert.match(workspaceSrc, /admin-tab-students/);
  assert.match(workspaceSrc, /admin-tab-curator-tasks/);
  assert.match(workspaceSrc, /admin-tab-mentor-tasks/);
  assert.match(workspaceSrc, /role="CURATOR"/);
  assert.match(workspaceSrc, /role="MENTOR"/);
  assert.match(workspaceSrc, /Add Curator Task/);
  assert.match(workspaceSrc, /Add Mentor Task/);
  assert.match(workspaceSrc, /Create Assignment/);
  assert.match(workspaceSrc, /open=\{showWizard\}/);
  assert.match(workspaceSrc, /role="ADMIN"/);
  assert.match(workspaceSrc, /assignmentsApi\.createReview/);
  assert.match(workspaceSrc, /historyModal=\{historyModal\}/);

  // Empty states per specification
  const studentsTabSrc = fs.readFileSync(
    path.join(
      ROOT,
      "src/components/assignments/AdminAssignmentsWorkspace/components/AdminStudentsTab.jsx",
    ),
    "utf8",
  );
  assert.match(studentsTabSrc, /No student assignments found\./);

  const staffTableSrc = fs.readFileSync(
    path.join(
      ROOT,
      "src/components/assignments/AdminAssignmentsWorkspace/components/StaffTasksPanel/StaffTasksTable.jsx",
    ),
    "utf8",
  );
  assert.match(staffTableSrc, /No curator tasks found\./);
  assert.match(staffTableSrc, /No mentor tasks found\./);

  // Light/Dark theme tokens & responsive narrow-viewport CSS
  const cssSrc = fs.readFileSync(
    path.join(
      ROOT,
      "src/components/assignments/AdminAssignmentsWorkspace/AdminAssignmentsWorkspace.module.css",
    ),
    "utf8",
  );
  assert.match(cssSrc, /var\(--wise-surface\)/);
  assert.match(cssSrc, /var\(--wise-border\)/);
  assert.match(cssSrc, /@media \(max-width: 768px\)/);
  assert.match(cssSrc, /@media \(max-width: 340px\)/);

  // EN & RU translations
  assert.equal(translations.en.curatorPages.studentsTab, "Students");
  assert.equal(translations.en.curatorPages.curatorTasksTab, "Curator Tasks");
  assert.equal(translations.en.curatorPages.mentorTasksTab, "Mentor Tasks");
  assert.equal(translations.ru.curatorPages.studentsTab, "Студенты");
  assert.equal(translations.ru.curatorPages.curatorTasksTab, "Задачи кураторов");
  assert.equal(translations.ru.curatorPages.mentorTasksTab, "Задачи менторов");

  // Curator & Mentor personal workspace still has exactly 2 primary tabs
  const staffTabsSrc = fs.readFileSync(
    path.join(
      ROOT,
      "src/components/assignments/StaffAssignmentsWorkspace/components/WorkspaceTabs.jsx",
    ),
    "utf8",
  );
  const staffRoleTabs = staffTabsSrc.match(/role="tab"/g) || [];
  assert.equal(staffRoleTabs.length, 2, "Curator/Mentor workspace must still have exactly 2 primary tabs");
});
