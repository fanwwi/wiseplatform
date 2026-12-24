-- Safe forward-only migration:
-- Extends existing `meeting_staff_tasks` table with operational `description` and `status`
-- (`PENDING` | `IN_PROGRESS` | `COMPLETED`) to power each staff member's personal "My Tasks"
-- workspace while preserving 100% of existing tasks, meetings, assignments, and requests.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'StaffTaskStatus') THEN
    CREATE TYPE "StaffTaskStatus" AS ENUM ('PENDING', 'IN_PROGRESS', 'COMPLETED');
  END IF;
END $$;

ALTER TABLE "meeting_staff_tasks"
  ADD COLUMN IF NOT EXISTS "description" TEXT,
  ADD COLUMN IF NOT EXISTS "status" "StaffTaskStatus" NOT NULL DEFAULT 'PENDING';

-- Backfill completed tasks so `status` and `is_completed` stay synchronized
UPDATE "meeting_staff_tasks"
SET "status" = 'COMPLETED'
WHERE "is_completed" = true AND "status" = 'PENDING';

CREATE INDEX IF NOT EXISTS "meeting_staff_tasks_owner_user_id_status_archived_at_idx"
  ON "meeting_staff_tasks"("owner_user_id", "status", "archived_at");
