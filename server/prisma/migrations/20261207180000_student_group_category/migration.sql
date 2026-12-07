-- Additive migration: add category column to student_groups (Honors, General, Summer Programs, or custom)
ALTER TABLE "student_groups"
ADD COLUMN IF NOT EXISTS "category" TEXT NOT NULL DEFAULT 'General';

CREATE INDEX IF NOT EXISTS "student_groups_category_archived_at_idx"
ON "student_groups"("category", "archived_at");
