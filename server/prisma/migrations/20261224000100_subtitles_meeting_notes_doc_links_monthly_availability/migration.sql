-- Safe forward-only migration:
-- 1. Lesson Video Subtitles (lesson_video_subtitles)
-- 2. Meeting Notes, Follow-up Tasks (meeting_follow_up_tasks) & Meeting-to-Assignment homework link (student_assignments.meeting_id)
-- 3. Student Document External Links & metadata (documents.source_type, external_url, description, category)
-- 4. Monthly Availability Schedules (monthly_availability_schedules)
-- Preserves 100% of existing data without deleting or truncating any records.

-- =============================================================================
-- 1. LESSON VIDEO SUBTITLES
-- =============================================================================

CREATE TABLE IF NOT EXISTS "lesson_video_subtitles" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "lesson_id" UUID NOT NULL,
  "video_id" UUID,
  "language_code" VARCHAR(16) NOT NULL,
  "language_label" VARCHAR(64) NOT NULL,
  "source_format" VARCHAR(16) NOT NULL DEFAULT 'VTT',
  "original_file_name" TEXT,
  "vtt_content" TEXT NOT NULL,
  "is_default" BOOLEAN NOT NULL DEFAULT false,
  "created_by_id" UUID,
  "updated_by_id" UUID,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "lesson_video_subtitles_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "lesson_video_subtitles_lesson_id_video_id_idx"
  ON "lesson_video_subtitles"("lesson_id", "video_id");
CREATE INDEX IF NOT EXISTS "lesson_video_subtitles_video_id_language_code_idx"
  ON "lesson_video_subtitles"("video_id", "language_code");
CREATE INDEX IF NOT EXISTS "lesson_video_subtitles_lesson_id_language_code_idx"
  ON "lesson_video_subtitles"("lesson_id", "language_code");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lesson_video_subtitles_lesson_id_fkey') THEN
    ALTER TABLE "lesson_video_subtitles"
      ADD CONSTRAINT "lesson_video_subtitles_lesson_id_fkey"
      FOREIGN KEY ("lesson_id") REFERENCES "video_lessons"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lesson_video_subtitles_video_id_fkey') THEN
    ALTER TABLE "lesson_video_subtitles"
      ADD CONSTRAINT "lesson_video_subtitles_video_id_fkey"
      FOREIGN KEY ("video_id") REFERENCES "lesson_videos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lesson_video_subtitles_created_by_id_fkey') THEN
    ALTER TABLE "lesson_video_subtitles"
      ADD CONSTRAINT "lesson_video_subtitles_created_by_id_fkey"
      FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lesson_video_subtitles_updated_by_id_fkey') THEN
    ALTER TABLE "lesson_video_subtitles"
      ADD CONSTRAINT "lesson_video_subtitles_updated_by_id_fkey"
      FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- =============================================================================
-- 2. MEETING NOTES, FOLLOW-UP TASKS & HOMEWORK ASSIGNMENT LINK
-- =============================================================================

ALTER TABLE "meetings"
  ADD COLUMN IF NOT EXISTS "meeting_summary" TEXT,
  ADD COLUMN IF NOT EXISTS "topics_discussed" TEXT,
  ADD COLUMN IF NOT EXISTS "student_progress" TEXT,
  ADD COLUMN IF NOT EXISTS "problems_or_questions" TEXT,
  ADD COLUMN IF NOT EXISTS "additional_comments" TEXT,
  ADD COLUMN IF NOT EXISTS "internal_staff_notes" TEXT,
  ADD COLUMN IF NOT EXISTS "notes_published" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "notes_published_at" TIMESTAMPTZ(3),
  ADD COLUMN IF NOT EXISTS "notes_updated_at" TIMESTAMPTZ(3),
  ADD COLUMN IF NOT EXISTS "notes_updated_by_id" UUID;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'meetings_notes_updated_by_id_fkey') THEN
    ALTER TABLE "meetings"
      ADD CONSTRAINT "meetings_notes_updated_by_id_fkey"
      FOREIGN KEY ("notes_updated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "meeting_follow_up_tasks" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "meeting_id" UUID NOT NULL,
  "student_id" UUID NOT NULL,
  "created_by_id" UUID NOT NULL,
  "title" TEXT NOT NULL,
  "description" TEXT,
  "additional_instructions" TEXT,
  "deadline_at" TIMESTAMPTZ(3),
  "priority" "PriorityLevel" NOT NULL DEFAULT 'MEDIUM',
  "is_published" BOOLEAN NOT NULL DEFAULT false,
  "published_at" TIMESTAMPTZ(3),
  "is_completed" BOOLEAN NOT NULL DEFAULT false,
  "completed_at" TIMESTAMPTZ(3),
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "archived_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "meeting_follow_up_tasks_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "meeting_follow_up_tasks_meeting_id_archived_at_sort_order_idx"
  ON "meeting_follow_up_tasks"("meeting_id", "archived_at", "sort_order");
CREATE INDEX IF NOT EXISTS "meeting_follow_up_tasks_student_id_is_published_archived_at_idx"
  ON "meeting_follow_up_tasks"("student_id", "is_published", "archived_at");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'meeting_follow_up_tasks_meeting_id_fkey') THEN
    ALTER TABLE "meeting_follow_up_tasks"
      ADD CONSTRAINT "meeting_follow_up_tasks_meeting_id_fkey"
      FOREIGN KEY ("meeting_id") REFERENCES "meetings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'meeting_follow_up_tasks_student_id_fkey') THEN
    ALTER TABLE "meeting_follow_up_tasks"
      ADD CONSTRAINT "meeting_follow_up_tasks_student_id_fkey"
      FOREIGN KEY ("student_id") REFERENCES "student_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'meeting_follow_up_tasks_created_by_id_fkey') THEN
    ALTER TABLE "meeting_follow_up_tasks"
      ADD CONSTRAINT "meeting_follow_up_tasks_created_by_id_fkey"
      FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

ALTER TABLE "student_assignments"
  ADD COLUMN IF NOT EXISTS "meeting_id" UUID;

CREATE INDEX IF NOT EXISTS "student_assignments_meeting_id_idx"
  ON "student_assignments"("meeting_id");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'student_assignments_meeting_id_fkey') THEN
    ALTER TABLE "student_assignments"
      ADD CONSTRAINT "student_assignments_meeting_id_fkey"
      FOREIGN KEY ("meeting_id") REFERENCES "meetings"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- =============================================================================
-- 3. STUDENT DOCUMENTS — EXTERNAL LINKS & METADATA
-- =============================================================================

ALTER TABLE "documents"
  ADD COLUMN IF NOT EXISTS "source_type" "DocumentSourceType" NOT NULL DEFAULT 'FILE',
  ADD COLUMN IF NOT EXISTS "external_url" TEXT,
  ADD COLUMN IF NOT EXISTS "description" TEXT,
  ADD COLUMN IF NOT EXISTS "category" TEXT;

CREATE INDEX IF NOT EXISTS "documents_student_id_source_type_archived_at_idx"
  ON "documents"("student_id", "source_type", "archived_at");

-- =============================================================================
-- 4. MONTHLY AVAILABILITY SCHEDULES
-- =============================================================================

CREATE TABLE IF NOT EXISTS "monthly_availability_schedules" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "owner_id" UUID NOT NULL,
  "owner_role" "AvailabilityHostRole" NOT NULL,
  "curator_id" UUID,
  "mentor_id" UUID,
  "year" INTEGER NOT NULL,
  "month" INTEGER NOT NULL,
  "timezone" TEXT NOT NULL DEFAULT 'UTC',
  "slot_duration_minutes" INTEGER NOT NULL DEFAULT 30,
  "weekly_rules" JSONB NOT NULL DEFAULT '{}',
  "unavailable_dates" JSONB NOT NULL DEFAULT '[]',
  "last_generated_at" TIMESTAMPTZ(3),
  "updated_by_id" UUID,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "monthly_availability_schedules_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "monthly_availability_schedules_year_check" CHECK ("year" >= 2020 AND "year" <= 2100),
  CONSTRAINT "monthly_availability_schedules_month_check" CHECK ("month" >= 1 AND "month" <= 12),
  CONSTRAINT "monthly_availability_schedules_owner_check" CHECK (
    ("owner_role" = 'CURATOR' AND "curator_id" IS NOT NULL AND "mentor_id" IS NULL AND "owner_id" = "curator_id")
    OR ("owner_role" = 'MENTOR' AND "mentor_id" IS NOT NULL AND "curator_id" IS NULL AND "owner_id" = "mentor_id")
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS "monthly_availability_schedules_owner_role_owner_id_year_month_key"
  ON "monthly_availability_schedules"("owner_role", "owner_id", "year", "month");
CREATE INDEX IF NOT EXISTS "monthly_availability_schedules_curator_id_year_month_idx"
  ON "monthly_availability_schedules"("curator_id", "year", "month");
CREATE INDEX IF NOT EXISTS "monthly_availability_schedules_mentor_id_year_month_idx"
  ON "monthly_availability_schedules"("mentor_id", "year", "month");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'monthly_availability_schedules_curator_id_fkey') THEN
    ALTER TABLE "monthly_availability_schedules"
      ADD CONSTRAINT "monthly_availability_schedules_curator_id_fkey"
      FOREIGN KEY ("curator_id") REFERENCES "curator_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'monthly_availability_schedules_mentor_id_fkey') THEN
    ALTER TABLE "monthly_availability_schedules"
      ADD CONSTRAINT "monthly_availability_schedules_mentor_id_fkey"
      FOREIGN KEY ("mentor_id") REFERENCES "mentor_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'monthly_availability_schedules_updated_by_id_fkey') THEN
    ALTER TABLE "monthly_availability_schedules"
      ADD CONSTRAINT "monthly_availability_schedules_updated_by_id_fkey"
      FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
