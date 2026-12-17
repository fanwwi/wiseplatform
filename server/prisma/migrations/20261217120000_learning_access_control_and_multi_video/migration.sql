-- CreateEnum
CREATE TYPE "LearningModuleAccessMode" AS ENUM ('ALL_STUDENTS', 'RESTRICTED');

-- AlterTable: preserve current public visibility for pre-existing modules, then switch default to RESTRICTED (fail-closed)
ALTER TABLE "learning_modules"
ADD COLUMN "access_mode" "LearningModuleAccessMode" NOT NULL DEFAULT 'ALL_STUDENTS';

ALTER TABLE "learning_modules"
ALTER COLUMN "access_mode" SET DEFAULT 'RESTRICTED';

-- CreateTable: learning_module_group_access (covers main groups and subgroups via student_groups.parent_group_id)
CREATE TABLE "learning_module_group_access" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "module_id" UUID NOT NULL,
    "group_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "learning_module_group_access_pkey" PRIMARY KEY ("id")
);

-- CreateTable: learning_module_student_access
CREATE TABLE "learning_module_student_access" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "module_id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "learning_module_student_access_pkey" PRIMARY KEY ("id")
);

-- CreateTable: lesson_videos
CREATE TABLE "lesson_videos" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "lesson_id" UUID NOT NULL,
    "title" TEXT,
    "description" TEXT,
    "external_video_url" TEXT NOT NULL,
    "duration_minutes" INTEGER,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lesson_videos_pkey" PRIMARY KEY ("id")
);

-- CreateTable: lesson_video_progress
CREATE TABLE "lesson_video_progress" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "video_id" UUID NOT NULL,
    "lesson_id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "status" "LessonProgressStatus" NOT NULL DEFAULT 'NOT_STARTED',
    "watched_seconds" INTEGER NOT NULL DEFAULT 0,
    "started_at" TIMESTAMPTZ(3),
    "completed_at" TIMESTAMPTZ(3),
    "completion_source" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lesson_video_progress_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "learning_modules_access_mode_is_active_archived_at_idx" ON "learning_modules"("access_mode", "is_active", "archived_at");

-- CreateIndex
CREATE UNIQUE INDEX "learning_module_group_access_module_id_group_id_key" ON "learning_module_group_access"("module_id", "group_id");

-- CreateIndex
CREATE INDEX "learning_module_group_access_group_id_idx" ON "learning_module_group_access"("group_id");

-- CreateIndex
CREATE UNIQUE INDEX "learning_module_student_access_module_id_student_id_key" ON "learning_module_student_access"("module_id", "student_id");

-- CreateIndex
CREATE INDEX "learning_module_student_access_student_id_idx" ON "learning_module_student_access"("student_id");

-- CreateIndex
CREATE INDEX "lesson_videos_lesson_id_sort_order_idx" ON "lesson_videos"("lesson_id", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "lesson_video_progress_video_id_student_id_key" ON "lesson_video_progress"("video_id", "student_id");

-- CreateIndex
CREATE INDEX "lesson_video_progress_student_id_lesson_id_idx" ON "lesson_video_progress"("student_id", "lesson_id");

-- CreateIndex
CREATE INDEX "lesson_video_progress_lesson_id_status_idx" ON "lesson_video_progress"("lesson_id", "status");

-- AddForeignKey
ALTER TABLE "learning_module_group_access"
ADD CONSTRAINT "learning_module_group_access_module_id_fkey"
FOREIGN KEY ("module_id") REFERENCES "learning_modules"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "learning_module_group_access"
ADD CONSTRAINT "learning_module_group_access_group_id_fkey"
FOREIGN KEY ("group_id") REFERENCES "student_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "learning_module_student_access"
ADD CONSTRAINT "learning_module_student_access_module_id_fkey"
FOREIGN KEY ("module_id") REFERENCES "learning_modules"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "learning_module_student_access"
ADD CONSTRAINT "learning_module_student_access_student_id_fkey"
FOREIGN KEY ("student_id") REFERENCES "student_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lesson_videos"
ADD CONSTRAINT "lesson_videos_lesson_id_fkey"
FOREIGN KEY ("lesson_id") REFERENCES "video_lessons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lesson_video_progress"
ADD CONSTRAINT "lesson_video_progress_video_id_fkey"
FOREIGN KEY ("video_id") REFERENCES "lesson_videos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lesson_video_progress"
ADD CONSTRAINT "lesson_video_progress_lesson_id_fkey"
FOREIGN KEY ("lesson_id") REFERENCES "video_lessons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lesson_video_progress"
ADD CONSTRAINT "lesson_video_progress_student_id_fkey"
FOREIGN KEY ("student_id") REFERENCES "student_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Data Migration: Backfill existing single-video lessons into lesson_videos without losing existing URLs
INSERT INTO "lesson_videos" (
    "id",
    "lesson_id",
    "title",
    "description",
    "external_video_url",
    "duration_minutes",
    "sort_order",
    "created_at",
    "updated_at"
)
SELECT
    gen_random_uuid(),
    vl."id",
    NULL,
    NULL,
    vl."external_video_url",
    vl."duration_minutes",
    0,
    vl."created_at",
    vl."updated_at"
FROM "video_lessons" vl
WHERE vl."external_video_url" IS NOT NULL
  AND btrim(vl."external_video_url") <> ''
  AND NOT EXISTS (
      SELECT 1 FROM "lesson_videos" lv WHERE lv."lesson_id" = vl."id"
  );

-- Data Migration: Backfill existing student lesson progress into lesson_video_progress
INSERT INTO "lesson_video_progress" (
    "id",
    "video_id",
    "lesson_id",
    "student_id",
    "status",
    "watched_seconds",
    "started_at",
    "completed_at",
    "completion_source",
    "created_at",
    "updated_at"
)
SELECT
    gen_random_uuid(),
    lv."id",
    vlp."lesson_id",
    vlp."student_id",
    CASE
        WHEN vlp."status" = 'COMPLETED' OR vlp."completed_at" IS NOT NULL OR vlp."passed_quiz_at" IS NOT NULL
            THEN 'COMPLETED'::"LessonProgressStatus"
        WHEN vlp."status" = 'IN_PROGRESS' OR vlp."watched_seconds" > 0 OR vlp."started_at" IS NOT NULL
            THEN 'IN_PROGRESS'::"LessonProgressStatus"
        ELSE 'NOT_STARTED'::"LessonProgressStatus"
    END,
    vlp."watched_seconds",
    vlp."started_at",
    CASE
        WHEN vlp."status" = 'COMPLETED' OR vlp."completed_at" IS NOT NULL OR vlp."passed_quiz_at" IS NOT NULL
            THEN COALESCE(vlp."completed_at", vlp."passed_quiz_at", vlp."updated_at")
        ELSE NULL
    END,
    CASE
        WHEN vlp."status" = 'COMPLETED' OR vlp."completed_at" IS NOT NULL OR vlp."passed_quiz_at" IS NOT NULL
            THEN 'MIGRATED_LEGACY_PROGRESS'
        ELSE NULL
    END,
    vlp."created_at",
    vlp."updated_at"
FROM "video_lesson_progress" vlp
INNER JOIN "lesson_videos" lv
    ON lv."lesson_id" = vlp."lesson_id"
   AND lv."sort_order" = 0
ON CONFLICT ("video_id", "student_id") DO NOTHING;
