# Background Jobs Report

All jobs run inside `NotificationsService` schedulers using PostgreSQL advisory locks (safe with multiple instances) and `dedupeKey` / `BackgroundEventService` idempotency keys (safe across restarts and retries).

| Job | Cadence | Behaviour | Idempotency |
|---|---|---|---|
| Deadline / task / meeting reminders | periodic scan | Sends 3-day, 1-day and 3-hour reminders for general deadlines, task deadlines (skips APPROVED/REQUIRES_CHECK/SUBMITTED/UNDER_REVIEW) and SCHEDULED/RESCHEDULED meetings; formatted in recipient timezone | Key includes entity, interval and due timestamp, so rescheduling re-arms and cancelled/completed items are skipped |
| Overdue scan | with the above | Marks past-due, non-submitted tasks OVERDUE | status guarded |
| Student inactivity reminder | periodic | Notifies curator when last meaningful curator work >= `INACTIVITY_REMINDER_DAYS` (default 3) | Cooldown `INACTIVITY_REMINDER_COOLDOWN_HOURS` (default 72) + dedupe key; resets on new work; skips archived/unassigned |
| Presence DB sync | heartbeat throttled | Persists `lastSeenAt` at most every `PRESENCE_DB_SYNC_INTERVAL_SECONDS` | throttled |
| Google Calendar sync | event-triggered (non-blocking) + manual | Per-user serialized queue prevents duplicate events; stable mapping in `calendar_event_syncs` | unique (connection, type, entity) |

Admin can trigger `POST /notifications/reminders/run` (used by E2E).

Not verified: behaviour under a real multi-instance deployment (advisory lock logic is covered by unit tests only).
