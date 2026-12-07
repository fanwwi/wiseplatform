-- Final Platform Completion: Additive, backward-compatible columns
ALTER TABLE "assignment_templates"
  ADD COLUMN IF NOT EXISTS "title_ru" TEXT,
  ADD COLUMN IF NOT EXISTS "description_ru" TEXT,
  ADD COLUMN IF NOT EXISTS "instructions" TEXT,
  ADD COLUMN IF NOT EXISTS "target_countries" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS "education_levels" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS "program_stage" "GoalStage",
  ADD COLUMN IF NOT EXISTS "assignment_type" TEXT NOT NULL DEFAULT 'CORE',
  ADD COLUMN IF NOT EXISTS "estimated_minutes" INTEGER,
  ADD COLUMN IF NOT EXISTS "submission_format" TEXT,
  ADD COLUMN IF NOT EXISTS "visibility" "ResourceVisibility" NOT NULL DEFAULT 'PUBLISHED',
  ADD COLUMN IF NOT EXISTS "checklist" JSONB;

ALTER TABLE "resources"
  ADD COLUMN IF NOT EXISTS "content" TEXT,
  ADD COLUMN IF NOT EXISTS "language" TEXT NOT NULL DEFAULT 'en';

ALTER TABLE "notifications"
  ADD COLUMN IF NOT EXISTS "email_status" TEXT;

ALTER TABLE "student_issues"
  ADD COLUMN IF NOT EXISTS "next_action" TEXT,
  ADD COLUMN IF NOT EXISTS "related_assignment_id" UUID,
  ADD COLUMN IF NOT EXISTS "related_deadline_id" UUID;
