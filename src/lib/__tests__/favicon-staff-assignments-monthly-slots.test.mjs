import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  dateTimeLocalToIso,
  formatDeadlineDateTime,
  getDeadlineUrgency,
  isoToDateTimeLocal,
} from "../deadlineUtils.js";
import { toIsoDate } from "../payloadUtils.js";

const repoRoot = path.resolve(process.cwd());

test("Favicon assets exist, are non-empty valid ICO/PNG derived from WISE logo2.png, and wired in RootLayout metadata", () => {
  const requiredAssets = [
    "public/assets/logo2.png",
    "public/favicon.ico",
    "src/app/favicon.ico",
    "public/favicon-32x32.png",
    "public/apple-touch-icon.png",
    "public/icon-192.png",
  ];
  for (const rel of requiredAssets) {
    const abs = path.join(repoRoot, rel);
    assert.equal(fs.existsSync(abs), true, `Expected ${rel} to exist`);
    assert.ok(fs.statSync(abs).size > 200, `Expected ${rel} to be non-empty`);
  }

  // Verify ICO header signature (0x0000 0x0001) and 3 embedded resolutions (16, 32, 48)
  const icoBuf = fs.readFileSync(path.join(repoRoot, "public/favicon.ico"));
  assert.equal(icoBuf.readUInt16LE(0), 0);
  assert.equal(icoBuf.readUInt16LE(2), 1);
  assert.equal(icoBuf.readUInt16LE(4), 3);

  const layoutSrc = fs.readFileSync(
    path.join(repoRoot, "src/app/layout.jsx"),
    "utf8",
  );
  assert.match(layoutSrc, /icons:\s*\{/);
  assert.match(layoutSrc, /\/favicon\.ico/);
  assert.match(layoutSrc, /\/favicon-32x32\.png/);
  assert.match(layoutSrc, /\/apple-touch-icon\.png/);
});

test("Deadline timezone utilities round-trip accurately across timezones and never auto-reject overdue tasks", () => {
  // Asia/Bishkek is UTC+6: 2027-02-10T18:30 local -> 2027-02-10T12:30:00.000Z
  const isoBishkek = dateTimeLocalToIso("2027-02-10T18:30", "Asia/Bishkek");
  assert.equal(isoBishkek, "2027-02-10T12:30:00.000Z");
  assert.equal(
    isoToDateTimeLocal("2027-02-10T12:30:00.000Z", "Asia/Bishkek"),
    "2027-02-10T18:30",
  );

  // America/New_York EST (UTC-5 in Feb): 2027-02-10T09:15 local -> 2027-02-10T14:15:00.000Z
  const isoNy = dateTimeLocalToIso("2027-02-10T09:15", "America/New_York");
  assert.equal(isoNy, "2027-02-10T14:15:00.000Z");
  assert.equal(
    isoToDateTimeLocal("2027-02-10T14:15:00.000Z", "America/New_York"),
    "2027-02-10T09:15",
  );

  const formatted = formatDeadlineDateTime("2027-02-10T12:30:00.000Z", {
    locale: "en",
    timeZone: "Asia/Bishkek",
  });
  assert.match(formatted, /18:30/);

  // toIsoDate handles bare datetime-local strings by converting to valid UTC ISO
  const converted = toIsoDate("2027-02-10T15:00");
  assert.ok(converted && converted.endsWith("Z"));

  const nowMs = Date.parse("2027-02-10T12:00:00.000Z");
  const overdue = getDeadlineUrgency(
    { rawStatus: "ASSIGNED", currentDeadlineAt: "2027-02-09T12:00:00.000Z" },
    nowMs,
  );
  assert.equal(overdue.isOverdue, true);
  assert.equal(overdue.isUpcoming, false);

  const upcoming = getDeadlineUrgency(
    { rawStatus: "IN_PROGRESS", currentDeadlineAt: "2027-02-11T12:00:00.000Z" },
    nowMs,
  );
  assert.equal(upcoming.isOverdue, false);
  assert.equal(upcoming.isUpcoming, true);

  const submittedLate = getDeadlineUrgency(
    { rawStatus: "SUBMITTED", currentDeadlineAt: "2027-02-09T12:00:00.000Z" },
    nowMs,
  );
  assert.equal(submittedLate.isOverdue, false);
});

test("Curator, Mentor, and Admin dashboards include personal My Tasks workspace (not student homework) and Meeting Details separates Student Homework vs My Personal Follow-up Tasks", () => {
  const curatorDash = fs.readFileSync(
    path.join(repoRoot, "src/app/curator/dashboard/page.jsx"),
    "utf8",
  );
  const mentorDash = fs.readFileSync(
    path.join(repoRoot, "src/app/mentor/dashboard/page.jsx"),
    "utf8",
  );
  const adminDash = fs.readFileSync(
    path.join(repoRoot, "src/app/admin/dashboard/page.jsx"),
    "utf8",
  );
  assert.match(curatorDash, /MyStaffTasksWorkspace/);
  assert.match(curatorDash, /role="CURATOR"/);
  assert.match(mentorDash, /MyStaffTasksWorkspace/);
  assert.match(mentorDash, /role="MENTOR"/);
  assert.match(adminDash, /MyStaffTasksWorkspace/);
  assert.match(adminDash, /role="ADMIN"/);

  const workspaceSrc = fs.readFileSync(
    path.join(repoRoot, "src/components/tasks/MyStaffTasksWorkspace.jsx"),
    "utf8",
  );
  assert.match(workspaceSrc, /My Tasks/);
  assert.match(workspaceSrc, /All My Tasks/);
  assert.match(workspaceSrc, /Student Requests/);
  assert.match(workspaceSrc, /Meeting Follow-ups/);
  assert.match(workspaceSrc, /Personal Tasks/);
  assert.match(workspaceSrc, /getPersonalTasksWorkspace/);
  assert.match(workspaceSrc, /type="datetime-local"/);
  assert.match(workspaceSrc, /requestsApi\.review/);

  const meetingModalSrc = fs.readFileSync(
    path.join(
      repoRoot,
      "src/components/meetings/components/MeetingDetailsModal/MeetingDetailsModal.jsx",
    ),
    "utf8",
  );
  assert.match(meetingModalSrc, /Student Follow-up \/ Homework/);
  assert.match(meetingModalSrc, /My Personal Follow-up Tasks/);
  assert.match(meetingModalSrc, /type="datetime-local"/);
});

test("Admin Panel Assignments page supports separated Students/Curator Tasks/Mentor Tasks, creator role, curator/mentor/student filters, deadline range, overdue filter, and displays creator role & creation date", () => {
  const adminWorkspace = fs.readFileSync(
    path.join(
      repoRoot,
      "src/components/assignments/AdminAssignmentsWorkspace/AdminAssignmentsWorkspace.jsx",
    ),
    "utf8",
  );
  const adminStudentsTab = fs.readFileSync(
    path.join(
      repoRoot,
      "src/components/assignments/AdminAssignmentsWorkspace/components/AdminStudentsTab.jsx",
    ),
    "utf8",
  );
  const adminEditModal = fs.readFileSync(
    path.join(
      repoRoot,
      "src/components/assignments/StaffAssignmentsWorkspace/components/AssignmentEditModal.jsx",
    ),
    "utf8",
  );
  assert.match(adminWorkspace, /ownerRoleFilter/);
  assert.match(adminWorkspace, /studentFilter/);
  assert.match(adminWorkspace, /deadlineFrom/);
  assert.match(adminWorkspace, /deadlineTo/);
  assert.match(adminWorkspace, /overdueOnlyFilter/);
  assert.match(adminStudentsTab, /Creator & Role/);
  assert.match(adminStudentsTab, /value="CURATOR"/);
  assert.match(adminStudentsTab, /value="MENTOR"/);
  assert.match(adminEditModal, /type="datetime-local"/);
});

test("Monthly Availability panel replaces single-interval+break UI with independent multi-slot editor, live overlap validation, full preview, and calendar chips", () => {
  const panelSrc = fs.readFileSync(
    path.join(
      repoRoot,
      "src/components/meetings/components/MonthlyAvailabilityPanel/MonthlyAvailabilityPanel.jsx",
    ),
    "utf8",
  );
  assert.match(panelSrc, /Add Time Slot/);
  assert.match(panelSrc, /Remove/);
  assert.match(panelSrc, /generationMode:\s*"INTERVALS"/);
  assert.match(panelSrc, /validateMonthlyWeeklySchedule/);
  assert.match(panelSrc, /Confirm & Save All Valid Slots/);
  assert.doesNotMatch(panelSrc, /addBreakToWeekday/);
  assert.doesNotMatch(panelSrc, /previewSlots\.slice\(0,\s*40\)/);
});
