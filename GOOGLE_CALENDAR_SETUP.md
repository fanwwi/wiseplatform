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
| `GOOGLE_TOKEN_ENCRYPTION_KEY` | >= 32 chars, independent of JWT secrets; AES-256-GCM key material. **Required in production.** |
| `FRONTEND_ORIGIN` | Where the callback redirects (`/<role>/meetings?calendar=connected`) |

## Behaviour
- User clicks *Connect Google Calendar* on Meetings page -> signed 15-minute CSRF `state` -> Google consent (offline access) -> callback stores encrypted tokens. Tokens never reach the frontend. The Google account may differ from the WISE email.
- Events synced: meetings, deadlines, task due dates (students). Stable mapping prevents duplicates; edits PATCH, cancelled/completed/archived events are deleted from Google.
- Revoked/expired authorisation marks the connection revoked and asks the user to reconnect; WISE flows never block on Google errors.
- Disconnect revokes the token at Google (best effort) and deletes local tokens + mappings.

## Verification status
Unit tests mock Google HTTP calls. **A live end-to-end connection has not been performed**; do this in staging with real credentials before production. Remember to publish the consent screen (or Google will expire test-mode refresh tokens after 7 days).
