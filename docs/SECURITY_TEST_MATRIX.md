# WISE Admissions Platform — Security Test Matrix

**Date:** 2026-12-08  
**Execution Policy:** All executed suites run hermetically (mocked Prisma/Redis/Storage/fetch) so zero rows in `wise_db` or uploaded storage files are modified. E2E integration suites targeting live PostgreSQL are updated for tightened RBAC contracts and prepared for isolated CI/staging execution.

---

## 1. Automated Verification Inventory (Executed & Passing)

### 1.1 Backend Unit & Security Regression Tests (`cd server && npm test`)
Runner: Jest (`5` suites, `46` assertions total).

| Test Suite | Tests | Scope & Verified Security Guarantees | Mocked vs Real Boundaries |
| :--- | :---: | :--- | :--- |
| [security-controls.spec.ts](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/server/src/common/security/security-controls.spec.ts) | `14` | **SEC-01:** 16-char CSPRNG generator diversity, `v2:` vault encryption isolation, strict rejection of missing `CREDENTIAL_VAULT_SECRET` in prod, opt-in legacy `v1:` fallback.<br>**SEC-05:** `@IsSafeHttpUrl` / `@IsSafeRelativeHref` rejection of `javascript:`, `ftp://`, protocol-relative `//`, scheme-less URLs.<br>**SEC-06:** Magic-byte validation for PDF/PNG/JPEG, spoofed executable `.pdf` rejection, HTML-in-`text/plain` rejection, `sanitizeContentDispositionFilename`.<br>**SEC-07:** `SecurityRateLimiter` sliding window enforcement, `maxBuckets` eviction bound (`DoS`), Redis path & fallback.<br>**SEC-08:** `evaluateCsrfRequest` blocking `Sec-Fetch-Site: cross-site`, foreign `Origin`/`Referer`, and headerless cookie POSTs while permitting `X-Requested-With: WISE-Web` & Bearer API requests. | Pure utility/unit tests + mocked Redis client in Redis branch tests. |
| [security-regression.spec.ts](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/server/src/modules/security-regression.spec.ts) | `14` | **SEC-08 / SEC-14 / SEC-15:** `AuthService.login` executes Argon2id timing check even for missing users, masks archived/inactive status behind `'Invalid email or password.'`, logs `LOGIN_FAILED` with SHA-256 email prefix, triggers 10-attempt `429` lockouts; `logout` revokes all families without cookies; `changePassword` verifies old password, clears vault, revokes tokens.<br>**SEC-02 / NEW-01:** `ResourcesService.getBookmarks` enforces group visibility; `findVisible` blocks unassigned Curator read; `ASSIGNMENTS.findTemplates(?visibility=DRAFT)` preserves Curator isolation.<br>**SEC-03:** `StudentsService.deleteStudent` & `updateGroup` block non-Admin / non-creator.<br>**SEC-10:** Blocks Student `description`, `submittedAt`, and premature `SUBMITTED` status unless `READY_TO_SUBMIT`.<br>**SEC-11 / SEC-12 / SEC-13 / SEC-16 / SEC-17 / SEC-06:** Blocks Student `issues/shared`; scopes `listGroups`; blocks Student overwrite of `gpa` / `programStartDate` & verified GPA; scopes Curator activity logs by active assignments; verifies advisory lock skip & `runOnce` escalation guard; verifies S3 `headObject` check & `ResponseContentDisposition: attachment`. | Real NestJS service classes with mocked `PrismaService`, `JwtService`, `ConfigService`, `OwnershipService`, `StorageService`, `BackgroundEventService`. |
| [dev-mailbox.spec.ts](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/server/src/mail/dev-mailbox.spec.ts) | `8` | `validateEnvironment` prod safeguards (`MAIL_PROVIDER=memory`, `DEV_MAILBOX_ENABLED=true`, default Swagger/prod Swagger opt-in, distinct JWT/Vault secrets, HTTPS `FRONTEND_ORIGIN`), `DevMailController` admin+dev guard protection, MIME-safe HTML sanitization in `DevMailboxService`. | Unit tests against `validateEnvironment` & mail services. |
| [goal-progress.util.spec.ts](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/server/src/common/utils/goal-progress.util.spec.ts) | `4` | Weighted milestone progress invariants & edge clamping. | Pure unit tests. |
| [test-score.util.spec.ts](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/server/src/common/utils/test-score.util.spec.ts) | `6` | Standardized test score normalization & validation bounds. | Pure unit tests. |

### 1.2 Frontend Unit & Static Security Tests (`node --test src/lib/__tests__/*.test.mjs`)
Runner: Node built-in test runner (`4` files, `18` test cases total).

| Test File | Tests | Scope & Verified Controls | Notes |
| :--- | :---: | :--- | :--- |
| [security-frontend.test.mjs](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/src/lib/__tests__/security-frontend.test.mjs) | `3` | **SEC-05:** `toSafeExternalUrl`, `toSafeAppHref`, `toSafeDownloadUrl` block `javascript:`, `data:`, `vbscript:`, `ftp:`, and `//evil` redirects.<br>**SEC-08:** `apiClient` sends `credentials: 'include'` and `'X-Requested-With': 'WISE-Web'` on POST/PATCH/PUT/DELETE/refresh.<br>**Static Bundle Audit:** Scans all `.js`/`.jsx` files under `src/` ensuring 0 `dangerouslySetInnerHTML`, `innerHTML`, `eval`, `new Function` sinks and 0 leaked secret-named `NEXT_PUBLIC_` variables. | `fetch` mocked in `apiClient` tests; real filesystem scan for static AST audit. |
| [phase3-services-and-mappers.test.mjs](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/src/lib/__tests__/phase3-services-and-mappers.test.mjs) | `8` | Verified academic/goal/application DTO mapping and student RBAC payload stripping. | `fetch` mocked. |
| [phase4-assignments.test.mjs](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/src/lib/__tests__/phase4-assignments.test.mjs) | `3` | Assignment mappers & submission/review API contract safety (`credentials: include`). | `fetch` mocked. |
| [phase5-final-completion.test.mjs](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/src/lib/__tests__/phase5-final-completion.test.mjs) | `4` | Groups, deadlines, issues, resources, notifications mappers. | Pure unit tests. |

### 1.3 Build, Lint & Supply Chain Gates

| Check Command | Purpose | Result |
| :--- | :--- | :--- |
| `cd server && npm run typecheck` | TypeScript strict compilation across `server/src` | Passed (`0` errors) |
| `cd server && npm run build` | NestJS production bundle compilation | Verified in final step |
| `npm run lint` | Frontend ESLint check | Passed (`0` errors, `5` existing `<img>` warnings) |
| `npm run build` | Next.js App Router production build (`next.config.mjs` CSP/headers) | Verified in final step |
| `npm audit --json` (root) | Frontend runtime + dev dependency advisories | `0` total vulnerabilities |
| `cd server && npm audit --omit=dev --json` | Backend runtime advisories | `4` High (`@prisma/config` CLI transitive deps; `nodemailer` `0`) |

---

## 2. E2E Integration Specs (Updated for Isolated Test Database Execution)

> **Important:** The E2E specifications below were **not executed** during this session to strictly avoid touching production-treated PostgreSQL (`wise_db`). Both suites were updated to match the tightened RBAC policies:

1. [phase5-final-platform-completion.e2e-spec.ts](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/server/test/phase5-final-platform-completion.e2e-spec.ts):
   - Updated hard-delete and resource bookmark/visibility expectations (`ADMIN`-only permanent deletes, Curator `GROUP`/`ALL_STUDENTS` scope guards).
2. [final-audit-security-and-tz.e2e-spec.ts](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/server/test/final-audit-security-and-tz.e2e-spec.ts):
   - Updated assertions for `SEC-01` (stronger password rules), `SEC-03` (`403` on Student `POST /universities/custom`, `ADMIN`-only permanent deadline delete), `SEC-11` (`403` on Student `GET /issues/students/:id/shared`), and `SEC-13` (`403` on Student direct `gpa`/`programStartDate` overwrite).

### Running E2E Safely Against a Dedicated Ephemeral PostgreSQL Database
Never run `npm run test:e2e` against the shared/production `DATABASE_URL`. Use an isolated database/container before CI merge:
```powershell
# Example isolated test DB container
docker run --name wise-test-pg -e POSTGRES_PASSWORD=testpass -e POSTGRES_DB=wise_e2e -p 5439:5432 -d postgres:16
$env:DATABASE_URL="postgresql://postgres:testpass@localhost:5439/wise_e2e?schema=public"
cd server
npx prisma migrate deploy
npm run test:e2e
```
