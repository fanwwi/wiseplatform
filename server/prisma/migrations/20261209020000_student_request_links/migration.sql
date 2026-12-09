-- AlterTable: add external links (e.g. Google Docs / Google Drive) array to student_requests
ALTER TABLE "student_requests" ADD COLUMN IF NOT EXISTS "links" JSONB NOT NULL DEFAULT '[]';
