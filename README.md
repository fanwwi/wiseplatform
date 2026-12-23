# WISE Admissions Platform

WISE is a full-stack admissions advising and student progress management platform connecting **Administrators**, **Curators**, **Mentors**, and **Students** in a single structured workspace.

It replaces scattered spreadsheets and chat threads with real-time PostgreSQL persistence, strict server-side role-based access control (RBAC), independent Curator and Mentor ownership, structured assignment reviews, flexible examination tracking, meeting calendars, study modules, and live analytics.

---

## Table of Contents

1. [Core Platform Capabilities](#1-core-platform-capabilities)
2. [User Roles](#2-user-roles)
3. [Technical Stack](#3-technical-stack)
4. [High-Level Architecture](#4-high-level-architecture)
5. [Repository Structure](#5-repository-structure)
6. [Prerequisites](#6-prerequisites)
7. [Local Development Setup](#7-local-development-setup)
8. [Environment Variables](#8-environment-variables)
9. [Database & Prisma Migrations](#9-database--prisma-migrations)
10. [Seeding the Database](#10-seeding-the-database)
11. [Running Frontend & Backend](#11-running-frontend--backend)
12. [API Documentation](#12-api-documentation)
13. [Testing](#13-testing)
14. [Production Builds](#14-production-builds)
15. [Deployment Overview](#15-deployment-overview)
16. [Security & Access Control](#16-security--access-control)
17. [Additional Documentation](#17-additional-documentation)

---

## 1. Core Platform Capabilities

- **Independent Curator & Mentor Support**: Every student can have an assigned **Curator** and an assigned **Mentor** simultaneously, each with independent accounts, calendars, assignments, goals, milestones, requests, statistics, and review authority.
- **Homework & Assignment Lifecycle**: Task Bank templates, 3-mode distribution (`ALL`, `GROUPS`, `INDIVIDUAL`), explicit owner attribution (`All` / `Curator Assignments` / `Mentor Assignments`), multi-attempt submissions, revision requests, explicit rejections (`Not Accepted` with reason), overdue & missed-deadline tracking, and audited Admin overrides.
- **Meetings, Notes, Follow-up & Monthly Availability**: Monthly availability calendar and weekday schedule generator (with breaks, unavailable dates, IANA timezone conversion, idempotent duplicate prevention, and booked-meeting protection), conflict-free 1:1 booking for Students with both their Curator and their Mentor, structured 4-tab Meeting Details workspace (Information, Meeting Notes with private staff-only internal notes, Follow-up Tasks, and Homework integrated directly into the Assignments system via `meetingId`), unified Student/Staff deadline + meeting calendars, and optional Google Calendar sync.
- **Requests**: Student review requests (essays, documents, college lists, general questions) with customizable categories and explicit recipient routing (`Curator`, `Mentor`, or `Both`).
- **Goals & Milestones**: Weighted admission goals, milestone checklists, review workflows, and immutable plan history.
- **Academic Profile & Flexible Examinations**: GPA, schools, academic records, extracurriculars, and an extensible **Academic Headlines** exam system supporting predefined exams (`IELTS`, `SAT`, `TOEFL`, `CSCA`, `ACT`, `Duolingo English Test`, `PTE Academic`, `Cambridge English`, `GRE`, `GMAT`) plus arbitrary **Other / Custom Exams** with custom scoring scales.
- **University Applications**: Shared university catalog, admission cycles, per-student applications, checklist requirements, and readiness reviews.
- **Documents & External Links**: Student document repository supporting both private binary file uploads (S3/R2 or local private disk) and staff-added public HTTPS external links (Google Docs, Drive, Sheets, Slides, Notion, etc.) with strict URL validation and role-isolated edit/delete ownership.
- **Learning Library, Video Subtitles & Staff Access**: Structured video modules, protected playback sessions (Cloudflare Stream / YouTube / Vimeo embeds), multi-language `.srt`/`.vtt` video subtitle management with in-player CC switching, quizzes, student/group access controls, multi-module Curator/Mentor access assignment with dashboard access cards, and study guides.
- **Notifications, Reports & Statistics**: In-app notification center with sender role attribution, email delivery abstraction, idempotent deadline/meeting reminders, role-separated statistics, and CSV/PDF reporting.
- **Bilingual UI & Theme Support**: Full English and Russian localization (`EN` / `RU`) and Light/Dark theme support.

---

## 2. User Roles

| Role | Responsibility & Scope |
| --- | --- |
| **Admin** | Platform-wide management of Students, Curators, Mentors, groups, admission cycles, assignments, meetings, requests, learning library, reports, archive, and settings. Performs audited overrides when needed. |
| **Curator** | Independent admissions advisor assigned to students as **Primary** (read/write on assigned students and Curator-owned work) or **Secondary** (read-only). Cannot approve, reject, or modify Mentor-owned work. |
| **Mentor** | Independent professional with full functional parity with Curators for assigned students (assignments, goals, milestones, meetings, requests, exams, learning access, statistics). Cannot approve, reject, or modify Curator-owned work. |
| **Student** | Self-scoped portal for Academic Profile & Headlines, flexible exams, assignments (`All`, `Curator`, `Mentor`), goals, university applications, meetings with Curator & Mentor, calendar/deadlines, requests, learning library, notifications, and statistics. |

See [`docs/security/PERMISSIONS_MATRIX.md`](docs/security/PERMISSIONS_MATRIX.md) for the full capability matrix.

---

## 3. Technical Stack

- **Frontend**: Next.js 16 (App Router, React 19, Turbopack), CSS Modules, Lucide React icons, custom EN/RU i18n context.
- **Backend**: NestJS 11, TypeScript 5.9, Prisma ORM 6, `class-validator` / `class-transformer`, Helmet, Swagger/OpenAPI 3.0.
- **Database**: PostgreSQL 16.
- **Optional Infrastructure**: Redis / BullMQ (background jobs & presence), S3-compatible object storage (MinIO locally, Cloudflare R2 / AWS S3 in production), SMTP email, Google Calendar OAuth 2.0, Cloudflare Stream private video playback.

---

## 4. High-Level Architecture

```text
Browser (Next.js App Router — src/)
   │  HttpOnly JWT Cookies (or Bearer token)
   │  Same-origin proxy (/api/v1) or direct HTTPS API URL
   ▼
NestJS REST API (server/src/, prefix /api/v1)
   ├── Global Guards: JwtAuthGuard -> RolesGuard -> OwnershipService
   ├── Domain Modules: auth, students, curators, mentors, assignments,
   │   submissions, goals, deadlines, meetings, requests, universities,
   │   applications, learning, resources, documents, notes, issues,
   │   notifications, reports, statistics, archive, settings, google-calendar
   ├── Storage Abstraction: S3 / R2 presigned URLs (local private disk fallback)
   ├── Mail Abstraction: SMTP / console / in-memory dev mailbox
   └── Prisma ORM ──► PostgreSQL 16 (+ optional Redis)
```

For deeper architectural details, see [`docs/architecture/CODEBASE_ARCHITECTURE.md`](docs/architecture/CODEBASE_ARCHITECTURE.md).

---

## 5. Repository Structure

```text
wiseplatform/
├── README.md                       # Primary project documentation
├── SITEMAP.md                      # Complete role-based application sitemap
├── .env.example                    # Frontend environment variable template
├── next.config.mjs                 # Next.js configuration & optional /api/v1 proxy rewrite
├── package.json                    # Frontend dependencies & scripts
├── docs/
│   ├── architecture/
│   │   └── CODEBASE_ARCHITECTURE.md
│   ├── development/
│   │   └── GOOGLE_CALENDAR_SETUP.md
│   └── security/
│       ├── PERMISSIONS_MATRIX.md
│       └── PRODUCTION_SECURITY_CHECKLIST.md
├── public/                         # Static assets (logo, imagery)
├── src/
│   ├── app/                        # Next.js App Router pages (admin, curator, mentor, student, profile, login)
│   ├── components/                 # Modular domain-based UI components
│   │   ├── academic-profile/       # AcademicProfilePanel, AcademicHeadlinesSection
│   │   ├── applications/           # StudentApplicationsPanel
│   │   ├── archive/                # ArchiveCenterWorkspace
│   │   ├── assignments/            # StudentAssignmentsPanel, DistributionWizard, Review/History modals
│   │   ├── common/                 # Shared UI badges, selects, support team & assignment overview cards
│   │   ├── deadlines/              # DeadlinesWorkspace, StudentDeadlinesPanel
│   │   ├── documents/              # StudentDocumentsPanel
│   │   ├── goals/                  # GoalsWorkspace, StudentGoalsPanel, Milestone modals
│   │   ├── layout/                 # Public Header & Footer
│   │   ├── learning/               # Video lessons LMS, secure player, access panels
│   │   ├── meetings/               # MeetingsWorkspace, MeetingsCalendar, Google Calendar card
│   │   ├── notifications/          # NotificationCenterWorkspace
│   │   ├── requests/               # StudentRequestsPanel, RequestCategoriesManager
│   │   ├── resources/              # ResourcesWorkspace
│   │   ├── statistics/             # StatisticsWorkspace, charts, role selectors, export
│   │   └── students/               # Discipline bar, groups manager, notes/issues panel
│   ├── hooks/                      # Reusable React hooks (e.g., useUnreadNotifications)
│   ├── i18n/                       # EN/RU translations & LanguageContext
│   └── lib/                        # API client, domain services, mappers, formatters, frontend tests
└── server/
    ├── .env.example                # Backend environment variable template
    ├── docker-compose.yml          # Local PostgreSQL (+ optional Redis / MinIO)
    ├── package.json                # Backend dependencies & scripts
    ├── prisma/
    │   ├── schema.prisma           # PostgreSQL data model
    │   ├── migrations/             # Forward-only Prisma SQL migrations
    │   ├── seed.cjs                # Production-safe idempotent bootstrap seed
    │   └── seed.ts                 # TypeScript source mirror of bootstrap seed
    └── src/
        ├── common/                 # Guards, decorators, ownership & overdue utilities, validators
        ├── config/                 # Environment validation
        ├── health/                 # Readiness/health checks
        ├── mail/                   # SMTP / console / memory mail delivery
        ├── modules/                # 25 NestJS domain modules + Jest specs
        ├── prisma/                 # PrismaService lifecycle wrapper
        ├── redis/                  # Redis & background event idempotency
        └── storage/                # S3 / R2 / local private disk storage service
```

---

## 6. Prerequisites

- **Node.js** 20+ and **npm** 10+
- **PostgreSQL 16** (or **Docker Desktop** to run `server/docker-compose.yml`)

---

## 7. Local Development Setup

### 1. Clone and configure environment files

```bash
cp .env.example .env.local
cp server/.env.example server/.env
```

*(On Windows PowerShell use `Copy-Item .env.example .env.local` and `Copy-Item server\.env.example server\.env`.)*

### 2. Start PostgreSQL

```bash
docker compose -f server/docker-compose.yml up -d postgres
```

### 3. Install dependencies

```bash
# Frontend (from repository root)
npm install

# Backend (from server/)
cd server
npm install
```

### 4. Generate Prisma client and apply migrations

```bash
cd server
npm run prisma:generate
npm run prisma:migrate:deploy
```

### 5. Bootstrap initial Admin and reference data (empty database only)

Configure `INITIAL_ADMIN_EMAIL` and `INITIAL_ADMIN_PASSWORD` (minimum 12 characters) in `server/.env`, then run:

```bash
cd server
npm run prisma:seed
```

---

## 8. Environment Variables

Never commit `.env`, `.env.local`, or real secrets to version control.

### Frontend (`.env.example` -> `.env.local`)

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_API_URL` | Public API base URL including `/api/v1` (e.g. `http://localhost:4000/api/v1` locally, or `/api/v1` when using the same-origin proxy in production). |
| `BACKEND_INTERNAL_URL` | Optional production backend origin used by `next.config.mjs` to proxy `/api/v1/*` requests server-side without cross-site cookie issues. |

### Backend (`server/.env.example` -> `server/.env`)

Key groups (see [`server/.env.example`](server/.env.example) for the complete annotated list):
- **Core & Database**: `NODE_ENV`, `PORT`, `API_PREFIX`, `APP_TIMEZONE`, `FRONTEND_ORIGIN`, `DATABASE_URL`
- **Authentication & Secrets**: `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `CREDENTIAL_VAULT_SECRET`, `COOKIE_SECURE`, `COOKIE_SAME_SITE`
- **Storage**: `STORAGE_PROVIDER`, `STORAGE_ENDPOINT`, `STORAGE_BUCKET`, `STORAGE_ACCESS_KEY`, `STORAGE_SECRET_KEY`
- **Email**: `MAIL_PROVIDER` (`memory` | `console` | `smtp`), `MAIL_FROM`, `SMTP_*`
- **Initial Bootstrap Seed**: `INITIAL_ADMIN_EMAIL`, `INITIAL_ADMIN_PASSWORD`, `INITIAL_ADMIN_NAME`
- **Optional Integrations**: `REDIS_*`, `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` / `GOOGLE_REDIRECT_URI` / `GOOGLE_TOKEN_ENCRYPTION_KEY`, `VIDEO_PLAYBACK_TOKEN_SECRET`, `CLOUDFLARE_STREAM_*`

---

## 9. Database & Prisma Migrations

All schema changes use **forward-only Prisma migrations** in `server/prisma/migrations/`.

| Command (run in `server/`) | Purpose |
| --- | --- |
| `npm run prisma:generate` | Regenerates the Prisma Client after schema changes. |
| `npm run prisma:migrate:dev` | Creates and applies a new migration during local development. |
| `npm run prisma:migrate:deploy` | Safely applies pending migrations in staging/production (non-destructive). |
| `npm run prisma:studio` | Opens Prisma Studio locally to inspect database records. |

> Never run `prisma migrate reset` or `prisma db push --force-reset` against a database containing real user data.

---

## 10. Seeding the Database

`npm run prisma:seed` (in `server/`) executes `node prisma/seed.cjs` (`server/prisma/seed.cjs`). It is **idempotent and non-destructive**:

- **Initial Admin**: Creates the singleton `ADMIN` user from `INITIAL_ADMIN_EMAIL`, `INITIAL_ADMIN_PASSWORD`, and `INITIAL_ADMIN_NAME` *only if* no Admin account exists yet. If an Admin already exists, it skips creation without modifying credentials.
- **Reference Categories**: Ensures default assignment categories, resource categories, and bilingual request categories exist (`skipDuplicates: true`).
- **Admission Cycles**: Ensures active admission cycles (`2026-2027`, `2027-2028`, `2028-2029`) exist without overwriting existing cycles.
- **System Settings**: Ensures the default `SystemSetting` record exists (`upsert` with empty `update`).

No sample students, curators, or mentors are inserted by the production seed script.

---

## 11. Running Frontend & Backend

Open two terminals:

**Backend API** (`http://localhost:4000/api/v1`):
```bash
cd server
npm run dev
```

**Frontend App** (`http://localhost:3000`):
```bash
npm run dev
```

---

## 12. API Documentation

- **API Documentation & Key Feature Endpoints** (all under `/api/v1`):
  - **Video Subtitles**: `GET /learning/lessons/:lessonId/subtitles`, `GET /learning/lessons/:lessonId/subtitles/:subtitleId`, `POST /learning/lessons/:lessonId/subtitles`, `POST /learning/lessons/:lessonId/subtitles/upload`, `PATCH /learning/lessons/:lessonId/subtitles/:subtitleId`, `PUT /learning/lessons/:lessonId/subtitles/:subtitleId/replace`, `DELETE /learning/lessons/:lessonId/subtitles/:subtitleId`.
  - **Staff Learning Access**: `GET /learning/my-staff-access`, `GET /learning/staff-access`, `PUT /learning/staff/:userId/modules`, `PUT /learning/staff-access/bulk`.
  - **Meeting Notes, Follow-up Tasks & Homework**: `PATCH /meetings/:id/notes`, `POST /meetings/:id/publish-workspace`, `POST /meetings/:id/follow-up-tasks`, `PATCH /meetings/:id/follow-up-tasks/:taskId`, `DELETE /meetings/:id/follow-up-tasks/:taskId`, `POST /meetings/:id/homework`, `PATCH /meetings/:id/homework/:assignmentId`.
  - **External Document Links**: `POST /documents/links` (plus existing `GET /documents/students/:studentId`, `PATCH /documents/:documentId`, `DELETE /documents/:documentId`).
  - **Monthly Availability**: `GET /meetings/availability/monthly`, `POST /meetings/availability/monthly/preview`, `POST /meetings/availability/monthly/generate`, `POST /meetings/availability/monthly/unavailable-date`.

### Known Limitations
- **Video Subtitle Synchronization**: Synchronized caption overlays rely on player time events (supported for YouTube, Vimeo, Cloudflare Stream, and direct HTML5 playback). Embed providers that do not emit playback time postMessages (such as Loom) cannot advance synchronized caption overlays.
- **External Document Links**: Only public `https://` URLs without embedded credentials or local/private network hosts are accepted; external links cannot be attached as binary assignment submission files or binary resource files (use the dedicated external link field instead).

When `SWAGGER_ENABLED=true` (enabled by default in local development, disabled in production unless explicitly opted in), interactive OpenAPI 3.0 documentation is served at:

- `http://localhost:4000/api/v1/docs`

Health readiness endpoint:
- `GET http://localhost:4000/api/v1/health`

---

## 13. Testing

### Backend (run in `server/`)

```bash
# TypeScript type-check
npm run typecheck

# Unit & service/RBAC integration tests (Jest)
npm test

# End-to-end tests (requires running PostgreSQL)
npm run test:e2e
```

### Frontend (run in repository root)

```bash
# ESLint
npm run lint

# Frontend mapper, API client & UI wiring tests (Node test runner)
node --test src/lib/__tests__/*.test.mjs
```

---

## 14. Production Builds

### Frontend (repository root)

```bash
npm run build
npm run start
```

### Backend (`server/`)

```bash
npm run build
npm run start:prod
```

---

## 15. Deployment Overview

- **Frontend (e.g., Vercel)**: Set `NEXT_PUBLIC_API_URL=/api/v1` and `BACKEND_INTERNAL_URL=https://<your-backend-host>` to route API calls through Next.js's same-origin rewrite (`next.config.mjs`), avoiding third-party cookie restrictions.
- **Backend (e.g., Railway / Render / Docker)**:
  - Build command: `npm run prisma:generate && npm run build`
  - Start command: `npm run start:deploy` (runs `prisma migrate deploy && node prisma/seed.cjs && node dist/main`)
  - Configure PostgreSQL `DATABASE_URL`, strong 32+ character secrets (`JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `CREDENTIAL_VAULT_SECRET`, `VIDEO_PLAYBACK_TOKEN_SECRET`), `FRONTEND_ORIGIN`, `COOKIE_SECURE=true`, and S3/R2 storage credentials.

---

## 16. Security & Access Control

- **Authentication**: HttpOnly JWT access cookies + rotating refresh tokens with reuse detection and session revocation; Argon2id password hashing.
- **Authorization**: Global `JwtAuthGuard` + `RolesGuard` + `OwnershipService` enforce role isolation (`ADMIN`, `CURATOR`, `MENTOR`, `STUDENT`), `PRIMARY` vs `SECONDARY` curator scopes, and strict cross-role assignment/goal/milestone/meeting/request ownership.
- **Input & Upload Hardening**: NestJS `ValidationPipe` (`whitelist: true`, `forbidNonWhitelisted: true`), MIME allowlists, 25 MB upload limits, and safe URL validation.
- **Auditability**: Administrative overrides, deadline reschedules, credential reveals, and key academic actions are recorded in `ActivityLog` and domain history tables.

See [`docs/security/PRODUCTION_SECURITY_CHECKLIST.md`](docs/security/PRODUCTION_SECURITY_CHECKLIST.md) for deployment security checks.

---

## 17. Additional Documentation

- **Application Sitemap**: [`SITEMAP.md`](SITEMAP.md)
- **Codebase Architecture**: [`docs/architecture/CODEBASE_ARCHITECTURE.md`](docs/architecture/CODEBASE_ARCHITECTURE.md)
- **Permissions Matrix**: [`docs/security/PERMISSIONS_MATRIX.md`](docs/security/PERMISSIONS_MATRIX.md)
- **Production Security Checklist**: [`docs/security/PRODUCTION_SECURITY_CHECKLIST.md`](docs/security/PRODUCTION_SECURITY_CHECKLIST.md)
- **Google Calendar Setup**: [`docs/development/GOOGLE_CALENDAR_SETUP.md`](docs/development/GOOGLE_CALENDAR_SETUP.md)
- **Backend Module Guide**: [`server/README.md`](server/README.md)
