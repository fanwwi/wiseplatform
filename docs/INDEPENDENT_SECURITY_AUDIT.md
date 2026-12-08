# WISE Admissions Platform — Independent Application Security Audit

**Audit Date:** 2026-12-08  
**Target Repository:** `wiseplatform` (Next.js 16.4.5 Frontend + NestJS 11.1.0 Backend + Prisma 6.16.0 / PostgreSQL 16 + Redis 7 + S3/MinIO / Local Storage)  
**Audit Type:** Independent Read-Only Code, Architecture, Configuration, and Dependency Security Review  
**Scope Constraint:** Strictly non-destructive. Zero source files were modified (`docs/INDEPENDENT_SECURITY_AUDIT.md` created only), zero SQL mutations or E2E suites were executed against PostgreSQL, and no secrets, credentials, or user PII from `.env` or the database are disclosed.

---

## 1. Executive Summary

### Overall Security Posture: **MODERATE-GOOD (Production Hardening Required Before Go-Live)**

The WISE platform demonstrates strong baseline engineering in several critical security domains:
- **Zero SQL injection vectors observed** across `server/src`: Prisma ORM is used consistently, `$queryRawUnsafe` / `$executeRawUnsafe` / `Prisma.raw` are absent, and the only two raw queries use parameterized tagged templates (`$queryRaw\`SELECT 1\`` and `$executeRaw\`SELECT id ... FOR UPDATE\``).
- **Strong password hashing and token lifecycle foundations**: Argon2id hashing (`memoryCost: 65536`, `timeCost: 3`), HttpOnly authentication cookies, SHA-256 hashed refresh tokens with atomic conditional rotation (`updateMany ... revokedAt: null`), and automatic token family revocation on reuse detection.
- **Global default-deny authentication**: `APP_GUARD` registers `JwtAuthGuard` followed by `RolesGuard` globally (`server/src/app.module.ts:71-80`), leaving only 5 explicitly marked `@Public()` routes across 23 controllers (191 total routes).
- **Strong DOM XSS & client session hygiene**: Zero `dangerouslySetInnerHTML`, `innerHTML`, `eval`, or `new Function` sinks in `src/`, legacy `localStorage` session tokens are explicitly purged on boot (`src/app/providers/AuthProvider.jsx:85-86`), and CSV exports sanitize formula prefixes (`reports.service.ts:13-20`).

However, the audit identified **17 concrete findings** (**4 High**, **8 Medium**, **4 Low**, **1 Informational**) that create privilege/data isolation gaps, weak credential lifecycle risks, storage validation gaps, DoS vectors, and production configuration exposures. None require architectural rewrites, and all are straightforward to remediate before production launch.

| Severity | Confirmed | Suspected / Env-Dependent | Total |
| :--- | :---: | :---: | :---: |
| **Critical** | 0 | 0 | **0** |
| **High** | 4 | 0 | **4** |
| **Medium** | 7 | 1 | **8** |
| **Low** | 4 | 0 | **4** |
| **Info** | 1 | 0 | **1** |
| **Total** | **16** | **1** | **17** |

### Top Priority Risks
1. **SEC-01 (High):** Reversible AES-256-GCM password storage, low-entropy 8-character generated passwords (`<Prefix><Digits><1-of-7 Symbol>`), no self-service password rotation, and missing `CREDENTIAL_VAULT_SECRET` in `server/.env` causing key coupling to `JWT_ACCESS_SECRET` (with a hardcoded fallback literal in code).
2. **SEC-02 (High):** Authorization & tenant-isolation bypasses in `ResourcesService` (stale student bookmarks never re-verify group/student visibility; Curators can read `PUBLISHED` `INDIVIDUAL_STUDENT` resources targeting unassigned students; `assertCuratorNotSecondaryOnly` can be bypassed to publish `ALL_STUDENTS` resources globally).
3. **SEC-03 (High):** Global shared table pollution and destructive audit-history deletion by non-Admin roles (`POST /universities/custom` writes to the shared global `University` catalog for any Student/Curator; any Primary Curator can rename global `StudentGroup` records and permanently hard-delete students or deadlines via `DELETE /students/:studentId`, `DELETE /deadlines/:deadlineId/permanent`, and `/archive/:category/:id`).
4. **SEC-04 (High):** Production dependency vulnerabilities reported by `npm audit --omit=dev` on `server/` (`5` High advisories across `nodemailer <=10.1.3` and `prisma`/`@prisma/config` transitive packages `effect` & `deepmerge-ts`).

---

## 2. Attack Surface Inventory

### 2.1 Backend API Surface (`server/src`)
Verified via static controller scan across all **23 controllers** (**191 HTTP routes** under `/${apiPrefix}`, default `api/v1`):

- **Public Unauthenticated Routes (`@Public()`, 5 routes):**
  1. `GET /health` (`server/src/health/health.controller.ts:16-17`) — DB & Redis latency/connectivity status.
  2. `POST /auth/login` (`server/src/modules/auth/auth.controller.ts:32-33`) — Credential authentication, issues HttpOnly cookies.
  3. `POST /auth/refresh` (`server/src/modules/auth/auth.controller.ts:54-55`) — Refresh token cookie rotation.
  4. `GET /invitations/verify` (`server/src/modules/invitations/invitations.controller.ts:70-71`) — Invitation token validity pre-check.
  5. `POST /invitations/activate` (`server/src/modules/invitations/invitations.controller.ts:82-83`) — Single-use student password activation.

- **Authenticated Routes (`186` routes behind global `JwtAuthGuard`):**
  - `auth/logout`, `auth/me`, `auth/me/preferences`: Self-scoped by `@CurrentUser()` (`auth.controller.ts:79-112`).
  - `dev/mailbox/*` (`3` routes): Protected by class-level `@Roles(UserRole.ADMIN)` + `DevMailboxGuard` (`dev-mail.controller.ts:58-59`) and disabled in `NODE_ENV=production`.
  - All remaining `180` domain routes carry explicit `@Roles(...)` decorators across: `activity-logs` (1), `applications` (12), `archive` (3), `assignments` (30), `curators` (12), `deadlines` (8), `documents` (10), `goals` (12), `invitations` auth routes (2), `issues` (6), `notes` (3), `notifications` (10), `reports` (3), `resources` (12), `settings` (3), `academic-profile` (15), `students` (20), `submissions` (4), `universities` (13), `users` (1).
- **Swagger UI:** Mounted at `/${apiPrefix}/docs` when `SWAGGER_ENABLED` is enabled (`main.ts:217-227`), exposing full OpenAPI schema if left enabled in production.

### 2.2 Frontend Surface (`src/`)
- Next.js 16 App Router SPA/hybrid pages under `/admin/*`, `/curator/*`, `/student/*`, `/profile/curator`, `/login`, `/activate`, and `/`.
- Optional reverse proxy rewrite `/api/v1/:path*` -> `${BACKEND_INTERNAL_URL}/api/v1/:path*` (`next.config.mjs:8-16`).
- Zero Next.js Edge `middleware.js` / `proxy.js` exists; route access is enforced by client shells (`AdminShell.jsx`, `CuratorShell.jsx`, `StudentShell.jsx`) delegating authorization cleanly to backend APIs.

### 2.3 Infrastructure & Storage Surface
- **PostgreSQL 16** via Prisma (`wise_db`).
- **Redis 7** (`REDIS_ENABLED=false` standby mode in current `server/.env`; `REDIS_PASSWORD` empty).
- **File Storage:** S3-compatible presigned URLs (`S3StorageProvider`) or local disk fallback under `server/uploads/` (`documents.service.ts:564-578`).
- **Mail Providers:** `MemoryMailProvider` (active in dev `.env`), `ConsoleMailProvider`, `SmtpMailProvider` (`nodemailer`).

---

## 3. Authentication, Session & Token Lifecycle Review

- **JWT Extraction & Active Re-Validation:** `JwtStrategy` (`server/src/modules/auth/strategies/jwt.strategy.ts:14-20`) extracts access tokens from the `wise_access_token` HttpOnly cookie first, falling back to `Authorization: Bearer`. On every request it re-queries PostgreSQL to verify `isActive`, `archivedAt`, and role profile status (`CuratorStatus.INACTIVE` / `StudentStatus.ARCHIVED`).
- **Cookie Security:** `setAuthCookies` / `getCookieBaseOptions` (`auth.service.ts:78-97`) sets `httpOnly: true`, `sameSite` from config (default `lax`), `path: '/'`, optional `domain`, and `secure: Boolean(configuredSecure || sameSite === 'none' || nodeEnv === 'production')`. Note that `NODE_ENV=production` forces `secure: true` in code, and `validateEnvironment` rejects `SameSite=none` without `COOKIE_SECURE=true` (`env.validation.ts:251-258`).
- **Refresh Rotation & Reuse Detection:** `refreshTokens` (`auth.service.ts:263-418`) uses SHA-256 token hashing (`hashToken`), validates JWT signature/type against `JWT_REFRESH_SECRET`, runs an atomic `updateMany({ where: { id: storedToken.id, revokedAt: null } })` inside `$transaction`, and revokes the entire `familyId` on replay (`revokedReason: 'TOKEN_REUSE_DETECTED'`).
- **Logout Gap for Bearer Clients:** `logout` (`auth.service.ts:420-449`) reads `rawRefreshToken` solely from `req.cookies` (`auth.controller.ts:89`); if a client authenticates via Bearer header or calls logout without the refresh cookie, the method returns silently without revoking active refresh families (**SEC-14**).
- **Login Protections & Telemetry:** Failed login attempts are not written to `ActivityLog`, there is no per-account failed-attempt lockout or backoff (only a 30-attempts/15-min per-IP limiter in `main.ts:91-130`), and `login` leaks inactive/archived account status prior to password verification (**SEC-08**, **SEC-15**).
- **Invitation Activation:** Uses 256-bit CSPRNG tokens (`randomBytes(32)`), stores only SHA-256 `tokenHash`, claims `InvitationStatus.PENDING` atomically (`invitations.service.ts:341-354`), and requires >=10 characters with upper, lower, and digit on activation. Minor gap: activation does not clear any pre-existing `encryptedGeneratedPassword` on the user record (**SEC-01**).

---

## 4. Authorization, RBAC & Data Isolation Review

- **Guard Layering:** `RolesGuard` (`roles.guard.ts:22-24`) returns `true` when no `@Roles()` metadata is present, meaning any newly added controller method without `@Roles()` or `@Public()` would default to "any authenticated role". Currently, all non-self-service domain routes explicitly apply `@Roles(...)`.
- **Ownership Service (`server/src/common/services/ownership.service.ts:1-307`):**
  - Correctly distinguishes `ADMIN`, `CURATOR` (`PRIMARY` vs `SECONDARY` via `CuratorStudentAssignment.isActive = true`), and `STUDENT`.
  - Secondary curators are blocked from writes (`assertCanWriteStudent` throws `ForbiddenException`).
- **Verified Cross-Tenant / Role Isolation Gaps:**
  - `ResourcesService` (`SEC-02`): Curators can access `PUBLISHED` individual student resources for students not assigned to them; stale bookmarks bypass group removal checks; secondary/zero-student bypass in `assertCuratorNotSecondaryOnly`.
  - `StudentsService` / `SettingsService` / `UniversitiesService` (`SEC-03`, `SEC-12`, `SEC-13`): Any Primary Curator can edit any global `StudentGroup` or hard-delete assigned student profiles and deadlines; `GET /settings/reference` exposes all global `StudentGroup` names & counts to all Curators; any Student can insert rows into the shared global `University` table via `POST /universities/custom`.
  - `ApplicationsService` (`SEC-10`): Students can transition application `status` directly to `SUBMITTED`, modify `requirement.description` on `PATCH /applications/:id/requirements/:requirementId`, and `responsibleUserId` on requirement creation is unvalidated.
  - `IssuesService` (`SEC-11`) & `ActivityLogsService` (`SEC-16`): Contradiction between strict "staff-only" issue policy (`findAll` & `ActivityLogsService` block students) vs `GET /issues/students/:studentId/shared` returning issue titles, descriptions, severities, and reporter identities to students; `ActivityLogsService` scopes curator feed by `curatorId` rather than active assignments, retaining access after curator unassignment.
  - `NotesService`: `buildVisibilityWhere` (`notes.service.ts:17-31`) strictly prevents Students from seeing `adminOnly` or `curatorOnly` notes (`adminOnly: false, curatorOnly: false`), permits Curators to see non-`adminOnly` notes plus their own `adminOnly` notes, and lets Admin see all.

---

## 5. Database, Transactions, Injection & Concurrency Review

- **SQL Injection:** No `$queryRawUnsafe`, `$executeRawUnsafe`, or `Prisma.raw` usages exist anywhere in `server/src`. The two raw queries (`prisma.service.ts:30` and `submissions.service.ts:255`) are safe tagged template literals (`SELECT 1` and `SELECT id FROM student_assignments WHERE id = ${assignment.id}::uuid FOR UPDATE`).
- **Concurrency & Idempotency:**
  - `SubmissionsService.create` (`submissions.service.ts:253-280`) uses `FOR UPDATE` row locking to prevent concurrent duplicate `attemptNumber` creation or `allowResubmission` race bypasses.
  - `BackgroundEventService.runOnce` (`background-event.service.ts:24-93`) relies on a database unique constraint (`P2002`) on `processedBackgroundEvent.idempotencyKey` to deduplicate notification dispatches safely across instances.
  - **Gap (`SEC-17`):** `NotificationsService.runDeadlineReminders` (`notifications.service.ts:693-731`) checks `studentIssue.findFirst` and creates `OVERDUE_ESCALATION` issues outside any lock or `runOnce` key, allowing duplicate `StudentIssue` creation if multiple backend instances run the 15-minute `setInterval` scheduler simultaneously.
- **CSV Export Safety:** `escapeCsvCell` (`reports.service.ts:13-20`) properly neutralizes leading `=`, `+`, `-`, `@`, `\t`, and `\r` characters with a leading `'`, preventing Excel/Sheets CSV formula injection.

---

## 6. Input Validation, File Storage & Frontend XSS/URL Sinks

- **Global DTO Validation:** `ValidationPipe` is configured with `whitelist: true`, `forbidNonWhitelisted: true`, `transform: true`, `enableImplicitConversion: false` (`main.ts:157-165`), blocking unknown/mass-assignment fields on validated DTOs.
- **URL Scheme Validation & Frontend `href` Sinks (`SEC-05`):**
  - Several DTO fields use unconstrained `@IsUrl()` (`academic-profile.dto.ts:444, 514`, `universities.dto.ts:77, 166`), `@IsUrl({ require_protocol: true })` (`resources.dto.ts:143`, `submissions.dto.ts:55` — still permits `ftp://`), or plain `@IsString()` (`UpdateStudentDto.photoUrl` at `update-student.dto.ts:30-34`, `UpdateCuratorDto.photoUrl` at `update-curator.dto.ts:27-31`, `CreateBroadcastDto.targetHref` at `notifications.dto.ts:128-132`).
  - Frontend components render `act.externalUrl`, `app.website`, `item.externalUrl`, `sub.externalLink`, and broadcast `targetHref` directly into `<a href={...}>` or `<Link href={...}>` without client-side `http:`/`https:` or relative-path sanitization.
- **File Uploads & Object Storage Controls (`SEC-06`):**
  - `DocumentsService.uploadBinaryDocument` (`documents.service.ts:538-540`) checks `file.mimetype` from the client's multipart header without inspecting file magic bytes or enforcing extension consistency.
  - `S3StorageProvider.getPresignedUploadUrl` (`s3-storage.provider.ts:139-158`) signs `PutObjectCommand` without a fixed `ContentLength` constraint, enabling a caller with an upload URL to upload larger payloads directly to S3/MinIO than declared in `fileSizeBytes`.
  - `DocumentsService.create` (`documents.service.ts:277-319`) trusts client-supplied `dto.storageKey` prefixes without performing an S3 `HeadObject` existence/size verification.
  - `S3StorageProvider.getPresignedDownloadUrl` (`s3-storage.provider.ts:126-129`) does not set `ResponseContentDisposition: 'attachment; ...'`, whereas local disk downloads do set `Content-Disposition: attachment` (`documents.controller.ts`).
- **Frontend Security Headers (`next.config.mjs:17-29`):** `poweredByHeader: false`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and `Permissions-Policy` are configured, but **no `Content-Security-Policy` or `Strict-Transport-Security`** is set (`SEC-09`).

---

## 7. Environment Variables, Dependencies & Production Deployment Risks

- **Safe Environment Inspection (`server/.env` & `server/.env.example`, values hidden):**
  - `JWT_ACCESS_SECRET` (len=64) and `JWT_REFRESH_SECRET` (len=64) are configured and non-empty.
  - **`CREDENTIAL_VAULT_SECRET` is NOT set in `server/.env`** (present in `.env.example`), causing `password-generator.util.ts:51-54` to fall back silently to `JWT_ACCESS_SECRET`.
  - `REDIS_ENABLED=false` and `REDIS_PASSWORD` is empty in `server/.env`.
  - `SWAGGER_ENABLED=true`, `DEV_MAILBOX_ENABLED=true`, `MAIL_PROVIDER=memory`, `COOKIE_SECURE=false` in `server/.env` (dev values; `env.validation.ts:239-271` blocks `MAIL_PROVIDER=memory` and `DEV_MAILBOX_ENABLED=true` in `production`, **but allows `SWAGGER_ENABLED=true` and `REDIS_ENABLED=false` in production**).
- **Rate Limiting & Memory DoS (`SEC-07`):** `main.ts:91-130` uses an in-process `Map<string, number[]>` (`rateBuckets`) covering only 4 endpoints (`/auth/login`, `/auth/refresh`, `/invitations/verify`, `/invitations/activate`) with no periodic cleanup/TTL eviction (unbounded memory growth under distributed IP floods) and no shared Redis store across multiple API replicas.
- **CSRF Middleware Behavior (`SEC-08`):** `main.ts:51-88` only rejects requests when **both** an `Origin` header and an auth cookie are present and `Origin` is outside `FRONTEND_ORIGIN`. Requests omitting `Origin` (e.g., certain redirects/edge proxies/native clients) pass through, and `COOKIE_SAME_SITE=lax` is relied upon for browser protection.
- **Dependency Vulnerabilities (`npm audit --omit=dev --json`):**
  - **Root Frontend (`package.json`):** `0` vulnerabilities (`critical: 0, high: 0, moderate: 0, low: 0`).
  - **Backend (`server/package.json`):** **`5` High vulnerabilities** (`nodemailer <=10.1.3` — currently `^7.0.3`; plus `prisma` / `@prisma/config` / `deepmerge-ts` / `effect`). See `SEC-04`.

---

## 8. Executed Checks & Unverified Items

### 8.1 Executed Safe Checks (Post-Final Inspection)
1. **Backend Unit Tests (`server`): `npm test`** -> **PASSED** (`3` suites, `18/18` tests passed, `0` failed, `0` skipped: `goal-progress.util.spec.ts`, `test-score.util.spec.ts`, `dev-mailbox.spec.ts`).
2. **Backend TypeScript Check (`server`): `npm run typecheck`** -> **PASSED** (`tsc --noEmit`, exit code `0`).
3. **Frontend ESLint: `npm run lint`** -> **PASSED** (`0` errors, `5` warnings, all `@next/next/no-img-element`).
4. **Frontend Unit Tests: `node --test src/lib/__tests__/phase3-services-and-mappers.test.mjs src/lib/__tests__/phase4-assignments.test.mjs src/lib/__tests__/phase5-final-completion.test.mjs`** -> **PASSED** (`15/15` tests passed, `0` failed, `0` skipped; note `fetch` is mocked in unit tests).
5. **Production Dependency Audit (Root): `npm audit --omit=dev --json`** -> **PASSED** (`0` vulnerabilities total).
6. **Production Dependency Audit (Backend): `cd server && npm audit --omit=dev --json`** -> **FAILED (`exit 1`)** (`5` High vulnerabilities: `nodemailer`, `prisma`, `@prisma/config`, `deepmerge-ts`, `effect`).

### 8.2 Intentionally Unverified Items (Due to Non-Destructive Read-Only Rules)
- **Backend E2E Suite (`npm run test:e2e` / `server/test/jest-e2e.json`):** Not executed because E2E tests write/mutate/reset rows in PostgreSQL (`wise_db`).
- **Live PostgreSQL Schema/Row Audit & Live Server Probing:** Not executed to avoid probing or mutating production-treated database state and running services.
- **DevDependency Audit (`npm audit` without `--omit=dev`):** Only production runtime dependencies (`--omit=dev`) were audited.
- **Production Infrastructure Controls:** Live reverse proxy TLS termination, CORS/HSTS headers at Nginx/Cloudflare, S3/R2 bucket IAM policies, and `docker-compose.yml` container runtime isolation were not tested live.

---

## 9. Detailed Security Findings

### SEC-01 — Reversible Password Vault, Low-Entropy Generated Passwords, and Key Coupling
- **Severity:** High
- **Status:** Confirmed
- **Files & Lines:**
  - `server/src/common/utils/password-generator.util.ts:18-96`
  - `server/src/modules/students/students.controller.ts:210-220`
  - `server/src/modules/students/students.service.ts:954-960` (`getStudentCredentials`; also `createStudent` & `curators.service.ts` storage of `encryptedGeneratedPassword`)
  - `server/src/modules/invitations/invitations.service.ts:356-369`
  - `server/.env` (missing `CREDENTIAL_VAULT_SECRET`)
- **Technical Explanation:**
  1. `generateReadablePassword(fullName)` (`password-generator.util.ts:39-48`) creates an 8-character password strictly formatted as `2..4 letters from the user's first name + 2..5 digits + 1 symbol from a 7-character set` (`['!','@','#','$','%','*','&']`). For a 4-letter name prefix, only 3 digits remain (`7 * 10^3 = 7,000` combinations).
  2. Both auto-generated and Admin-supplied custom passwords are stored reversibly encrypted (`AES-256-GCM`) in `users.encrypted_generated_password` and can be retrieved in plaintext via `GET /students/:studentId/credentials` (`students.controller.ts:210-220`), violating one-way password storage guarantees. Furthermore, activating an account via invitation (`invitations.service.ts:356-369`) updates `passwordHash` and `isActive: true` without clearing any previously stored `encryptedGeneratedPassword`, and there is no user self-service password-change endpoint or forced rotation flag.
  3. `deriveVaultKey()` (`password-generator.util.ts:50-56`) reads `process.env` directly and falls back from `CREDENTIAL_VAULT_SECRET` -> `JWT_ACCESS_SECRET` -> hardcoded literal `'wise-local-vault-key-fallback'`. Because `server/.env` currently omits `CREDENTIAL_VAULT_SECRET`, the credential vault is keyed by `JWT_ACCESS_SECRET`. Rotating `JWT_ACCESS_SECRET` (e.g., after compromise) permanently breaks decryption of stored credentials.
- **Safe Reproducible Scenario:** Create a student named `"Aleksandr"` without a custom password; the generated password matches `^Alek\d{3}[!@#$%*&]$` (at most 7,000 candidates). Combined with rotating IPs against `POST /auth/login` (no per-account lockout), the password can be online brute-forced rapidly. Separately, if `DATABASE_URL` and `JWT_ACCESS_SECRET` (or dev fallback) are leaked or inspected, every stored reversible password in `users.encrypted_generated_password` is decryptable.
- **Impact:** Account takeover of student/curator accounts via low-entropy password guessing; plaintext credential exposure upon secret reuse or database disclosure; Admin credential-vault breakage upon JWT key rotation.
- **Remediation:**
  1. Eliminate reversible credential storage completely (`encryptedGeneratedPassword` and `GET /students/:id/credentials` / `GET /curators/:id/credentials`); return one-time setup links via invitation email or display a 16+ character CSPRNG password once at creation with mandatory change on first login (`mustChangePassword`).
  2. Immediately require `CREDENTIAL_VAULT_SECRET` (>=32 chars) in `env.validation.ts` for production (removing the hardcoded fallback literal) if legacy decryption migration is temporarily needed.
  3. Add an authenticated `POST /auth/change-password` endpoint with current-password verification and refresh-family revocation.

---

### SEC-02 — Authorization & Cross-Tenant Data Isolation Bypasses in Resources Module
- **Severity:** High
- **Status:** Confirmed
- **Files & Lines:**
  - `server/src/modules/resources/resources.service.ts:151-168` (`findVisible` for `CURATOR`)
  - `server/src/modules/resources/resources.service.ts:335-343` (`findOne` for `CURATOR`)
  - `server/src/modules/resources/resources.service.ts:569, 632` (`assertCuratorNotSecondaryOnly`)
  - `server/src/modules/resources/resources.service.ts:678-694` (`getBookmarks`)
- **Technical Explanation:**
  1. **Stale Bookmarks Bypass (`L678-694`):** `getBookmarks` fetches all rows in `studentResourceBookmark` where `resource: { archivedAt: null, visibility: ResourceVisibility.PUBLISHED }` **without** intersecting `buildStudentVisibilityWhere(actor.studentProfileId)`. If a student leaves a `StudentGroup`, or a resource's `audienceType`/`targetGroupId`/`targetStudentId` is later narrowed from `ALL_STUDENTS` to another group/student, the removed student continues receiving the full resource content, `description`, and linked `attachmentDocument` metadata via `GET /resources/bookmarks`.
  2. **Cross-Curator Private Student Resource Exposure (`L151-168, L335-343`):** When `actor.role === UserRole.CURATOR`, `findVisible` and `findOne` allow reading *any* resource where `visibility === ResourceVisibility.PUBLISHED`, including `audienceType === INDIVIDUAL_STUDENT` resources written by other curators for students **not assigned** to the requesting curator (even by a Secondary-only curator).
  3. **`assertCuratorNotSecondaryOnly` Bypass (`L569, L632`):** Curators can publish `ALL_STUDENTS` or `GROUP` resources globally as long as they do not have *only* secondary assignments (`secondaryCount > 0 && primaryCount === 0`). A curator with 0 assignments or with 1 primary + 1 secondary assignment can publish resources to every student across the entire platform.
- **Safe Reproducible Scenario:**
  1. Student A bookmarks a `GROUP` resource for Group X, is removed from Group X (`DELETE /students/groups/:groupId/members/:studentId`), calls `GET /resources?bookmarkedOnly=true` (blocked cleanly), then calls `GET /resources/bookmarks` and still receives the restricted resource.
  2. Curator B (not assigned to Student C) calls `GET /resources` and receives `PUBLISHED` `INDIVIDUAL_STUDENT` materials authored by Curator A for Student C.
- **Impact:** Unauthorized horizontal disclosure of confidential student-specific materials and group-only resources to unassigned students and curators; unauthorized global broadcast publishing to all students.
- **Remediation:**
  1. In `getBookmarks`, reuse `buildStudentVisibilityWhere(actor.studentProfileId)` in the `resource` filter (and/or filter via `findVisible`).
  2. Restrict `CURATOR` visibility on `PUBLISHED` resources so `INDIVIDUAL_STUDENT` resources require `targetStudentId` to be in the curator's assigned student IDs (and `GROUP` resources to either be created by the curator or target a group containing one of their assigned students).
  3. Restrict global `ALL_STUDENTS` publishing/archiving to `ADMIN` (or require explicit Admin approval / Curator-only scope limited to their own students).

---

### SEC-03 — Non-Admin Shared Catalog Pollution & Destructive Hard-Deletes Wiping Audit Trail
- **Severity:** High
- **Status:** Confirmed
- **Files & Lines:**
  - `server/src/modules/universities/universities.controller.ts:112-113` & `universities.service.ts:157-213` (`POST /universities/custom`)
  - `server/src/modules/students/students.controller.ts:104-105, 246-247` & `students.service.ts:1514-1616, 1618-1719` (`PATCH /students/groups/:groupId`, `DELETE /students/:studentId`)
  - `server/src/modules/deadlines/deadlines.service.ts:561-582` (`DELETE /deadlines/:deadlineId/permanent`)
  - `server/src/modules/archive/archive.service.ts:285-385` (`DELETE /archive/:category/:id`)
- **Technical Explanation:**
  1. **Shared Catalog Write by Students (`universities.service.ts:157-213`):** `POST /universities/custom` (`@Roles(ADMIN, CURATOR, STUDENT)`) inserts directly into the global shared `University` table visible to every user (`GET /universities`), with no per-user quota, moderation state, or owner isolation. Any student can pollute the shared catalog with fake universities and arbitrary external `website` URLs (`SEC-05`).
  2. **Global Group Mutation by Primary Curators (`students.service.ts:1514-1616`):** `assertCanManageGroups` only blocks `secondaryCount > 0 && primaryCount === 0`. Any Curator with 0 students or >=1 Primary student can call `PATCH /students/groups/:groupId` to rename or overwrite `category`/`description` of **any global `StudentGroup`**, including Admin-managed cohorts containing other curators' students.
  3. **Hard-Delete by Primary Curators (`students.service.ts:1618-1719`, `deadlines.service.ts:561-582`, `archive.service.ts:285-363`):** Any Primary Curator can permanently destroy an assigned student (`DELETE /students/:studentId`), permanently delete **unarchived** deadlines (`DELETE /deadlines/:deadlineId/permanent` has no `archivedAt` check and deletes all `DeadlineHistory`), and permanently purge archived assignments, deadlines, goals, and student profiles—also nulling `studentId` and `actorUserId` on `ActivityLog` (`students.service.ts:1698-1701`). Note `documents` records are deleted from PostgreSQL in `deleteStudent` (`L1686-1688`), potentially leaving orphaned files in S3/local storage as well.
- **Safe Reproducible Scenario:** Authenticated Student sends `POST /api/v1/universities/custom` with `{ "name": "Fake Univ", "country": "US", "website": "https://phish.example" }`; every student and staff member subsequently sees `"Fake Univ"` in `GET /api/v1/universities`. Authenticated Primary Curator sends `PATCH /api/v1/students/groups/<adminCohortId>` and renames a platform-wide group, or sends `DELETE /api/v1/deadlines/<id>/permanent` on an active deadline to erase deadline reschedule history.
- **Impact:** Shared data integrity corruption across tenants, loss of non-repudiable academic/deadline/student audit history, and irreversible data destruction by a compromised or rogue curator account.
- **Remediation:**
  1. Restrict permanent hard-deletion (`DELETE /students/:studentId`, `DELETE /deadlines/:id/permanent`, `DELETE /archive/:category/:id`) strictly to `UserRole.ADMIN`, and require `archivedAt IS NOT NULL` before any permanent delete.
  2. Scope `StudentGroup` creation/updates to `ADMIN` or track `createdByCuratorId` so curators can only edit groups they created.
  3. Scope student-created custom universities via a `createdByUserId` / `isApproved` flag so unapproved custom entries are visible only to the submitting student (and their curator/admin) until promoted by an Admin.

---

### SEC-04 — Production Dependency Vulnerabilities in Backend (`npm audit --omit=dev`)
- **Severity:** High
- **Status:** Confirmed
- **Files & Lines:**
  - `server/package.json:35, 43` (`@prisma/client: ^6.16.0`, `nodemailer: ^7.0.3`, lockfile `server/package-lock.json`)
- **Technical Explanation:**
  Running `npm audit --omit=dev --json` in `server/` reported **5 High severity advisories** (root Next.js frontend reported `0`):
  - **`nodemailer` (`<=10.1.3`, currently `^7.0.3`):** Multiple high & moderate advisories, including message-level `raw` option bypassing `disableFileAccess`/`disableUrlAccess` (file read / SSRF if user-controlled `raw` is passed), quadratic `O(n^2)` DoS in `addressparser` / free-text fallback / DKIM header unfolding, SMTP command/header injection, and improper TLS certificate validation in OAuth2 token fetch. (Currently `SmtpMailProvider` passes sanitized platform emails, mitigating immediate exploitability, but running an unpatched `nodemailer 7.x` line poses high risk.)
  - **`prisma` / `@prisma/config` -> `deepmerge-ts` (`<8.0.0`, stack exhaustion) & `effect` (`<=3.22.0`, ReDoS):** Flagged by `npm audit --omit=dev` (fix requires major bump to `prisma@7.10.1`).
- **Safe Reproducible Scenario:** Run `cd server && npm audit --omit=dev` against npm advisory registry; exit code `1` with 5 High findings.
- **Impact:** Potential email-layer DoS/header-injection or dependency supply-chain exposure in production runtime.
- **Remediation:**
  1. Upgrade `nodemailer` to a patched `10.6.4+` release (or verify `sendMail` never accepts raw/untrusted recipient headers and disable unused OAuth2/raw transports in the interim) and run full mail integration regression tests.
  2. Plan and test an upgrade of `prisma` / `@prisma/client` when ready for v7 breaking-change validation.

---

### SEC-05 — Insufficient URL Scheme Validation Combined with Unsanitized Frontend `href` Sinks
- **Severity:** Medium
- **Status:** Confirmed
- **Files & Lines:**
  - `server/src/modules/students/dto/academic-profile.dto.ts:444, 514` (`@IsUrl()` on `externalUrl`)
  - `server/src/modules/universities/dto/universities.dto.ts:77, 166` (`@IsUrl()` on `website`)
  - `server/src/modules/resources/dto/resources.dto.ts:143` & `server/src/modules/submissions/dto/submissions.dto.ts:55` (`@IsUrl({ require_protocol: true })`)
  - `server/src/modules/students/dto/update-student.dto.ts:30-34` & `server/src/modules/curators/dto/update-curator.dto.ts:27-31` (`photoUrl` has only `@IsString() @MaxLength(500)`)
  - `server/src/modules/notifications/dto/notifications.dto.ts:128-132` (`CreateBroadcastDto.targetHref` has `@IsString() @MaxLength(300)`) & `notifications.service.ts:537`
  - `src/components/phase3/AcademicProfilePanel.jsx:901-904`, `src/components/phase3/StudentApplicationsPanel.jsx:646-650`, `src/components/phase5/ResourcesWorkspace.jsx:425-433, 510-519`, `src/app/admin/assignments/page.jsx:1788-1790`, `src/app/curator/assignments/page.jsx:1033-1035`, `src/app/student/assignments/page.jsx:985-987`, `src/components/phase5/NotificationCenterWorkspace.jsx:504-508`
- **Technical Explanation:**
  - Default `@IsUrl()` (`validator.js`) permits scheme-less strings (`evil.com`, interpreted by `<a href>` as relative paths on the WISE origin) and defaults to `protocols: ['http', 'https', 'ftp']` (allowing `ftp://`).
  - `CreateBroadcastDto.targetHref` and `photoUrl` apply **no URL/path validation at all**, meaning `javascript:...` or `https://phishing.example` can be stored in `Notification.targetHref` or `User.photoUrl`.
  - In `NotificationCenterWorkspace.jsx:504-508`, Next.js `<Link href={href}>` renders `n.targetHref` directly (`adminHref` for admins, `targetHref` for students/curators), and the components listed above render `externalUrl`, `website`, and `externalLink` directly into `<a href={...} target="_blank" rel="noopener noreferrer">` without validating `^https?://`.
- **Safe Reproducible Scenario:** A Curator (via `POST /notifications/broadcasts`) supplies `targetHref: "javascript:alert(document.domain)"` or `"https://attacker.example/login"`. When a targeted Student clicks **Open** in `NotificationCenterWorkspace`, Next.js `<Link>` navigates or triggers the malicious URI in the user's browser. Similarly, a Student can submit `website: "ftp://..."` or `"evil.com"` via `POST /universities/custom` or `externalUrl` in `AcademicProfile`.
- **Impact:** Stored XSS / open-redirect / phishing vector via notification links (`targetHref`) and unvalidated profile image/external links.
- **Remediation:**
  1. Create a shared backend `@IsSafeHttpUrl()` validator (`@IsUrl({ protocols: ['http', 'https'], require_protocol: true, require_valid_protocol: true })`) for all external URL DTO fields (`website`, `externalUrl`, `externalLink`, `photoUrl` if external).
  2. Enforce `targetHref` in `CreateBroadcastDto` to match internal safe routes (`^\/[a-zA-Z0-9/_-]*$`) and validate `photoUrl` strictly.
  3. Add a frontend helper `toSafeHref(url, { allowRelative: true/false })` blocking `javascript:`, `data:`, `vbscript:`, and `ftp:` across all `<a href>` and `<Link href>` call sites.

---

### SEC-06 — File Upload & S3 Object Storage Security Gaps (MIME Spoofing, Unbounded Presigned PUT, Unverified S3 Keys)
- **Severity:** Medium
- **Status:** Confirmed
- **Files & Lines:**
  - `server/src/modules/documents/documents.service.ts:277-319, 538-540, 663-680, 713-714`
  - `server/src/storage/s3-storage.provider.ts:119-158`
- **Technical Explanation:**
  1. **Client-Trusted MIME Type (`documents.service.ts:538-540`):** `uploadBinaryDocument` checks `file.mimetype` against `ALLOWED_DOCUMENT_MIME_TYPES`, which comes directly from the attacker-controlled multipart `Content-Type` header. No magic-byte inspection (`file-type`/header signatures) or extension-to-MIME cross-check exists, allowing a user to upload arbitrary executable/HTML/script content labeled as `application/pdf` or `image/png`.
  2. **Unbounded Presigned `PutObject` Size (`s3-storage.provider.ts:139-158`):** `getPresignedUploadUrl` signs `PutObjectCommand` with `Bucket`, `Key`, and `ContentType`, without signing `ContentLength` (or using a presigned POST policy with `content-length-range`). A caller receiving a presigned URL for a 10 KB upload can upload a multi-gigabyte object directly to S3/MinIO/R2, bypassing `MAX_DOCUMENT_SIZE_BYTES` (`15 MB` server check).
  3. **Missing `HeadObject` Verification on Metadata Registration (`documents.service.ts:277-319`):** `create()` marks `hasBinaryObject = true` (`storageProvider = 's3'`) as soon as `dto.storageKey` matches an allowed prefix (`private/students/<id>/...`), without calling `HeadObjectCommand` to confirm the object exists in S3 or matches the declared `fileSizeBytes` and `mimeType`.
  4. **Missing `ResponseContentDisposition` on Presigned `GetObject` (`s3-storage.provider.ts:126-129`):** While local disk downloads force `Content-Disposition: attachment`, S3 presigned downloads omit `ResponseContentDisposition: 'attachment; filename="..."'`, causing browsers redirected to S3/R2 URLs to render files inline under the storage bucket origin.
  5. **Minor Role Scope Note (`documents.service.ts:163, 713-714`):** `findAll` for Curators checks `unassignedAt: null` instead of `isActive: true`, and any Curator (even Secondary-only) can download any document attached to a `PUBLISHED` resource (`doc.studentId === null`).
- **Safe Reproducible Scenario:** Request a presigned upload URL claiming `fileSizeBytes: 1024, mimeType: "application/pdf"`, then `PUT` a 500 MB blob (or HTML payload renamed `.pdf` if MIME spoofed in direct upload) directly to the presigned URL; register it via `POST /documents` without server-side size/magic-byte validation.
- **Impact:** Storage quota exhaustion / cost amplification on S3/R2; spoofed content uploaded into student repositories; inline rendering on storage domain.
- **Remediation:**
  1. Inspect magic bytes + filename extension consistency on multipart uploads (`uploadBinaryDocument`), rejecting mismatched content types.
  2. Enforce exact `ContentLength` on `PutObjectCommand` (or switch to S3 `createPresignedPost` with `content-length-range` `[1, MAX_DOCUMENT_SIZE_BYTES]`) and verify existence/size via `HeadObjectCommand` inside `DocumentsService.create`.
  3. Add `ResponseContentDisposition` (`attachment`) and safe filename quoting to `GetObjectCommand` in `getPresignedDownloadUrl`.

---

### SEC-07 — In-Memory Rate Limiter Memory Exhaustion & Multi-Instance Bypass
- **Severity:** Medium
- **Status:** Confirmed
- **Files & Lines:**
  - `server/src/main.ts:91-130`
  - `server/.env` / `server/src/redis/redis.service.ts:17-62`
- **Technical Explanation:**
  The rate limiter in `main.ts:92` stores sliding-window timestamps in a process-local `const rateBuckets = new Map<string, number[]>()` covering only 4 paths (`auth/login`, `auth/refresh`, `invitations/verify`, `invitations/activate` at 30 req / 15 min / IP).
  1. **Unbounded Map Growth (DoS):** Expired entries are never pruned or evicted via TTL/LRU. A botnet or IP-spoofed flood hitting `/api/v1/auth/login` inserts a new key per distinct `req.ip` indefinitely, leaking Node heap memory until OOM crash.
  2. **Multi-Instance & Non-Auth Endpoint Gaps:** With horizontal scaling (`N` instances) and `REDIS_ENABLED=false`, each instance tracks its own `30` attempts (`30 * N`), and other expensive/sensitive routes (`POST /documents/upload`, `POST /reports/export`, `/auth/me`) have no rate limit at all.
- **Safe Reproducible Scenario:** Send 1 request per spoofed/distributed client IP (`X-Forwarded-For` behind >1 proxy or many distinct client IPs) to `POST /api/v1/auth/login`; `rateBuckets.size` grows monotonically without bound and is never swept.
- **Impact:** Process memory exhaustion (Denial of Service) under distributed traffic spikes; multiplied brute-force allowance across horizontally scaled replicas.
- **Remediation:** Replace the ad-hoc `Map` with `@nestjs/throttler` (or bounded LRU + periodic TTL sweep in single-node mode and Redis-backed store when `REDIS_ENABLED=true`), and add rate limits to file upload, report export, and password/invitation routes.

---

### SEC-08 — CSRF Middleware Bypass When `Origin` Header Is Omitted & Account Enumeration/Timing Gap on Login
- **Severity:** Medium
- **Status:** Confirmed
- **Files & Lines:**
  - `server/src/main.ts:51-88` (CSRF middleware)
  - `server/src/modules/auth/auth.service.ts:167-199` (Login enumeration & timing)
  - `server/src/config/env.validation.ts:121-122`
- **Technical Explanation:**
  1. **CSRF Check Skipped Without `Origin` (`main.ts:74-78`):** State-changing requests only return `403` if `normalizedOrigin && hasAuthCookie && !allowedOrigins.includes(normalizedOrigin)`. When `Origin` is absent (for example, certain stripped-referrer/privacy-proxy contexts or non-fetch submissions where `Referer` is present/stripped) and `COOKIE_SAME_SITE=none` is used for cross-site deployments, the middleware permits the request. (Under the default `SameSite=Lax`, browsers already block cross-site POSTs, reducing current exploitability.)
  2. **Account Enumeration & Timing Oracle (`auth.service.ts:167-199`):** `login()` skips `argon2.verify()` when `!user || !user.passwordHash` (`L167-169`), creating an order-of-magnitude response time difference (non-existent email vs valid active email). Worse, lines `171-191` return distinct HTTP 401 error strings (`"This curator account is deactivated..."` / `"This student account is archived..."`) **before** verifying `dto.password`, letting an unauthenticated attacker enumerate whether an email belongs to an archived student or deactivated curator.
- **Safe Reproducible Scenario:** Submit `POST /api/v1/auth/login` with an archived student's email and an arbitrary 8-character dummy password `"xxxxxxxx"`; the server immediately replies with `"This student account is archived. Contact the WISE Admin."` instead of `"Invalid email or password."`.
- **Impact:** Pre-auth enumeration of staff/student email roles and account statuses; weakened defense-in-depth if `COOKIE_SAME_SITE=none` is ever configured in cross-origin production.
- **Remediation:**
  1. Always verify `Origin` OR `Referer` (origin portion) on cookie-authenticated state-changing requests (`POST`, `PUT`, `PATCH`, `DELETE`), rejecting requests where both are missing (except when explicit `Authorization: Bearer` header is used without cookies).
  2. Verify the password against a constant-time dummy Argon2 hash when the user record is missing, verify password validity **before** revealing any account status messages (or return uniform `"Invalid email or password."` for archived/unfound users).

---

### SEC-09 — Production Hardening Gaps: Swagger Default-On, Missing CSP/HSTS on Frontend, and Validation Gaps in Production Config
- **Severity:** Medium
- **Status:** Confirmed (Environment-Dependent for Production Deployments)
- **Files & Lines:**
  - `server/src/config/env.validation.ts:133-135, 239-271`
  - `server/src/main.ts:22-25, 43-47, 168-227`
  - `next.config.mjs:17-29`
  - `server/.env` (development flags currently active: `SWAGGER_ENABLED=true`, `REDIS_ENABLED=false`, `REDIS_PASSWORD=""`)
- **Technical Explanation:**
  1. `env.validation.ts:135` sets `SWAGGER_ENABLED = true` as the class default, and `validateEnvironment` (`L239-271`) does **not** disallow `SWAGGER_ENABLED=true`, missing `CREDENTIAL_VAULT_SECRET`, missing `REDIS_PASSWORD` when `REDIS_ENABLED=true`, or `COOKIE_SECURE=false` when `NODE_ENV=production`.
  2. When `swaggerEnabled` is `true` in `main.ts:45`, Helmet completely disables `Content-Security-Policy` (`contentSecurityPolicy: false`) API-wide.
  3. `next.config.mjs:17-29` configures `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and `Permissions-Policy`, **but omits `Content-Security-Policy` and `Strict-Transport-Security`** for all Next.js frontend pages.
  4. `main.ts:23-39` trusts the first proxy hop (`app.set('trust proxy', 1)`); if a deployment adds multiple proxy layers (e.g., Cloudflare -> Nginx -> NestJS), `req.ip` could reflect spoofed or proxy-chain headers rather than the real client IP used by the rate limiter (`SEC-07`).
- **Safe Reproducible Scenario:** Deploy the backend with `NODE_ENV=production` and omit `SWAGGER_ENABLED` from `.env`: NestJS boots cleanly, serves the full OpenAPI attack map at `/api/v1/docs`, and turns off Helmet's CSP.
- **Impact:** Public API documentation exposure in production; absence of browser CSP/HSTS defense-in-depth on Next.js routes; misconfigured proxy hop trust enabling IP rate-limit bypass.
- **Remediation:**
  1. Default `SWAGGER_ENABLED` to `false` when `NODE_ENV=production` and fail fast in `validateEnvironment` if `SWAGGER_ENABLED=true` or `CREDENTIAL_VAULT_SECRET` is missing in production.
  2. Add strict `Content-Security-Policy` and `Strict-Transport-Security` headers in `next.config.mjs` (or at the edge reverse proxy).
  3. Make `trust proxy` hop count configurable via env (`TRUST_PROXY_HOPS`) matching actual production proxy topology.

---

### SEC-10 — Student Privilege Gaps in `ApplicationsService` (`SUBMITTED` Transition, Requirement Description Edit, Unvalidated `responsibleUserId`)
- **Severity:** Medium
- **Status:** Confirmed
- **Files & Lines:**
  - `server/src/modules/applications/applications.service.ts:255-273`
  - `server/src/modules/applications/applications.service.ts:461, 500-535`
  - `server/src/modules/applications/dto/applications.dto.ts:103-139, 179-182`
- **Technical Explanation:**
  1. In `updateApplication` (`applications.service.ts:265-273`), `STUDENT_EDITABLE_STATUSES` includes `ApplicationStatus.SUBMITTED`, allowing a student to unilaterally mark an official university application as `SUBMITTED` (triggering `submittedAt = now`) without curator readiness sign-off (`readinessStatus`), AND `UpdateUniversityApplicationDto` (`applications.dto.ts:136-139`) accepts arbitrary `submittedAt` timestamps without blocking `dto.submittedAt` for students.
  2. In `updateRequirement` (`applications.service.ts:500-513`), the student restriction check blocks `title`, `requirementType`, `dueAt`, `responsibleUserId`, `responsibleName`, and `status === WAIVED`, **but omits `dto.description`**, allowing students to overwrite staff-written requirement instructions (`description`).
  3. In `addRequirement` (`L461`), `dto.responsibleUserId` is passed to Prisma without verifying that the UUID corresponds to an existing active curator/admin user (can leak FK errors or link arbitrary user UUIDs).
- **Safe Reproducible Scenario:** Authenticated Student sends `PATCH /api/v1/applications/:appId/requirements/:reqId` with `{ "description": "Modified instructions" }` -> succeeds `200 OK`, mutating staff requirement instructions. Student sends `PATCH /api/v1/applications/:appId` with `{ "status": "SUBMITTED" }` -> sets `submittedAt` immediately.
- **Impact:** Integrity bypass on university application lifecycle tracking and requirement instructions.
- **Remediation:** Block `dto.description` for `UserRole.STUDENT` in `updateRequirement`, restrict `submittedAt` and optionally `SUBMITTED` status unless `readinessStatus === READY_TO_SUBMIT` (or Curator confirmation), and validate `responsibleUserId` existence/role in `addRequirement`.

---

### SEC-11 — Internal `StudentIssue` Exposure Contradiction (`/issues/students/:studentId/shared`)
- **Severity:** Medium
- **Status:** Confirmed
- **Files & Lines:**
  - `server/src/modules/issues/issues.controller.ts:36-47`
  - `server/src/modules/issues/issues.service.ts:55-77`
  - `server/src/modules/activity-logs/activity-logs.service.ts:33-43`
- **Technical Explanation:**
  `IssuesController` (`issues.controller.ts:38`) and `IssuesService.findAll` (`issues.service.ts:74-75`) state that *"Student issues are strictly restricted to Admin and assigned Curators"*, and `ActivityLogsService` explicitly excludes `STUDENT_ISSUE_LOGGED`/`UPDATED`/`ARCHIVED` from student feeds (`activity-logs.service.ts:35-37`). However, `GET /issues/students/:studentId/shared` (`issues.controller.ts:32-47` & `issues.service.ts:55-69`) explicitly permits `UserRole.STUDENT` and returns every active `StudentIssue` row (`title`, `description`, `category`, `severity`, `status`, `nextAction`, `reportedBy`), only redacting `curatorComment` and `history`.
- **Safe Reproducible Scenario:** A Student (who does not see an Issues tab in UI or in activity logs) directly queries `GET /api/v1/issues/students/<ownStudentId>/shared` and reads internal staff escalation records (e.g., curator-logged `SEVERITY: HIGH` disciplinary/concern descriptions and reporter names).
- **Impact:** Unintended disclosure of confidential internal staff escalation metadata (`title`, `description`, `severity`, `nextAction`, reporter) to students.
- **Remediation:** Clarify business intent: if internal issues must remain strictly hidden from students, restrict `GET /issues/students/:studentId/shared` to `ADMIN` and `CURATOR` (or add an explicit `isStudentVisible` boolean flag on `StudentIssue` defaulting to `false`).

---

### SEC-12 — Global Reference Exposure to Curators via `GET /settings/reference` & `/students/groups`
- **Severity:** Medium
- **Status:** Confirmed
- **Files & Lines:**
  - `server/src/modules/settings/settings.controller.ts:27-35` & `settings.service.ts:85-141`
  - `server/src/modules/students/students.controller.ts:84-92` & `students.service.ts:1465-1512`
- **Technical Explanation:**
  `GET /settings/reference` and `GET /students/groups` return the full list of all active `StudentGroup` names, categories, descriptions, and/or `_count.memberships` across the entire platform to any `CURATOR`, even for cohorts/groups containing zero students assigned to that curator (`students.service.ts:1465-1496` masks `members` array for Curators, while still returning every group record's `name`, `category`, `description`, and `memberCount` = filtered count). (`GET /settings/reference` additionally returns `curatorCount`, `studentCount`, `admissionCycles`, and un-scoped `_count.memberships` across all groups.)
- **Safe Reproducible Scenario:** A newly created Curator with 0 assigned students calls `GET /api/v1/settings/reference` and `GET /api/v1/students/groups` and enumerates all platform group names, descriptions, total student counts, and curator counts.
- **Impact:** Minor cross-cohort metadata disclosure (group naming, total cohort sizes).
- **Remediation:** Scope `GET /students/groups` and curator-facing reference metadata to groups created by the curator or containing at least one active assigned student (keeping platform-wide totals Admin-only).

---

### SEC-13 — Student Self-Modification of Verified Profile Fields (`fullName`, `Schools`, `Activities`, `gpa`) Without Verification Lock
- **Severity:** Low
- **Status:** Confirmed
- **Files & Lines:**
  - `server/src/modules/students/students.controller.ts:195-208` & `students.service.ts:779-952`
  - `server/src/modules/students/academic-profile.controller.ts` & `academic-profile.service.ts:70-130, 305-405`
- **Technical Explanation:**
  `PATCH /students/:studentId` (`@StudentScopeParam('studentId', 'write-or-self')`) allows a `STUDENT` to freely modify `fullName`, `phone`, `photoUrl`, `programStartDate`, `graduationYear`, and summary `AcademicProfile` fields (`gpa`, `gradingScale`, `satScore`, `ieltsScore`, `toeflScore` at `students.service.ts:867-890`), as well as `StudentSchool` and `StudentActivity` entries without curator verification tracking (`AcademicRecord` and `TestScore` properly reset `verificationStatus` / `isVerified` on edit, whereas `AcademicProfile` summary scores/GPA at `students.service.ts:867-890` do not).
- **Safe Reproducible Scenario:** Student sends `PATCH /api/v1/students/<ownId>` with `{ "fullName": "...", "gpa": "4.00", "satScore": "1600" }` directly bypassing verified `AcademicRecord` / `TestScore` workflows.
- **Impact:** Students can alter display identity (`fullName`) or summary metrics (`gpa`/`satScore` on `AcademicProfile`) without curator review/audit flags.
- **Remediation:** Restrict `fullName` / `programStartDate` / summary score fields on `PATCH /students/:studentId` to staff (`ADMIN`/`PRIMARY CURATOR`), deriving `AcademicProfile` summary metrics from verified `AcademicRecord`/`TestScore` rows.

---

### SEC-14 — Logout Fails to Revoke Refresh Family When Refresh Cookie Is Absent (Bearer API Clients)
- **Severity:** Low
- **Status:** Confirmed
- **Files & Lines:**
  - `server/src/modules/auth/auth.controller.ts:79-93`
  - `server/src/modules/auth/auth.service.ts:420-449`
- **Technical Explanation:**
  `POST /auth/logout` extracts `rawRefreshToken` solely from `req.cookies?.[AUTH_COOKIE_NAMES.REFRESH_TOKEN]`. If an authenticated user invokes `/auth/logout` using an `Authorization: Bearer <accessToken>` header without cookies (or after cookie loss), `logout(undefined, user.id)` returns immediately at `L421-423` with HTTP 200 `"Logged out successfully"` while leaving existing `RefreshToken` rows active in PostgreSQL until natural 7-day expiry.
- **Safe Reproducible Scenario:** Authenticate, copy `wise_access_token` JWT, omit cookies, and call `POST /api/v1/auth/logout` with `Authorization: Bearer <token>`. Server returns `200 OK`, yet the previously issued `wise_refresh_token` remains valid for `/auth/refresh`.
- **Impact:** Incomplete session invalidation if Bearer clients or partial-cookie sessions attempt logout.
- **Remediation:** Support revoking all active refresh token families for `user.id` when `rawRefreshToken` is absent on an authenticated `/auth/logout` (or accept an explicit `{ allSessions?: boolean }` option), and consider revoking active access tokens via Redis/token-version claim on logout.

---

### SEC-15 — No Failed-Login Audit Trail or Per-Account Brute-Force Lockout
- **Severity:** Low
- **Status:** Confirmed
- **Files & Lines:**
  - `server/src/modules/auth/auth.service.ts:155-200`
  - `server/src/main.ts:91-130`
- **Technical Explanation:**
  `authService.login` only creates an `ActivityLog` entry on *successful* sign-in (`USER_LOGIN` at `L248`), never logging failed login attempts (`LOGIN_FAILED`). Rate limiting is keyed strictly by `${req.ip}:${req.path}` (`30` req/15 min), with no per-email failed-attempt counter or temporary lockout.
- **Safe Reproducible Scenario:** Send 100 wrong-password `POST /api/v1/auth/login` attempts distributed across 5 IPs against a target email; all 100 succeed in hitting Argon2 verification with zero `ActivityLog` entries recorded for security monitoring.
- **Impact:** Blind spot in security incident detection (no failed-login telemetry) and vulnerability to distributed password-spraying / low-entropy guessing (`SEC-01`) across rotating IPs.
- **Remediation:** Record `LOGIN_FAILED` events (storing email hash or masked identifier + IP/User-Agent, never the submitted password) and add per-account progressive backoff/lockout (stored in Redis or PostgreSQL) after `N` consecutive failures.

---

### SEC-16 — `ActivityLogsService` Curator Feed Retains Post-Unassignment Log Visibility
- **Severity:** Low
- **Status:** Confirmed
- **Files & Lines:**
  - `server/src/modules/activity-logs/activity-logs.service.ts:20-26`
- **Technical Explanation:**
  For `UserRole.CURATOR`, `findRecent` filters by `where: { curatorId: actor.curatorProfileId }` instead of querying `studentId: { in: activelyAssignedStudentIds }`. If a curator is later unassigned from a student (`CuratorStudentAssignment.isActive = false`), historical `ActivityLog` rows that still reference that curator's `curatorId` continue appearing in `GET /activity-logs`.
- **Safe Reproducible Scenario:** Assign Curator A to Student S -> Curator A logs activity (sets `curatorId = CuratorA.id`) -> Admin unassigns Curator A -> Curator A calls `GET /api/v1/activity-logs` and still sees historical log descriptions containing Student S's name/actions.
- **Impact:** Minor post-unassignment activity metadata retention visible to former curator.
- **Remediation:** Scope curator `ActivityLog` queries to `{ studentId: { in: activeAssignedStudentIds } }` (via `OwnershipService.getAssignedStudentIds`) OR `actorUserId: actor.id` for non-student actions.

---

### SEC-17 — Scheduler Auto-Escalation Race Condition Across Multi-Instance Deployments
- **Severity:** Info (becomes Medium if horizontally scaled to >1 backend instance)
- **Status:** Confirmed
- **Files & Lines:**
  - `server/src/modules/notifications/notifications.service.ts:64-79, 601-731`
- **Technical Explanation:**
  `NotificationsService.onModuleInit` starts an in-process 15-minute `setInterval` calling `runDeadlineReminders()`. While notification creation uses `BackgroundEventService.runOnce` (`dedupeKey` unique index `P2002` at `notifications.service.ts:204-218`), the preceding auto-escalation logic (`L693-731`) performs a non-transactional `findFirst` check followed by `studentIssue.create` for `OVERDUE_ESCALATION`. Under multi-replica deployment (`N >= 2` API pods running concurrently), two instances can simultaneously observe `!existingIssue` and create duplicate `StudentIssue` rows.
- **Safe Reproducible Scenario:** Run two API instances with `NODE_ENV=production` at the same startup second with an overdue deadline and `escalateOverdueTasks=true`; both execute `onModuleInit` after 15 seconds and race the `findFirst` -> `create` block.
- **Impact:** Duplicate `OVERDUE_ESCALATION` issue records under multi-instance scaling.
- **Remediation:** Wrap `runDeadlineReminders()` (or per-deadline escalation) inside a distributed Redis lock / PostgreSQL advisory lock (`pg_try_advisory_lock`) or dedicated unique `dedupeKey` / `BackgroundEventService.runOnce` key (`escalation:deadline:${dl.id}:${dueDateKey}`).

---

## 10. Prioritized Remediation Plan

> **Note:** No source files were modified during this audit. All changes below are recommendations awaiting user approval.

| Priority | Finding IDs | Recommended Actions | Effort |
| :--- | :--- | :--- | :--- |
| **P0 (Pre-Production Blocker)** | `SEC-01`, `SEC-04`, `SEC-09` | 1. Require `CREDENTIAL_VAULT_SECRET` in `env.validation.ts` for production & remove hardcoded fallback key; migrate off reversible password storage toward one-time activation + forced first-login password change.<br>2. Upgrade `nodemailer` to patched version (`>=10.6.4`) and verify SMTP delivery; schedule Prisma v7 upgrade.<br>3. Set `SWAGGER_ENABLED=false` default in production and disallow `SWAGGER_ENABLED=true` in `validateEnvironment` (`NODE_ENV=production`). | Medium |
| **P1 (High-Impact Isolation & Integrity)** | `SEC-02`, `SEC-03`, `SEC-10`, `SEC-11` | 1. Fix `ResourcesService.getBookmarks` (apply `buildStudentVisibilityWhere`), scope Curator `findVisible`/`findOne` for `INDIVIDUAL_STUDENT` resources, and tighten `ALL_STUDENTS` publish permission.<br>2. Restrict permanent hard-deletes (`DELETE /students/:id`, `DELETE /deadlines/:id/permanent`, `DELETE /archive/:cat/:id`) and global `StudentGroup` updates to `ADMIN` / group owner.<br>3. Scope `POST /universities/custom` (owner-scoped until Admin-approved), block student edits to `requirement.description` & `submittedAt`, and restrict `GET /issues/students/:id/shared` to staff only (unless `isStudentVisible` is introduced). | Medium |
| **P2 (Input, Storage & Session Hardening)** | `SEC-05`, `SEC-06`, `SEC-07`, `SEC-08`, `SEC-12` | 1. Enforce strict `http/https` URL validation across DTOs (`website`, `externalUrl`, `externalLink`, `photoUrl`), relative-path regex on `targetHref`, and frontend `toSafeHref()` sanitizer.<br>2. Add magic-byte validation on binary uploads, signed `ContentLength`/size range + `HeadObject` checks on S3 presigned uploads, and `ResponseContentDisposition: attachment` on presigned downloads.<br>3. Replace unbounded `rateBuckets` Map with `@nestjs/throttler` (Redis-backed when enabled) + per-account login failure tracking.<br>4. Enforce `Origin`/`Referer` check even when `Origin` is absent on cookie auth, and unify login timing + 401 error messages before checking account status.<br>5. Scope `GET /students/groups` & `/settings/reference` for curators and add CSP/HSTS headers in `next.config.mjs`. | Medium-High |
| **P3 (Defense-in-Depth & Telemetry)** | `SEC-13`, `SEC-14`, `SEC-15`, `SEC-16`, `SEC-17` | 1. Restrict student direct edits to `fullName` & summary scores without verification.<br>2. Revoke all user refresh families on cookie-less authenticated `/auth/logout`.<br>3. Add `LOGIN_FAILED` audit logging.<br>4. Filter curator `ActivityLog` feed by currently assigned student IDs.<br>5. Gate `runDeadlineReminders` escalation behind a distributed lock / `BackgroundEventService.runOnce`. | Low |
