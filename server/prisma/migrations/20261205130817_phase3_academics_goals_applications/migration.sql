-- CreateEnum
CREATE TYPE "RequirementReviewStatus" AS ENUM ('NOT_SUBMITTED', 'PENDING_REVIEW', 'APPROVED', 'REVISION_REQUIRED');

-- CreateEnum
CREATE TYPE "GoalHistoryAction" AS ENUM ('CREATED', 'UPDATED', 'SUBMITTED_FOR_REVIEW', 'APPROVED', 'REVISION_REQUESTED', 'ARCHIVED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "ApplicationRequirementType" ADD VALUE 'ENGLISH_TEST';
ALTER TYPE "ApplicationRequirementType" ADD VALUE 'STANDARDIZED_TEST';
ALTER TYPE "ApplicationRequirementType" ADD VALUE 'APPLICATION_FORM';

-- AlterEnum
ALTER TYPE "RequirementStatus" ADD VALUE 'SUBMITTED';

-- AlterTable
ALTER TABLE "academic_profiles" ADD COLUMN     "academic_summary" TEXT,
ADD COLUMN     "act_score" TEXT,
ADD COLUMN     "intended_majors" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "academic_records" ADD COLUMN     "academic_year" TEXT,
ADD COLUMN     "grading_scale" TEXT,
ADD COLUMN     "notes" TEXT,
ADD COLUMN     "verified_at" TIMESTAMPTZ(3),
ADD COLUMN     "verified_by_id" UUID;

-- AlterTable
ALTER TABLE "application_requirements" ADD COLUMN     "completed_at" TIMESTAMPTZ(3),
ADD COLUMN     "description" TEXT,
ADD COLUMN     "responsible_name" TEXT,
ADD COLUMN     "responsible_user_id" UUID,
ADD COLUMN     "review_feedback" TEXT,
ADD COLUMN     "review_status" "RequirementReviewStatus" NOT NULL DEFAULT 'NOT_SUBMITTED',
ADD COLUMN     "reviewed_at" TIMESTAMPTZ(3),
ADD COLUMN     "reviewer_id" UUID;

-- AlterTable
ALTER TABLE "goals" ADD COLUMN     "category" TEXT,
ADD COLUMN     "curator_feedback" TEXT,
ADD COLUMN     "student_progress_note" TEXT,
ADD COLUMN     "submitted_for_review_at" TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "student_activities" ADD COLUMN     "award_date" TIMESTAMPTZ(3),
ADD COLUMN     "hours_per_week" INTEGER,
ADD COLUMN     "organization" TEXT,
ADD COLUMN     "recognition_level" TEXT,
ADD COLUMN     "weeks_per_year" INTEGER;

-- AlterTable
ALTER TABLE "student_schools" ADD COLUMN     "end_date" TIMESTAMPTZ(3),
ADD COLUMN     "gpa" TEXT,
ADD COLUMN     "is_current" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "notes" TEXT,
ADD COLUMN     "start_date" TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "test_scores" ADD COLUMN     "notes" TEXT,
ADD COLUMN     "section_scores" JSONB,
ADD COLUMN     "verified_at" TIMESTAMPTZ(3),
ADD COLUMN     "verified_by_id" UUID;

-- AlterTable
ALTER TABLE "universities" ADD COLUMN     "admission_requirements" JSONB,
ADD COLUMN     "application_deadlines" JSONB,
ADD COLUMN     "application_fee" TEXT,
ADD COLUMN     "description" TEXT,
ADD COLUMN     "english_proficiency_req" TEXT,
ADD COLUMN     "financial_aid_available" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "standardized_test_policy" TEXT,
ADD COLUMN     "tuition_info" TEXT;

-- AlterTable
ALTER TABLE "university_applications" ADD COLUMN     "admission_cycle_id" UUID,
ADD COLUMN     "internal_notes" TEXT,
ADD COLUMN     "readiness_reviewed_at" TIMESTAMPTZ(3),
ADD COLUMN     "readiness_reviewed_by_id" UUID,
ADD COLUMN     "readiness_status" TEXT DEFAULT 'NOT_READY',
ADD COLUMN     "submitted_at" TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "university_programs" ADD COLUMN     "admission_requirements" TEXT,
ADD COLUMN     "application_deadline_at" TIMESTAMPTZ(3),
ADD COLUMN     "description" TEXT,
ADD COLUMN     "tuition_info" TEXT;

-- CreateTable
CREATE TABLE "academic_record_history" (
    "id" UUID NOT NULL,
    "record_id" UUID NOT NULL,
    "term" TEXT NOT NULL,
    "academic_year" TEXT,
    "gpa" TEXT NOT NULL,
    "grading_scale" TEXT,
    "class_rank" TEXT,
    "verification_status" "VerificationStatus" NOT NULL,
    "changed_by_id" UUID NOT NULL,
    "change_reason" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "academic_record_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "goal_history" (
    "id" UUID NOT NULL,
    "goal_id" UUID NOT NULL,
    "plan_version" INTEGER NOT NULL,
    "changed_by_id" UUID NOT NULL,
    "action_type" "GoalHistoryAction" NOT NULL,
    "previous_status" "GoalStatus",
    "new_status" "GoalStatus" NOT NULL,
    "previous_weight" DECIMAL(5,2),
    "new_weight" DECIMAL(5,2) NOT NULL,
    "feedback" TEXT,
    "snapshot" JSONB,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "goal_history_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "academic_record_history_record_id_created_at_idx" ON "academic_record_history"("record_id", "created_at");

-- CreateIndex
CREATE INDEX "goal_history_goal_id_created_at_idx" ON "goal_history"("goal_id", "created_at");

-- CreateIndex
CREATE INDEX "goal_history_goal_id_plan_version_idx" ON "goal_history"("goal_id", "plan_version");

-- CreateIndex
CREATE INDEX "university_applications_admission_cycle_id_idx" ON "university_applications"("admission_cycle_id");

-- AddForeignKey
ALTER TABLE "academic_records" ADD CONSTRAINT "academic_records_verified_by_id_fkey" FOREIGN KEY ("verified_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "academic_record_history" ADD CONSTRAINT "academic_record_history_record_id_fkey" FOREIGN KEY ("record_id") REFERENCES "academic_records"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "academic_record_history" ADD CONSTRAINT "academic_record_history_changed_by_id_fkey" FOREIGN KEY ("changed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "test_scores" ADD CONSTRAINT "test_scores_verified_by_id_fkey" FOREIGN KEY ("verified_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "university_applications" ADD CONSTRAINT "university_applications_admission_cycle_id_fkey" FOREIGN KEY ("admission_cycle_id") REFERENCES "admission_cycles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "university_applications" ADD CONSTRAINT "university_applications_readiness_reviewed_by_id_fkey" FOREIGN KEY ("readiness_reviewed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "application_requirements" ADD CONSTRAINT "application_requirements_responsible_user_id_fkey" FOREIGN KEY ("responsible_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "application_requirements" ADD CONSTRAINT "application_requirements_reviewer_id_fkey" FOREIGN KEY ("reviewer_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goal_history" ADD CONSTRAINT "goal_history_goal_id_fkey" FOREIGN KEY ("goal_id") REFERENCES "goals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goal_history" ADD CONSTRAINT "goal_history_changed_by_id_fkey" FOREIGN KEY ("changed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
