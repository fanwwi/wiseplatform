# WISE Admissions Platform — Refactoring & Technical Debt Removal Report

**Date:** 2026-12-09

## 1. Refactoring Scope & Objectives
- Modularize duplicated frontend pages, modals, and utility logic into reusable components with dedicated CSS Modules.
- Decompose oversized NestJS services into focused sub-services while maintaining public controller routes, DTO contracts, and constructor compatibility (`@Optional()` fallbacks on facades).
- Eliminate duplicated helpers, N+1 database queries, dead code blocks, and inconsistent error/status handling without modifying visual UI design or Prisma schema.

---

## 2. Frontend Refactoring & Extracted Components

### 2.1 Shared Payload & HTTP Service Layer
- Created [payloadUtils.js](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/src/lib/payloadUtils.js) exporting `cleanPayload`, `toIsoDate`, and `defaultDatePlusDays`.
- Replaced duplicated local helpers across 14 service modules under `src/lib/services/` and routed `reportsApi.exportCsv` through `apiRequest`.

### 2.2 Navigation Shells & Common Primitives
- Extracted [useUnreadNotifications.js](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/src/hooks/useUnreadNotifications.js) and integrated it across `AdminShell.jsx`, `CuratorShell.jsx`, and `student/dashboard/components/Header.jsx`.
- Extracted shared primitives with dedicated CSS Modules:
  - `NotificationBellLink.jsx` + `NotificationBellLink.module.css`
  - `LogoutConfirmModal.jsx` + `LogoutConfirmModal.module.css`
  - `PaginationBar.jsx` + `PaginationBar.module.css`
  - `FeedbackBanner.jsx` + `FeedbackBanner.module.css`
- Extracted `ConfirmDialog` styling out of inline styles in `AdminUI.jsx` into `AdminUI.module.css`.
- Fixed broken `.badgeAmber` class reference in `StudentApplicationsPanel.jsx` -> `.badgeWarning`, defined `.toggleRow`, and removed duplicate CSS rules in `Admin.module.css`.
- Added missing status badge tones (`DRAFT`, `PUBLISHED`, `PARTIAL`, `SUBMITTED`, `UNDER_REVIEW`, `REVISION_REQUIRED`) and RU/EN translations in `src/i18n/translations.js`.

### 2.3 Goals Workspace Unification
- Extracted [GoalsWorkspace.jsx](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/src/components/goals/GoalsWorkspace.jsx), [GoalModals.jsx](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/src/components/goals/GoalModals.jsx), and `GoalsWorkspace.module.css`.
- Replaced ~1,800 lines of duplicated page logic across `src/app/admin/goals/page.jsx` and `src/app/curator/goals/page.jsx` with thin role-configured wrappers (`role="admin"` / `role="curator"`).

### 2.4 Assignments Modal & Grid Consolidation
- Extracted `AssignmentReviewModal.jsx` (+ `AssignmentModals.module.css`), `AssignmentHistoryModal.jsx`, `AssignmentTemplateGrid.jsx` (+ `AssignmentTemplateGrid.module.css`), and `CategoryQuickCreateRow.jsx`.
- Reused across `admin/assignments/page.jsx`, `curator/assignments/page.jsx`, `StudentAssignmentsPanel.jsx`, and `AssignmentDistributionWizard.jsx`.
- Replaced native `window.confirm` calls with `<ConfirmDialog>` and ensured safe external/download URL attributes (`toSafeDownloadUrl`, `rel="noopener noreferrer"`).

### 2.5 Dead Code Removal
- Removed dead `"notes"` tab code from `admin/students/[id]/page.jsx` and `curator/students/[id]/page.jsx`.
- Removed dead catalog/create-university modal blocks in `StudentApplicationsPanel.jsx`.
- Removed unused `activities` API fetches in `admin/dashboard/page.jsx`, `curator/dashboard/page.jsx`, and `student/dashboard/page.jsx`.

---

## 3. Backend Refactoring & N+1 Eliminations

### 3.1 Common Utilities & Ownership Helpers
- Created `server/src/common/constants/prisma-selects.ts` (`SAFE_USER_SELECT`).
- Created `server/src/common/utils/csv.util.ts` and `server/src/common/utils/overdue.util.ts`.
- Added `OwnershipService.assertHasActivePrimaryStudents` to centralize primary-curator resource/group publication checks (reused in `ResourcesService` and `StudentGroupsService`).

### 3.2 Assignments Decomposition & Batch Optimization
- Extracted `AssignmentCategoriesService` (`assignment-categories.service.ts`) and `AssignmentTemplatesService` (`assignment-templates.service.ts`) from `AssignmentsService` and registered them in `AssignmentsModule`.
- Eliminated per-student N+1 queries inside `AssignmentsService.resolveDistributionPlan` and `distributeAssignment` by pre-fetching `getAssignedStudentRoleMap`, batching goal validations, and using `createMany` for notifications and activity logs.

### 3.3 Student Groups Extraction & Query Optimization
- Extracted `StudentGroupsService` (`student-groups.service.ts`) from `StudentsService` and wired it into `StudentsModule` and `StudentsController`.
- Replaced sequential per-student membership inserts in `addGroupMembers` with batch queries.
- Fixed an accidental return wrapper around `removeSecondaryCurator` (`return updated;`).

---

## 4. Duplicate Approval Prevention & Pending Queue Accuracy
- **Atomic Conditional Locking**: Added prechecks + atomic conditional `tx.<model>.updateMany({ where: { id, archivedAt: null, status: { not: TERMINAL_STATUS } }, ... })` inside `$transaction` across all approval/verification flows (`AssignmentsService.createReview`, `DocumentsService.update`, `GoalsService.reviewGoal`, `RequestsService.review` & `resubmit`, `ApplicationsService.reviewCollegeList` / `reviewRequirement` / `reviewReadiness`, `AcademicProfileService.updateAcademicRecord` & `updateTestScore`).
- **Pending Review Summary Consistency**: Updated `AssignmentsService.findAll` `summary.pendingReview` to count `SUBMITTED + UNDER_REVIEW` (excluding `REVISION_REQUIRED` and `APPROVED`, aligning with `ReportsService.getAnalytics`).
- **Frontend UI Locking & Sync**: Updated `AssignmentReviewModal.jsx`, `admin/assignments/page.jsx`, `curator/assignments/page.jsx`, `StudentAssignmentsPanel.jsx`, `StudentRequestsPanel.jsx`, `StudentDocumentsPanel.jsx`, `StudentApplicationsPanel.jsx`, `GoalsWorkspace.jsx`, `StudentGoalsPanel.jsx`, and `AcademicProfilePanel.jsx` to hide/disable approval controls once approved, display locked indicators, and reload stale UI state on `409 Conflict`.
