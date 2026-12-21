-- Safe forward-only migration:
-- 1. Independent Mentor ownership on Goals, Goal Milestones, and Student Requests
-- 2. Flexible & Extensible Examination System fields on test_scores
-- Preserves 100% of existing Goals, Milestones, Requests, IELTS/SAT/TOEFL records, and Curator links.

-- 1. Goals: mentor_id & creator_role
ALTER TABLE "goals"
ADD COLUMN IF NOT EXISTS "mentor_id" UUID,
ADD COLUMN IF NOT EXISTS "creator_role" "UserRole";

UPDATE "goals" g
SET "creator_role" = u."role"
FROM "users" u
WHERE g."created_by_id" = u."id"
  AND g."creator_role" IS NULL;

UPDATE "goals" g
SET "mentor_id" = mp."id",
    "curator_id" = NULL
FROM "mentor_profiles" mp
WHERE g."created_by_id" = mp."user_id"
  AND g."creator_role" = 'MENTOR';

CREATE INDEX IF NOT EXISTS "goals_mentor_id_status_idx"
  ON "goals"("mentor_id", "status");

-- 2. Goal Milestones: mentor_id & created_by_id
ALTER TABLE "goal_milestones"
ADD COLUMN IF NOT EXISTS "mentor_id" UUID,
ADD COLUMN IF NOT EXISTS "created_by_id" UUID;

UPDATE "goal_milestones" gm
SET "mentor_id" = g."mentor_id",
    "created_by_id" = g."created_by_id",
    "curator_id" = CASE WHEN g."mentor_id" IS NOT NULL THEN NULL ELSE gm."curator_id" END
FROM "goals" g
WHERE gm."goal_id" = g."id"
  AND gm."created_by_id" IS NULL;

CREATE INDEX IF NOT EXISTS "goal_milestones_mentor_id_status_idx"
  ON "goal_milestones"("mentor_id", "status");

-- 3. Student Requests: mentor_id & target_role
ALTER TABLE "student_requests"
ADD COLUMN IF NOT EXISTS "mentor_id" UUID,
ADD COLUMN IF NOT EXISTS "target_role" "UserRole";

CREATE INDEX IF NOT EXISTS "student_requests_mentor_id_status_archived_at_idx"
  ON "student_requests"("mentor_id", "status", "archived_at");

-- 4. Flexible & Extensible Examination System on test_scores
ALTER TABLE "test_scores"
ALTER COLUMN "score" SET DEFAULT '';

ALTER TABLE "test_scores"
ADD COLUMN IF NOT EXISTS "exam_category" TEXT,
ADD COLUMN IF NOT EXISTS "registration_date" TIMESTAMPTZ(3),
ADD COLUMN IF NOT EXISTS "result_status" TEXT NOT NULL DEFAULT 'COMPLETED',
ADD COLUMN IF NOT EXISTS "score_format" TEXT,
ADD COLUMN IF NOT EXISTS "additional_details" JSONB,
ADD COLUMN IF NOT EXISTS "created_by_id" UUID;

-- Conservative backfill of exam_category for existing records (preserving all scores & test_type)
UPDATE "test_scores"
SET "exam_category" = CASE
  WHEN "test_type" IN ('IELTS', 'TOEFL', 'DUOLINGO', 'TESTDAF') THEN 'Language Proficiency'
  WHEN "test_type" IN ('SAT', 'ACT', 'TMUA') THEN 'Academic Entrance'
  WHEN "test_type" IN ('AP', 'IB') THEN 'Subject / Standardized'
  ELSE 'Other'
END
WHERE "exam_category" IS NULL;

CREATE INDEX IF NOT EXISTS "test_scores_student_id_result_status_archived_at_idx"
  ON "test_scores"("student_id", "result_status", "archived_at");

-- Foreign keys (idempotent)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'goals_mentor_id_fkey') THEN
    ALTER TABLE "goals"
      ADD CONSTRAINT "goals_mentor_id_fkey"
      FOREIGN KEY ("mentor_id") REFERENCES "mentor_profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'goal_milestones_mentor_id_fkey') THEN
    ALTER TABLE "goal_milestones"
      ADD CONSTRAINT "goal_milestones_mentor_id_fkey"
      FOREIGN KEY ("mentor_id") REFERENCES "mentor_profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'goal_milestones_created_by_id_fkey') THEN
    ALTER TABLE "goal_milestones"
      ADD CONSTRAINT "goal_milestones_created_by_id_fkey"
      FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'student_requests_mentor_id_fkey') THEN
    ALTER TABLE "student_requests"
      ADD CONSTRAINT "student_requests_mentor_id_fkey"
      FOREIGN KEY ("mentor_id") REFERENCES "mentor_profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'test_scores_created_by_id_fkey') THEN
    ALTER TABLE "test_scores"
      ADD CONSTRAINT "test_scores_created_by_id_fkey"
      FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
