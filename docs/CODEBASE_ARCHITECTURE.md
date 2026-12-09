# WISE Admissions Platform — Codebase Architecture

**Last Updated:** 2026-12-09

## 1. Overview

WISE is a two-tier modular web application consisting of:
- **Frontend (`src/`)**: Next.js App Router (`React`) with CSS Modules (`Admin.module.css`, per-component `*.module.css`), centralized theme variables (`--wise-*`), role-based shells (`ADMIN`, `CURATOR`, `STUDENT`), and a typed/structured service client layer (`src/lib/apiClient.js`, `src/lib/services/*.js`, `src/lib/apiMappers.js`).
- **Backend (`server/src/`)**: NestJS modular monolith backed by PostgreSQL via Prisma (`server/prisma/schema.prisma`), optional Redis/BullMQ integration (`server/src/redis/`), pluggable S3/local private file storage (`server/src/storage/`), and defense-in-depth security middleware (`csrf.middleware.ts`, `security-rate-limiter.service.ts`, global validation/RBAC/ownership guards).

---

## 2. Frontend Modular Architecture (`src/`)

### 2.1 Application Shells & Navigation
- **Admin Shell**: [AdminShell.jsx](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/src/app/admin/components/AdminShell.jsx)
- **Curator Shell**: [CuratorShell.jsx](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/src/app/curator/components/CuratorShell.jsx)
- **Student Header**: [Header.jsx](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/src/app/student/dashboard/components/Header.jsx)
- **Shared Unread Notification Polling Hook**: [useUnreadNotifications.js](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/src/hooks/useUnreadNotifications.js)

### 2.2 Shared UI Primitives (`src/components/common/` & `src/app/admin/components/`)
Each substantial shared primitive owns its own CSS Module to eliminate duplicate inline styling and central CSS leakage:
- [NotificationBellLink.jsx](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/src/components/common/NotificationBellLink.jsx) + `NotificationBellLink.module.css`
- [LogoutConfirmModal.jsx](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/src/components/common/LogoutConfirmModal.jsx) + `LogoutConfirmModal.module.css`
- [PaginationBar.jsx](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/src/components/common/PaginationBar.jsx) + `PaginationBar.module.css`
- [FeedbackBanner.jsx](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/src/components/common/FeedbackBanner.jsx) + `FeedbackBanner.module.css`
- [WiseSelect.jsx](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/src/components/common/WiseSelect.jsx) + `WiseSelect.module.css`
- [LanguageSwitcher.jsx](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/src/components/common/LanguageSwitcher.jsx) + `LanguageSwitcher.module.css`
- [ThemeToggle.jsx](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/src/components/common/ThemeToggle.jsx)
- [AdminUI.jsx](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/src/app/admin/components/AdminUI.jsx) + `AdminUI.module.css` (`Modal`, `ConfirmDialog`, `StatusBadge`, `ProgressBar`)

### 2.3 Feature Component Modules
- **Goals Workspace (`src/components/goals/`)**:
  - [GoalsWorkspace.jsx](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/src/components/goals/GoalsWorkspace.jsx), [GoalModals.jsx](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/src/components/goals/GoalModals.jsx), `GoalsWorkspace.module.css`
  - Shared by thin route wrappers [admin/goals/page.jsx](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/src/app/admin/goals/page.jsx) (`role="admin"`) and [curator/goals/page.jsx](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/src/app/curator/goals/page.jsx) (`role="curator"`).
- **Assignments Modules (`src/components/assignments/`)**:
  - [AssignmentReviewModal.jsx](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/src/components/assignments/AssignmentReviewModal.jsx) + `AssignmentModals.module.css`
  - [AssignmentHistoryModal.jsx](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/src/components/assignments/AssignmentHistoryModal.jsx)
  - [AssignmentTemplateGrid.jsx](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%20%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/src/components/assignments/AssignmentTemplateGrid.jsx) + `AssignmentTemplateGrid.module.css`
  - [CategoryQuickCreateRow.jsx](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/src/components/assignments/CategoryQuickCreateRow.jsx)
- **Student Detail & Workflow Panels (`src/components/phase3/`, `phase4/`, `phase5/`)**:
  - [AcademicProfilePanel.jsx](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/src/components/phase3/AcademicProfilePanel.jsx)
  - [StudentGoalsPanel.jsx](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/src/components/phase3/StudentGoalsPanel.jsx)
  - [StudentApplicationsPanel.jsx](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/src/components/phase3/StudentApplicationsPanel.jsx)
  - [StudentAssignmentsPanel.jsx](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/src/components/phase4/StudentAssignmentsPanel.jsx)
  - [StudentDocumentsPanel.jsx](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/src/components/phase5/StudentDocumentsPanel.jsx)
  - [StudentRequestsPanel.jsx](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/src/components/phase5/StudentRequestsPanel.jsx)

### 2.4 Data & Service Layer (`src/lib/`)
- [apiClient.js](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/src/lib/apiClient.js): Unified HTTP transport (`credentials: "include"`, `X-Requested-With: WISE-Web`, blob downloads via `downloadBlob`).
- [payloadUtils.js](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/src/lib/payloadUtils.js): Shared `cleanPayload`, `toIsoDate`, `defaultDatePlusDays`.
- [urlSafety.js](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/src/lib/urlSafety.js): `toSafeExternalUrl`, `toSafeAppHref`, `toSafeDownloadUrl`.
- `src/lib/services/*.js`: Resource-specific API facades (`academicProfileApi`, `activityLogsApi`, `applicationsApi`, `assignmentsApi`, `curatorsApi`, `deadlinesApi`, `documentsApi`, `goalsApi`, `issuesApi`, `notificationsApi`, `reportsApi`, `requestsApi`, `resourcesApi`, `settingsApi`, `studentsApi`, `universitiesApi`).

---

## 3. Backend Modular Architecture (`server/src/`)

### 3.1 Cross-Cutting Core (`server/src/common/`)
- **Constants**: [prisma-selects.ts](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/server/src/common/constants/prisma-selects.ts) (`SAFE_USER_SELECT`)
- **Security Middleware & Services**:
  - [csrf.middleware.ts](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/server/src/common/security/csrf.middleware.ts) (`evaluateCsrfRequest`)
  - [security-rate-limiter.service.ts](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/server/src/common/security/security-rate-limiter.service.ts) (atomic Redis Lua sliding window + bounded memory fallback)
  - [ownership.service.ts](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/server/src/common/services/ownership.service.ts) (`assertCanReadStudent`, `assertCanWriteStudent`, `assertHasActivePrimaryStudents`, `assertCanAccessAssignment`, `getAssignedStudentRoleMap`)
- **Shared Utilities**:
  - [file-validation.util.ts](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/server/src/common/utils/file-validation.util.ts) (`MIME_BY_EXTENSION`, `assertFilenameMatchesMimeType`, `assertBufferMatchesMimeType`)
  - [csv.util.ts](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/server/src/common/utils/csv.util.ts) (formula-injection safe CSV cell escaping)
  - [overdue.util.ts](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/server/src/common/utils/overdue.util.ts)

### 3.2 Domain Module Decomposition
- **Assignments Module (`server/src/modules/assignments/`)**:
  - [assignments.controller.ts](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/server/src/modules/assignments/assignments.controller.ts) delegates cleanly to:
    - [assignment-categories.service.ts](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/server/src/modules/assignments/assignment-categories.service.ts) (category CRUD)
    - [assignment-templates.service.ts](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/server/src/modules/assignments/assignment-templates.service.ts) (template library CRUD, versioning, visibility isolation)
    - [assignments.service.ts](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/server/src/modules/assignments/assignments.service.ts) (assigned tasks, batch distribution, atomic reviews & comments, audit history)
- **Students Module (`server/src/modules/students/`)**:
  - [students.controller.ts](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/server/src/modules/students/students.controller.ts) delegates group operations directly to [student-groups.service.ts](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/server/src/modules/students/student-groups.service.ts), while [students.service.ts](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/server/src/modules/students/students.service.ts) retains backward-compatible facade methods alongside student lifecycle and curator assignment logic.
  - [academic-profile.service.ts](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/server/src/modules/students/academic-profile.service.ts) manages schools, GPAs/transcripts, standardized test scores, activities, and atomic verification transitions.
- **Storage (`server/src/storage/`)**:
  - [storage.interface.ts](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/server/src/storage/storage.interface.ts), [storage.service.ts](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/server/src/storage/storage.service.ts), and [s3-storage.provider.ts](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/server/src/storage/s3-storage.provider.ts) expose `getObjectPrefixBytes` for server-side magic-byte inspection of direct S3 presigned uploads.
