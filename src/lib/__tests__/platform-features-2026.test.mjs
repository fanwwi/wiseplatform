import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  findActiveSubtitleText,
  parseSubtitleCues,
} from "../subtitles.js";
import { mapAssignment, mapDocument, mapMeeting } from "../apiMappers.js";
import { learningApi } from "../services/learningApi.js";
import { meetingsApi } from "../services/meetingsApi.js";
import { documentsApi } from "../services/documentsApi.js";

const repoRoot = path.resolve(process.cwd());

test("Subtitles parser parses WebVTT & SRT timestamps, strips HTML tags, and finds active cue", () => {
  const vtt = `WEBVTT

00:00:01.000 --> 00:00:04.000
<b>Welcome</b> to WISE!

00:00:05.500 --> 00:00:09.000
Second cue line
`;
  const cues = parseSubtitleCues(vtt);
  assert.equal(cues.length, 2);
  assert.equal(cues[0].text, "Welcome to WISE!");
  assert.equal(findActiveSubtitleText(cues, 2.5), "Welcome to WISE!");
  assert.equal(findActiveSubtitleText(cues, 4.5), "");
  assert.equal(findActiveSubtitleText(cues, 6.0), "Second cue line");
});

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

test("Frontend API services expose all new subtitle, multi-module staff access, meeting notes, document link, and monthly availability endpoints", () => {
  assert.equal(typeof learningApi.listSubtitles, "function");
  assert.equal(typeof learningApi.uploadSubtitle, "function");
  assert.equal(typeof learningApi.replaceSubtitle, "function");
  assert.equal(typeof learningApi.deleteSubtitle, "function");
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

  assert.equal(typeof documentsApi.createLink, "function");
});

test("UI components wire subtitles CC, multi-module staff dashboard, 4-tab meeting details, external document links, and monthly availability", () => {
  const playerSrc = fs.readFileSync(
    path.join(repoRoot, "src/components/learning/components/SecureVideoPlayer/SecureVideoPlayer.jsx"),
    "utf8",
  );
  assert.match(playerSrc, /availableSubtitles\.length > 0/);
  assert.match(playerSrc, /Subtitles \/ CC/);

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
  assert.match(staffAccessPanel, /Select learning modules/);
  assert.match(staffAccessPanel, /Select All/);
  assert.match(staffAccessPanel, /Clear Selection/);

  const meetingModal = fs.readFileSync(
    path.join(repoRoot, "src/components/meetings/components/MeetingDetailsModal/MeetingDetailsModal.jsx"),
    "utf8",
  );
  assert.match(meetingModal, /Meeting Information/);
  assert.match(meetingModal, /Meeting Notes/);
  assert.match(meetingModal, /Follow-up Tasks/);
  assert.match(meetingModal, /Homework/);

  const docsPanel = fs.readFileSync(
    path.join(repoRoot, "src/components/documents/StudentDocumentsPanel.jsx"),
    "utf8",
  );
  assert.match(docsPanel, /Add External Link/);
  assert.match(docsPanel, /Upload File/);

  const monthlyPanel = fs.readFileSync(
    path.join(repoRoot, "src/components/meetings/components/MonthlyAvailabilityPanel/MonthlyAvailabilityPanel.jsx"),
    "utf8",
  );
  assert.match(monthlyPanel, /Monthly Availability/);
  assert.match(monthlyPanel, /Generate Availability for This Month/);
});
