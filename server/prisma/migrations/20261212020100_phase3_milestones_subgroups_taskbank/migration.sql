-- Phase 3: Group subgroups & controlled color palette (Feature 9)
ALTER TABLE "student_groups"
  ADD COLUMN IF NOT EXISTS "parent_group_id" UUID,
  ADD COLUMN IF NOT EXISTS "color" TEXT NOT NULL DEFAULT 'BLUE';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'student_groups_parent_group_id_fkey'
  ) THEN
    ALTER TABLE "student_groups"
      ADD CONSTRAINT "student_groups_parent_group_id_fkey"
      FOREIGN KEY ("parent_group_id") REFERENCES "student_groups"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "student_groups_parent_group_id_archived_at_idx"
  ON "student_groups"("parent_group_id", "archived_at");
CREATE INDEX IF NOT EXISTS "student_groups_color_idx"
  ON "student_groups"("color");

-- Task Bank subcategories (Feature 15)
ALTER TABLE "assignment_templates"
  ADD COLUMN IF NOT EXISTS "subcategory" TEXT;
ALTER TABLE "assignment_template_versions"
  ADD COLUMN IF NOT EXISTS "subcategory" TEXT;

CREATE INDEX IF NOT EXISTS "assignment_templates_category_id_subcategory_archived_at_idx"
  ON "assignment_templates"("category_id", "subcategory", "archived_at");

-- Editable & reorderable tasks inside milestones (Features 7 & 8)
ALTER TABLE "student_assignments"
  ADD COLUMN IF NOT EXISTS "sort_order" INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS "student_assignments_milestone_id_sort_order_idx"
  ON "student_assignments"("milestone_id", "sort_order");

-- First submission clarity (Feature 11)
ALTER TABLE "assignment_submissions"
  ADD COLUMN IF NOT EXISTS "is_first_submission" BOOLEAN NOT NULL DEFAULT false;

UPDATE "assignment_submissions"
SET "is_first_submission" = true
WHERE "attempt_number" = 1 AND "is_first_submission" = false;
