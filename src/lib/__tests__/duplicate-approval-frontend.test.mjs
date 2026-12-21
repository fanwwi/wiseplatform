import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

import {
  mapAssignment,
  mapDocument,
  mapGoal,
  mapStudentRequest,
} from "../apiMappers.js";
import { assignmentsApi } from "../services/assignmentsApi.js";
import { applicationsApi } from "../services/applicationsApi.js";
import { requestsApi } from "../services/requestsApi.js";

describe("Frontend Duplicate Approval Prevention & Pending Queue Integrity", () => {
  it("preserves rawStatus / rawVerificationStatus across mappers so UI locks approved items reliably", () => {
    const assignment = mapAssignment({
      id: "a-1",
      title: "Personal Statement",
      status: "APPROVED",
      priority: "HIGH",
    });
    assert.equal(assignment.rawStatus, "APPROVED");

    const doc = mapDocument({
      id: "d-1",
      title: "Passport Scan",
      verificationStatus: "VERIFIED",
      fileSizeBytes: 2048,
    });
    assert.equal(doc.rawVerificationStatus, "VERIFIED");

    const goal = mapGoal({
      id: "g-1",
      title: "Submit MIT EA",
      status: "COMPLETED",
      stage: "APPLICATIONS",
      priority: "HIGH",
      weight: 30,
    });
    assert.equal(goal.rawStatus, "COMPLETED");

    const req = mapStudentRequest({
      id: "r-1",
      title: "Review Essay",
      status: "APPROVED",
      requestType: "ESSAY_REVIEW",
    });
    assert.equal(req.rawStatus, "APPROVED");
  });

  it("hides and locks approval UI controls on already-approved entities across components", () => {
    const root = process.cwd();

    const reviewModal = fs.readFileSync(
      path.join(root, "src/components/assignments/AssignmentReviewModal.jsx"),
      "utf8",
    );
    assert.match(reviewModal, /isAlreadyApproved/);
    assert.match(reviewModal, /canReview && !isAlreadyApproved/);

    const requestsPanel = fs.readFileSync(
      path.join(root, "src/components/requests/StudentRequestsPanel.jsx"),
      "utf8",
    );
    assert.match(requestsPanel, /item\.rawStatus !== "APPROVED"/);

    const docsPanel = fs.readFileSync(
      path.join(root, "src/components/documents/StudentDocumentsPanel.jsx"),
      "utf8",
    );
    assert.match(docsPanel, /doc\.rawVerificationStatus !== "VERIFIED"/);

    const appsPanel = fs.readFileSync(
      path.join(root, "src/components/applications/StudentApplicationsPanel.jsx"),
      "utf8",
    );
    assert.match(appsPanel, /collegeListInfo\?\.collegeListStatus !== "APPROVED"/);

    const goalsWorkspace = fs.readFileSync(
      path.join(root, "src/components/goals/GoalsWorkspace.jsx"),
      "utf8",
    );
    assert.match(goalsWorkspace, /goal\.rawStatus === "COMPLETED"/);
  });

  it("propagates backend 409 Conflict errors cleanly from approval service calls", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () => ({
      ok: false,
      status: 409,
      headers: new Headers({ "content-type": "application/json" }),
      json: async () => ({
        statusCode: 409,
        message: "This item has already been approved.",
      }),
      text: async () => '{"message":"This item has already been approved."}',
    });

    try {
      await assert.rejects(
        () =>
          assignmentsApi.createReview("a-1", {
            decision: "APPROVED",
            feedback: "Second click",
          }),
        /already been approved/i,
      );

      await assert.rejects(
        () =>
          requestsApi.review("r-1", {
            decision: "APPROVED",
            feedback: "Second click",
          }),
        /already been approved/i,
      );

      await assert.rejects(
        () =>
          applicationsApi.reviewCollegeList("stu-1", {
            decision: "APPROVED",
            feedback: "Second click",
          }),
        /already been approved/i,
      );
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
