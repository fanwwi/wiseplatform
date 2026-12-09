# WISE Admissions Platform — Security & Approval Integrity Test Matrix

**Date:** 2026-12-09  
**Execution Policy:** All executed suites run hermetically (mocked Prisma/Redis/Storage/`fetch`) so zero rows in `wise_db` or uploaded storage files are modified. E2E integration suites targeting live PostgreSQL were not run against production data and remain documented for isolated CI/staging execution.

---

## 1. Automated Verification Inventory (Executed & Passing)

### 1.1 Backend Unit, Security & Duplicate-Approval Tests (`cd server && npm test`)
Runner: Jest (`6` suites passed / `6` total, `55` tests passed / `55` total, `0` failed, `0` skipped).

| Test Suite | Tests | Scope & Verified Guarantees | Mocked vs Real Boundaries |
| :--- | :---: | :--- | :--- |
| [duplicate-approval-prevention.spec.ts](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/server/src/modules/duplicate-approval-prevention.spec.ts) | `9` | **Atomic Duplicate & Concurrency Protection across 6 workflows:**<br>1. `AssignmentsService.createReview`: approves once, rejects repeat `APPROVED` and post-approval `REVISION_REQUIRED` (`ConflictException`), enforces `Promise.allSettled` single-winner atomicity with 1 review / 1 activityLog / 1 notification, blocks unauthorized reviewer (`ForbiddenException`), and verifies `summary.pendingReview` excludes `APPROVED` & `REVISION_REQUIRED`.<br>2. `DocumentsService.update`: concurrent `VERIFIED` race + post-verification `REJECTED` blocked.<br>3. `GoalsService.reviewGoal`: concurrent `COMPLETED` race + post-approval revision blocked (`1` history, `1` activityLog, `1` notification).<br>4. `RequestsService.review` & `resubmit`: concurrent approval race + post-approval student resubmit blocked.<br>5. `ApplicationsService`: atomic College List (`reviewCollegeList`), Requirement (`reviewRequirement`), and Readiness (`reviewReadiness` `READY_TO_SUBMIT`) locks.<br>6. `AcademicProfileService`: concurrent & repeat verification blocked on `updateAcademicRecord` and `updateTestScore`. | Real NestJS service classes with stateful atomic `updateMany` Prisma transaction mocks & mocked `OwnershipService` / `NotificationsService`. |
| [security-regression.spec.ts](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/server/src/modules/security-regression.spec.ts) | `14` | Auth timing/lockout & password vault clearing, Curator/Student RBAC, group ownership (`OwnershipService`), draft template isolation, Resource bookmark/scope isolation, Application internalNotes/`WAIVED` restrictions, confidential ActivityLog filtering (`notIn` + `studentId: null`), `SettingsService` group scoping, academic verified metric protection, S3 `headObject` validation. | Real NestJS services & `OwnershipService` with mocked Prisma/Jwt/Config/Storage. |
| [security-controls.spec.ts](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/server/src/common/security/security-controls.spec.ts) | `14` | CSPRNG password generator & credential vault `v2:` encryption, `@IsSafeHttpUrl` / `@IsSafeRelativeHref`, magic-byte validation + Content-Disposition sanitization, `SecurityRateLimiter` + Redis Lua path, `evaluateCsrfRequest`. | Pure unit tests + mocked Redis client. |
| [dev-mailbox.spec.ts](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/server/src/mail/dev-mailbox.spec.ts) | `8` | `validateEnvironment` prod safeguards, `DevMailController` RBAC guard, MIME-safe HTML sanitization. | Unit tests against `validateEnvironment` & mail services. |
| [goal-progress.util.spec.ts](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/server/src/common/utils/goal-progress.util.spec.ts) | `4` | Weighted milestone progress invariants & edge clamping. | Pure unit tests. |
| [test-score.util.spec.ts](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/server/src/common/utils/test-score.util.spec.ts) | `6` | Standardized test score normalization & validation bounds. | Pure unit tests. |

### 1.2 Frontend Unit & Static Safety Tests (`node --test src/lib/__tests__/*.test.mjs`)
Runner: Node built-in test runner (`5` files, `21` tests passed / `21` total, `0` failed, `0` skipped).

| Test File | Tests | Scope & Verified Controls | Notes |
| :--- | :---: | :--- | :--- |
| [duplicate-approval-frontend.test.mjs](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/src/lib/__tests__/duplicate-approval-frontend.test.mjs) | `3` | Preserves raw terminal status enums in mappers (`APPROVED`, `VERIFIED`, `COMPLETED`), asserts approval button hiding/locking across `AssignmentReviewModal.jsx`, `StudentRequestsPanel.jsx`, `StudentDocumentsPanel.jsx`, `StudentApplicationsPanel.jsx`, and `GoalsWorkspace.jsx`, and verifies `409 Conflict` propagation in `assignmentsApi`, `requestsApi`, and `applicationsApi`. | `fetch` mocked + real component source contract check. |
| [security-frontend.test.mjs](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/src/lib/__tests__/security-frontend.test.mjs) | `3` | URL sanitization (`toSafeExternalUrl`, `toSafeAppHref`, `toSafeDownloadUrl`), CSRF headers & cookies on `apiClient`, static scan for XSS sinks / leaked `NEXT_PUBLIC_` secrets across `src/`. | `fetch` mocked + static scan. |
| [phase3-services-and-mappers.test.mjs](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/src/lib/__tests__/phase3-services-and-mappers.test.mjs) | `8` | Academic/goal/application DTO mapping and student RBAC payload stripping. | `fetch` mocked. |
| [phase4-assignments.test.mjs](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/src/lib/__tests__/phase4-assignments.test.mjs) | `3` | Assignment mappers & submission/review API contract safety (`credentials: include`). | `fetch` mocked. |
| [phase5-final-completion.test.mjs](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/src/lib/__tests__/phase5-final-completion.test.mjs) | `4` | Groups, deadlines, issues, resources, notifications mappers. | Pure unit tests. |

### 1.3 Build & Lint Gates (Executed After Final Code Edits)

| Check Command | Purpose | Verified Result |
| :--- | :--- | :--- |
| `cd server && npm run typecheck` | TypeScript strict compilation across `server/src` | Passed (`0` errors) |
| `cd server && npm run build` | NestJS production bundle compilation (`nest build`) | Passed (`0` errors) |
| `cd server && npm test` | Jest backend security & duplicate-approval suites | Passed (`6/6` suites, `55/55` tests) |
| `node --test src/lib/__tests__/*.test.mjs` | Node frontend mapper, security & duplicate-approval suites | Passed (`5` files, `21/21` tests) |
| `npm run lint` | Frontend ESLint check | Passed (`0` errors, `4` pre-existing `@next/next/no-img-element` warnings) |
| `npm run build` | Next.js 16.4.5 App Router production build (`38` routes) | Passed (`38/38` static & dynamic routes) |

---

## 2. E2E Integration Specs (Isolated Test Database Required)

E2E suites under `server/test/` were **not executed** in this session to strictly preserve the existing clean PostgreSQL database (`wise_db`) and ADMIN account. Run them only against a dedicated ephemeral container before staging/CI release:
```powershell
docker run --name wise-test-pg -e POSTGRES_PASSWORD=testpass -e POSTGRES_DB=wise_e2e -p 5439:5432 -d postgres:16
$env:DATABASE_URL="postgresql://postgres:testpass@localhost:5439/wise_e2e?schema=public"
cd server
npx prisma migrate deploy
npm run test:e2e
```
