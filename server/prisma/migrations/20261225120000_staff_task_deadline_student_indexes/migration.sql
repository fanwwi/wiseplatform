-- Non-destructive performance indexes for staff personal tasks (deadline & related student queries)
CREATE INDEX IF NOT EXISTS "meeting_staff_tasks_owner_user_id_due_at_idx"
  ON "meeting_staff_tasks"("owner_user_id", "due_at");

CREATE INDEX IF NOT EXISTS "meeting_staff_tasks_student_id_archived_at_idx"
  ON "meeting_staff_tasks"("student_id", "archived_at");
