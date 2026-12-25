# WISE — Automatic Google Calendar Synchronization & Native Reminders Setup

## Overview

WISE provides per-user, automatic, one-way (`WISE -> Google Calendar`) synchronization via the official **Google Calendar API v3** and **Google OAuth 2.0**.

- Every authenticated user (`ADMIN`, `CURATOR`, `MENTOR`, `STUDENT`) connects their own independent Google account.
- WISE never uses a shared/centralized Google account and never exports the global student or staff database to an Admin's personal calendar.
- All synchronized events are created with `visibility: "private"` and WISE-managed `extendedProperties.private` metadata in the user's configured destination calendar (`primary` by default). Unrelated personal Google Calendar events are never scanned, modified, or deleted.

---

## Synchronized Entities & Business Ownership

Ownership is determined strictly by the person expected to complete or participate in the event — never solely by `createdById`.

| WISE Entity | Synced Recipient(s) | Event Format |
|---|---|---|
| Student Assignments / Homework (`StudentAssignment`) | Target **Student** only | Date-only all-day or timed deadline |
| Personal Staff Tasks (`MeetingStaffTask`, `meetingId == null`) | Task **owner** (`CURATOR`, `MENTOR`, or `ADMIN`) only | Date-only all-day or timed deadline |
| Student Requests (`StudentRequest` with real `deadlineAt`) | Assigned **Curator** or **Mentor** only (cleaned up on reassignment) | Date-only all-day or timed deadline |
| Meeting Follow-ups (`MeetingStaffTask` with `meetingId != null` / published `MeetingFollowUpTask`) | Private follow-up -> staff **owner** only; published student follow-up -> **Student** only | Date-only all-day or timed deadline |
| Meetings (`Meeting`) | Connected **participants** (`Student`, `Curator`, `Mentor`, `Admin`) — `internalStaffNotes` excluded | Timed event (`dateTime` + IANA timezone) |
| Exams (`TestScore.testDate` + `registrationDate`) | **Student** only | Timed or all-day (`PRIMARY` + `REGISTRATION`) |
| University Applications (`UniversityApplication.deadlineAt`) | **Student** only | Date-only all-day or timed deadline |
| Document & Standalone Deadlines (`ApplicationRequirement.dueAt`, standalone `Deadline` where `assignmentId == null`) | **Student** only | Date-only all-day or timed deadline |
| Goals (`Goal.targetDate`) | **Student** only | Date-only all-day or timed deadline |
| Milestones (`GoalMilestone.dueAt`) | **Student** only | Date-only all-day or timed deadline |

---

## Native Google Calendar Reminders

WISE configures official Google Calendar `reminders.overrides` (`useDefault: false`) directly on every future event:
- Supported methods: `popup` (Google Calendar notification) and `email` (where permitted by the user's Google account settings).
- Bounds enforced server-side: `0..40320` minutes (up to 4 weeks), maximum `5` reminders per category.
- Past events receive `reminders: { useDefault: false, overrides: [] }` to avoid reminder storms during initial backfill.
- Delivery of Google Calendar notifications/emails is governed by Google Calendar, the user's Google account settings, and device permissions (distinct from WISE in-app and WISE email notifications).

Default policies:
- **Assignments**: 24h before, 1h before (when timed)
- **Personal tasks / Student Requests / Meeting follow-ups**: 1 day before, 1h before
- **Meetings**: 30 min before, 10 min before
- **Exams**: 1 day before, 1h before
- **Application deadlines**: 3 days before, 1 day before
- **Document deadlines / Goals & milestones**: 1 day before

---

## Synchronization Lifecycle Policies

- **Create / Update / Delete**: Automatically triggered non-blockingly after database commits in Meetings, Assignments, Submissions, Deadlines, Requests, Students, Academic Profile (Exams), Applications, and Goals services. Payload hash diffing prevents redundant Google API calls.
- **Completed / Archived / Deadline Removed**: Future deadline events are removed from Google Calendar so misleading reminders never fire. Reopening a task/assignment restores its future deadline event automatically.
- **Reassignment**: Reassigning a Student Request (or student primary curator/mentor) syncs both the previous and new staff members so the old owner's Google event is deleted and the new owner's event is created.
- **Pause / Resume**: Disabling `Automatic synchronization` pauses background sync while preserving existing events in Google Calendar. Re-enabling reconciles upcoming records idempotently.
- **Disconnect**: Revokes the Google token (best-effort), removes stored encrypted credentials, and **preserves existing Google Calendar events by default**. Users can optionally check *"Also remove WISE-created events"* (`DELETE /integrations/google-calendar/disconnect?removeSyncedEvents=true`) to clean up only WISE-mapped events.
- **Retries & Reconciliation**: `GoogleCalendarClient` retries HTTP `429`, `5xx`, and transient network errors with exponential backoff, never retries revoked `401` tokens (marking `REAUTH_REQUIRED`), self-heals manually deleted Google events (`404`/`410`), and runs a bounded periodic reconciliation sweep (`GOOGLE_CALENDAR_RECONCILE_INTERVAL_MS`, default 15 minutes).

---

## Google Cloud Console Setup

1. Open [Google Cloud Console](https://console.cloud.google.com/) and create or select the WISE project.
2. Enable **Google Calendar API**.
3. Configure **OAuth consent screen**:
   - Application type: External (or Internal for Google Workspace-only deployments).
   - Scopes (minimum required):
     - `https://www.googleapis.com/auth/calendar.events`
     - `https://www.googleapis.com/auth/userinfo.email`
   - Authorized domains: add your WISE production domain(s).
   - **Important**: Publish the OAuth consent screen to Production (and complete Google OAuth verification if using External mode for general users). Apps left in **Testing** mode expire refresh tokens after **7 days** and limit access to manually added test users.
4. Create **OAuth 2.0 Client ID** (Application type: **Web application**):
   - Development Authorized Redirect URI:
     `http://localhost:4000/api/v1/integrations/google-calendar/callback`
   - Production Authorized Redirect URI (HTTPS required):
     `https://<your-api-domain>/api/v1/integrations/google-calendar/callback`

---

## Server Environment Variables

| Variable | Required | Description |
|---|---|---|
| `GOOGLE_CLIENT_ID` | Yes (for OAuth) | Google OAuth 2.0 Web Client ID |
| `GOOGLE_CLIENT_SECRET` | Yes (for OAuth) | Google OAuth 2.0 Web Client Secret (server-side only, never exposed to frontend) |
| `GOOGLE_REDIRECT_URI` (or `GOOGLE_CALENDAR_REDIRECT_URI`) | Yes (prod) | Exact OAuth callback URL matching Google Cloud Console |
| `GOOGLE_TOKEN_ENCRYPTION_KEY` | Yes (prod) | `>= 32` random characters, strictly independent of `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` (used for AES-256-GCM token encryption & OAuth `state` HMAC) |
| `FRONTEND_ORIGIN` | Yes | Comma-separated allowed frontend origin(s), e.g. `https://wise.edu,http://localhost:3000`. Used for deep links and OAuth return origin allowlisting. |
| `GOOGLE_CALENDAR_RECONCILE_INTERVAL_MS` | No | Periodic reconciliation interval in ms (default `900000` = 15 min, min `60000`). |
| `GOOGLE_CALENDAR_RECONCILE_DISABLED` | No | Set `true` to disable the in-process reconciliation timer (e.g. if running a dedicated worker). |

---

## Database Migrations & Render Deployment

Apply the non-destructive Prisma migrations before or during deployment:

```bash
cd server
npx prisma migrate deploy
npx prisma generate
```

Migrations added for full synchronization:
1. `20261225180000_add_google_calendar_sync_entity_enums` — extends `CalendarSyncEntityType` enum (`ADD VALUE IF NOT EXISTS`).
2. `20261225180100_google_calendar_full_sync_preferences_and_purpose` — adds nullable/defaulted columns on `google_calendar_connections` and `eventPurpose` + composite unique key on `calendar_event_syncs`.

**Render notes**:
- Configure all environment variables above in the backend Render service (never in the Next.js frontend service).
- If Redis (`REDIS_URL` / `REDIS_ENABLED=true`) is attached, calendar sync jobs leverage existing `BackgroundEventService` + Redis infrastructure; otherwise non-blocking in-process execution + periodic reconciliation operate safely out of the box.

---

## Verification Status

Automated backend unit/integration tests (`google-calendar-full-sync.spec.ts` and `statistics-calendar.spec.ts`) and frontend tests (`google-calendar-sync.test.mjs`) verify OAuth state security, AES-256-GCM encryption, token refresh & revocation, role/ownership isolation across all 10 WISE entities, timezone/DST/all-day semantics, native Google Calendar reminders, retries/backoff, 404 self-healing, partial failure reconciliation, disconnect policies, and UI states using mocked Google HTTP responses.

**Live Google Calendar API verification**: Not executed in this local development environment because real `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` credentials are not configured in local `server/.env`. After configuring Google Cloud Console credentials in staging/production, run the manual end-to-end smoke test checklist (Student, Curator, Mentor, Admin, Disconnect/Reconnect) with a dedicated test account.
