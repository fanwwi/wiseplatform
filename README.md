# WISE Admissions Management Platform

Full-stack admissions advising & student progress management platform connecting **Administrators**, **Admissions Curators (Primary & Secondary)**, and **International University Applicants** with real-time PostgreSQL persistence, strict server-side RBAC, versioned assignment templates, 3-mode distribution, deadlines & immutable reschedule history, study resources, notifications, and live cohort analytics.

---

## 1. Platform Architecture

| Layer | Technology | Location |
| --- | --- | --- |
| Frontend | Next.js 16 (App Router, React 19, Turbopack), CSS Modules, Lucide Icons, EN/RU i18n | `src/` |
| Backend API | NestJS 11, TypeScript, Prisma ORM 6, Swagger/OpenAPI 3.0, Helmet, Class-Validator | `server/src/` |
| Database | PostgreSQL 16 (Prisma schema & SQL migrations) | `server/prisma/` |
| Auth | HttpOnly JWT Access + Rotating Refresh Cookies (with reuse detection) & Bearer support | `server/src/modules/auth/` |
| Storage | Private S3/R2-compatible presigned URLs (standby metadata mode when unconfigured) | `server/src/storage/` |
| Email | Provider abstraction (`smtp`, `console`, `memory` for dev/tests) + retry tracking | `server/src/mail/` |
| Background Jobs | Idempotent DB-backed dedupe (`ProcessedBackgroundEvent`) + optional Redis/BullMQ | `server/src/redis/` |

---

## 2. Roles & Permissions (RBAC)

- **ADMIN** (singleton platform operator): Full read/write access across students, curators, student groups, assignment templates, 3-mode assignment distribution, goals, universities, applications, deadlines, documents, internal issues & confidential notes, resources, broadcasts, reminder sweeps, live analytics/CSV export, and system settings.
- **PRIMARY CURATOR**: Read/write access scoped strictly to actively assigned `PRIMARY` students. Can onboard new students (auto-assigned as `PRIMARY`) with secure activation invitations, manage student groups, create reusable assignment templates, distribute assignments (`ALL`, `GROUPS`, `INDIVIDUAL`) to `PRIMARY` students, review submissions, manage goals/applications/deadlines/documents/issues/resources, and send announcements to their students.
- **SECONDARY CURATOR**: Strictly **read-only** advisory access to assigned `SECONDARY` students across all profiles, assignments, goals, deadlines, documents, and issues. All mutation endpoints return `403 Forbidden`.
- **STUDENT**: Self-scoped access to personal profile, academic profile, goals progress & review submissions, assignments & preserved submission history (with local draft auto-save), universities & applications, read-only deadlines + calendar, audience-targeted study resources (bookmarks & lesson progress), personal notifications & preferences, and Help Center with assigned Primary Curator contacts. Students can never access internal notes, staff issues, or modify deadlines.

---

## 3. Core Modules & Portal Routes

- **Public**: `/` (Landing + interactive FAQ), `/login`, `/activate` (single-use student invitation activation)
- **Admin (`/admin/*`)**: `/admin/dashboard`, `/admin/students`, `/admin/students/[id]` (360° profile with Academic, Goals, Assignments, Deadlines, Documents, Universities, Issues, Notes, Curators, Invitations), `/admin/curators`, `/admin/assignments` (Library + 5-step Distribution Wizard + Reviews + History), `/admin/goals`, `/admin/deadlines` (List + Calendar + Reschedule Audit), `/admin/resources`, `/admin/notifications` (Inbox + Broadcasts + Preferences + Reminder Sweep), `/admin/reports` (Live PostgreSQL Analytics + CSV Export), `/admin/settings`
- **Curator (`/curator/*`, `/profile/curator`)**: `/curator/dashboard`, `/curator/students` (Roster + Add Student Onboarding + Groups), `/curator/students/[id]`, `/curator/assignments` (Reviews + Templates + 5-step Distribution Wizard), `/curator/goals`, `/curator/deadlines`, `/curator/resources`, `/curator/notifications`, `/profile/curator`
- **Student (`/student/*`)**: `/student/dashboard`, `/student` (My Profile & Academic Profile), `/student/assignments`, `/student/universities`, `/student/deadlines`, `/student/resources`, `/student/notifications` (and `/student/messages`), `/student/help`

---

## 4. Prerequisites

- **Node.js** 20+ and **npm** 10+
- **Docker Desktop** (for local PostgreSQL 16 via `server/docker-compose.yml`) or a running PostgreSQL 16 instance

---

## 5. Local Development Setup

### Step 1 — Environment Files

Copy both example environment files and populate local values (never commit `.env` or `.env.local`):

**Windows PowerShell:**
```powershell
Copy-Item .env.example .env.local
Copy-Item server\.env.example server\.env
```

**Git Bash / macOS / Linux:**
```bash
cp .env.example .env.local
cp server/.env.example server/.env
```

### Step 2 — Start PostgreSQL (Docker)

**Windows PowerShell:**
```powershell
docker compose -f .\server\docker-compose.yml up -d postgres
docker compose -f .\server\docker-compose.yml ps
```

**Git Bash / macOS / Linux:**
```bash
docker compose -f server/docker-compose.yml up -d postgres
docker compose -f server/docker-compose.yml ps
```

### Step 3 — Install Dependencies & Apply Database Migrations

```powershell
# Frontend dependencies (root)
npm install

# Backend dependencies, Prisma client & migrations
cd server
npm install
npm run prisma:generate
npm run prisma:migrate:deploy
```

> **Initial Admin Bootstrap (first-time setup on an empty database only):**
> `npm run prisma:seed` creates the initial Admin account using `INITIAL_ADMIN_EMAIL` / `INITIAL_ADMIN_PASSWORD` from `server/.env` plus default categories & cycle. Never run destructive resets (`migrate reset` / `db push --force-reset`) on a database with real data.

### Step 4 — Start Backend & Frontend

Open two terminals:

**Terminal 1 — Backend API (`http://localhost:4000/api/v1`, Swagger at `/api/v1/docs`):**
```powershell
cd server
npm run start:dev
```

**Terminal 2 — Frontend (`http://localhost:3000`):**
```powershell
npm run dev
```

---

## 6. Environment Variables Summary

- **Frontend (`.env.local`):**
  - `NEXT_PUBLIC_API_URL`: Backend API base URL including prefix (default `http://localhost:4000/api/v1`).
- **Backend (`server/.env`):** See [`server/.env.example`](server/.env.example) and [`server/README.md`](server/README.md) for all database, JWT, cookie, SMTP, S3/R2, and Redis variables.

---

## 7. Email, Private File Storage & Redis Configuration

- **Email Delivery:** Set `MAIL_PROVIDER=smtp` and configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`. In local development/testing, `MAIL_PROVIDER=memory` records messages safely in memory without external SMTP credentials.
- **Private S3/R2 Storage:** Configure `STORAGE_ENDPOINT`, `STORAGE_REGION`, `STORAGE_BUCKET`, `STORAGE_ACCESS_KEY`, `STORAGE_SECRET_KEY`. Files are never public — downloads always require ownership verification and short-lived presigned URLs. When unconfigured, the platform runs transparently in metadata-only standby mode.
- **Redis / Queues:** Set `REDIS_ENABLED=true` with `REDIS_HOST`/`REDIS_PORT` in production if using distributed BullMQ workers. When `REDIS_ENABLED=false`, deadline reminders still run safely via DB-backed idempotency (`ProcessedBackgroundEvent`).

---

## 8. Running Tests & Verification

**Backend (TypeScript, Build, Unit, and Live PostgreSQL E2E):**
```powershell
cd server
npm run typecheck
npm run build
npm test
npm run test:e2e
```

**Frontend (Lint, Production Build, and API/Mapper Unit Tests):**
```powershell
npm run lint
npm run build
node --test src/lib/__tests__/*.test.mjs
```

---

## 9. Production Deployment Guide (Vercel + Managed Backend)

1. **Database:** Provision managed PostgreSQL 16 (Neon, Supabase, RDS, or Railway) and run `npm run prisma:migrate:deploy` from `server/`.
2. **Backend (Render / Railway / Fly.io / VPS behind HTTPS):**
   - Build command: `npm ci && npm run prisma:generate && npm run build`
   - Start command: `npm run start:prod`
   - Set `NODE_ENV=production`, strong `JWT_ACCESS_SECRET` & `JWT_REFRESH_SECRET` (32+ chars), `FRONTEND_ORIGIN=https://your-frontend.vercel.app`, `COOKIE_SECURE=true`, `COOKIE_SAME_SITE=none` (for cross-site HTTPS cookies), `MAIL_PROVIDER=smtp`, `DEV_MAILBOX_ENABLED=false`, and S3/R2 credentials.
3. **Frontend (Vercel):**
   - Set `NEXT_PUBLIC_API_URL=https://api.your-domain.com/api/v1` in Vercel Project Settings.
   - Deploy from main branch (`next build`).

---

## 10. Troubleshooting

- **`EPERM` on `query_engine-windows.dll.node` during `prisma generate`:** Stop any running `npm run start:dev` backend terminal first so Windows releases the DLL handle, then re-run `npm run prisma:generate`.
- **Cookie / CORS authentication issues:** Ensure `FRONTEND_ORIGIN` in `server/.env` matches the exact browser origin (e.g. `http://localhost:3000`) and `NEXT_PUBLIC_API_URL` uses the matching hostname (`localhost` vs `127.0.0.1`).
- **PostgreSQL connection refused:** Verify Docker Desktop is running and `docker compose -f .\server\docker-compose.yml ps` reports `postgres` as `healthy`.
