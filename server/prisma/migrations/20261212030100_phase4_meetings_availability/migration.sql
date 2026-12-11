DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'MeetingStatus') THEN
    CREATE TYPE "MeetingStatus" AS ENUM ('SCHEDULED', 'RESCHEDULED', 'COMPLETED', 'CANCELLED');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "curator_availabilities" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "curator_id" UUID NOT NULL,
  "day_of_week" INTEGER NOT NULL,
  "start_minute" INTEGER NOT NULL,
  "end_minute" INTEGER NOT NULL,
  "slot_duration_minutes" INTEGER NOT NULL DEFAULT 30,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "curator_availabilities_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "curator_availabilities_curator_id_fkey" FOREIGN KEY ("curator_id") REFERENCES "curator_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "curator_availabilities_curator_id_day_of_week_is_active_idx"
  ON "curator_availabilities"("curator_id", "day_of_week", "is_active");

CREATE TABLE IF NOT EXISTS "meetings" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "curator_id" UUID NOT NULL,
  "student_id" UUID NOT NULL,
  "created_by_id" UUID NOT NULL,
  "title" TEXT NOT NULL,
  "topic" TEXT,
  "notes" TEXT,
  "meeting_url" TEXT,
  "scheduled_start_at" TIMESTAMPTZ(3) NOT NULL,
  "scheduled_end_at" TIMESTAMPTZ(3) NOT NULL,
  "duration_minutes" INTEGER NOT NULL DEFAULT 30,
  "status" "MeetingStatus" NOT NULL DEFAULT 'SCHEDULED',
  "cancelled_reason" TEXT,
  "cancelled_at" TIMESTAMPTZ(3),
  "cancelled_by_id" UUID,
  "archived_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "meetings_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "meetings_curator_id_fkey" FOREIGN KEY ("curator_id") REFERENCES "curator_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "meetings_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "student_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "meetings_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "meetings_cancelled_by_id_fkey" FOREIGN KEY ("cancelled_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "meetings_curator_id_scheduled_start_at_idx"
  ON "meetings"("curator_id", "scheduled_start_at");
CREATE INDEX IF NOT EXISTS "meetings_student_id_scheduled_start_at_idx"
  ON "meetings"("student_id", "scheduled_start_at");
CREATE INDEX IF NOT EXISTS "meetings_status_scheduled_start_at_idx"
  ON "meetings"("status", "scheduled_start_at");
