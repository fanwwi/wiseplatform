import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  mapAssignment,
  mapGoal,
  mapGoalMilestone,
  mapStudentRequest,
  mapStudentRequestCategory,
} from "../apiMappers.js";
import {
  MAX_ASSIGNMENT_SUBMISSION_FILE_SIZE_BYTES,
  validateAssignmentSubmissionFile,
} from "../services/documentsApi.js";

test("mapGoalMilestone & mapGoal preserve milestone review status, sequential locking, and checklist", () => {
  const mappedGoal = mapGoal({
    id: "goal-1",
    studentId: "stu-1",
    title: "Complete Common App",
    requireSequential: true,
    progressPercent: 50,
    status: "IN_PROGRESS",
    milestones: [
      {
        id: "ms-1",
        goalId: "goal-1",
        title: "Draft Essay",
        status: "APPROVED",
        isCompleted: true,
        isLocked: false,
        curatorFeedback: "Strong hook!",
        assignments: [
          {
            id: "assign-1",
            title: "Outline",
            status: "APPROVED",
            checklistItems: [
              { id: "chk-1", title: "Thesis statement", isCompleted: true },
            ],
          },
        ],
        reviews: [
          {
            id: "rev-1",
            action: "APPROVED",
            previousStatus: "SUBMITTED",
            newStatus: "APPROVED",
            feedback: "Strong hook!",
          },
        ],
      },
      {
        id: "ms-2",
        goalId: "goal-1",
        title: "Final Review",
        status: "NOT_STARTED",
        isCompleted: false,
        isLocked: true,
      },
    ],
  });

  assert.equal(mappedGoal.requireSequential, true);
  assert.equal(mappedGoal.progress, 50);
  assert.equal(mappedGoal.milestones[0].rawStatus, "APPROVED");
  assert.equal(mappedGoal.milestones[0].isApproved, true);
  assert.equal(mappedGoal.milestones[0].assignments[0].checklistItems.length, 1);
  assert.equal(mappedGoal.milestones[0].reviews[0].rawAction, "APPROVED");
  assert.equal(mappedGoal.milestones[1].isLocked, true);
});

test("mapAssignment maps milestone linkage, instructions, submission requirements, and checklist items", () => {
  const mapped = mapAssignment({
    id: "a-1",
    title: "Draft Essay",
    status: "IN_PROGRESS",
    goal: { id: "g-1", title: "Ivy League" },
    milestone: { id: "m-1", title: "Step 1", status: "IN_PROGRESS", dueAt: "2026-12-20T00:00:00Z" },
    instructions: "Write 650 words",
    submissionRequirements: "Share Google Doc link",
    checklistItems: [{ id: "c-1", title: "Proofread", isCompleted: false }],
  });

  assert.equal(mapped.goalId, "g-1");
  assert.equal(mapped.milestoneId, "m-1");
  assert.equal(mapped.milestoneTitle, "Step 1");
  assert.equal(mapped.instructions, "Write 650 words");
  assert.equal(mapped.submissionRequirements, "Share Google Doc link");
  assert.equal(mapped.checklistItems[0].isCompleted, false);
});

test("mapStudentRequest & mapStudentRequestCategory map DB category metadata", () => {
  const cat = mapStudentRequestCategory({
    id: "cat-1",
    nameEn: "Documents",
    nameRu: "Документы",
    color: "#0ea5e9",
    isActive: true,
    _count: { requests: 4 },
  });
  assert.equal(cat.requestsCount, 4);

  const req = mapStudentRequest({
    id: "req-1",
    studentId: "stu-1",
    title: "Check passport",
    categoryId: "cat-1",
    category: { id: "cat-1", nameEn: "Documents", nameRu: "Документы", color: "#0ea5e9", isActive: true },
    status: "PENDING_REVIEW",
    links: [{ title: "Drive", url: "https://drive.google.com/file/d/123" }],
  });
  assert.equal(req.categoryId, "cat-1");
  assert.equal(req.category.nameRu, "Документы");
  assert.equal(req.links.length, 1);
});

test("validateAssignmentSubmissionFile strictly enforces 5 MB limit and allowed extensions", () => {
  const oversized = validateAssignmentSubmissionFile({
    name: "big.pdf",
    size: MAX_ASSIGNMENT_SUBMISSION_FILE_SIZE_BYTES + 1,
  });
  assert.equal(oversized.valid, false);
  assert.equal(oversized.code, "FILE_TOO_LARGE");

  const badExt = validateAssignmentSubmissionFile({
    name: "malware.exe",
    size: 1024,
  });
  assert.equal(badExt.valid, false);
  assert.equal(badExt.code, "UNSUPPORTED_TYPE");

  const valid = validateAssignmentSubmissionFile({
    name: "essay.pdf",
    size: MAX_ASSIGNMENT_SUBMISSION_FILE_SIZE_BYTES,
  });
  assert.equal(valid.valid, true);
});

test("StudentRequestsPanel enforces link-only submissions without file upload inputs", () => {
  const panelSource = fs.readFileSync(
    path.resolve(process.cwd(), "src/components/requests/StudentRequestsPanel.jsx"),
    "utf8",
  );
  assert.equal(
    panelSource.includes('type="file"'),
    false,
    "StudentRequestsPanel must not render a file upload input",
  );
  assert.ok(
    panelSource.includes(
      "Direct file uploads are not supported for student requests.",
    ),
  );
});
