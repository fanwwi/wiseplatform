# Regression Test Report

Environment: Windows, Prisma 6.19.3, Node v24.15.0. Results below reflect the latest verification pass after fixing Google Calendar multi-origin/callback handling, API query serialization, CSP video embeds, CSS styling tokens, `REQUIRES_CHECK` overdue/reporting predicates, and task-based milestone progress queries.

| Check | Command | Result |
|---|---|---|
| Backend typecheck | `npm run typecheck` (server) | 0 errors |
| Backend build | `npm run build` (server, `nest build`) | exit 0 |
| Backend unit tests | `npm test` (server) | **14 suites, 103/103 passed** |
| Backend E2E (real PostgreSQL) | `npm run test:e2e` (server) | Not re-run in this pass (local PostgreSQL at `localhost:5432` was stopped; previous commit ran 6 suites, 43/43 passed) |
| Migrations | `prisma migrate status` | Could not connect to stopped local DB in this pass (no schema/migration changes were made; 25 migrations remain intact) |
| Frontend lint | `npm run lint` | 0 errors (4 pre-existing `<img>` warnings) |
| Frontend unit tests | `node --test src/lib/__tests__/*.test.mjs` | **30/30 passed** (includes 3 new integration/CSS/CSP tests) |
| Frontend production build | `npm run build` | exit 0, 48 routes (passed on retry after transient Windows EPERM on `.next` mkdir) |

## New automated tests
- Backend: `phase1-lifecycle-presence.spec.ts` (7), `phase2-student-inactivity-filters.spec.ts` (6), `phase3-milestones-groups-submissions.spec.ts` + updated `goals-milestones.spec.ts`, `phase4-meetings-reminders.spec.ts` (4), `phase5-learning-lms.spec.ts` (4), `phase6-statistics-calendar.spec.ts` (6, including multi-origin `FRONTEND_ORIGIN`, open-redirect rejection, real Google callback params, HTTP 401 revocation, and `REQUIRES_CHECK` overdue check).
- Frontend: `src/lib/__tests__/platform-integrations.test.mjs` (3 tests covering `statisticsApi` / `learningApi` query serialization, `Admin.module.css` class coverage across all new workspaces, and `next.config.mjs` CSP `frame-src` for YouTube/Vimeo/Loom).

## Bugs found and fixed in this verification pass
1. **Google Calendar OAuth callback rejected by `forbidNonWhitelisted`**: Google sends `scope`, `authuser`, `prompt`, `hd`, `iss` on callback; updated `GoogleOAuthCallbackQueryDto` and `@UsePipes` on `/integrations/google-calendar/callback`.
2. **Google Calendar multi-origin `FRONTEND_ORIGIN` redirect bug**: Split comma-separated origins, validate caller `Origin`/`Referer` against allowlist, sign `returnOrigin` into OAuth `state`, and redirect safely back to that origin.
3. **Google Calendar frontend feedback & auto-sync triggers**: Handled `?calendar=connected` and `?calendar_error=...` in `GoogleCalendarConnectCard.jsx`; wired `triggerNonBlockingSyncForUsers` into `AssignmentsService` and `SubmissionsService`; added HTTP 401 revocation handling and production `GOOGLE_TOKEN_ENCRYPTION_KEY` startup validation.
4. **Admin Statistics runtime crash & dropped query filters**: Replaced nonexistent `settingsApi.listAdmissionCycles()` with `universitiesApi.listCycles({ includeArchived: true })`; fixed `{ params }` -> `{ query }` in `statisticsApi.js` and `learningApi.js`; added 401 refresh retry to `statisticsApi.downloadPdf`.
5. **Video Lessons CSP block**: Added `frame-src` allowlist for `youtube-nocookie.com`, `youtube.com`, `player.vimeo.com`, and `loom.com` in `next.config.mjs`.
6. **Missing CSS classes & Student-shell tokens**: Added missing shared workspace classes to `Admin.module.css` and root design-token aliases to `globals.css` so Meetings, Google Calendar, Statistics, and Video Lessons render properly across Admin, Curator, and Student portals in light/dark themes.
7. **`REQUIRES_CHECK` & task-based milestone progress consistency**: Included `REQUIRES_CHECK` in `overdue.util.ts`, `deadlines.service.ts`, `reports.service.ts`, `curators.service.ts`, and `student/assignments/page.jsx`; included milestone `assignments` in `students.service.ts`, `curators.service.ts`, and `archive.service.ts` progress queries.

## Existing tests modified (and why)
- E2E fixtures activate freshly created curators via `POST /curators/me/activate` (Feature 1) or create them as `ACTIVE`.
- First submissions expect `REQUIRES_CHECK` (Feature 11); inline milestones in goal creation include a task (Feature 7).
- Unit mocks updated for `studentProfile.update` (curator-activity tracking) and the extended reminder result shape.
- Stale pre-existing assertions aligned with current controller policy: student self-edit of `satScore` is forbidden (403), shared-issues endpoint is staff-only, CSV headers are quoted, categories may be created by curators (students forbidden).

## Not tested / limitations
- Backend E2E suite was not re-run in this pass because local PostgreSQL (`localhost:5432`) was not running.
- Google Calendar OAuth has not been exercised against live Google servers from this local environment (credentials are not in local `server/.env`).
- No browser-based manual responsive (280px) or dark/light visual check was run in this terminal session.
- Presence with live Redis and multi-instance scheduler clustering were not exercised live.
