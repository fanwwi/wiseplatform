-- Non-destructive Google Calendar connection preferences, metadata, event purpose, and sync indexes
ALTER TABLE "google_calendar_connections"
  ADD COLUMN IF NOT EXISTS "google_account_id" TEXT,
  ADD COLUMN IF NOT EXISTS "calendar_id" TEXT NOT NULL DEFAULT 'primary',
  ADD COLUMN IF NOT EXISTS "enabled_categories" JSONB,
  ADD COLUMN IF NOT EXISTS "reminder_preferences" JSONB,
  ADD COLUMN IF NOT EXISTS "last_error_at" TIMESTAMPTZ(3),
  ADD COLUMN IF NOT EXISTS "last_error_code" TEXT;

CREATE INDEX IF NOT EXISTS "google_calendar_connections_sync_enabled_revoked_at_last_sy_idx"
  ON "google_calendar_connections"("sync_enabled", "revoked_at", "last_sync_at");

ALTER TABLE "calendar_event_syncs"
  ADD COLUMN IF NOT EXISTS "event_purpose" TEXT NOT NULL DEFAULT 'PRIMARY';

DROP INDEX IF EXISTS "calendar_event_syncs_connection_id_entity_type_entity_id_key";

CREATE UNIQUE INDEX IF NOT EXISTS "calendar_event_syncs_connection_id_entity_type_entity_id_ev_key"
  ON "calendar_event_syncs"("connection_id", "entity_type", "entity_id", "event_purpose");

CREATE INDEX IF NOT EXISTS "calendar_event_syncs_connection_id_status_idx"
  ON "calendar_event_syncs"("connection_id", "status");
