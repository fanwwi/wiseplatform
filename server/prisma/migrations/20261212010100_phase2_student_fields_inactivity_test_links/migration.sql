-- Phase 2: Student citizenships, parentPhone, programEndDate, lastCuratorActivityAt, inactivity reminder state, TestScore reportUrl & documentId

-- AlterTable
ALTER TABLE "student_profiles"
ADD COLUMN IF NOT EXISTS "citizenships" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
ADD COLUMN IF NOT EXISTS "parent_phone" TEXT,
ADD COLUMN IF NOT EXISTS "program_end_date" TIMESTAMPTZ(3),
ADD COLUMN IF NOT EXISTS "last_curator_activity_at" TIMESTAMPTZ(3);

CREATE INDEX IF NOT EXISTS "student_profiles_last_curator_activity_at_idx" ON "student_profiles"("last_curator_activity_at");

-- AlterTable
ALTER TABLE "curator_student_assignments"
ADD COLUMN IF NOT EXISTS "last_inactivity_reminder_at" TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "test_scores"
ADD COLUMN IF NOT EXISTS "report_url" TEXT,
ADD COLUMN IF NOT EXISTS "document_id" UUID;

-- AddForeignKey
ALTER TABLE "test_scores"
ADD CONSTRAINT "test_scores_document_id_fkey"
FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Backfill last_curator_activity_at safely from existing meaningful curator-student records
UPDATE "student_profiles" sp
SET "last_curator_activity_at" = sub.latest_work
FROM (
  SELECT s."id" AS student_id,
    NULLIF(
      GREATEST(
        COALESCE((SELECT MAX(sa."created_at") FROM "student_assignments" sa WHERE sa."student_id" = s."id"), '1970-01-01'::timestamptz),
        COALESCE((SELECT MAX(ar."reviewed_at") FROM "assignment_reviews" ar JOIN "student_assignments" sa2 ON sa2."id" = ar."assignment_id" WHERE sa2."student_id" = s."id"), '1970-01-01'::timestamptz),
        COALESCE((SELECT MAX(mr."created_at") FROM "milestone_reviews" mr JOIN "goal_milestones" gm ON gm."id" = mr."milestone_id" JOIN "goals" g ON g."id" = gm."goal_id" WHERE g."student_id" = s."id"), '1970-01-01'::timestamptz),
        COALESCE((SELECT MAX(cn."created_at") FROM "curator_notes" cn WHERE cn."student_id" = s."id"), '1970-01-01'::timestamptz)
      ),
      '1970-01-01'::timestamptz
    ) AS latest_work
  FROM "student_profiles" s
) sub
WHERE sp."id" = sub.student_id
  AND sp."last_curator_activity_at" IS NULL
  AND sub.latest_work IS NOT NULL;
