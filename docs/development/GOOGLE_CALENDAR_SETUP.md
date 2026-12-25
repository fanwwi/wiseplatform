# WISE — Automatic Google Calendar Synchronization & Native Reminders Setup

## Overview

WISE provides per-user, automatic, one-way (`WISE -> Google Calendar`) synchronization via the official **Google Calendar API v3** and **Google OAuth 2.0**.

- Every authenticated user (`ADMIN`, `CURATOR`, `MENTOR`, `STUDENT`) connects their own independent Google account.
- One shared connection works seamlessly across **Deadlines**, **Assignments**, **Meetings**, and **Profile / Settings** (`useGoogleCalendarConnection` + `GoogleCalendarConnectPanel`), returning users via allowlisted OAuth `returnPath` to the exact page where they initiated connection.
- All synchronized events are created with `visibility: "private"` and WISE-managed `extendedProperties.private` metadata in the user's destination calendar (`primary` by default). Unrelated personal Google Calendar events are never scanned, modified, or deleted.

---

## Synchronized Entities, Ownership & Color Distinction

| WISE Entity | Synced Recipient(s) | Google Event Format & Color (`colorId`) |
|---|---|---|
| Student Assignments / Homework (`StudentAssignment`) | Target **Student** (`PRIMARY`) + authorized connected **Curator** / **Mentor** & opted-in **Admin** (`STUDENT_ACADEMIC`) | Student: `Assignment Deadline: <Title>`; Staff: `[Student Deadline] <Student> — <Title>` (Orange `6`) |
| Personal Staff Tasks (`MeetingStaffTask`, `meetingId == null`) | Task **owner** (`CURATOR`, `MENTOR`, or `ADMIN`) only | `Task Deadline: <Title>` (Blue `9`) |
| Student Requests (`StudentRequest` with real `deadlineAt`) | Assigned **Curator** or **Mentor** only (cleaned up on reassignment) | `Student Request: <Title>` (Blue `9`) |
| Meeting Follow-ups (`MeetingStaffTask` with `meetingId != null` / published `MeetingFollowUpTask`) | Private follow-up → staff **owner** only; published student follow-up → **Student** only | `Meeting Follow-up: <Title>` (Blue `9`) |
| Meetings (`Meeting`) | Connected **participants** (`Student`, `Curator`, `Mentor`, `Admin`) — `internalStaffNotes` excluded | `Meeting: <Title>` (Purple `3`) |
| Exams (`TestScore.testDate` + `registrationDate`) | **Student** (`PRIMARY` / `REGISTRATION`) + authorized staff (`STUDENT_ACADEMIC` / `STUDENT_ACADEMIC_REGISTRATION`) | Student: `Exam: <Name>`; Staff: `[Student Exam] <Student> — <Name>` (Red `11`) |
| University Applications (`UniversityApplication.deadlineAt`) | **Student** + authorized staff (`STUDENT_ACADEMIC`) | Student: `Application Deadline: <Uni>`; Staff: `[Student Application] <Student> — <Uni>` (Green `10`) |
| Document & Standalone Deadlines (`ApplicationRequirement.dueAt`, standalone `Deadline` where `assignmentId == null`) | **Student** + authorized staff (`STUDENT_ACADEMIC`) | Student: `Document Deadline: <Title>`; Staff: `[Student Deadline] <Student> — <Title>` (Orange `6`) |
| Goals & Milestones (`Goal.targetDate`, `GoalMilestone.dueAt`) | **Student** + authorized staff (`STUDENT_ACADEMIC`) | Student: `Goal Deadline:` / `Milestone:`; Staff: `[Student Goal]` / `[Student Milestone]` (Orange `6`) |

### Staff Student Academic Scope Defaults
- **Curator / Mentor**: Default `scope = "ALL_AUTHORIZED"` (strictly resolved server-side from active `CuratorStudentAssignment` / `MentorStudentAssignment`). Can switch to `NONE` or `SELECTED` in Settings.
- **Admin**: Default `scope = "NONE"` with all `student*` categories disabled so Admin's personal calendar is never flooded. Admin can explicitly opt into `SELECTED` (choosing specific students via `GET /integrations/google-calendar/eligible-students`) or `ALL_AUTHORIZED`.

---

## Native Google Calendar Reminders

WISE configures official Google Calendar `reminders.overrides` (`useDefault: false`) directly on every future event:
- Supported methods: `popup` and `email`.
- Bounds enforced server-side: `0..40320` minutes (up to 4 weeks), maximum `5` reminders per category.
- Past events receive `reminders: { useDefault: false, overrides: [] }` to avoid reminder storms.
- Delivery is governed by Google Calendar, the user's Google account settings, and device permissions (distinct from WISE in-app and WISE email notifications).

Default policies:
- **Assignments & Staff Student Deadlines**: 24h before, 1h before
- **Personal tasks / Student Requests / Meeting follow-ups**: 1 day before, 1h before
- **Meetings**: 30 min before, 10 min before
- **Exams (personal & student)**: 1 day before, 1h before
- **Application deadlines (personal & student)**: 3 days before, 1 day before
- **Document deadlines / Goals & milestones**: 1 day before

---

## Synchronization Lifecycle Policies

- **Create / Update / Delete**: Automatically triggered non-blockingly after DB commits across Assignments, Submissions, Deadlines, Meetings, Requests, Students, Academic Profile (Exams), Applications, and Goals. Student academic mutations resolve and update BOTH the Student and all authorized connected Staff recipients.
- **Completed / Archived / Deadline Removed**: Future deadline events are cancelled from Google Calendar so misleading reminders never fire. Reopening restores a fresh future event cleanly.
- **Student / Staff Reassignment**: Reassigning or removing a Student's Primary/Secondary Curator or Mentor (or reassigning a Student Request) syncs both previous and new staff calendars, removing future events from the former staff owner and creating them for the new owner.
- **Pause / Resume**: Disabling `Automatic synchronization` pauses background sync while preserving existing events in Google Calendar.
- **Disconnect**: Revokes the Google token (best-effort), deletes stored credentials, and **preserves existing Google Calendar events by default**. Users can optionally check *"Also remove WISE-created events"* (`DELETE /integrations/google-calendar/disconnect?removeSyncedEvents=true`) to clean up only WISE-mapped events.
- **Retries & Reconciliation**: `GoogleCalendarClient` retries HTTP `429`, `5xx`, and transient network errors with exponential backoff, marks `401` revocations as `REAUTH_REQUIRED`, self-heals manually deleted Google events (`404`/`410`), persists `FAILED` rows for retry, and runs periodic bounded reconciliation (`GOOGLE_CALENDAR_RECONCILE_INTERVAL_MS`, default 15 min).

---

## Google Cloud Console Setup

1. Open [Google Cloud Console](https://console.cloud.google.com/) and create or select the WISE project.
2. Enable **Google Calendar API**.
3. Configure **OAuth consent screen**:
   - Minimum scopes: `https://www.googleapis.com/auth/calendar.events` and `https://www.googleapis.com/auth/userinfo.email`.
   - Publish the consent screen to Production (apps left in Testing mode expire refresh tokens after 7 days).
4. Create **OAuth 2.0 Client ID (Web application)**:
   - Dev Redirect URI: `http://localhost:4000/api/v1/integrations/google-calendar/callback`
   - Prod Redirect URI (HTTPS): `https://<your-api-domain>/api/v1/integrations/google-calendar/callback`

---

## Server Environment Variables

| Variable | Required | Description |
|---|---|---|
| `GOOGLE_CLIENT_ID` | Yes (for OAuth) | Google OAuth 2.0 Web Client ID |
| `GOOGLE_CLIENT_SECRET` | Yes (for OAuth) | Google OAuth 2.0 Web Client Secret (server-side only) |
| `GOOGLE_REDIRECT_URI` (or `GOOGLE_CALENDAR_REDIRECT_URI`) | Yes (prod) | Exact OAuth callback URL matching Google Cloud Console |
| `GOOGLE_TOKEN_ENCRYPTION_KEY` | Yes (prod) | `>= 32` random chars, strictly independent of JWT secrets (AES-256-GCM & OAuth state HMAC) |
| `FRONTEND_ORIGIN` | Yes | Comma-separated allowed frontend origin(s) for deep links & OAuth return allowlisting |
| `GOOGLE_CALENDAR_RECONCILE_INTERVAL_MS` | No | Periodic reconciliation interval in ms (default `900000`, min `60000`) |
| `GOOGLE_CALENDAR_RECONCILE_DISABLED` | No | Set `true` to disable in-process reconciliation timer |

---

## Database Migrations & Deployment

```bash
cd server
npx prisma migrate deploy
npx prisma generate
```

Additive non-destructive migrations:
1. `20261225180000_add_google_calendar_sync_entity_enums`
2. `20261225180100_google_calendar_full_sync_preferences_and_purpose`
3. `20261225190000_google_calendar_student_sync_config`

---

## Verification Status

Automated mocked backend tests (`google-calendar-full-sync.spec.ts`, `statistics-calendar.spec.ts`) and frontend tests (`google-calendar-sync.test.mjs`) verify OAuth state security, AES-256-GCM encryption, token refresh/revocation, personal & staff student academic synchronization, Curator/Mentor/Admin authorization & student scope isolation, reassignment cleanup, event colors, timezones/DST/all-day semantics, native reminders, retries/backoff, 404 self-healing, partial failure reconciliation, shared connection panel, and Dark/Light theme coverage.

**Live Google Calendar API verification**: Not executed locally because real `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` credentials are not configured in local `server/.env`. Run the staging/production end-to-end smoke test checklist with a dedicated test Google account after configuring credentials.
