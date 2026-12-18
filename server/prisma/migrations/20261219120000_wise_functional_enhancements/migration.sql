-- CreateEnum
CREATE TYPE "LessonAccessMode" AS ENUM ('INHERIT_MODULE', 'ALL_STUDENTS', 'RESTRICTED');

-- CreateEnum
CREATE TYPE "LearningAccessOverrideType" AS ENUM ('ALLOW', 'DENY');

-- AlterTable: student color tag (nullable, preserves all existing student records)
ALTER TABLE "student_profiles"
ADD COLUMN "color_tag" TEXT;

-- AlterTable: support individual ALLOW/DENY override on learning_module_student_access (defaults existing rows to ALLOW)
ALTER TABLE "learning_module_student_access"
ADD COLUMN "access_type" "LearningAccessOverrideType" NOT NULL DEFAULT 'ALLOW';

-- AlterTable: video lesson access mode (defaults existing lessons to INHERIT_MODULE for full backward compatibility)
ALTER TABLE "video_lessons"
ADD COLUMN "access_mode" "LessonAccessMode" NOT NULL DEFAULT 'INHERIT_MODULE';

-- CreateTable: video_lesson_group_access
CREATE TABLE "video_lesson_group_access" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "lesson_id" UUID NOT NULL,
    "group_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "video_lesson_group_access_pkey" PRIMARY KEY ("id")
);

-- CreateTable: video_lesson_student_access
CREATE TABLE "video_lesson_student_access" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "lesson_id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "access_type" "LearningAccessOverrideType" NOT NULL DEFAULT 'ALLOW',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "video_lesson_student_access_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "student_profiles_color_tag_idx" ON "student_profiles"("color_tag");

-- CreateIndex
CREATE INDEX "learning_module_student_access_student_id_access_type_idx" ON "learning_module_student_access"("student_id", "access_type");

-- CreateIndex
CREATE INDEX "video_lessons_access_mode_is_active_archived_at_idx" ON "video_lessons"("access_mode", "is_active", "archived_at");

-- CreateIndex
CREATE UNIQUE INDEX "video_lesson_group_access_lesson_id_group_id_key" ON "video_lesson_group_access"("lesson_id", "group_id");

-- CreateIndex
CREATE INDEX "video_lesson_group_access_group_id_idx" ON "video_lesson_group_access"("group_id");

-- CreateIndex
CREATE UNIQUE INDEX "video_lesson_student_access_lesson_id_student_id_key" ON "video_lesson_student_access"("lesson_id", "student_id");

-- CreateIndex
CREATE INDEX "video_lesson_student_access_student_id_idx" ON "video_lesson_student_access"("student_id");

-- CreateIndex
CREATE INDEX "video_lesson_student_access_student_id_access_type_idx" ON "video_lesson_student_access"("student_id", "access_type");

-- AddForeignKey
ALTER TABLE "video_lesson_group_access"
ADD CONSTRAINT "video_lesson_group_access_lesson_id_fkey"
FOREIGN KEY ("lesson_id") REFERENCES "video_lessons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "video_lesson_group_access"
ADD CONSTRAINT "video_lesson_group_access_group_id_fkey"
FOREIGN KEY ("group_id") REFERENCES "student_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "video_lesson_student_access"
ADD CONSTRAINT "video_lesson_student_access_lesson_id_fkey"
FOREIGN KEY ("lesson_id") REFERENCES "video_lessons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "video_lesson_student_access"
ADD CONSTRAINT "video_lesson_student_access_student_id_fkey"
FOREIGN KEY ("student_id") REFERENCES "student_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
