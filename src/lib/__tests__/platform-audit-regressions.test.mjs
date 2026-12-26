import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import { goalsApi } from "../services/goalsApi.js";
import { requestsApi } from "../services/requestsApi.js";
import { studentsApi } from "../services/studentsApi.js";

test("Modal supports stacked topmost Escape dismissal and ConfirmDialog prevents double clicks", () => {
  const adminUi = readFileSync(resolve("src/app/admin/components/AdminUI.jsx"), "utf8");
  assert.ok(adminUi.includes("activeModalStack"));
  assert.ok(adminUi.includes("e.defaultPrevented"));
  assert.ok(adminUi.includes("inFlightRef"));
  assert.ok(adminUi.includes("disabled={isBusy}"));

  const adminCss = readFileSync(resolve("src/app/admin/Admin.module.css"), "utf8");
  assert.ok(adminCss.includes("flex-shrink: 0;"));
  assert.ok(adminCss.includes("min-width: 36px;"));
});

test("WiseSelect and TargetCountryPicker stop Escape propagation and avoid z-index inversion over modals", () => {
  for (const rel of [
    "src/components/common/WiseSelect.jsx",
    "src/components/common/TargetCountryPicker.jsx",
  ]) {
    const src = readFileSync(resolve(rel), "utf8");
    assert.ok(src.includes("e.preventDefault();"), `${rel} must call e.preventDefault() on Escape`);
    assert.ok(src.includes("e.stopPropagation();"), `${rel} must call e.stopPropagation() on Escape`);
  }

  for (const cssRel of [
    "src/components/common/WiseSelect.module.css",
    "src/components/common/TargetCountryPicker.module.css",
  ]) {
    const css = readFileSync(resolve(cssRel), "utf8");
    assert.ok(!css.includes("z-index: 1400;"), `${cssRel} must not exceed modalOverlay z-index 1000`);
    assert.ok(css.includes("z-index: 200;"), `${cssRel} should use z-index: 200`);
  }
});

test("Critical & High modal/component regressions remain fixed", () => {
  // 1. DeleteModuleModal scopes confirmation per module ID and renders externalError
  const delMod = readFileSync(
    resolve("src/components/learning/components/DeleteModuleModal/DeleteModuleModal.jsx"),
    "utf8",
  );
  assert.ok(delMod.includes("confirmedModuleId === moduleTarget.id"));
  assert.ok(delMod.includes("externalError"));

  // 2. Mentor student onboarding passes correct TargetCountryPicker props
  const mentorStudents = readFileSync(resolve("src/app/mentor/students/page.jsx"), "utf8");
  assert.ok(mentorStudents.includes("values={form.targetCountries}"));
  assert.ok(mentorStudents.includes("extraCountries={targetCountries}"));
  assert.ok(!mentorStudents.includes("availableCountries={targetCountries}"));

  // 3. Admin template modal passes valid CategoryQuickCreateRow props
  const bankModals = readFileSync(
    resolve(
      "src/components/assignments/AdminAssignmentsWorkspace/components/AdminBankAndHistoryModals.jsx",
    ),
    "utf8",
  );
  assert.ok(bankModals.includes("onAdd={handleQuickCreateCategory}"));
  assert.ok(!bankModals.includes("onCreated={"));

  // 4. Admin edit student assignment initializes raw enum priority
  const adminAssign = readFileSync(
    resolve("src/components/assignments/AdminAssignmentsWorkspace/AdminAssignmentsWorkspace.jsx"),
    "utf8",
  );
  assert.ok(adminAssign.includes('priority: item.rawPriority || "MEDIUM"'));

  // 5. CurriculumGroupsPanel obeys @Max(100) limit validation
  const currGroups = readFileSync(
    resolve("src/components/learning/components/CurriculumGroupsPanel/CurriculumGroupsPanel.jsx"),
    "utf8",
  );
  assert.ok(currGroups.includes('studentsApi.list({ status: "ACTIVE", limit: 100 })'));
  assert.ok(!currGroups.includes("limit: 200"));

  // 6. StudentDeadlinesPanel enforces role ownership, renders modalError, and confirms archive
  const stuDeadlines = readFileSync(
    resolve("src/components/deadlines/StudentDeadlinesPanel.jsx"),
    "utf8",
  );
  assert.ok(stuDeadlines.includes("canManageDeadline"));
  assert.ok(stuDeadlines.includes("modalError"));
  assert.ok(stuDeadlines.includes("ConfirmDialog"));

  // 7. ResourcesWorkspace catches archiveCategory errors and guards Reader modal buttons
  const resources = readFileSync(
    resolve("src/components/resources/ResourcesWorkspace.jsx"),
    "utf8",
  );
  assert.ok(resources.includes("Failed to archive category."));
  assert.ok(resources.includes("disabled={busy}"));

  // 8. AssignmentDistributionWizard resets goal linkage on student toggle
  const wizard = readFileSync(
    resolve("src/components/assignments/AssignmentDistributionWizard.jsx"),
    "utf8",
  );
  assert.ok(wizard.includes("resetGoalLinkage()"));

  // 9. StudentSupportTeamCard avoids 404 /admin/curators/:id link
  const supportCard = readFileSync(
    resolve("src/components/common/StudentSupportTeamCard.jsx"),
    "utf8",
  );
  assert.ok(!supportCard.includes("/admin/curators/${"));

  // 10. Orphaned CSS module files stay removed
  for (const deadFile of [
    "src/app/student/StudentProfile.module.css",
    "src/app/student/profile/Profile.module.css",
    "src/app/student/universities/AddUniversityModal/AddUniversityModal.module.css",
    "src/components/meetings/GoogleCalendarConnectCard.module.css",
  ]) {
    assert.equal(existsSync(resolve(deadFile)), false, `${deadFile} should be removed`);
  }
});

test("Frontend API services omit non-whitelisted DTO properties rejected by ValidationPipe", async () => {
  const originalFetch = globalThis.fetch;
  const captured = [];

  globalThis.fetch = async (url, options = {}) => {
    captured.push({
      url: String(url),
      method: options.method || "GET",
      body: options.body ? JSON.parse(options.body) : null,
    });
    return {
      ok: true,
      status: 200,
      headers: new Headers({ "content-type": "application/json" }),
      json: async () => ({ id: "x-1" }),
      text: async () => JSON.stringify({ id: "x-1" }),
    };
  };

  try {
    await requestsApi.resubmit("req-1", {
      title: "Should Not Be Sent",
      description: "Updated request",
      links: [{ label: "Doc", url: "https://example.com" }],
    });
    assert.equal("title" in captured[0].body, false);
    assert.equal(captured[0].body.description, "Updated request");

    await goalsApi.updateMilestone("g-1", "m-1", {
      title: "Draft",
      status: "SHOULD_NOT_BE_SENT",
      isCompleted: true,
    });
    assert.equal("status" in captured[1].body, false);
    assert.equal(captured[1].body.isCompleted, true);

    await studentsApi.listGroups({ includeArchived: true, search: "Fall" });
    assert.equal(captured[2].url.includes("includeArchived"), false);
    assert.equal(captured[2].url.includes("search=Fall"), true);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
