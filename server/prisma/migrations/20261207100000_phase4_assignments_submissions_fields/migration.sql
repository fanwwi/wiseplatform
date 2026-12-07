-- Phase 4.1: Additive, backward-compatible columns for Assignments & Submissions
ALTER TABLE "student_assignments"
  ADD COLUMN IF NOT EXISTS "allow_resubmission" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "assignment_submissions"
  ADD COLUMN IF NOT EXISTS "structured_response" JSONB;
