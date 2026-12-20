-- AlterTable: student external roadmap URL (nullable, preserves all existing student records)
ALTER TABLE "student_profiles"
ADD COLUMN "roadmap_url" TEXT;
