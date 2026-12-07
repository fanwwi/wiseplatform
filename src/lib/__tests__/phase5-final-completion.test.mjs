import assert from "node:assert/strict";
import { describe, it, mock } from "node:test";

import {
  mapDeadline,
  mapDocument,
  mapIssue,
  mapNotification,
  mapNotificationBroadcast,
  mapResource,
  mapStudentGroup,
  mapAssignmentTemplate,
  normalizePaginatedResponse,
} from "../apiMappers.js";
import { getInitials, formatFileSize } from "../formatters.js";

describe("Phase 5 — Final Platform Completion Mappers & Helpers", () => {
  it("maps StudentGroup with active memberships cleanly", () => {
    const mapped = mapStudentGroup({
      id: "grp-1",
      name: "Fall 2027 STEM",
      description: "US & UK CS applicants",
      memberships: [
        {
          id: "m-1",
          studentId: "stu-1",
          leftAt: null,
          student: {
            id: "stu-1",
            targetCountry: "USA",
            user: { fullName: "Amina Nurlan", email: "amina@test.com", initials: "AN" },
          },
        },
        {
          id: "m-2",
          studentId: "stu-2",
          leftAt: "2026-01-01T00:00:00.000Z",
          student: {
            id: "stu-2",
            user: { fullName: "Left Student", email: "left@test.com" },
          },
        },
      ],
    });
    assert.equal(mapped.id, "grp-1");
    assert.equal(mapped.members.length, 1);
    assert.equal(mapped.members[0].studentName, "Amina Nurlan");
  });

  it("maps Deadline preserving initialDate, rescheduleCount, and history", () => {
    const dl = mapDeadline({
      id: "dl-1",
      studentId: "stu-1",
      title: "MIT EA Deadline",
      category: "Application",
      initialDueAt: "2026-11-01T23:59:59.000Z",
      currentDueAt: "2026-11-10T23:59:59.000Z",
      rescheduleCount: 1,
      isCompleted: false,
      history: [
        {
          id: "h-1",
          previousDueAt: "2026-11-01T23:59:59.000Z",
          newDueAt: "2026-11-10T23:59:59.000Z",
          reason: "Portal extension",
          changedBy: { fullName: "Curator One" },
        },
      ],
    });
    assert.equal(dl.initialDate, "2026-11-01");
    assert.equal(dl.date, "2026-11-10");
    assert.equal(dl.rescheduleCount, 1);
    assert.equal(dl.history[0].reason, "Portal extension");
  });

  it("maps Issue, Document, Resource, Notification, Broadcast, and enriched AssignmentTemplate", () => {
    const issue = mapIssue({
      id: "iss-1",
      studentId: "stu-1",
      category: "MISSED_MEETING",
      severity: "HIGH",
      status: "OPEN",
      title: "Missed check-in",
      nextAction: "Call parents",
      reportedBy: { fullName: "Curator A" },
    });
    assert.equal(issue.category, "Missed Meeting");
    assert.equal(issue.severity, "High");
    assert.equal(issue.nextAction, "Call parents");

    const doc = mapDocument({
      id: "doc-1",
      title: "Transcript",
      originalFileName: "transcript.pdf",
      fileSizeBytes: 2048,
      verificationStatus: "VERIFIED",
      storageProvider: "metadata-only",
      hasBinaryObject: false,
    });
    assert.equal(doc.verificationStatus, "Verified");
    assert.equal(doc.fileSizeBytes, 2048);
    assert.equal(doc.hasBinaryObject, false);

    const res = mapResource({
      id: "res-1",
      title: "Essay Guide",
      resourceType: "GUIDE",
      language: "ru",
      audienceType: "GROUP",
      targetGroup: { id: "grp-1", name: "STEM" },
      isBookmarked: true,
    });
    assert.equal(res.targetGroupName, "STEM");
    assert.equal(res.isBookmarked, true);

    const notif = mapNotification({
      id: "n-1",
      eventType: "DEADLINE_REMINDER",
      title: "Due soon",
      message: "24h remaining",
      isRead: false,
      emailStatus: "MEMORY",
    });
    assert.equal(notif.emailStatus, "MEMORY");
    assert.equal(notif.isRead, false);

    const bc = mapNotificationBroadcast({
      id: "bc-1",
      title: "Cohort update",
      message: "Hello all",
      recipientScope: "ALL_STUDENTS",
      totalRecipients: 12,
    });
    assert.equal(bc.totalRecipients, 12);

    const tpl = mapAssignmentTemplate({
      id: "tpl-1",
      title: "Common App Draft",
      titleRu: "Черновик Common App",
      targetCountries: ["USA"],
      educationLevels: ["UNDERGRAD"],
      estimatedMinutes: 60,
      checklist: ["Hook", "Body", "Conclusion"],
    });
    assert.equal(tpl.titleRu, "Черновик Common App");
    assert.equal(tpl.checklist.length, 3);
  });

  it("normalizes paginated responses with items OR data keys and formats initials/sizes", () => {
    const norm = normalizePaginatedResponse(
      { items: [{ id: "1" }, { id: "2" }], meta: { page: 1, limit: 20, total: 2, totalPages: 1 } },
      (x) => x.id,
    );
    assert.deepEqual(norm.data, ["1", "2"]);
    assert.equal(getInitials("Alina Bekova"), "AB");
    assert.equal(formatFileSize(1024 * 1024), "1.0 MB");
  });
});
