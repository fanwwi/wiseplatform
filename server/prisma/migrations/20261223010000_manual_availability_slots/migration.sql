-- Safe forward-only migration:
-- Manual Availability Slots for Curators and Mentors (zero automatic/recurring slot generation).
-- Preserves 100% of existing meetings, users, curators, and mentors.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'AvailabilityHostRole') THEN
    CREATE TYPE "AvailabilityHostRole" AS ENUM ('CURATOR', 'MENTOR');
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'AvailabilitySlotStatus') THEN
    CREATE TYPE "AvailabilitySlotStatus" AS ENUM (
      'AVAILABLE',
      'BOOKED',
      'CANCELLED',
      'EXPIRED'
    );
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "availability_slots" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "owner_id" UUID NOT NULL,
  "owner_role" "AvailabilityHostRole" NOT NULL,
  "curator_id" UUID,
  "mentor_id" UUID,
  "date" VARCHAR(10) NOT NULL,
  "start_at" TIMESTAMPTZ(3) NOT NULL,
  "end_at" TIMESTAMPTZ(3) NOT NULL,
  "duration_minutes" INTEGER NOT NULL,
  "timezone" TEXT NOT NULL DEFAULT 'UTC',
  "description" TEXT,
  "status" "AvailabilitySlotStatus" NOT NULL DEFAULT 'AVAILABLE',
  "meeting_id" UUID,
  "created_by_id" UUID,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "availability_slots_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "availability_slots_time_order_check" CHECK ("end_at" > "start_at"),
  CONSTRAINT "availability_slots_owner_check" CHECK (
    ("owner_role" = 'CURATOR' AND "curator_id" IS NOT NULL AND "mentor_id" IS NULL AND "owner_id" = "curator_id")
    OR ("owner_role" = 'MENTOR' AND "mentor_id" IS NOT NULL AND "curator_id" IS NULL AND "owner_id" = "mentor_id")
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS "availability_slots_meeting_id_key"
  ON "availability_slots"("meeting_id");
CREATE INDEX IF NOT EXISTS "availability_slots_owner_role_owner_id_status_start_at_idx"
  ON "availability_slots"("owner_role", "owner_id", "status", "start_at");
CREATE INDEX IF NOT EXISTS "availability_slots_curator_id_date_status_idx"
  ON "availability_slots"("curator_id", "date", "status");
CREATE INDEX IF NOT EXISTS "availability_slots_mentor_id_date_status_idx"
  ON "availability_slots"("mentor_id", "date", "status");
CREATE INDEX IF NOT EXISTS "availability_slots_status_start_at_idx"
  ON "availability_slots"("status", "start_at");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'availability_slots_curator_id_fkey') THEN
    ALTER TABLE "availability_slots"
      ADD CONSTRAINT "availability_slots_curator_id_fkey"
      FOREIGN KEY ("curator_id") REFERENCES "curator_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'availability_slots_mentor_id_fkey') THEN
    ALTER TABLE "availability_slots"
      ADD CONSTRAINT "availability_slots_mentor_id_fkey"
      FOREIGN KEY ("mentor_id") REFERENCES "mentor_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'availability_slots_meeting_id_fkey') THEN
    ALTER TABLE "availability_slots"
      ADD CONSTRAINT "availability_slots_meeting_id_fkey"
      FOREIGN KEY ("meeting_id") REFERENCES "meetings"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'availability_slots_created_by_id_fkey') THEN
    ALTER TABLE "availability_slots"
      ADD CONSTRAINT "availability_slots_created_by_id_fkey"
      FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
