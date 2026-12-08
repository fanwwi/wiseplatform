# WISE Admissions Platform — Backend API (NestJS + Prisma + PostgreSQL)

Production REST API powering the WISE Admissions Management Platform.

## Architecture & Modules (`src/modules/`)

- `auth`: Login, HttpOnly JWT access cookies, atomic refresh-token rotation with reuse detection, `/auth/me`, `PATCH /auth/me/preferences` (EN/RU locale & timezone), logout. (Self-service password reset is intentionally disabled per owner policy — onboarding credentials are generated & viewable strictly by Admin.)
- `invitations`: Single-use hashed student activation tokens (`POST /students/:id/invitations` allowed for Admin & active `PRIMARY` Curator; public `/invitations/verify` & `/invitations/activate`).
- `users`: Admin user directory and activation management.
- `students`: Paginated student roster, 360° profile (`GET /students/:id`), per-student discipline analytics (`GET /students/:id/discipline`), academic profile (`/students/:id/academic/*`), curator onboarding (`POST /students`), archive/restore/delete, Primary/Secondary curator assignments & history, and **Student Groups** CRUD (`/students/groups`).
- `curators`: Curator directory, workload analytics, self-profile, assigned student roster, Admin-only encrypted credential lookup (`GET /curators/:id/credentials`, audited in `ActivityLog`).
- `archive`: Role-scoped Archive Center (`GET /archive`, `POST /archive/:category/:id/restore`, `DELETE /archive/:category/:id` strictly restricted to already-archived items).
- `goals`: Weighted admission goals, milestones, progress recalculation, review approval workflow, and immutable `GoalHistory`.
- `universities` & `applications`: Shared university catalog, programs, admission cycles, per-student applications, checklist requirements, and curator readiness reviews.
- `assignments` & `submissions`: Versioned assignment templates with rich metadata (RU/EN titles, target countries, education levels, program stage, checklist), **3-mode distribution** (`ALL`, `GROUPS`, `INDIVIDUAL`) with live duplicate preview (`POST /assignments/distribute/preview`), preserved submission attempts, curator reviews, and threaded comments.
- `deadlines`: Role-scoped deadlines, summary metrics, and mandatory-reason reschedules (`POST /deadlines/:id/reschedule`) preserving `initialDueAt` and immutable `DeadlineHistory`. Students are strictly blocked (`403`) from modifying deadlines.
- `issues`: Staff-only student escalations & audit history (`STUDENT` role strictly blocked with `403`).
- `notes`: Categorized individual student notes (`adminOnly` Curator→Admin & `curatorOnly` Admin→Curator confidential modes hidden from students; standard notes visible to Student/Curator/Admin with mandatory in-app notifications).
- `documents`: Ownership-enforced student & resource documents, MIME allowlist & 25MB validation, `storageKey` prefix scoping, verification status (Admin & Primary Curator only), and private S3/R2 presigned upload/download URLs (or local private disk `uploads/private/` for local dev when S3 is unconfigured).
- `resources`: Knowledge base with categories, visibility, audience targeting (`ALL_STUDENTS`, `GROUP`, `INDIVIDUAL_STUDENT`), student bookmarks, and `LessonProgress` tracking.
- `notifications`: Global `@Global()` dispatch engine respecting `NotificationPreference`, in-app inbox, read/archive controls, staff announcements (`NotificationBroadcast`), non-blocking email delivery with 2-attempt retry (`emailStatus`), and idempotent 3-day / 24h / overdue deadline reminders (`POST /notifications/reminders/run`).
- `reports`: Live PostgreSQL cohort analytics (`GET /reports/analytics`), platform overview (`GET /reports/overview`), and CSV export (`GET /reports/export`).
- `settings`: Singleton `SystemSetting` (`GET/PATCH /settings`), safe runtime status (zero secrets), and role-scoped reference data (`GET /settings/reference`).
- `activity-logs`: Role-scoped audit trail.
- `health`: PostgreSQL & runtime readiness endpoint (`/api/v1/health`).

## Commands

```powershell
# Install & generate Prisma client
npm install
npm run prisma:generate

# Apply pending migrations safely (non-destructive)
npm run prisma:migrate:deploy

# Start dev server (Swagger UI at http://localhost:4000/api/v1/docs)
npm run dev

# Typecheck & production build
npm run typecheck
npm run build

# Unit tests & Live PostgreSQL E2E test suites
npm test
npm run test:e2e
```

## Security Guarantees

- All endpoints require JWT auth by default (`JwtAuthGuard`) unless explicitly marked `@Public()`.
- `RolesGuard` + `StudentOwnershipGuard` + `OwnershipService` enforce RBAC & `PRIMARY` vs `SECONDARY` curator isolation on every route and service method.
- `ValidationPipe` runs with `whitelist: true` and `forbidNonWhitelisted: true`, including multipart upload metadata (`UploadDocumentDto`).
- Per-IP sliding-window rate limiting protects `/auth/*` and `/invitations/*` public endpoints; an Origin allowlist guard protects cookie-authenticated state-changing requests against cross-site CSRF.
- `BigInt` and `Prisma.Decimal` fields are cleanly serialized to JSON numbers.
- Password hashes and reset/invitation tokens are never returned in API responses or logs. Auto-generated onboarding passwords are AES-256-GCM encrypted at rest (`CREDENTIAL_VAULT_SECRET`) and decryptable strictly by `ADMIN` via audited endpoints (`GET /students/:id/credentials`, `GET /curators/:id/credentials`).
