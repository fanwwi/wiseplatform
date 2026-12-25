-- Non-destructive additive migration: store per-user staff student sync scope & selected student IDs.
-- Preserves all existing GoogleCalendarConnection rows, encrypted OAuth tokens, and CalendarEventSync mappings.
ALTER TABLE "google_calendar_connections"
  ADD COLUMN IF NOT EXISTS "student_sync_config" JSONB;
