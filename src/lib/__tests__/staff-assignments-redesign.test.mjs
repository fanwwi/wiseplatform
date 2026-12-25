import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { assignmentsApi } from "../services/assignmentsApi.js";

const ROOT = process.cwd();

test("assignmentsApi.listStudentWorkspace targets /assignments/student-workspace with scoped filters and returns dueThisWeek summary", async () => {
  const calls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), method: init.method || "GET" });
    return {
      ok: true,
      status: 200,
      headers: new Headers({ "content-type": "application/json" }),
      json: async () => ({
        data: [],
        meta: { page: 1, limit: 20, total: 0, totalPages: 1 },
        summary: {
          total: 3,
          pendingReview: 1,
          dueThisWeek: 2,
          overdue: 0,
          approved: 1,
        },
      }),
    };
  };

  try {
    const res = await assignmentsApi.listStudentWorkspace({
      page: 1,
      limit: 20,
      status: "SUBMITTED",
      studentId: "stu-1",
      search: "Essay",
    });

    assert.equal(calls.length, 1);
    assert.match(calls[0].url, /\/assignments\/student-workspace\?/);
    assert.match(calls[0].url, /status=SUBMITTED/);
    assert.match(calls[0].url, /studentId=stu-1/);
    assert.match(calls[0].url, /search=Essay/);
    assert.equal(res.summary.total, 3);
    assert.equal(res.summary.pendingReview, 1);
    assert.equal(res.summary.dueThisWeek, 2);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Curator and Mentor Assignments pages use the clean two-tab personal workspace without other staff counters or clutter", () => {
  const curatorPage = fs.readFileSync(
    path.join(ROOT, "src/app/curator/assignments/page.jsx"),
    "utf8",
  );
  const mentorPage = fs.readFileSync(
    path.join(ROOT, "src/app/mentor/assignments/page.jsx"),
    "utf8",
  );

  assert.match(curatorPage, /StaffAssignmentsWorkspace/);
  assert.match(curatorPage, /role="CURATOR"/);
  assert.match(mentorPage, /StaffAssignmentsWorkspace/);
  assert.match(mentorPage, /role="MENTOR"/);

  // Neither page exposes cross-role Mentor/Curator comparison tabs or stats dashboards
  assert.doesNotMatch(curatorPage, /Mentor Assignments \(View Only\)/);
  assert.doesNotMatch(mentorPage, /Curator Assignments \(View Only\)/);
  assert.doesNotMatch(curatorPage, /statsGrid4/);
  assert.doesNotMatch(mentorPage, /statsGrid4/);

  // Modular redesigned workspace structure
  const workspaceSrc = fs.readFileSync(
    path.join(
      ROOT,
      "src/components/assignments/StaffAssignmentsWorkspace/StaffAssignmentsWorkspace.jsx",
    ),
    "utf8",
  );
  assert.match(workspaceSrc, /assignmentsApi\.listStudentWorkspace/);
  assert.match(workspaceSrc, /meetingsApi\.getPersonalTasksWorkspace/);
  assert.match(workspaceSrc, /ConfirmDialog/);

  // Exactly two primary tabs with semantic ARIA roles
  const tabsSrc = fs.readFileSync(
    path.join(
      ROOT,
      "src/components/assignments/StaffAssignmentsWorkspace/components/WorkspaceTabs.jsx",
    ),
    "utf8",
  );
  const tabRoleMatches = tabsSrc.match(/role="tab"/g) || [];
  assert.equal(tabRoleMatches.length, 2);
  assert.match(tabsSrc, /Student Assignments/);
  assert.match(tabsSrc, /My Tasks/);
  assert.match(tabsSrc, /Задания студентов/);
  assert.match(tabsSrc, /Мои задачи/);

  // Header adapts primary action by tab
  const headerSrc = fs.readFileSync(
    path.join(
      ROOT,
      "src/components/assignments/StaffAssignmentsWorkspace/components/AssignmentsHeader.jsx",
    ),
    "utf8",
  );
  assert.match(headerSrc, /Create Assignment/);
  assert.match(headerSrc, /Add Task/);
  assert.match(headerSrc, /Manage your students' assignments and personal tasks\./);

  // Exactly two compact summary cards
  const summarySrc = fs.readFileSync(
    path.join(
      ROOT,
      "src/components/assignments/StaffAssignmentsWorkspace/components/WorkspaceSummaryCards.jsx",
    ),
    "utf8",
  );
  assert.match(summarySrc, /Awaiting Review/);
  assert.match(summarySrc, /Due This Week/);
  assert.doesNotMatch(summarySrc, /byRole/);

  // Clean empty states & responsive CSS down to narrow viewports (~280px)
  const assignmentsTabSrc = fs.readFileSync(
    path.join(
      ROOT,
      "src/components/assignments/StaffAssignmentsWorkspace/components/StudentAssignmentsTab.jsx",
    ),
    "utf8",
  );
  assert.match(assignmentsTabSrc, /No assignments yet/);
  assert.match(assignmentsTabSrc, /No matching assignments/);
  assert.match(assignmentsTabSrc, /WorkspaceSkeleton/);

  const myTasksTabSrc = fs.readFileSync(
    path.join(
      ROOT,
      "src/components/assignments/StaffAssignmentsWorkspace/components/MyTasksTab.jsx",
    ),
    "utf8",
  );
  assert.match(myTasksTabSrc, /You're all caught up/);
  assert.match(myTasksTabSrc, /Student Requests/);
  assert.match(myTasksTabSrc, /Meeting Follow-ups/);
  assert.match(myTasksTabSrc, /Personal Tasks/);

  const cssSrc = fs.readFileSync(
    path.join(
      ROOT,
      "src/components/assignments/StaffAssignmentsWorkspace/StaffAssignmentsWorkspace.module.css",
    ),
    "utf8",
  );
  assert.match(cssSrc, /@media \(max-width: 768px\)/);
  assert.match(cssSrc, /@media \(max-width: 340px\)/);
  assert.match(cssSrc, /var\(--wise-surface\)/);
  assert.match(cssSrc, /var\(--wise-border\)/);
});

test("Meeting Details includes '+ Add to My Tasks' integration and Admin centralized Assignments page remains preserved", () => {
  const meetingModalSrc = fs.readFileSync(
    path.join(
      ROOT,
      "src/components/meetings/components/MeetingDetailsModal/MeetingDetailsModal.jsx",
    ),
    "utf8",
  );
  assert.match(meetingModalSrc, /Add to My Tasks/);
  assert.match(meetingModalSrc, /Добавить в «Мои задачи»/);

  const adminWorkspaceSrc = fs.readFileSync(
    path.join(
      ROOT,
      "src/components/assignments/AdminAssignmentsWorkspace/AdminAssignmentsWorkspace.jsx",
    ),
    "utf8",
  );
  const adminModalsSrc = fs.readFileSync(
    path.join(
      ROOT,
      "src/components/assignments/AdminAssignmentsWorkspace/components/AdminBankAndHistoryModals.jsx",
    ),
    "utf8",
  );
  assert.match(adminWorkspaceSrc, /curatorFilter/);
  assert.match(adminWorkspaceSrc, /mentorFilter/);
  assert.match(adminModalsSrc, /Shared Assignment Bank/);
});
