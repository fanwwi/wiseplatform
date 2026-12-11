# Regression Test Report

Environment: Windows, local Docker PostgreSQL 16 (`wise-postgres`), Prisma 6.19.3, Node. Results below are from runs actually executed in this session after the final code edits.

| Check | Command | Result |
|---|---|---|
| Backend typecheck | `npm run typecheck` (server) | 0 errors |
| Backend build | `npm run build` (server, `nest build`) | exit 0 |
| Backend unit tests | `npm test` (server) | **14 suites, 101/101 passed** |
| Backend E2E (real PostgreSQL) | `npm run test:e2e` (server) | **6 suites, 43/43 passed** |
| Migrations | `prisma migrate status` | 25 migrations, schema up to date |
| Frontend lint | `npm run lint` | 0 errors (4 pre-existing `<img>` warnings) |
| Frontend unit tests | `node --test src/lib/__tests__/*.test.mjs` | 27/27 passed |
| Frontend production build | `npm run build` | exit 0, 48 routes (needed one retry after clearing `.next` due to a transient Windows EPERM, no code change) |

## New automated tests
`phase1-lifecycle-presence.spec.ts` (7), `phase2-student-inactivity-filters.spec.ts` (6), `phase3-milestones-groups-submissions.spec.ts` + updated `goals-milestones.spec.ts`, `phase4-meetings-reminders.spec.ts` (4), `phase5-learning-lms.spec.ts` (4), `phase6-statistics-calendar.spec.ts` (4).

## Existing tests modified (and why)
- E2E fixtures now activate freshly created curators via `POST /curators/me/activate` (Feature 1) or create them as `ACTIVE`.
- First submissions now expect `REQUIRES_CHECK` (Feature 11); inline milestones in goal creation include a task (Feature 7).
- Unit mocks updated for `studentProfile.update` (curator-activity tracking) and the extended reminder result shape.
- Stale pre-existing assertions aligned with current controller policy: student self-edit of `satScore` is forbidden (403), shared-issues endpoint is staff-only, CSV headers are quoted, categories may be created by curators (students forbidden). These behaviours predate this work (controllers unchanged vs `HEAD`).

## Not tested / limitations
- No browser-based/manual responsive (280px) or dark/light verification.
- Google Calendar only against mocked HTTP; no live Google run.
- No load/performance benchmarking; N+1 avoided by design (groupBy/batched queries) but not measured.
- Multi-instance scheduler behaviour not exercised in a real cluster.
- Presence with live Redis not exercised (`REDIS_ENABLED=false` in tests).
- Several E2E console `prisma:error` lines about `processedBackgroundEvent` unique constraint are expected idempotency collisions, not failures.
