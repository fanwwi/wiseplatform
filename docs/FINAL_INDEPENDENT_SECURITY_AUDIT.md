# WISE Admissions Platform — Final Independent Security Audit (Post-Remediation)

**Audit Date:** 2026-12-08  
**Target:** `wiseplatform` (Next.js 16.4.5 + NestJS 11.1.0 + Prisma 6.19.3 + PostgreSQL 16 + Redis 7 + S3/Local Storage)  
**Methodology:** Independent code-level re-audit across all security-critical modules modified during remediation (`main.ts`, `auth`, `csrf`, `rate-limiter`, `password-generator`, `students`, `academic-profile`, `applications`, `assignments`, `resources`, `documents`, `s3-storage`, `issues`, `notifications`, `activity-logs`, `settings`, `archive`, `deadlines`, `universities`, `env.validation.ts`, `next.config.mjs`, `src/lib/urlSafety.js`, `src/lib/apiClient.js`).

> **Scope Statement:** No live PostgreSQL queries or DB-mutating E2E tests were executed against `wise_db`. Verification consists of direct source inspection, static bundle safety checks, TypeScript/ESLint/Next/Nest compilation, mocked Jest & Node unit/regression tests, and npm dependency audits. Zero-vulnerability guarantees are not claimed; residual risks and operational preconditions are documented transparently below.

---

## 1. Post-Remediation Security Posture Summary

| Security Domain | Pre-Remediation State | Post-Remediation State | Verified Controls |
| :--- | :--- | :--- | :--- |
| **A. Auth, Passwords & Sessions** | Weak 8-char passwords, vault keyed by JWT secret, login timing/status leak, Bearer logout gap, no fail logging | **Strong (with deferred vault schema deprecation)** | Argon2id (`65536` KiB, `t=3`), 16-char CSPRNG generator, `v2:` vault isolated to `CREDENTIAL_VAULT_SECRET`, dummy Argon2id timing protection, uniform `401`, `LOGIN_FAILED` audit, 10-attempt/15m per-email lockout, `POST /auth/change-password`, Bearer refresh-token revocation |
| **B. CSRF, Rate Limiting & Headers** | CSRF bypassable without `Origin`; unbounded `Map` on 4 routes; Swagger on by default; no Next.js CSP/HSTS | **Strong** | `Sec-Fetch-Site: cross-site` block, strict `Origin`/`Referer`/`X-Requested-With` gate, Redis/bounded-10k `SecurityRateLimiter` on 8 endpoints, Swagger locked off in prod unless dual opt-in, `1mb` payload cap, Helmet + Next.js CSP & HSTS |
| **C. Authorization & Multi-Tenant Isolation** | Cross-curator resource/bookmark leaks, global catalog/group writes, curator hard-deletes, student issue endpoint contradiction, draft template leak | **Strong** | Explicit `@Roles(...)` on all authenticated controllers including `auth.controller.ts`; Curator ownership enforced across `resources` (`getBookmarks`, `findVisible`, `findOne`, `attachDocument`), `assignments` (`findTemplates`), `notifications` (`createBroadcast`), `activity-logs`, `settings/reference`, `students/groups`; `ADMIN`-only catalog writes & hard-deletes |
| **D. Business Logic & Academic Integrity** | Student `SUBMITTED` bypass, `description`/`submittedAt` edits, direct GPA/test score overwrites | **Strong** | `READINESS === READY_TO_SUBMIT` gate, immutable official fields (`description`, `submittedAt`, `gpa`, `satScore`, `programStartDate`) for `STUDENT` |
| **E. File Uploads, S3 & Outbound Mail** | Client MIME trusted, unbounded S3 presigned `PUT`, unverified `storageKey`, no `ResponseContentDisposition`, `nodemailer 7.x` advisories | **Strong** | Magic-byte + extension matching + HTML rejection, signed `ContentLength` on `PutObject`, `headObject` check on `create()`, `attachment` disposition + `nosniff`, `nodemailer@^10.6.4` + `disableFileAccess`/`disableUrlAccess` |
| **F. Concurrency, Background Jobs & SQL** | Zero SQLi; unguarded `OVERDUE_ESCALATION` scheduler race across replicas | **Strong** | `pg_try_advisory_lock(88421001)` + `BackgroundEventService.runOnce` deduplication on overdue escalations; existing `FOR UPDATE` row lock preserved in submissions |
| **G. Dependencies & Env Validation** | `5` High backend prod advisories; permissive prod `.env` validation | **Moderate-Good (Env & Prisma v7 Pending)** | Root frontend `0` total advisories; Backend `nodemailer` `0` advisories (`4` High remain in `@prisma/config` CLI transitive deps); strict production fail-fast rules in `env.validation.ts` |

---

## 2. Updated Attack Surface Inventory (`server/src`)

Re-verified via controller AST/decorator scan:
- **Total Controllers:** `23`
- **Total HTTP Endpoints:** `192` (`+1` added: `POST /api/v1/auth/change-password`)
- **Public (`@Public()`) Endpoints (`5` unchanged):**
  - `GET /health`
  - `POST /auth/login`
  - `POST /auth/refresh`
  - `GET /invitations/verify`
  - `POST /invitations/activate`
- **Authenticated Endpoints (`187`):** Protected globally by `JwtAuthGuard` (`APP_GUARD`) followed by `RolesGuard` (`APP_GUARD`), with explicit `@Roles(...)` verified across all `auth`, domain, and `dev/mailbox` handlers.
- **Swagger UI (`/${apiPrefix}/docs`):** Disabled automatically when `NODE_ENV=production` unless both `SWAGGER_ENABLED=true` and `SWAGGER_PRODUCTION_OPT_IN=true` are set cleanly.

---

## 3. Re-Audit Verification Log (`SEC-01` – `SEC-17` & `NEW-01` – `NEW-05`)

1. **`SEC-01` (Reversible Vault & Password Hygiene) — PARTIALLY FIXED:**
   - Verified `generateStrongPassword(16)` uses `crypto.randomInt` + Fisher-Yates in `password-generator.util.ts`.
   - Verified `encryptVaultSecret` produces `v2:` payloads strictly keyed by `CREDENTIAL_VAULT_SECRET` (`DEV_ONLY_VAULT_SECRET` non-prod only); verified custom admin passwords are no longer saved encrypted in `students.service.ts` / `curators.service.ts`; verified `invitations.service.ts` & `auth.service.ts` clear `encryptedGeneratedPassword: null` on activation/password change.
   - **Residual Gap:** Auto-generated temporary credentials remain decryptable until password change/activation to avoid breaking existing admin credential handoff flows without a DB migration.
2. **`SEC-02` (Resources Isolation) — FIXED AND VERIFIED:**
   - Re-verified `getBookmarks` intersects `buildStudentVisibilityWhere`; `findVisible` / `findOne` restrict `CURATOR` via `getCuratorScope`; `ALL_STUDENTS` creation restricted to `ADMIN`; `GROUP` requires ownership or `PRIMARY` membership; `validateAttachedDocument` enforces creator ownership on shared attachments.
3. **`SEC-03` (Shared Catalog, Groups & Hard-Deletes) — FIXED AND VERIFIED:**
   - Re-verified `POST /universities/custom`, `DELETE /students/:studentId`, `DELETE /deadlines/:deadlineId/permanent`, and `DELETE /archive/:category/:id` reject non-`ADMIN` actors (`@Roles(UserRole.ADMIN)` + service-layer guards), and permanent deadline deletion rejects unarchived deadlines.
   - Re-verified `StudentGroup` creation requires active `PRIMARY` assignment and `updateGroup` validates `STUDENT_GROUP_CREATED` creator ownership.
4. **`SEC-04` (Dependencies) — PARTIALLY FIXED:**
   - `nodemailer` upgraded to `10.6.4`; frontend audit reports `0` vulnerabilities. `4` High advisories remain in Prisma 6 CLI transitive packages (`@prisma/config` -> `effect`, `deepmerge-ts`).
5. **`SEC-05` (URL Validation & XSS Sinks) — FIXED AND VERIFIED:**
   - Re-verified `@IsSafeHttpUrl`, `@IsSafePhotoUrl`, and `@IsSafeRelativeHref` in backend DTOs + `toSafeExternalUrl`/`toSafeAppHref`/`toSafeDownloadUrl` across UI links + `rel="noopener noreferrer"` where missing.
   - **Residual Note:** Static test (`security-frontend.test.mjs`) confirms zero `dangerouslySetInnerHTML`/`innerHTML`/`eval` sinks and zero `NEXT_PUBLIC_` secret leaks in `src/`.
6. **`SEC-06` (Upload & S3 Controls) — FIXED AND VERIFIED:**
   - Re-verified `file-validation.util.ts` checks magic bytes, extension matching, SVG/HTML rejection in text/plain files, and filename header sanitization; `s3-storage.provider.ts` signs `ContentLength` and sets `ResponseContentDisposition`; `documents.service.ts` validates existing S3 object + declared size via `headObject` inside `create()`.
7. **`SEC-07` (Rate Limiting) — FIXED AND VERIFIED:**
   - Re-verified `SecurityRateLimiter` Redis path (`INCR`/`EXPIRE`), resilient fallback, `10,000`-key memory cap, periodic TTL prune, and coverage on 8 endpoints in `main.ts`.
8. **`SEC-08` (CSRF & Login Oracle) — FIXED AND VERIFIED:**
   - Re-verified `evaluateCsrfRequest` rejects cross-site `Sec-Fetch-Site`, bad origins/referers, and headerless cookie mutations (`X-Requested-With: WISE-Web` enforced); verified `auth.service.ts` executes dummy Argon2id verify before status checks and returns uniform `'Invalid email or password.'`.
9. **`SEC-09` (Prod Hardening & Headers) — FIXED AND VERIFIED:**
   - Re-verified `next.config.mjs` CSP (`default-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`, etc.) and prod HSTS; verified `env.validation.ts` prod assertions; verified `TRUST_PROXY_HOPS` and `1mb` payload caps in `main.ts`.
10. **`SEC-10` (Applications Integrity) — FIXED AND VERIFIED:**
    - Re-verified `applications.service.ts` lines `255-282`, `436-473`, `551-573` block student edits to `description`/`submittedAt`, require `READY_TO_SUBMIT`, and validate `responsibleUserId`.
11. **`SEC-11` (`IssuesService` Student Leak) — FIXED AND VERIFIED:**
    - Re-verified `issues.controller.ts` & `issues.service.ts:55-60` return `403` for `UserRole.STUDENT`.
12. **`SEC-12` (Group/Settings Scoping) — FIXED AND VERIFIED:**
    - Re-verified `students.service.ts:1461-1550` and `settings.service.ts:87-165` scope groups & counts for Curators to groups with assigned students or created by them.
13. **`SEC-13` (Verified Student Profile Locks) — FIXED AND VERIFIED:**
    - Re-verified `students.service.ts:796-810` & `academic-profile.service.ts:86-116` block direct overwrites of official/verified scores and dates by Students.
14. **`SEC-14` (Logout Revocation) — FIXED AND VERIFIED:**
    - Re-verified `auth.service.ts:491-503` revokes all active user refresh tokens (`USER_LOGOUT_ALL`) when logout omits cookies.
15. **`SEC-15` (Failed Login Telemetry & Lockout) — FIXED AND VERIFIED:**
    - Re-verified `auth.service.ts:73-106, 238-270` writes `LOGIN_FAILED` with hashed email prefix (`emailSha256Prefix`) and throttles after `10` failures per `15` minutes.
16. **`SEC-16` (Activity Log Unassignment Scoping) — FIXED AND VERIFIED:**
    - Re-verified `activity-logs.service.ts:24-42` filters by `OwnershipService.getAssignedStudentIds`.
17. **`SEC-17` (Scheduler Multi-Instance Race) — FIXED AND VERIFIED:**
    - Re-verified `notifications.service.ts:625-795` wraps reminder runs in `pg_try_advisory_lock(88421001)` + `BackgroundEventService.runOnce`.
18. **`NEW-01` – `NEW-04` — FIXED AND VERIFIED** in unit/regression tests and direct source review (`assignments.service.ts:261-268`, `notifications.service.ts:482-532`, `reports.service.ts:61,90`, DTO constraints).

---

## 4. Residual Risks & Operational Caveats

- **Reverse-Proxy / Infrastructure Controls Must Be Enforced Outside App Code:** Multi-region/CDN caching rules, S3/R2 bucket CORS + Block-Public-Access ACLs, PostgreSQL TLS (`sslmode=require`), and Redis TLS/authentication cannot be verified statically from application code.
- **CSP `'unsafe-inline'` for Next.js Runtime:** `next.config.mjs` permits `'unsafe-inline'` in `script-src`/`style-src` for Next.js hydration compatibility; migrating to nonce-based middleware CSP is recommended in a future iteration if stricter script execution policies are needed.
- **No Unauthenticated E2E Execution Against Prod DB:** Behavioral integration coverage rests on Jest unit/mocked regression suites (`46` backend tests) and `node --test` (`18` frontend tests) until E2E specs are executed in an isolated CI PostgreSQL database.
