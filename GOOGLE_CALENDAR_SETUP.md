# Google Calendar Setup

## Google Cloud Console
1. Create/select a project -> enable **Google Calendar API**.
2. OAuth consent screen: add scopes `https://www.googleapis.com/auth/calendar.events` and `https://www.googleapis.com/auth/userinfo.email`. Add test users while in Testing mode.
3. Credentials -> **OAuth client ID (Web application)**. Authorized redirect URI:
   `https://<api-host>/api/v1/integrations/google-calendar/callback` (local: `http://localhost:4000/api/v1/integrations/google-calendar/callback`).

## Environment variables (server)
| Variable | Description |
|---|---|
| `GOOGLE_CLIENT_ID` | OAuth client id |
| `GOOGLE_CLIENT_SECRET` | OAuth client secret |
| `GOOGLE_REDIRECT_URI` | Must exactly match the console value |
| `GOOGLE_TOKEN_ENCRYPTION_KEY` | >= 32 chars, independent of JWT secrets; AES-256-GCM key material. **Validated at startup in production when Google OAuth is configured.** |
| `FRONTEND_ORIGIN` | Allowed frontend origin(s), comma-separated (e.g. `https://app.example.com,http://localhost:3000`). The OAuth `state` securely preserves the caller's allowlisted origin and redirects back to `/<role>/meetings?calendar=connected`. |

## Behaviour
- User clicks *Connect Google Calendar* on Meetings page -> signed 15-minute CSRF `state` (with allowlisted `returnOrigin`) -> Google consent (offline access) -> callback accepts standard Google OAuth query parameters (`code`, `state`, `scope`, `authuser`, `prompt`, `hd`, `iss`, `error`) and stores encrypted tokens. Tokens never reach the frontend. The Google account may differ from the WISE email.
- Returning to `/<role>/meetings?calendar=connected` or `?calendar_error=...` displays localized status feedback in `GoogleCalendarConnectCard` and cleans the query string.
- Events synced: meetings, deadlines, and active task due dates (students). Auto-sync triggers non-blockingly on meeting, deadline, assignment, and submission mutations. Stable mapping prevents duplicates; edits PATCH, cancelled/completed/archived/submitted events are deleted from Google.
- Revoked/expired authorisation (token refresh error or HTTP 401 during sync) marks the connection revoked and asks the user to reconnect; WISE flows never block on Google errors.
- Disconnect revokes the token at Google (best effort) and deletes local tokens + mappings.

## Verification status
Unit tests cover token encryption, multi-origin `FRONTEND_ORIGIN` redirects, open-redirect rejection, real Google callback query parameters (`scope`, `authuser`, `prompt`, `hd`, `iss`), duplicate prevention, update/cancel/401-revocation handling, and disconnect using a mocked HTTP layer. **A live end-to-end connection against Google's servers has not been executed from this local environment** (`GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` are not set in local `server/.env`); test once in staging/production with your configured Google Cloud Console origins and credentials. Remember to publish the OAuth consent screen (or Google will expire test-mode refresh tokens after 7 days).
