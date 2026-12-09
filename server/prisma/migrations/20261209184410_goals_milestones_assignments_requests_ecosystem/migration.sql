-- CreateEnum
CREATE TYPE "MilestoneStatus" AS ENUM ('NOT_STARTED', 'IN_PROGRESS', 'SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'NEEDS_REVISION');

-- CreateEnum
CREATE TYPE "MilestoneReviewAction" AS ENUM ('SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'NEEDS_REVISION');

-- Add new milestone, assignment checklist, and student request category schema

-- AlterTable
ALTER TABLE "goal_milestones" ADD COLUMN     "approved_at" TIMESTAMPTZ(3),
ADD COLUMN     "curator_feedback" TEXT,
ADD COLUMN     "curator_id" UUID,
ADD COLUMN     "reviewed_at" TIMESTAMPTZ(3),
ADD COLUMN     "reviewed_by_id" UUID,
ADD COLUMN     "revision_count" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "status" "MilestoneStatus" NOT NULL DEFAULT 'NOT_STARTED',
ADD COLUMN     "submission_note" TEXT,
ADD COLUMN     "submitted_at" TIMESTAMPTZ(3),
ADD COLUMN     "submitted_by_id" UUID;

-- AlterTable
ALTER TABLE "goals" ADD COLUMN     "require_sequential" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "password_reset_tokens" ALTER COLUMN "id" DROP DEFAULT;

-- AlterTable
ALTER TABLE "student_assignments" ADD COLUMN     "external_links" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "instructions" TEXT,
ADD COLUMN     "submission_requirements" TEXT;

-- AlterTable
ALTER TABLE "student_requests" ADD COLUMN     "category_id" UUID,
ALTER COLUMN "request_type" SET DEFAULT 'GENERAL';

-- CreateTable
CREATE TABLE "milestone_reviews" (
    "id" UUID NOT NULL,
    "milestone_id" UUID NOT NULL,
    "actor_id" UUID NOT NULL,
    "action" "MilestoneReviewAction" NOT NULL,
    "previous_status" "MilestoneStatus",
    "new_status" "MilestoneStatus" NOT NULL,
    "feedback" TEXT,
    "submission_note" TEXT,
    "links_snapshot" JSONB,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "milestone_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assignment_checklist_items" (
    "id" UUID NOT NULL,
    "assignment_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "is_completed" BOOLEAN NOT NULL DEFAULT false,
    "completed_at" TIMESTAMPTZ(3),
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "assignment_checklist_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "student_request_categories" (
    "id" UUID NOT NULL,
    "name_en" TEXT NOT NULL,
    "name_ru" TEXT NOT NULL,
    "description" TEXT,
    "description_ru" TEXT,
    "color" TEXT NOT NULL DEFAULT '#2563eb',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "archived_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "student_request_categories_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "milestone_reviews_milestone_id_created_at_idx" ON "milestone_reviews"("milestone_id", "created_at");

-- CreateIndex
CREATE INDEX "milestone_reviews_actor_id_idx" ON "milestone_reviews"("actor_id");

-- CreateIndex
CREATE INDEX "assignment_checklist_items_assignment_id_sort_order_idx" ON "assignment_checklist_items"("assignment_id", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "student_request_categories_name_en_key" ON "student_request_categories"("name_en");

-- CreateIndex
CREATE INDEX "student_request_categories_is_active_archived_at_sort_order_idx" ON "student_request_categories"("is_active", "archived_at", "sort_order");

-- CreateIndex
CREATE INDEX "goal_milestones_goal_id_status_archived_at_idx" ON "goal_milestones"("goal_id", "status", "archived_at");

-- CreateIndex
CREATE INDEX "goal_milestones_curator_id_status_idx" ON "goal_milestones"("curator_id", "status");

-- CreateIndex
CREATE INDEX "goal_milestones_due_at_idx" ON "goal_milestones"("due_at");

-- CreateIndex
CREATE INDEX "student_requests_category_id_status_archived_at_idx" ON "student_requests"("category_id", "status", "archived_at");

-- CreateIndex
CREATE INDEX "student_requests_created_at_idx" ON "student_requests"("created_at");

-- AddForeignKey
ALTER TABLE "goal_milestones" ADD CONSTRAINT "goal_milestones_curator_id_fkey" FOREIGN KEY ("curator_id") REFERENCES "curator_profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goal_milestones" ADD CONSTRAINT "goal_milestones_submitted_by_id_fkey" FOREIGN KEY ("submitted_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goal_milestones" ADD CONSTRAINT "goal_milestones_reviewed_by_id_fkey" FOREIGN KEY ("reviewed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "milestone_reviews" ADD CONSTRAINT "milestone_reviews_milestone_id_fkey" FOREIGN KEY ("milestone_id") REFERENCES "goal_milestones"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "milestone_reviews" ADD CONSTRAINT "milestone_reviews_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignment_checklist_items" ADD CONSTRAINT "assignment_checklist_items_assignment_id_fkey" FOREIGN KEY ("assignment_id") REFERENCES "student_assignments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_requests" ADD CONSTRAINT "student_requests_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "student_request_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Backfill existing milestone statuses safely (only milestones on already-COMPLETED goals become APPROVED)
UPDATE "goal_milestones" gm
SET "status" = 'APPROVED', "approved_at" = COALESCE(gm."completed_at", gm."updated_at")
FROM "goals" g
WHERE gm."goal_id" = g."id" AND gm."is_completed" = true AND g."status" = 'COMPLETED';

UPDATE "goal_milestones" gm
SET "status" = 'IN_PROGRESS'
FROM "goals" g
WHERE gm."goal_id" = g."id" AND gm."is_completed" = true AND g."status" <> 'COMPLETED';

-- Seed initial student request categories (idempotent, editable/deletable by Admin)
INSERT INTO "student_request_categories" ("id", "name_en", "name_ru", "description", "description_ru", "color", "is_active", "sort_order", "created_at", "updated_at")
VALUES
  ('10000000-0000-4000-8000-000000000001', 'University Applications', 'Подача в университеты', 'Questions and reviews related to university applications and college lists.', 'Вопросы и проверки по заявкам в университеты и списку вузов.', '#2563eb', true, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('10000000-0000-4000-8000-000000000002', 'Documents', 'Документы', 'Transcripts, essays, recommendation letters, and official document checks.', 'Транскрипты, эссе, рекомендации и проверка документов.', '#0891b2', true, 2, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('10000000-0000-4000-8000-000000000003', 'Academic Support', 'Академическая поддержка', 'GPA planning, course selection, and academic counseling.', 'Планирование GPA, выбор предметов и академические вопросы.', '#7c3aed', true, 3, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('10000000-0000-4000-8000-000000000004', 'Test Preparation', 'Подготовка к тестам', 'SAT, ACT, IELTS, TOEFL, and standardized test strategy.', 'Подготовка к SAT, ACT, IELTS, TOEFL и другим экзаменам.', '#059669', true, 4, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('10000000-0000-4000-8000-000000000005', 'Technical Issues', 'Технические вопросы', 'Platform access, links, or technical troubleshooting.', 'Вопросы доступа к платформе, ссылкам и техническая помощь.', '#dc2626', true, 5, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('10000000-0000-4000-8000-000000000006', 'Financial Aid', 'Финансовая помощь', 'Scholarships, CSS Profile, FAFSA, and financial aid forms.', 'Стипендии, гранты, CSS Profile и финансовая помощь.', '#d97706', true, 6, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('10000000-0000-4000-8000-000000000007', 'General Questions', 'Общие вопросы', 'General advising requests, deadlines, and other inquiries.', 'Общие вопросы куратору, дедлайны и прочие обращения.', '#475569', true, 7, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("name_en") DO NOTHING;

-- Backfill category_id for any existing student_requests without one
UPDATE "student_requests"
SET "category_id" = CASE "request_type"
  WHEN 'COLLEGE_LIST' THEN '10000000-0000-4000-8000-000000000001'::uuid
  WHEN 'ESSAY_REVIEW' THEN '10000000-0000-4000-8000-000000000002'::uuid
  WHEN 'DOCUMENT_CHECK' THEN '10000000-0000-4000-8000-000000000002'::uuid
  ELSE '10000000-0000-4000-8000-000000000007'::uuid
END
WHERE "category_id" IS NULL;
