-- Add milestone descriptions + assignment linkage, college list review status, and student requests

CREATE TYPE "CollegeListStatus" AS ENUM ('DRAFT', 'PENDING_REVIEW', 'APPROVED', 'REVISION_REQUIRED');
CREATE TYPE "StudentRequestType" AS ENUM ('ESSAY_REVIEW', 'DOCUMENT_CHECK', 'COLLEGE_LIST', 'DEADLINE_EXTENSION', 'GENERAL');
CREATE TYPE "StudentRequestStatus" AS ENUM ('PENDING_REVIEW', 'APPROVED', 'REVISION_REQUIRED', 'RESUBMITTED');

ALTER TABLE "student_profiles"
  ADD COLUMN IF NOT EXISTS "college_list_status" "CollegeListStatus" NOT NULL DEFAULT 'DRAFT',
  ADD COLUMN IF NOT EXISTS "college_list_submitted_at" TIMESTAMPTZ(3),
  ADD COLUMN IF NOT EXISTS "college_list_reviewed_at" TIMESTAMPTZ(3),
  ADD COLUMN IF NOT EXISTS "college_list_reviewed_by_id" UUID,
  ADD COLUMN IF NOT EXISTS "college_list_feedback" TEXT,
  ADD COLUMN IF NOT EXISTS "college_list_student_note" TEXT;

ALTER TABLE "student_profiles"
  ADD CONSTRAINT "student_profiles_college_list_reviewed_by_id_fkey"
  FOREIGN KEY ("college_list_reviewed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "goal_milestones"
  ADD COLUMN IF NOT EXISTS "description" TEXT;

ALTER TABLE "student_assignments"
  ADD COLUMN IF NOT EXISTS "milestone_id" UUID;

CREATE INDEX IF NOT EXISTS "student_assignments_milestone_id_idx" ON "student_assignments"("milestone_id");

ALTER TABLE "student_assignments"
  ADD CONSTRAINT "student_assignments_milestone_id_fkey"
  FOREIGN KEY ("milestone_id") REFERENCES "goal_milestones"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "student_requests" (
  "id" UUID NOT NULL,
  "student_id" UUID NOT NULL,
  "curator_id" UUID,
  "title" TEXT NOT NULL,
  "request_type" "StudentRequestType" NOT NULL DEFAULT 'ESSAY_REVIEW',
  "description" TEXT,
  "deadline_at" TIMESTAMPTZ(3),
  "status" "StudentRequestStatus" NOT NULL DEFAULT 'PENDING_REVIEW',
  "feedback" TEXT,
  "reviewed_by_id" UUID,
  "reviewed_at" TIMESTAMPTZ(3),
  "resubmitted_at" TIMESTAMPTZ(3),
  "revision_count" INTEGER NOT NULL DEFAULT 0,
  "archived_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "student_requests_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "student_requests_student_id_status_archived_at_idx" ON "student_requests"("student_id", "status", "archived_at");
CREATE INDEX IF NOT EXISTS "student_requests_curator_id_status_archived_at_idx" ON "student_requests"("curator_id", "status", "archived_at");
CREATE INDEX IF NOT EXISTS "student_requests_deadline_at_idx" ON "student_requests"("deadline_at");

ALTER TABLE "student_requests"
  ADD CONSTRAINT "student_requests_student_id_fkey"
  FOREIGN KEY ("student_id") REFERENCES "student_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "student_requests"
  ADD CONSTRAINT "student_requests_curator_id_fkey"
  FOREIGN KEY ("curator_id") REFERENCES "curator_profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "student_requests"
  ADD CONSTRAINT "student_requests_reviewed_by_id_fkey"
  FOREIGN KEY ("reviewed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "student_request_attachments" (
  "id" UUID NOT NULL,
  "request_id" UUID NOT NULL,
  "document_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "student_request_attachments_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "student_request_attachments_request_id_document_id_key" ON "student_request_attachments"("request_id", "document_id");
CREATE INDEX IF NOT EXISTS "student_request_attachments_request_id_idx" ON "student_request_attachments"("request_id");

ALTER TABLE "student_request_attachments"
  ADD CONSTRAINT "student_request_attachments_request_id_fkey"
  FOREIGN KEY ("request_id") REFERENCES "student_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "student_request_attachments"
  ADD CONSTRAINT "student_request_attachments_document_id_fkey"
  FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;
