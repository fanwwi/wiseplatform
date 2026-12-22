-- Safe forward-only migration:
-- Shared Curator & Mentor Availability Schedule Configs and Date/Time Exceptions
-- (blocked dates, holidays/days off, blocked time ranges, temporary availability).
-- Preserves 100% of existing curator_availabilities, mentor_availabilities, and meetings.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'AvailabilityHostRole') THEN
    CREATE TYPE "AvailabilityHostRole" AS ENUM ('CURATOR', 'MENTOR');
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'AvailabilityExceptionType') THEN
    CREATE TYPE "AvailabilityExceptionType" AS ENUM (
      'BLOCKED_DATE',
      'BLOCKED_RANGE',
      'TEMPORARY_AVAILABILITY'
    );
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "availability_schedule_configs" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "host_role" "AvailabilityHostRole" NOT NULL,
  "curator_id" UUID,
  "mentor_id" UUID,
  "timezone" TEXT NOT NULL DEFAULT 'UTC',
  "default_slot_duration_minutes" INTEGER NOT NULL DEFAULT 30,
  "buffer_before_minutes" INTEGER NOT NULL DEFAULT 0,
  "buffer_after_minutes" INTEGER NOT NULL DEFAULT 0,
  "min_advance_booking_minutes" INTEGER NOT NULL DEFAULT 60,
  "max_booking_horizon_days" INTEGER NOT NULL DEFAULT 60,
  "is_configured" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "availability_schedule_configs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "availability_schedule_configs_owner_check" CHECK (
    ("host_role" = 'CURATOR' AND "curator_id" IS NOT NULL AND "mentor_id" IS NULL)
    OR ("host_role" = 'MENTOR' AND "mentor_id" IS NOT NULL AND "curator_id" IS NULL)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS "availability_schedule_configs_curator_id_key"
  ON "availability_schedule_configs"("curator_id");
CREATE UNIQUE INDEX IF NOT EXISTS "availability_schedule_configs_mentor_id_key"
  ON "availability_schedule_configs"("mentor_id");
CREATE INDEX IF NOT EXISTS "availability_schedule_configs_host_role_idx"
  ON "availability_schedule_configs"("host_role");

CREATE TABLE IF NOT EXISTS "availability_exceptions" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "host_role" "AvailabilityHostRole" NOT NULL,
  "curator_id" UUID,
  "mentor_id" UUID,
  "type" "AvailabilityExceptionType" NOT NULL,
  "date" VARCHAR(10) NOT NULL,
  "end_date" VARCHAR(10),
  "start_minute" INTEGER,
  "end_minute" INTEGER,
  "slot_duration_minutes" INTEGER,
  "reason" TEXT,
  "is_holiday" BOOLEAN NOT NULL DEFAULT false,
  "created_by_id" UUID,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "availability_exceptions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "availability_exceptions_owner_check" CHECK (
    ("host_role" = 'CURATOR' AND "curator_id" IS NOT NULL AND "mentor_id" IS NULL)
    OR ("host_role" = 'MENTOR' AND "mentor_id" IS NOT NULL AND "curator_id" IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS "availability_exceptions_curator_id_date_type_idx"
  ON "availability_exceptions"("curator_id", "date", "type");
CREATE INDEX IF NOT EXISTS "availability_exceptions_mentor_id_date_type_idx"
  ON "availability_exceptions"("mentor_id", "date", "type");
CREATE INDEX IF NOT EXISTS "availability_exceptions_host_role_date_idx"
  ON "availability_exceptions"("host_role", "date");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'availability_schedule_configs_curator_id_fkey') THEN
    ALTER TABLE "availability_schedule_configs"
      ADD CONSTRAINT "availability_schedule_configs_curator_id_fkey"
      FOREIGN KEY ("curator_id") REFERENCES "curator_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'availability_schedule_configs_mentor_id_fkey') THEN
    ALTER TABLE "availability_schedule_configs"
      ADD CONSTRAINT "availability_schedule_configs_mentor_id_fkey"
      FOREIGN KEY ("mentor_id") REFERENCES "mentor_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'availability_exceptions_curator_id_fkey') THEN
    ALTER TABLE "availability_exceptions"
      ADD CONSTRAINT "availability_exceptions_curator_id_fkey"
      FOREIGN KEY ("curator_id") REFERENCES "curator_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'availability_exceptions_mentor_id_fkey') THEN
    ALTER TABLE "availability_exceptions"
      ADD CONSTRAINT "availability_exceptions_mentor_id_fkey"
      FOREIGN KEY ("mentor_id") REFERENCES "mentor_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'availability_exceptions_created_by_id_fkey') THEN
    ALTER TABLE "availability_exceptions"
      ADD CONSTRAINT "availability_exceptions_created_by_id_fkey"
      FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
