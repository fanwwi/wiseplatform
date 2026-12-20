-- CreateEnum: MentorStatus
CREATE TYPE "MentorStatus" AS ENUM ('PENDING', 'ACTIVE', 'ON_LEAVE', 'INACTIVE');

-- CreateTable: mentor_profiles
CREATE TABLE "mentor_profiles" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "specialization" TEXT,
    "region" TEXT,
    "capacity" INTEGER NOT NULL DEFAULT 50,
    "status" "MentorStatus" NOT NULL DEFAULT 'PENDING',
    "activated_at" TIMESTAMPTZ(3),
    "joined_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "rating" DECIMAL(3,2),
    "bio" TEXT,
    "archived_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mentor_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable: mentor_student_assignments (independent from curator_student_assignments)
CREATE TABLE "mentor_student_assignments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "mentor_id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "assigned_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "unassigned_at" TIMESTAMPTZ(3),
    "assigned_by_id" UUID,
    "unassign_reason" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mentor_student_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable: mentor_availabilities
CREATE TABLE "mentor_availabilities" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "mentor_id" UUID NOT NULL,
    "day_of_week" INTEGER NOT NULL,
    "start_minute" INTEGER NOT NULL,
    "end_minute" INTEGER NOT NULL,
    "slot_duration_minutes" INTEGER NOT NULL DEFAULT 30,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mentor_availabilities_pkey" PRIMARY KEY ("id")
);

-- AlterTable: activity_logs (optional mentor_id)
ALTER TABLE "activity_logs"
ADD COLUMN "mentor_id" UUID;

-- AlterTable: meetings (make curator_id nullable and add mentor_id; preserves all existing curator meetings)
ALTER TABLE "meetings"
ALTER COLUMN "curator_id" DROP NOT NULL,
ADD COLUMN "mentor_id" UUID;

-- CreateIndex
CREATE UNIQUE INDEX "mentor_profiles_user_id_key" ON "mentor_profiles"("user_id");
CREATE INDEX "mentor_profiles_status_archived_at_idx" ON "mentor_profiles"("status", "archived_at");

CREATE INDEX "mentor_student_assignments_mentor_id_is_active_idx" ON "mentor_student_assignments"("mentor_id", "is_active");
CREATE INDEX "mentor_student_assignments_student_id_is_active_idx" ON "mentor_student_assignments"("student_id", "is_active");
CREATE INDEX "mentor_student_assignments_student_id_assigned_at_idx" ON "mentor_student_assignments"("student_id", "assigned_at");

CREATE INDEX "mentor_availabilities_mentor_id_day_of_week_is_active_idx" ON "mentor_availabilities"("mentor_id", "day_of_week", "is_active");

CREATE INDEX "activity_logs_mentor_id_created_at_idx" ON "activity_logs"("mentor_id", "created_at");
CREATE INDEX "meetings_mentor_id_scheduled_start_at_idx" ON "meetings"("mentor_id", "scheduled_start_at");

-- AddForeignKey
ALTER TABLE "mentor_profiles"
ADD CONSTRAINT "mentor_profiles_user_id_fkey"
FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "mentor_student_assignments"
ADD CONSTRAINT "mentor_student_assignments_mentor_id_fkey"
FOREIGN KEY ("mentor_id") REFERENCES "mentor_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "mentor_student_assignments"
ADD CONSTRAINT "mentor_student_assignments_student_id_fkey"
FOREIGN KEY ("student_id") REFERENCES "student_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "mentor_student_assignments"
ADD CONSTRAINT "mentor_student_assignments_assigned_by_id_fkey"
FOREIGN KEY ("assigned_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "mentor_availabilities"
ADD CONSTRAINT "mentor_availabilities_mentor_id_fkey"
FOREIGN KEY ("mentor_id") REFERENCES "mentor_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "activity_logs"
ADD CONSTRAINT "activity_logs_mentor_id_fkey"
FOREIGN KEY ("mentor_id") REFERENCES "mentor_profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "meetings"
ADD CONSTRAINT "meetings_mentor_id_fkey"
FOREIGN KEY ("mentor_id") REFERENCES "mentor_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
