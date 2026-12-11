# WISE — Feature Implementation Report

Status legend: **Done** = backend + frontend implemented and covered by automated tests that were executed; **Partial** = implemented with a documented gap.

| # | Feature | Status | Key files / notes |
|---|---------|--------|-------------------|
| 1 | Curator PENDING activation | Done | `CuratorStatus.PENDING` default on create; `POST /curators/me/activate` (idempotent, audit-logged); `RolesGuard` blocks PENDING curators except `@AllowPendingCurator` routes; frontend activation modal shown on every login until activated. Test: `phase1-lifecycle-presence.spec.ts`, E2E suites activate curators. |
| 2 | Curator profile editing | Done | Admin + self (`/curators/me/*`, `/profile/curator`); protected fields (status, role) rejected for curators. |
| 3 | Admission cycles | Done | `AdmissionCycle` CRUD, activate/archive, safe delete (blocked when referenced). Admin settings UI. |
| 4 | Sessions | Done | Env-configurable `JWT_ACCESS_EXPIRES_IN`, `JWT_REFRESH_EXPIRES_IN`, `SESSION_MAX_LIFETIME`; refresh rotation, reuse detection, revoke on credential change. |
| 5 | Presence / last seen | Done | `PresenceModule` heartbeat (Redis optional, DB throttled), configurable timeouts, role-scoped visibility. |
| 6 | Inactivity reminders | Done | `StudentWorkTrackerService.lastCuratorActivityAt`, scheduled job, deduped by `dedupeKey` + cooldown. |
| 7 | Task-based milestones | Done | Milestone requires >= 1 task; progress from tasks; legacy 0-task milestones preserved read-only. |
| 8 | Editable milestone tasks | Done | Template snapshot (never mutates template) vs in-place edit of existing task; approved tasks locked. |
| 9 | Subgroups + colours | Done | `StudentGroup.parentGroupId/color`, 10-colour palette, badges, filters, subgroup task distribution (deduped). |
| 10 | Admin assignments curator filter | Done | Backend query filter. |
| 11 | REQUIRES_CHECK workflow | Done | New `AssignmentStatus.REQUIRES_CHECK`; first submission flag; deduped notification; double-approve blocked (`duplicate-approval-prevention.spec.ts`). |
| 12 | Semantic colours / badges | Done | `src/lib/semanticColors.js`, CSS tokens light/dark, `StatusBadge` with text + dot. |
| 13 | Statistics + PDF | Done | `StatisticsModule` (groupBy/count aggregates), role-scoped `GET /statistics`, `GET /statistics/export/pdf` (self-contained PDF builder). Pages `/admin|curator|student/statistics`. |
| 14 | Video lessons + quizzes | Done | `LearningModule`; external URLs only; server-enforced sequential unlock; retries/cooldown; reports. Pages `/admin|curator|student/lessons`. |
| 15 | Task bank filters | Done | category/subcategory/type/priority/stage + search/sort/pagination in backend. |
| 16 | Meetings | Done | `MeetingsModule`, availability windows, row-lock conflict prevention, notifications, shared calendar UI. |
| 17 | Test score links | Done | `reportUrl` (http/https only) + optional `documentId`. |
| 18 | Citizenship | Done | `citizenships` array on student profile (staff-editable). |
| 19 | Start/end dates | Done | `programStartDate/EndDate` with range validation; student read-only. |
| 20 | Parent phone | Done | Validated, staff-editable, student cannot modify. |
| 21 | Google Calendar | Partial | OAuth, AES-256-GCM token storage, sync/update/cancel, dedupe mapping, disconnect: implemented and unit-tested **with a mocked Google HTTP layer**. Not verified against live Google (needs real credentials; see `GOOGLE_CALENDAR_SETUP.md`). |
| 22 | Auto reminders 3d/1d/3h | Done | `NotificationsService.runDeadlineReminders` for deadlines, tasks, meetings; idempotent keys. |
| 23 | Admin goals curator filter | Done | Backend query filter. |

## Honest gaps / caveats
- Google Calendar was **not** exercised against Google's real servers.
- Frontend responsive (280px) and dark/light were implemented via existing CSS variables but **not** verified in a browser during this session; only lint, unit tests and `next build` were run.
- No dedicated frontend component tests were added for the new pages (existing 27 node tests still pass).
- A stale-test review changed several pre-existing E2E assertions (listed in `REGRESSION_TEST_REPORT.md`).
