# WISE Meetings & Google Calendar Integration Report

## Meetings Calendar & Workflow (`src/components/meetings/`)
- Shared calendar and list workspace across **STUDENT**, **CURATOR**, and **ADMIN**, aligned with the Deadlines calendar language and styled with **Teal** semantic accents for scheduled meetings.
- **STUDENT**: view assigned curator's availability slots, book meetings (title, topic, date, time, duration, optional video link & notes), view/edit/cancel authorized meetings.
- **CURATOR**: manage weekly availability windows, inspect assigned student bookings, mark meetings completed, edit/cancel meetings.
- **ADMIN**: live curator search + curator selector to inspect any curator's calendar or platform-wide meetings.
- **Meeting Details Modal**: displays title, status, creation timestamp, student, curator, date/time (in user timezone), duration, topic, notes, safe external join link, and edit/complete/cancel actions.
- **Conflict Prevention & Notifications**: server-side conflict locking prevents double bookings; booking/updating/cancelling triggers deduplicated notifications and integrates with automatic 3-day, 1-day, and 3-hour reminders.

## Google Calendar OAuth 2.0 Integration (`server/src/modules/google-calendar/`)
- Explicit user consent via Google OAuth 2.0 (`calendar.events`, `userinfo.email` scopes) — independent of WISE registration email.
- **Multi-origin safe**: parses comma-separated `FRONTEND_ORIGIN`, validates caller `Origin`/`Referer`, signs `returnOrigin` into the 15-minute HMAC CSRF `state`, and redirects back cleanly to `/<role>/meetings?calendar=connected` (rejecting disallowed origins).
- **Real Google callback support**: `GET /api/v1/integrations/google-calendar/callback` accepts standard Google OAuth query parameters (`code`, `state`, `scope`, `authuser`, `prompt`, `hd`, `iss`, `error`) without triggering global `forbidNonWhitelisted` errors.
- **Token security**: access & refresh tokens encrypted at rest via AES-256-GCM (`GOOGLE_TOKEN_ENCRYPTION_KEY`, validated at startup in production); tokens never reach the frontend.
- **Idempotent non-blocking sync**: wired into Meetings, Deadlines, Assignments, and Submissions mutations; stable `CalendarEventSync` mapping prevents duplicates, PATCHes edits, DELETEs cancelled/completed/submitted/archived events, and handles expired/revoked tokens (including HTTP 401 during sync) gracefully without blocking WISE operations.

## Modular Frontend Structure
- `MeetingsWorkspace.jsx` + `.module.css`
- `GoogleCalendarConnectCard.jsx` + `.module.css`
- `components/MeetingsCalendar/` + `.module.css`
- `components/MeetingDetailsModal/` + `.module.css`

## Verification Caveat
Live OAuth against Google's production servers was not executed from this local machine because `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` are not present in local `server/.env`. All OAuth state, multi-origin redirect, real callback DTO, token refresh, 401 revocation, deduplication, and disconnect paths are covered by automated unit tests with mocked HTTP. See `GOOGLE_CALENDAR_SETUP.md` for required Cloud Console settings.
