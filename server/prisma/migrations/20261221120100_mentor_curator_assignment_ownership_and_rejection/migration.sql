-- AlterTable: Add independent Mentor ownership, creator role, responsible reviewer,
-- missed deadline tracking, and explicit rejection fields to student_assignments.
-- Safe forward-only migration preserving all existing assignments, submissions, and history.

ALTER TABLE "student_assignments"
ADD COLUMN IF NOT EXISTS "mentor_id" UUID,
ADD COLUMN IF NOT EXISTS "creator_role" "UserRole",
ADD COLUMN IF NOT EXISTS "responsible_reviewer_id" UUID,
ADD COLUMN IF NOT EXISTS "missed_deadline_count" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN IF NOT EXISTS "last_missed_deadline_at" TIMESTAMPTZ(3),
ADD COLUMN IF NOT EXISTS "rejected_at" TIMESTAMPTZ(3),
ADD COLUMN IF NOT EXISTS "rejected_by_id" UUID,
ADD COLUMN IF NOT EXISTS "rejection_reason" TEXT;

-- AlterTable: Add rejection_reason and explicit Admin override audit metadata to assignment_reviews
ALTER TABLE "assignment_reviews"
ADD COLUMN IF NOT EXISTS "rejection_reason" TEXT,
ADD COLUMN IF NOT EXISTS "is_admin_override" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN IF NOT EXISTS "override_reason" TEXT;

-- Conservative, reliable historical backfill from existing assigned_by_id -> users.role (never invents ownership)
UPDATE "student_assignments" sa
SET "creator_role" = u."role"
FROM "users" u
WHERE sa."assigned_by_id" = u."id"
  AND sa."creator_role" IS NULL;

-- Set responsible_reviewer_id to the recorded creator when unset
UPDATE "student_assignments"
SET "responsible_reviewer_id" = "assigned_by_id"
WHERE "responsible_reviewer_id" IS NULL;

-- Backfill mentor_id for reliably Mentor-created assignments and remove erroneous curator attribution
UPDATE "student_assignments" sa
SET "mentor_id" = mp."id",
    "curator_id" = NULL
FROM "mentor_profiles" mp
WHERE sa."assigned_by_id" = mp."user_id"
  AND sa."creator_role" = 'MENTOR';

-- Backfill curator_id for reliably Curator-created assignments where curator_id was missing
UPDATE "student_assignments" sa
SET "curator_id" = cp."id"
FROM "curator_profiles" cp
WHERE sa."assigned_by_id" = cp."user_id"
  AND sa."creator_role" = 'CURATOR'
  AND sa."curator_id" IS NULL;

-- Backfill missed_deadline_count conservatively from historical_overdue deadlines / OVERDUE status
UPDATE "student_assignments" sa
SET "missed_deadline_count" = GREATEST(sa."missed_deadline_count", 1),
    "last_missed_deadline_at" = COALESCE(sa."last_missed_deadline_at", sa."current_deadline_at")
WHERE sa."missed_deadline_count" = 0
  AND (
    sa."status" = 'OVERDUE'
    OR EXISTS (
      SELECT 1 FROM "deadlines" d
      WHERE d."assignment_id" = sa."id" AND d."historical_overdue" = true
    )
  );

-- CreateIndex
CREATE INDEX IF NOT EXISTS "student_assignments_mentor_id_status_archived_at_idx"
  ON "student_assignments"("mentor_id", "status", "archived_at");

CREATE INDEX IF NOT EXISTS "student_assignments_creator_role_status_archived_at_idx"
  ON "student_assignments"("creator_role", "status", "archived_at");

CREATE INDEX IF NOT EXISTS "student_assignments_responsible_reviewer_id_status_idx"
  ON "student_assignments"("responsible_reviewer_id", "status");

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'student_assignments_mentor_id_fkey'
  ) THEN
    ALTER TABLE "student_assignments"
      ADD CONSTRAINT "student_assignments_mentor_id_fkey"
      FOREIGN KEY ("mentor_id") REFERENCES "mentor_profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'student_assignments_responsible_reviewer_id_fkey'
  ) THEN
    ALTER TABLE "student_assignments"
      ADD CONSTRAINT "student_assignments_responsible_reviewer_id_fkey"
      FOREIGN KEY ("responsible_reviewer_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'student_assignments_rejected_by_id_fkey'
  ) THEN
    ALTER TABLE "student_assignments"
      ADD CONSTRAINT "student_assignments_rejected_by_id_fkey"
      FOREIGN KEY ("rejected_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
