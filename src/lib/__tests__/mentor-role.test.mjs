import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  ROLES,
  canAccessStudent,
  canModifyStudent,
  getHomeDashboardForRole,
  getVisibleStudents,
  normalizeRole,
} from "../../app/admin/context/permissions.js";
import {
  mapMeeting,
  mapMentor,
  mapMentorAssignedStudentRow,
  mapStudentListItem,
} from "../apiMappers.js";
import { translations } from "../../i18n/translations.js";
import { mentorsApi } from "../services/mentorsApi.js";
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
      json: async () => ({
        data: [],
        meta: { total: 0, page: 1, limit: 20, totalPages: 1 },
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

test("MENTOR role permissions, home dashboard redirect, and student scoping work independently of CURATOR", () => {
  assert.equal(ROLES.MENTOR, "MENTOR");
  assert.equal(normalizeRole("mentor"), "MENTOR");
  assert.equal(getHomeDashboardForRole("MENTOR"), "/mentor/dashboard");
  assert.equal(getHomeDashboardForRole("CURATOR"), "/curator/dashboard");
  assert.equal(getHomeDashboardForRole("ADMIN"), "/admin/dashboard");
  assert.equal(getHomeDashboardForRole("STUDENT"), "/student/dashboard");

  const mentorSession = { role: "MENTOR", mentorProfileId: "men-1" };
  const curatorSession = { role: "CURATOR", curatorProfileId: "cur-1" };

  const sharedStudent = {
    id: "stu-1",
    curatorAssignments: [
      { curatorId: "cur-1", assignmentRole: "PRIMARY", isActive: true },
    ],
    mentorAssignments: [{ mentorId: "men-1", isActive: true }],
  };
  const otherStudent = {
    id: "stu-2",
    curatorAssignments: [
      { curatorId: "cur-2", assignmentRole: "PRIMARY", isActive: true },
    ],
    mentorAssignments: [{ mentorId: "men-2", isActive: true }],
  };

  assert.equal(canAccessStudent(mentorSession, sharedStudent), true);
  assert.equal(canModifyStudent(mentorSession, sharedStudent), true);
  assert.equal(canAccessStudent(mentorSession, otherStudent), false);
  assert.equal(canModifyStudent(mentorSession, otherStudent), false);

  assert.equal(canAccessStudent(curatorSession, sharedStudent), true);
  assert.equal(canModifyStudent(curatorSession, sharedStudent), true);

  const visibleToMentor = getVisibleStudents(mentorSession, [
    sharedStudent,
    otherStudent,
  ]);
  assert.deepEqual(
    visibleToMentor.map((s) => s.id),
    ["stu-1"],
  );
});

test("mapStudentListItem preserves independent primaryCurator and assignedMentor, and mapMentor normalizes mentor data", () => {
  const mappedStu = mapStudentListItem({
    id: "stu-1",
    user: { id: "u-1", fullName: "Amina", email: "a@wise.edu" },
    curatorAssignments: [
      {
        id: "ca-1",
        curatorId: "cur-1",
        assignmentRole: "PRIMARY",
        isActive: true,
        curator: { user: { fullName: "Curator One", email: "c@wise.edu" } },
      },
    ],
    mentorAssignments: [
      {
        id: "ma-1",
        mentorId: "men-1",
        isActive: true,
        mentor: { user: { fullName: "Mentor One", email: "m@wise.edu" } },
      },
    ],
  });

  assert.equal(mappedStu.curatorId, "cur-1");
  assert.equal(mappedStu.primaryCurator.curatorName, "Curator One");
  assert.equal(mappedStu.mentorId, "men-1");
  assert.equal(mappedStu.assignedMentor.mentorName, "Mentor One");

  const mappedMentor = mapMentor({
    id: "men-1",
    status: "ACTIVE",
    capacity: 25,
    specialization: "STEM",
    user: { id: "u-m1", fullName: "Alex Mentor", email: "alex@wise.edu", isActive: true },
  });
  assert.equal(mappedMentor.id, "men-1");
  assert.equal(mappedMentor.name, "Alex Mentor");
  assert.equal(mappedMentor.status, "Active");
  assert.equal(mappedMentor.capacity, 25);

  const row = mapMentorAssignedStudentRow({
    assignmentId: "ma-1",
    isActive: true,
    student: { id: "stu-1", user: { fullName: "Amina", email: "a@wise.edu" } },
  });
  assert.equal(row.student.id, "stu-1");
});

test("mentorsApi and studentsApi mentor assignment endpoints serialize expected paths and payloads", async () => {
  await withMockedFetch(async (calls) => {
    await mentorsApi.list({ status: "ACTIVE", search: "Alex" });
    await mentorsApi.activate("men-1");
    await mentorsApi.deactivate("men-1");
    await mentorsApi.assignStudents("men-1", { studentIds: ["stu-1"], reason: "STEM" });
    await mentorsApi.unassignStudent("men-1", "stu-1", "Done");
    await mentorsApi.getMyStudents({ page: 1, limit: 20 });
    await mentorsApi.getMyWorkload();
    await studentsApi.assignMentor("stu-1", { mentorId: "men-2", reason: "Reassign" });
    await studentsApi.removeMentor("stu-1", "Removed");
    await studentsApi.getMentorHistory("stu-1");

    assert.match(calls[0].url, /\/mentors\?.*status=ACTIVE/);
    assert.equal(calls[1].method, "POST");
    assert.match(calls[1].url, /\/mentors\/men-1\/activate$/);
    assert.equal(calls[2].method, "POST");
    assert.match(calls[2].url, /\/mentors\/men-1\/deactivate$/);
    assert.equal(calls[3].method, "POST");
    assert.deepEqual(calls[3].body, { studentIds: ["stu-1"], reason: "STEM" });
    assert.equal(calls[4].method, "DELETE");
    assert.match(calls[4].url, /\/mentors\/men-1\/assignments\/stu-1$/);
    assert.match(calls[5].url, /\/mentors\/me\/students/);
    assert.match(calls[6].url, /\/mentors\/me\/workload$/);
    assert.equal(calls[7].method, "PUT");
    assert.match(calls[7].url, /\/students\/stu-1\/mentor$/);
    assert.equal(calls[8].method, "DELETE");
    assert.match(calls[8].url, /\/students\/stu-1\/mentor$/);
    assert.match(calls[9].url, /\/students\/stu-1\/mentor-history$/);
  });
});

test("Mentor routes, MentorShell guard, and Admin Mentor management pages are wired cleanly", () => {
  const root = process.cwd();
  const requiredFiles = [
    "src/app/admin/mentors/page.jsx",
    "src/app/admin/mentors/[id]/page.jsx",
    "src/app/mentor/layout.jsx",
    "src/app/mentor/page.jsx",
    "src/app/mentor/components/MentorShell.jsx",
    "src/app/mentor/dashboard/page.jsx",
    "src/app/mentor/students/page.jsx",
    "src/app/mentor/students/[id]/page.jsx",
    "src/app/mentor/assignments/page.jsx",
    "src/app/mentor/goals/page.jsx",
    "src/app/mentor/resources/page.jsx",
    "src/app/mentor/lessons/page.jsx",
    "src/app/mentor/deadlines/page.jsx",
    "src/app/mentor/meetings/page.jsx",
    "src/app/mentor/requests/page.jsx",
    "src/app/mentor/notifications/page.jsx",
    "src/app/mentor/statistics/page.jsx",
    "src/app/mentor/archive/page.jsx",
    "src/app/profile/mentor/layout.jsx",
    "src/app/profile/mentor/page.jsx",
  ];

  for (const rel of requiredFiles) {
    assert.equal(
      fs.existsSync(path.join(root, rel)),
      true,
      `Expected route/component file to exist: ${rel}`,
    );
  }

  const mentorShell = fs.readFileSync(
    path.join(root, "src/app/mentor/components/MentorShell.jsx"),
    "utf8",
  );
  assert.match(mentorShell, /user\.role !== ROLES\.MENTOR/);
  assert.match(mentorShell, /mentorsApi\.activateSelf/);
  assert.doesNotMatch(mentorShell, /\/curator\//);

  const adminShell = fs.readFileSync(
    path.join(root, "src/app/admin/components/AdminShell.jsx"),
    "utf8",
  );
  assert.match(adminShell, /\/admin\/mentors/);
});

test("Mentor UI terminology, privacy labels, EN/RU translations, and mapMeeting mentor host fields are consistent", () => {
  const root = process.cwd();

  // EN & RU translations include Mentor labels
  assert.equal(translations.en.common.mentor, "Mentor");
  assert.equal(translations.ru.common.mentor, "Ментор");
  assert.equal(translations.en.nav.mentors, "Mentors");
  assert.equal(translations.ru.nav.mentors, "Менторы");

  // Privacy badge accurately includes Curator, Mentor & Admin
  const badgeSrc = fs.readFileSync(
    path.join(root, "src/components/common/FieldVisibilityBadge.jsx"),
    "utf8",
  );
  assert.match(badgeSrc, /Visible only to curator, mentor & admin/);
  assert.match(badgeSrc, /Видно только куратору, ментору и администратору/);

  // Mentor assignments page delegates to StaffAssignmentsWorkspace with role="MENTOR" (never role="CURATOR"),
  // and StaffAssignmentsWorkspace passes mode="mentor" to AssignmentDistributionWizard for mentors
  const mentorAssignments = fs.readFileSync(
    path.join(root, "src/app/mentor/assignments/page.jsx"),
    "utf8",
  );
  assert.match(mentorAssignments, /role="MENTOR"/);
  assert.doesNotMatch(mentorAssignments, /role="CURATOR"/);
  const staffAssignmentsWorkspace = fs.readFileSync(
    path.join(
      root,
      "src/components/assignments/StaffAssignmentsWorkspace/StaffAssignmentsWorkspace.jsx",
    ),
    "utf8",
  );
  assert.match(staffAssignmentsWorkspace, /mode=\{isMentor\s*\?\s*"mentor"\s*:\s*"curator"\}/);

  // GoalsWorkspace passes mode="mentor" to MilestoneDetailModal when in mentor mode
  const goalsWorkspace = fs.readFileSync(
    path.join(root, "src/components/goals/GoalsWorkspace.jsx"),
    "utf8",
  );
  assert.match(goalsWorkspace, /isMentor\s*\?\s*"mentor"/);

  // StatisticsWorkspace renders Mentor title in EN & RU
  const statsWorkspace = fs.readFileSync(
    path.join(root, "src/components/statistics/StatisticsWorkspace.jsx"),
    "utf8",
  );
  assert.match(statsWorkspace, /Mentor & Student Statistics/);
  assert.match(statsWorkspace, /Статистика ментора и студентов/);

  // mapMeeting preserves Mentor host metadata
  const mappedMeeting = mapMeeting({
    id: "mtg-1",
    title: "Weekly Mentor Check-in",
    mentorId: "men-1",
    mentor: { id: "men-1", userId: "u-m1", user: { fullName: "Dr. Ada Mentor", timezone: "UTC" } },
    studentId: "stu-1",
    student: { id: "stu-1", userId: "u-s1", user: { fullName: "Alice Student", email: "alice@wise.edu" } },
    scheduledStartAt: "2026-12-21T10:00:00.000Z",
    durationMinutes: 30,
    status: "SCHEDULED",
  });
  assert.equal(mappedMeeting.hostRole, "MENTOR");
  assert.equal(mappedMeeting.mentorId, "men-1");
  assert.equal(mappedMeeting.mentorName, "Dr. Ada Mentor");
  assert.equal(mappedMeeting.hostName, "Dr. Ada Mentor");
});
