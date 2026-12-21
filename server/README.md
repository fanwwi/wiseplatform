# WISE Admissions Platform — Backend API (NestJS + Prisma + PostgreSQL)

Production REST API powering the WISE Admissions Platform. See the root [`README.md`](../README.md) for full local setup, environment variables, and deployment documentation.

## Domain Modules (`src/modules/`)

- `auth`: Login, HttpOnly JWT access cookies, atomic refresh-token rotation with reuse detection, `/auth/me`, `PATCH /auth/me/preferences`, logout.
- `users`: Admin user directory and activation management.
- `students`: Paginated student roster, 360° profile (`GET /students/:id`), discipline analytics, academic profile & flexible examinations (`test_scores`), Curator & Mentor onboarding (`POST /students`), independent Primary/Secondary Curator and Mentor assignments, and Student Groups CRUD.
- `curators`: Curator directory, self-activation, workload analytics, assigned roster, and audited Admin credential lookup.
- `mentors`: Independent Mentor directory, self-activation, workload analytics, assigned roster, and audited Admin credential lookup.
- `assignments` & `submissions`: Task Bank templates, 3-mode distribution (`ALL`, `GROUPS`, `INDIVIDUAL`), explicit `ownerRole` selection, strict Curator vs Mentor independent ownership, preserved submission attempts, reviews (`APPROVED`, `REVISION_REQUIRED`, `NOT_ACCEPTED`), audited Admin overrides, and threaded comments.
- `goals`: Weighted admission goals, milestones, progress recalculation, independent Curator/Mentor ownership, review approvals, and immutable `GoalHistory`.
- `deadlines`: Role-scoped deadlines with `ownerRole`/`mentorId`/`curatorId` filtering, mandatory-reason reschedules, and immutable `DeadlineHistory`.
- `meetings`: Conflict-free 1:1 meeting booking for Students with both their assigned Curator and assigned Mentor, separate Curator/Mentor weekly availability windows, and role-isolated calendars.
- `requests`: Customizable request categories and explicit `targetRole` routing (`CURATOR`, `MENTOR`, or both) with independent review authority.
- `universities` & `applications`: Shared university catalog, programs, admission cycles, per-student applications, checklist requirements, and readiness reviews.
- `learning`: Video Learning Library (modules, stages, lessons, sequential progression, quizzes, student/group access overrides, and signed Cloudflare Stream playback sessions).
- `resources`: Study materials knowledge base with audience targeting, bookmarks, and lesson progress.
- `documents`: Ownership-enforced student/resource file metadata, MIME & size validation, and private S3/R2 presigned URLs (local private disk fallback in development).
- `notes` & `issues`: Categorized student notes (including staff-only visibility) and staff-only escalations (`STUDENT` blocked with `403`).
- `notifications`: Global notification dispatcher with sender attribution, user preferences, staff broadcasts, email delivery with retry, and idempotent deadline/meeting reminders.
- `reports` & `statistics`: Live PostgreSQL cohort analytics, separated Curator/Mentor metrics, CSV export, and per-entity statistics.
- `archive`: Role-scoped Archive Center (archive, restore, and Admin-only permanent deletion of archived records).
- `presence`: Online/recently-active presence tracking.
- `google-calendar`: OAuth 2.0 connection (AES-256-GCM encrypted tokens) and non-blocking calendar event sync.
- `settings`: Singleton `SystemSetting`, safe runtime diagnostics, and role-scoped reference data.
- `activity-logs`: Role-scoped audit trail.
- `health`: Database and runtime readiness check (`/api/v1/health`).

## Commands

```bash
npm install
npm run prisma:generate
npm run prisma:migrate:deploy
npm run prisma:seed
npm run dev
npm run typecheck
npm run build
npm test
npm run test:e2e
```
