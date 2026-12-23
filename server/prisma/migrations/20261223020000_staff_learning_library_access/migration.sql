-- Safe forward-only migration:
-- Staff (Curator & Mentor) Learning Library Access Control at Module, Stage, and Lesson levels.
-- Preserves 100% of existing learning modules, stages, lessons, student access rules, progress, and quiz records.

CREATE TABLE IF NOT EXISTS "learning_module_staff_access" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "module_id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "granted_by_id" UUID,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "learning_module_staff_access_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "learning_module_staff_access_module_id_user_id_key"
  ON "learning_module_staff_access"("module_id", "user_id");
CREATE INDEX IF NOT EXISTS "learning_module_staff_access_user_id_idx"
  ON "learning_module_staff_access"("user_id");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'learning_module_staff_access_module_id_fkey') THEN
    ALTER TABLE "learning_module_staff_access"
      ADD CONSTRAINT "learning_module_staff_access_module_id_fkey"
      FOREIGN KEY ("module_id") REFERENCES "learning_modules"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'learning_module_staff_access_user_id_fkey') THEN
    ALTER TABLE "learning_module_staff_access"
      ADD CONSTRAINT "learning_module_staff_access_user_id_fkey"
      FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'learning_module_staff_access_granted_by_id_fkey') THEN
    ALTER TABLE "learning_module_staff_access"
      ADD CONSTRAINT "learning_module_staff_access_granted_by_id_fkey"
      FOREIGN KEY ("granted_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "learning_stage_staff_access" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "stage_id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "granted_by_id" UUID,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "learning_stage_staff_access_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "learning_stage_staff_access_stage_id_user_id_key"
  ON "learning_stage_staff_access"("stage_id", "user_id");
CREATE INDEX IF NOT EXISTS "learning_stage_staff_access_user_id_idx"
  ON "learning_stage_staff_access"("user_id");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'learning_stage_staff_access_stage_id_fkey') THEN
    ALTER TABLE "learning_stage_staff_access"
      ADD CONSTRAINT "learning_stage_staff_access_stage_id_fkey"
      FOREIGN KEY ("stage_id") REFERENCES "learning_stages"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'learning_stage_staff_access_user_id_fkey') THEN
    ALTER TABLE "learning_stage_staff_access"
      ADD CONSTRAINT "learning_stage_staff_access_user_id_fkey"
      FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'learning_stage_staff_access_granted_by_id_fkey') THEN
    ALTER TABLE "learning_stage_staff_access"
      ADD CONSTRAINT "learning_stage_staff_access_granted_by_id_fkey"
      FOREIGN KEY ("granted_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "video_lesson_staff_access" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "lesson_id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "granted_by_id" UUID,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "video_lesson_staff_access_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "video_lesson_staff_access_lesson_id_user_id_key"
  ON "video_lesson_staff_access"("lesson_id", "user_id");
CREATE INDEX IF NOT EXISTS "video_lesson_staff_access_user_id_idx"
  ON "video_lesson_staff_access"("user_id");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'video_lesson_staff_access_lesson_id_fkey') THEN
    ALTER TABLE "video_lesson_staff_access"
      ADD CONSTRAINT "video_lesson_staff_access_lesson_id_fkey"
      FOREIGN KEY ("lesson_id") REFERENCES "video_lessons"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'video_lesson_staff_access_user_id_fkey') THEN
    ALTER TABLE "video_lesson_staff_access"
      ADD CONSTRAINT "video_lesson_staff_access_user_id_fkey"
      FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'video_lesson_staff_access_granted_by_id_fkey') THEN
    ALTER TABLE "video_lesson_staff_access"
      ADD CONSTRAINT "video_lesson_staff_access_granted_by_id_fkey"
      FOREIGN KEY ("granted_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
