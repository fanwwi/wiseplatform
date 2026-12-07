# WISE Admissions Platform — Backend API (NestJS + Prisma + PostgreSQL)

Production REST API powering the WISE Admissions Management Platform.

## Architecture & Modules (`src/modules/`)

- `auth`: Login, HttpOnly JWT access cookies, atomic refresh-token rotation with reuse detection, `/auth/me` (returning `studentProfileId` & `curatorProfileId`), logout.
- `invitations`: Single-use hashed student activation tokens (`POST /students/:id/invitations` allowed for Admin & active `PRIMARY` Curator; public `/invitations/verify` & `/invitations/activate`).
- `users`: Admin user directory and activation management.
- `students`: Paginated student roster, 360° profile (`GET /students/:id`), curator onboarding (`POST /students` allowed for Admin & Curator with auto-`PRIMARY` assignment and capacity checks), archive & restore (`POST /students/:id/restore`), Primary/Secondary curator assignments & history, and **Student Groups** CRUD (`/students/groups`).
- `curators`: Curator directory, workload analytics, self-profile, assigned student roster.
- `academic`: Academic profile, schools, versioned academic records, standardized tests, English proficiency, extracurricular activities & honors.
- `goals`: Weighted admission goals, milestones, progress recalculation, review approval workflow, and immutable `GoalHistory`.
- `universities` & `applications`: Shared university catalog, programs, admission cycles, per-student applications, checklist requirements, and curator readiness reviews.
- `assignments` & `submissions`: Versioned assignment templates with rich metadata (RU/EN titles, target countries, education levels, program stage, checklist), **3-mode distribution** (`ALL`, `GROUPS`, `INDIVIDUAL`) with live duplicate preview (`POST /assignments/distribute/preview`), preserved submission attempts, curator reviews, and threaded comments.
- `deadlines`: Role-scoped deadlines, summary metrics, and mandatory-reason reschedules (`POST /deadlines/:id/reschedule`) preserving `initialDueAt` and immutable `DeadlineHistory`. Students are strictly blocked (`403`) from modifying deadlines.
- `issues`: Staff-only student escalations & audit history (`STUDENT` role strictly blocked with `403`).
- `notes`: Staff-only internal curator notes (with `adminOnly` confidentiality).
- `documents`: Ownership-enforced student & resource documents, MIME allowlist & 25MB validation, verification status (Admin & Primary Curator only), and private S3/R2 presigned upload/download URLs with honest standby mode when S3 is unconfigured.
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
npm run start:dev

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
- `ValidationPipe` runs with `whitelist: true` and `forbidNonWhitelisted: true`.
- `BigInt` fields (`Document.fileSizeBytes`) are cleanly serialized to JSON numbers.
- No secrets, tokens, or password hashes are ever returned in API responses or logs.
