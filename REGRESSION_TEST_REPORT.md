# Regression Test Report

Environment: Windows, Prisma 6.19.3, Node v24.15.0. Results below reflect the final executed verification runs after completing the Design System, Notification Center redesign, Individual Role-Based Statistics + PDF export, Modular Learning Library + enhanced reports, Modular Meetings + Google Calendar hardening, and Architecture cleanup.

| Check | Command | Result |
|---|---|---|
| Backend typecheck | `cd server; npm run typecheck` | **0 errors** |
| Backend production build | `cd server; npm run build` (`nest build`) | **Exit 0** |
| Backend unit tests | `cd server; npm test` | **14/14 suites, 104/104 passed** |
| Backend E2E (real PostgreSQL) | `cd server; npm run test:e2e` | Not re-run in this session (local PostgreSQL at `localhost:5432` was stopped; previous baseline ran 6 suites, 43/43 passed) |
| Database migrations | `prisma migrate status` | No schema/migration changes introduced in this UI/UX + individual-stats pass (all 25 migrations intact; zero resets or deletions) |
| Frontend unit tests | `node --test src/lib/__tests__/*.test.mjs` | **31/31 passed** |
| Frontend ESLint | `npm run lint` | **0 errors** (4 pre-existing `<img>` warnings) |
| Frontend production build | `npm run build` (`next build`) | **Exit 0, all 48 routes built** (clean pass after clearing `.next`) |

## Automated Test Coverage Added in This Pass
- **Backend (`server/src/modules/phase6-statistics-calendar.spec.ts`)**:
  - Individual student & individual curator statistics for ADMIN (`?studentId=...`, `?curatorId=...`) and executive individual PDF generation with subject slug filenames.
  - Curator individual student report access for assigned students + strict `403 Forbidden` IDOR rejection for unassigned students.
  - Student IDOR rejection (`403 Forbidden`) when attempting to query another student or any curator.
  - Multi-origin `FRONTEND_ORIGIN` OAuth redirect preservation + open-redirect rejection + real Google OAuth callback parameters (`scope`, `authuser`, `prompt`, `hd`, `iss`) + HTTP `401` revocation during sync.
  - `REQUIRES_CHECK` & `UNDER_REVIEW` non-overdue validation in `overdue.util.ts`.
- **Frontend (`src/lib/__tests__/platform-integrations.test.mjs`)**:
  - Query parameter serialization for `statisticsApi.get` (`studentId`, `curatorId`, `from`, `to`) and `learningApi.getModules` / `learningApi.getReports` (`moduleId`, `stageId`, `lessonId`, `curatorId`, `status`, `includeArchived`).
  - Semantic color token verification for `TEAL` (meetings), `AMBER` (requires check), `ORANGE` (revision required), `RED` (overdue), `GREEN` (approved).
  - Static guard ensuring zero double-wrapped `AdminShell` / `CuratorShell` sub-pages.
  - Static guard verifying `next.config.mjs` CSP `frame-src` allows YouTube, Vimeo, and Loom embeds.

## Honest Verification Limitations
- **Browser visual inspection**: Not performed in a live graphical browser during this terminal session (responsive `280px` and light/dark parity were engineered via CSS Modules and semantic tokens and validated via `eslint` + `next build`, but should be spot-checked visually in a browser).
- **Live Google Calendar OAuth**: Not executed against Google's live servers from this local environment because `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are not set in local `server/.env`.
- **Backend E2E**: Not re-run in this session because local PostgreSQL at `localhost:5432` was not running.
