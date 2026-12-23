-- Safe forward-only migration:
-- Add notification enum values for meeting notes & follow-up tasks, and DocumentSourceType enum for external links.

ALTER TYPE "NotificationEventType" ADD VALUE IF NOT EXISTS 'MEETING_NOTES_PUBLISHED';
ALTER TYPE "NotificationEventType" ADD VALUE IF NOT EXISTS 'MEETING_FOLLOWUP_CREATED';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'DocumentSourceType') THEN
    CREATE TYPE "DocumentSourceType" AS ENUM ('FILE', 'LINK');
  END IF;
END $$;
