import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { mapAssignment, mapDocument, mapMeeting } from "../apiMappers.js";
import { learningApi } from "../services/learningApi.js";
import { meetingsApi } from "../services/meetingsApi.js";
import { documentsApi } from "../services/documentsApi.js";

const repoRoot = path.resolve(process.cwd());

test("mapDocument maps external links safely, detects providers, and rejects javascript: URLs", () => {
  const googleDoc = mapDocument({
    id: "doc-1",
    studentId: "stu-1",
    title: "Essay Draft",
    description: "Main draft",
    category: "Essays",
    sourceType: "LINK",
    externalUrl: "https://docs.google.com/document/d/123/edit",
    documentType: "ESSAY",
    verificationStatus: "VERIFIED",
    storageProvider: "external-link",
    fileSizeBytes: 0,
    uploadedBy: { id: "u-1", fullName: "Curator Jane", role: "CURATOR" },
  });
  assert.equal(googleDoc.isExternalLink, true);
  assert.equal(googleDoc.linkProvider, "Google Docs");
  assert.equal(googleDoc.externalUrl, "https://docs.google.com/document/d/123/edit");
  assert.equal(googleDoc.hasBinaryObject, false);
  assert.equal(googleDoc.description, "Main draft");
  assert.equal(googleDoc.category, "Essays");

  const maliciousDoc = mapDocument({
    id: "doc-2",
    title: "Bad",
    sourceType: "LINK",
    externalUrl: "javascript:alert(1)",
    storageProvider: "external-link",
    fileSizeBytes: 0,
  });
  assert.equal(maliciousDoc.externalUrl, null);

  const localDoc = mapDocument({
    id: "doc-3",
    title: "Localhost",
    sourceType: "LINK",
    externalUrl: "https://127.0.0.1/admin",
    storageProvider: "external-link",
    fileSizeBytes: 0,
  });
  assert.equal(localDoc.externalUrl, null);

  const spoofedGoogle = mapDocument({
    id: "doc-4",
    title: "Spoof",
    sourceType: "LINK",
    externalUrl: "https://docs.google.com.evil.com/phish",
    storageProvider: "external-link",
    fileSizeBytes: 0,
  });
  assert.equal(spoofedGoogle.linkProvider, "docs.google.com.evil.com");
});

test("mapMeeting and mapAssignment preserve meeting notes, follow-up tasks, and homework linkage", () => {
  const mtg = mapMeeting({
    id: "mtg-1",
    title: "Strategy Call",
    scheduledStartAt: "2027-01-10T10:00:00.000Z",
    meetingSummary: "Great progress",
    notesPublished: true,
    followUpTasks: [
      { id: "t-1", title: "Draft outline", priority: "HIGH", isPublished: true, isCompleted: false },
    ],
    homeworkAssignments: [
      { id: "hw-1", title: "Essay Draft 1", status: "ASSIGNED", priority: "MEDIUM", currentDeadlineAt: "2027-01-20T23:59:00.000Z" },
    ],
  });
  assert.equal(mtg.meetingSummary, "Great progress");
  assert.equal(mtg.notesPublished, true);
  assert.equal(mtg.followUpTasks.length, 1);
  assert.equal(mtg.homeworkAssignments.length, 1);

  const hw = mapAssignment({
    id: "hw-1",
    title: "Essay Draft 1",
    meetingId: "mtg-1",
    meeting: { id: "mtg-1", title: "Strategy Call", scheduledStartAt: "2027-01-10T10:00:00.000Z" },
  });
  assert.equal(hw.meetingId, "mtg-1");
  assert.equal(hw.meetingTitle, "Strategy Call");
});

test("Frontend API services expose multi-module staff access, meeting notes, document link, and monthly availability endpoints without custom subtitle endpoints", () => {
  assert.equal(learningApi.listSubtitles, undefined);
  assert.equal(learningApi.uploadSubtitle, undefined);
  assert.equal(learningApi.replaceSubtitle, undefined);
  assert.equal(learningApi.deleteSubtitle, undefined);
  assert.equal(typeof learningApi.setStaffMemberModules, "function");
  assert.equal(typeof learningApi.getMyStaffAccess, "function");

  assert.equal(typeof meetingsApi.saveNotes, "function");
  assert.equal(typeof meetingsApi.publishWorkspace, "function");
  assert.equal(typeof meetingsApi.createFollowUpTask, "function");
  assert.equal(typeof meetingsApi.createHomework, "function");
  assert.equal(typeof meetingsApi.getMonthlyAvailability, "function");
  assert.equal(typeof meetingsApi.previewMonthlyAvailability, "function");
  assert.equal(typeof meetingsApi.generateMonthlyAvailability, "function");
  assert.equal(typeof meetingsApi.toggleMonthlyUnavailableDate, "function");
  assert.equal(typeof meetingsApi.listStaffTasks, "function");
  assert.equal(typeof meetingsApi.createStaffTask, "function");
  assert.equal(typeof meetingsApi.updateStaffTask, "function");
  assert.equal(typeof meetingsApi.deleteStaffTask, "function");

  assert.equal(typeof documentsApi.createLink, "function");
});

test("UI components wire YouTube caption suppression, multi-module staff dashboard, 4-tab meeting details, external document links, and monthly availability", () => {
  const playerSrc = fs.readFileSync(
    path.join(repoRoot, "src/components/learning/components/SecureVideoPlayer/SecureVideoPlayer.jsx"),
    "utf8",
  );
  assert.doesNotMatch(playerSrc, /availableSubtitles|Subtitles \/ CC/);
  assert.match(playerSrc, /disableYouTubeCaptions/);

  const curatorDash = fs.readFileSync(
    path.join(repoRoot, "src/app/curator/dashboard/page.jsx"),
    "utf8",
  );
  const mentorDash = fs.readFileSync(
    path.join(repoRoot, "src/app/mentor/dashboard/page.jsx"),
    "utf8",
  );
  assert.match(curatorDash, /MyLearningLibraryAccessCard/);
  assert.match(mentorDash, /MyLearningLibraryAccessCard/);

  const staffAccessPanel = fs.readFileSync(
    path.join(repoRoot, "src/components/learning/components/StaffLearningAccessPanel/StaffLearningAccessPanel.jsx"),
    "utf8",
  );
  assert.match(staffAccessPanel, /Staff Access Overview/);
  assert.match(staffAccessPanel, /No assigned modules/);
  assert.match(staffAccessPanel, /Manage Access/);
  assert.match(staffAccessPanel, /Inherited from parent module/);
  assert.match(staffAccessPanel, /modules available/);

  const staffAccessEditor = fs.readFileSync(
    path.join(repoRoot, "src/components/learning/components/StaffMemberLearningAccessEditor/StaffMemberLearningAccessEditor.jsx"),
    "utf8",
  );
  assert.match(staffAccessEditor, /Learning Library Access/);
  assert.match(staffAccessEditor, /Select learning modules/);
  assert.match(staffAccessEditor, /Select All/);
  assert.match(staffAccessEditor, /Clear Selection/);
  assert.match(staffAccessEditor, /modules available/);

  const adminDashboard = fs.readFileSync(
    path.join(repoRoot, "src/app/admin/dashboard/page.jsx"),
    "utf8",
  );
  assert.match(adminDashboard, /Curator Workload/);
  assert.match(adminDashboard, /Mentor Workload/);
  assert.match(adminDashboard, /mentorsApi\.list/);

  const adminMentorDetail = fs.readFileSync(
    path.join(repoRoot, "src/app/admin/mentors/[id]/page.jsx"),
    "utf8",
  );
  assert.match(adminMentorDetail, /StaffMemberLearningAccessEditor/);
  assert.match(adminMentorDetail, /Learning Library Access/);

  const adminCuratorsPage = fs.readFileSync(
    path.join(repoRoot, "src/app/admin/curators/page.jsx"),
    "utf8",
  );
  assert.match(adminCuratorsPage, /StaffMemberLearningAccessEditor/);

  const meetingModal = fs.readFileSync(
    path.join(repoRoot, "src/components/meetings/components/MeetingDetailsModal/MeetingDetailsModal.jsx"),
    "utf8",
  );
  assert.match(meetingModal, /Meeting Information/);
  assert.match(meetingModal, /Meeting Notes/);
  assert.match(meetingModal, /Follow-up Tasks/);
  assert.match(meetingModal, /Homework/);
  assert.match(meetingModal, /Advisor Tasks & Notes/);

  const meetingsWorkspace = fs.readFileSync(
    path.join(repoRoot, "src/components/meetings/MeetingsWorkspace.jsx"),
    "utf8",
  );
  assert.match(meetingsWorkspace, /AdvisorTasksPanel/);
  assert.match(meetingsWorkspace, /Advisor Tasks/);

  const docsPanel = fs.readFileSync(
    path.join(repoRoot, "src/components/documents/StudentDocumentsPanel.jsx"),
    "utf8",
  );
  assert.match(docsPanel, /Add External Link/);
  assert.match(docsPanel, /Upload File/);
  assert.match(docsPanel, /handleDownload/);
  assert.match(docsPanel, /documentsApi\.getDownloadUrl/);

  const monthlyPanel = fs.readFileSync(
    path.join(repoRoot, "src/components/meetings/components/MonthlyAvailabilityPanel/MonthlyAvailabilityPanel.jsx"),
    "utf8",
  );
  assert.match(monthlyPanel, /Monthly Availability/);
  assert.match(monthlyPanel, /Generate Availability for This Month/);
});
