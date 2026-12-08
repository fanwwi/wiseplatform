# WISE Admissions Platform — Stage B Prioritized Plan & Final Test Plan

**Date:** 2026-12-08  
**Baseline Commit:** `56f4b91` (`main`)

---

## 1. Stage B — Prioritized Gap Closure Plan (P0 → P3)

### P0 — Critical Security, Data Integrity & Core RBAC
| ID | Issue | Root Cause | Affected Files | Risk | Minimal Safe Fix | Regression Test |
|---|---|---|---|---|---|---|
| P0-1 | Former Primary Curator can restore/delete reassigned students & access `/archive` | Missing `isActive: true` on `curatorStudentAssignment` queries | `server/src/modules/students/students.service.ts`, `server/src/modules/archive/archive.service.ts` | High (unauthorized delete/restore) | Add `isActive: true` check (keeping active assignment intact on student archive so active Primary Curator retains restore access) | New E2E test: reassign student, verify former Primary Curator gets `403` on restore/delete/archive |
| P0-2 | `DELETE /archive/:cat/:id` hard-deletes active rows; any Curator restores `groups`; goal restore/delete leaves stale progress | Missing `archivedAt !== null` guard, missing `ADMIN` check on `groups`, missing `recalculateStudentGoalProgress` | `server/src/modules/archive/archive.service.ts` | Critical (live data deletion) | Require `archivedAt !== null` on all permanent deletes; restrict `groups` list/restore/delete to `ADMIN`; recalculate `cachedProgressPercent` on goal restore/delete | New E2E test: `400` on deleting active record via `/archive`, `403` for Curator on `/archive/groups/:id/restore` |
| P0-3 | Arbitrary `storageKey` IDOR, unvalidated `/documents/upload`, cross-student `documentId` on `Resources`, unvalidated submission attachments | Missing prefix validation, inline `@Body()` type, missing `documentId` ownership check | `server/src/modules/documents/documents.service.ts`, `documents.controller.ts`, `documents.dto.ts`, `submissions.dto.ts`, `submissions.service.ts`, `resources.service.ts` | Critical (cross-tenant file access) | Scope `storageKey` to `private/students/${studentId}/`; add `UploadDocumentDto`; validate submission attachment MIME/size/key; verify resource `documentId` ownership; add stream `.on('error')` + orphan cleanup | New E2E tests: `400` on foreign `storageKey` / invalid MIME / oversized attachment / foreign `documentId` |
| P0-4 | Staff-only data leaks to Student & Curator (`internalNotes`, `attentionReason`, staff `activity-logs`, unassigned students in distribution batches) | Missing role-based field/row filtering | `server/src/modules/students/students.service.ts`, `activity-logs.service.ts`, `assignments.service.ts`, `issues.service.ts` | High (confidentiality breach) | Strip `internalNotes`/`attentionReason` for `STUDENT`; exclude staff-only actions from `activity-logs` for `STUDENT`; filter `batch.assignments` for `CURATOR` | New E2E assertions verifying zero leak for Student & Curator |
| P0-5 | Missing auth rate limiting, CSRF `Origin` guard, prod cookie/Swagger hardening, refresh token race, expired invitation rollback | No throttling/CSRF middleware; non-atomic refresh update; `GoneException` inside `$transaction` | `server/src/main.ts`, `env.validation.ts`, `auth.service.ts`, `auth.controller.ts`, `invitations.service.ts`, `students.service.ts`, `curators.service.ts` | High (brute-force, CSRF, token replay) | Add lightweight auth/public rate limiter + `Origin` CSRF guard + prod `SWAGGER_ENABLED=false` & `COOKIE_SECURE` check + atomic refresh `updateMany` + non-rolled-back `EXPIRED` update + audit log on credential reads | New E2E test: refresh token rotation + reuse detection (`401` family revocation) + `/auth/logout` revocation |

### P1 — Mandatory Original TZ Compliance Gaps
| ID | Issue | Root Cause | Affected Files | Risk | Minimal Safe Fix | Regression Test |
|---|---|---|---|---|---|---|
| P1-1 | Missing Password Recovery (`forgot-password` / `reset-password`, TZ §14) | Not implemented in backend or frontend | `server/prisma/schema.prisma`, new additive migration, `auth.controller.ts`, `auth.service.ts`, `auth.dto.ts`, `mail.service.ts`, `src/app/login/page.jsx`, `src/app/reset-password/page.jsx` | High (MVP acceptance criterion #1) | Add `PasswordResetToken` model/migration; `@Public()` forgot/verify/reset endpoints using Argon2id + revoking sessions; add UI on `/login` + `/reset-password` | New E2E test: full forgot → dev mailbox token → verify → reset → login with new password + old token rejected |
| P1-2 | Scheduler & Overdue Accuracy + Missing TZ §9 Notifications (#5 comment, #13 roadmap change, email on key events, failed-job retry lock) | `actualCompletedAt` used review time; scheduler ignored `SUBMITTED`/`UNDER_REVIEW` & `SystemSetting`; `BackgroundEventService` permanently skipped `FAILED` keys; missing comment/roadmap dispatches | `server/src/modules/notifications/notifications.service.ts`, `background-event.service.ts`, `assignments.service.ts`, `submissions.service.ts`, `deadlines.service.ts`, `goals.service.ts`, `goals.dto.ts` | High (false overdue alerts & missing notifications) | Fix `actualCompletedAt = actualSubmittedAt`; exclude `SUBMITTED`/`UNDER_REVIEW` from overdue/24h alerts; read `deadlineReminderDaysBefore` & `escalateOverdueTasks` (auto deduplicated `StudentIssue`); initial boot scan; allow retry on `FAILED` events; wire comment & roadmap-change (`changeReason`) notifications + email | New E2E tests: on-time submit reviewed late has `daysLate=0` & not overdue; comment notifies student; goal update with `changeReason` notifies & logs history; overdue escalation creates deduplicated issue |
| P1-3 | Backend Language Persistence missing (TZ §3.3) | `LanguageContext` used `localStorage` only; no self-preference endpoint | `server/src/modules/auth/auth.controller.ts`, `auth.service.ts`, `src/i18n/LanguageContext.jsx`, `src/app/providers/AuthProvider.jsx`, `src/lib/services/authApi.js` | Medium (TZ §3.3 non-compliance) | Add `PATCH /auth/me/preferences` (`locale`, `timezone`); hydrate `LanguageContext` from `user.locale` and persist toggles to backend | E2E test: `PATCH /auth/me/preferences` persists `RU`/`EN` across `GET /auth/me` |
| P1-4 | Missing Per-Student Discipline Analytics (TZ §6.5) & Overdue Red Indicator (TZ §6.3) | No per-student discipline endpoint; `reports.service.ts` omitted `revisionCount`; `mapAssignment` lacked `isOverdue` | `server/src/modules/students/students.controller.ts`, `students.service.ts`, `reports.service.ts`, `src/lib/apiMappers.js`, `src/app/student/assignments/page.jsx`, `src/components/phase5/StudentDisciplineBar.jsx`, Student 360 & `/student` | Medium (TZ §6.3, §6.5) | Add `GET /students/:id/discipline` + `revisionCount` in `/reports/analytics`; render Discipline summary card on Student 360 & `/student`; highlight overdue cards in red on `/student/assignments` | E2E test for `GET /students/:id/discipline` + frontend unit test for `mapAssignment().isOverdue` |
| P1-5 | Secondary Curator RBAC & Submission/Template Integrity Gaps | Secondary Curators could mutate groups / read draft templates / publish global resources; student edits kept `VERIFIED`; `duplicateTemplate` dropped 11 fields; `submissions` race | `students.service.ts`, `assignments.service.ts`, `resources.service.ts`, `academic-profile.service.ts`, `deadlines.service.ts`, `submissions.service.ts`, `src/app/curator/students/page.jsx` | High (RBAC & integrity) | Enforce Primary/Admin guards; reset `verificationStatus` on student edit; fix `duplicateTemplate` & version snapshot; lock assignment row on submit; fix `curator/students/page.jsx` UI | E2E tests for Secondary Curator `403` across deadlines/apps/groups/archive/resources, verified record reset, duplicate template fields |

### P2 — Functional, UX, Responsive & i18n Fixes
| ID | Issue | Affected Files | Minimal Safe Fix |
|---|---|---|---|
| P2-1 | Broken toggle switch thumbs on Admin Settings | `src/app/admin/settings/page.jsx` | Add `<span className={styles.switchThumb} />` inside all 5 toggle buttons |
| P2-2 | `documentsApi.uploadFile` bypasses 401 token refresh | `src/lib/services/documentsApi.js` | Use `apiClient.post("/documents/upload", formData)` |
| P2-3 | Stale bookmark state in Resource Reader Modal & Student Draft Clear bug | `src/components/phase5/ResourcesWorkspace.jsx`, `src/app/student/assignments/page.jsx` | Update `readerTarget.isBookmarked` on toggle; remove localStorage draft key when cleared + show draft badge |
| P2-4 | `AssignmentDistributionWizard` group count bug (`memberCount`) & paginated Groups modal slice | `src/components/phase5/AssignmentDistributionWizard.jsx`, `src/app/admin/students/page.jsx` | Fix `g.memberCount`; add student exclusion toggle; fetch full active student list when Groups modal opens |
| P2-5 | Production `localhost:4000` API fallback & missing security headers | `src/lib/apiClient.js`, `next.config.mjs` | Use `"/api/v1"` fallback in production when `NEXT_PUBLIC_API_URL` unset; add security headers + `poweredByHeader: false` in `next.config.mjs` |
| P2-6 | Missing RU/EN translations, untranslated calendar/enums/toasts & 6 fixed non-responsive inline grids | `src/i18n/translations.js`, `DeadlinesWorkspace.jsx`, `student/dashboard/page.jsx`, `admin/reports/page.jsx`, `admin/settings/page.jsx`, `student/help/page.jsx`, `StudentGroupsManager.jsx`, `AdminUI.jsx`, `AdminShell.jsx`, `CuratorShell.jsx`, `login/page.jsx` | Add `nav.helpSupport`/`common.inProgress`; localize calendar/statuses/toasts; replace fixed inline grids with responsive grids; add `Escape` close & ARIA attributes to `Modal` |

### P3 — Documentation & Configuration Alignment
| ID | Issue | Affected Files | Minimal Safe Fix |
|---|---|---|---|
| P3-1 | Broken `npm run start:dev` command, undocumented `CREDENTIAL_VAULT_SECRET`, overstated BullMQ/standby descriptions, outdated `SITEMAP.md` | `README.md`, `server/README.md`, `.env.example`, `server/.env.example`, `SITEMAP.md` | Align all docs strictly with actual code, env vars, scripts (`npm run dev`), local-disk vs S3 storage, in-process scheduler, password reset, and all 38 routes |

---

## 2. Final Verification & Regression Test Plan

### 2.1 Backend Verification
1. **Static & Build**: `cd server; npm run typecheck` (0 errors) and `npm run build` (clean `dist/`).
2. **Unit Tests**: `cd server; npm test` (all Jest unit specs pass).
3. **Full PostgreSQL E2E Suite** (`--runInBand` on live PostgreSQL, cleaning up ONLY test-created rows by ID, zero real-user mutations):
   - `test/admin-students-pagination.e2e-spec.ts`
   - `test/dev-invitation-activation.e2e-spec.ts`
   - `test/phase2-security-and-lifecycle.e2e-spec.ts`
   - `test/phase3-academics-goals-applications.e2e-spec.ts`
   - `test/phase4-assignments-submissions-reviews.e2e-spec.ts`
   - `test/phase5-final-platform-completion.e2e-spec.ts`
   - **NEW** `test/final-audit-security-and-tz.e2e-spec.ts` covering all newly closed P0/P1 gaps:
     - Password reset end-to-end (`forgot-password` → dev mailbox → `verify` → `reset-password` → login with new password + old session invalidated).
     - Refresh token rotation + replay reuse detection (`401` family revocation) + `/auth/logout`.
     - Former Primary Curator `403` on restore/delete/archive; `/archive` `400` on active record delete; Curator `403` on `/archive/groups/:id/restore`.
     - `storageKey` IDOR (`400`), invalid MIME (`400`), cross-student resource `documentId` (`400`/`403`).
     - Student zero-leak checks (`internalNotes`, `attentionReason`, staff `activity-logs`), Curator zero-leak on `GET /assignments/distributions`.
     - Verified academic record/score reset to `PENDING` on student edit.
     - On-time submission approved after deadline → `daysLate = 0`, NOT marked overdue by reminder scan; comment notification; goal `changeReason` + roadmap notification; `GET /students/:id/discipline`; `PATCH /auth/me/preferences` (`RU`/`EN`).
     - Secondary Curator `403` matrix across deadlines, applications, archive, groups, resources, and broadcasts.

### 2.2 Frontend Verification
1. **Lint**: `npm run lint` (0 errors).
2. **Unit Tests**: `node --test src/lib/__tests__/*.test.mjs` (all passing, plus new `isOverdue` test).
3. **Production Build**: `npm run build` (all routes including `/reset-password` build cleanly with 0 errors).

### 2.3 Live HTTP / SSR & Browser Verification Results (Stage D Executed)
- **Backend Typecheck & Build:** `cd server; npm run typecheck; npm run build` — **PASS (0 errors)**
- **Backend Unit Tests:** `cd server; npm test` — **PASS (3/3 suites, 18/18 tests)**
- **Backend PostgreSQL E2E Suites:** `cd server; npx jest --config ./test/jest-e2e.json --runInBand` — **PASS (7/7 suites, 46/46 tests)** including new `test/final-audit-security-and-tz.e2e-spec.ts` (6/6)
- **Frontend ESLint:** `npm run lint` — **PASS (0 errors, 6 pre-existing `<img>` warnings)**
- **Frontend Unit Tests:** `node --test src/lib/__tests__/*.test.mjs` — **PASS (15/15 tests)**
- **Frontend Production Build:** `npm run build` — **PASS (38/38 routes compiled & prerendered including `/reset-password`)**
- **Live Next.js Production SSR & Security Header Smoke Probe:** `next start -H 127.0.0.1 -p 3199` — **PASS**: `/`, `/login`, `/activate`, `/reset-password`, `/admin/dashboard`, `/curator/dashboard`, `/student/dashboard` all returned `HTTP 200` with `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and `X-Powered-By` stripped.
- **PostgreSQL Data Preservation Check:** Verified `remainingTestUsers: 0`, `activeStudents: 4`, `activeCurators: 2` — zero real user data modified or deleted.
- **Interactive GUI Browser Verification:** **UNVERIFIED (CLI-only environment)** — no GUI browser automation tool is attached in this session; real HTTP/SSR rendering and full API/RBAC E2E suites were executed instead and are reported honestly above.
