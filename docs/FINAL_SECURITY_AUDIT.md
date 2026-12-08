# WISE Admissions Platform — Final Independent Security Audit

**Audit Date:** 2026-12-08  
**Baseline Commit:** `56f4b91` (`main`)  
**Scope:** NestJS 11 Backend (`server/src`), Next.js 16 Frontend (`src`), Prisma 6 Schema (`server/prisma/schema.prisma`), Environment & Deployment Config

---

## 1. Security Controls Overview (Baseline Stage A)

| Control Area | Baseline Status | Evidence | Risk |
|---|---|---|---|
| Authentication (JWT + HttpOnly Cookies + Argon2id) | Strong (2 defects) | `server/src/modules/auth/auth.service.ts`, `jwt.strategy.ts` | Refresh rotation TOCTOU race (`L277-384`); `students.service.ts:130` calls raw `argon2.hash` instead of shared `argon2id` helper; missing password reset flow |
| Authorization / RBAC (`JwtAuthGuard`, `RolesGuard`, `OwnershipService`) | Mostly strong (6 confirmed gaps) | `server/src/app.module.ts:71-79`, `ownership.service.ts` | Former Primary Curator restore/delete/archive; `/archive` deletes active rows & restores groups; Secondary Curator global group/resource writes |
| IDOR & Cross-Tenant Isolation | Partial (4 confirmed gaps) | `documents.service.ts`, `assignments.service.ts`, `resources.service.ts`, `students.service.ts` | Arbitrary `storageKey` on `POST /documents` & submissions; cross-student batch leak in `GET /assignments/distributions`; cross-student `documentId` on `Resources`; `internalNotes`/`attentionReason`/`activity-logs` leak to Student |
| DTO Validation (`ValidationPipe`) | Strong (1 bypass) | `server/src/main.ts:39-48`, `documents.controller.ts:108-115` | `POST /documents/upload` uses inline TS type bypassing `class-validator` |
| SQL Injection Exposure | PASS | Prisma parameterized queries throughout; zero `$queryRawUnsafe` | Safe |
| XSS & Error Serialization | Strong | React escaping; `GlobalExceptionFilter` (`L12-85`) hides stacks & SQL errors | Missing `next.config.mjs` security headers; Helmet CSP disabled when `SWAGGER_ENABLED=true` (default) |
| CSRF & Cookie Settings | FAIL | `server/src/main.ts`, `auth.service.ts:71-108` | Zero CSRF / `Origin` check despite `README.md` recommending `COOKIE_SAME_SITE=none` in prod; `COOKIE_SECURE=true` not enforced in prod |
| Rate Limiting | FAIL | `server/package.json`, `auth.controller.ts`, `invitations.controller.ts` | Zero rate limiting on `/auth/login`, `/auth/refresh`, `/invitations/verify`, `/invitations/activate` |
| Credential Vault (`encryptedGeneratedPassword`) | PARTIAL | `password-generator.util.ts:50-56`, `students.service.ts:830-861` | `CREDENTIAL_VAULT_SECRET` undocumented/unvalidated; no `ActivityLog` when Admin reads decrypted passwords |
| Invitation Token Security | Strong (1 minor bug) | `invitations.service.ts:32-58, 320-351` | 256-bit random token, SHA-256 hash, atomic activation; minor rollback of `EXPIRED` status on `GoneException` |
| Health & Secrets Hygiene | Good | `health.controller.ts`, `dev-mailbox.guard.ts` | No secrets in API/logs; `DevMailboxGuard` enforces 404 in prod |

---

## 2. Detailed Vulnerability & Finding Register (Stage E Post-Remediation: All 10 Findings CLOSED & Verified)

> **Stage E Update (2026-12-08):** All 6 P0 findings (`SEC-P0-01` through `SEC-P0-06`) and all 4 P1 findings (`SEC-P1-01` through `SEC-P1-04`) have been remediated with minimal, localized changes and verified via `server/test/final-audit-security-and-tz.e2e-spec.ts` (6/6 passed), all 6 existing E2E suites (40/40 passed), backend unit tests (18/18 passed), and live Next.js SSR security header checks (`X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Powered-By` removed).

### P0 — Critical Security & Data-Integrity Findings (ALL RESOLVED)

1. **SEC-P0-01: Former (Unassigned) Primary Curator Can Restore or Permanently Delete Students & Archive Items**
   - **Location:** `server/src/modules/students/students.service.ts:1265-1275` (`restoreStudent`), `1457-1467` (`deleteStudent`); `server/src/modules/archive/archive.service.ts:30-40` (`getCuratorLinkedStudentIds`).
   - **Root Cause:** Prisma query checks `{ studentId, curatorId, assignmentRole: PRIMARY }` without `isActive: true`.
   - **Impact:** A curator previously removed from a student can permanently delete or restore that student and their archived/active records.
   - **Fix:** Require `isActive: true` on `curatorStudentAssignment` checks (confirming `archiveStudent` preserves `isActive: true` on the student's assignment so active Primary Curators can still restore/delete their own archived students, while unassigned curators cannot).

2. **SEC-P0-02: `DELETE /archive/:category/:id` Hard-Deletes Active (Non-Archived) Records & Allows Any Curator to Restore Groups**
   - **Location:** `server/src/modules/archive/archive.service.ts:129-133, 251-258, 274-345`.
   - **Root Cause:** `deleteItemPermanently` fetches by `id` without asserting `archivedAt !== null`; `groups` list/restore lacks `actor.role !== UserRole.ADMIN` check.
   - **Impact:** Any Primary Curator can permanently delete live assignments, deadlines, or goals via `/archive`; Secondary Curators can restore archived `StudentGroup`s.
   - **Fix:** Assert `archivedAt !== null` before permanent deletion on every category (`400 BadRequestException` if active); restrict `groups` archive listing/restore/delete to `ADMIN` only; recalculate `cachedProgressPercent` after goal restore/delete.

3. **SEC-P0-03: Arbitrary `storageKey` IDOR on Documents/Submissions & Cross-Student Document Leak on Resources**
   - **Location:** `server/src/modules/documents/documents.service.ts:67, 281-291`, `documents.controller.ts:108-115, 168`; `server/src/modules/submissions/submissions.dto.ts:17-41`, `submissions.service.ts:240-247`; `server/src/modules/resources/resources.service.ts:466, 540`.
   - **Root Cause:** Client-supplied `storageKey` is trusted without prefix/path-traversal validation; `POST /documents/upload` bypasses `ValidationPipe`; `resources.service.ts` does not validate `documentId` ownership.
   - **Impact:** Potential cross-student S3 key registration/download; unvalidated multipart metadata; Curator attaching private student document to global resource.
   - **Fix:** Enforce `storageKey` prefix `private/students/${studentId}/` + reject `..`; add `UploadDocumentDto`; validate submission attachment MIME/size/key; verify resource `documentId` is not another student's private doc; add `path.sep` check & stream error handler.

4. **SEC-P0-04: Sensitive Staff Data Leaks to Students & Cross-Student Distribution Leak to Curators**
   - **Location:** `server/src/modules/students/students.service.ts:543-551`; `server/src/modules/activity-logs/activity-logs.service.ts:28-34`; `server/src/modules/assignments/assignments.service.ts:1478-1494`.
   - **Root Cause:** `GET /students/:id` returns `universityApplications[].internalNotes` and `attentionReason` to Students; `GET /activity-logs` returns staff-only `INTERNAL_NOTE_CREATED` / `STUDENT_ISSUE_LOGGED` / curator-assignment logs to Students; `GET /assignments/distributions` includes unassigned students inside shared Admin batches for Curators.
   - **Fix:** Strip `internalNotes` and `attentionReason` for `STUDENT`; filter staff-only `actionType`s in `activity-logs.service.ts` for `STUDENT`; filter `batch.assignments` to assigned student IDs for `CURATOR`.

5. **SEC-P0-05: Missing Rate Limiting on Auth/Public Endpoints & Missing CSRF Origin Check for Cross-Site Cookies**
   - **Location:** `server/src/main.ts`, `server/src/modules/auth/auth.controller.ts`, `invitations.controller.ts`, `server/src/config/env.validation.ts`.
   - **Root Cause:** No throttling on `/auth/login`, `/auth/refresh`, `/auth/forgot-password`, `/auth/reset-password`, `/invitations/*`; no `Origin`/`Referer` verification on cookie-authenticated mutations.
   - **Fix:** Add clean rate-limit guard/middleware on auth & public token endpoints + `Origin` CSRF guard validating state-changing requests against `FRONTEND_ORIGIN` allowlist when `Origin` header is present + default `SWAGGER_ENABLED=false` in production + enforce `COOKIE_SECURE=true` when `COOKIE_SAME_SITE=none` in production.

6. **SEC-P0-06: Refresh Token Rotation TOCTOU Race & Submission Concurrency Race**
   - **Location:** `server/src/modules/auth/auth.service.ts:277-384`; `server/src/modules/submissions/submissions.service.ts:162-178, 222-268`.
   - **Root Cause:** Token revocation and submission `allowResubmission`/`attemptNumber` checks run non-atomically without conditional update / row lock.
   - **Fix:** Conditional `updateMany({ where: { id, revokedAt: null } })` in `refreshTokens` (revoking family on `count === 0`); row lock `SELECT id FROM student_assignments WHERE id = $1 FOR UPDATE` inside `$transaction` in `submissions.service.ts`.

### P1 — High Security & Integrity Findings

7. **SEC-P1-01: Student Can Tamper With Already-Verified Academic Records, Test Scores & Verified Document Metadata**
   - **Location:** `server/src/modules/academic-profile/academic-profile.service.ts:348-378, 523-544`; `server/src/modules/documents/documents.service.ts:340-422`.
   - **Fix:** Reset `verificationStatus = PENDING` / `isVerified = false` when a Student edits a verified academic record or test score; block Students from editing metadata on `VERIFIED` documents.

8. **SEC-P1-02: Secondary Curator Can Mutate Global Groups, Read Others' Draft Templates, and Publish Global Resources**
   - **Location:** `server/src/modules/students/students.service.ts:1378-1450`; `assignments.service.ts:329-354`; `resources.service.ts:430-492`; `src/app/curator/students/page.jsx:195-198, 536-551`.
   - **Fix:** Require Admin or an active Primary Curator for group create/edit and global resource publish; restrict `DRAFT` template reads to author or Admin; fix Curator UI to hide Archive/Delete buttons and exclude Secondary students from `primaryStudents`.

9. **SEC-P1-03: Credential Vault Secret & Audit Logging**
   - **Location:** `server/src/common/utils/password-generator.util.ts:50-56`, `students.service.ts:830-861`, `curators.service.ts:863-894`, `students.service.ts:130`.
   - **Fix:** Document & validate `CREDENTIAL_VAULT_SECRET` in `env.validation.ts` and `.env.example`; write an `ActivityLog` entry whenever Admin reveals decrypted credentials; unify password hashing on `authService.hashPassword()` (explicit `argon2id`).

10. **SEC-P1-04: `POST /deadlines` Missing Cross-Student `goalId` / `applicationId` Validation & `GET /issues/students/:id/shared` Staff Issue Leak**
    - **Location:** `server/src/modules/deadlines/deadlines.service.ts:316-317`; `server/src/modules/issues/issues.controller.ts:68-80`.
    - **Fix:** Verify `goalId` and `applicationId` belong to `dto.studentId`; strip internal staff `curatorComment` and audit history (or restrict `issues` appropriately) when Student accesses shared issues endpoint.
