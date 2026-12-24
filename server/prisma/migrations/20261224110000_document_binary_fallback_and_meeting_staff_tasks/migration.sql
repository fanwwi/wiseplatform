-- Safe forward-only migration:
-- 1. Persistent PostgreSQL binary fallback table for local-stored documents (`document_binaries`)
-- 2. Private Advisor (Curator / Mentor / Admin) post-meeting tasks & notes (`meeting_staff_tasks`)
-- Preserves 100% of existing tables and records.

-- =============================================================================
-- 1. DOCUMENT BINARIES (DURABLE FALLBACK FOR LOCAL STORAGE)
-- =============================================================================

CREATE TABLE IF NOT EXISTS "document_binaries" (
  "document_id" UUID NOT NULL,
  "data" BYTEA NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "document_binaries_pkey" PRIMARY KEY ("document_id")
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'document_binaries_document_id_fkey') THEN
    ALTER TABLE "document_binaries"
      ADD CONSTRAINT "document_binaries_document_id_fkey"
      FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- =============================================================================
-- 2. MEETING STAFF TASKS & NOTES (ADVISOR PRIVATE POST-MEETING ACTION ITEMS)
-- =============================================================================

CREATE TABLE IF NOT EXISTS "meeting_staff_tasks" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "meeting_id" UUID,
  "owner_user_id" UUID NOT NULL,
  "student_id" UUID,
  "title" TEXT NOT NULL,
  "notes" TEXT,
  "due_at" TIMESTAMPTZ(3),
  "priority" "PriorityLevel" NOT NULL DEFAULT 'MEDIUM',
  "is_completed" BOOLEAN NOT NULL DEFAULT false,
  "completed_at" TIMESTAMPTZ(3),
  "archived_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "meeting_staff_tasks_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "meeting_staff_tasks_owner_user_id_is_completed_archived_at_idx"
  ON "meeting_staff_tasks"("owner_user_id", "is_completed", "archived_at");
CREATE INDEX IF NOT EXISTS "meeting_staff_tasks_meeting_id_archived_at_idx"
  ON "meeting_staff_tasks"("meeting_id", "archived_at");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'meeting_staff_tasks_meeting_id_fkey') THEN
    ALTER TABLE "meeting_staff_tasks"
      ADD CONSTRAINT "meeting_staff_tasks_meeting_id_fkey"
      FOREIGN KEY ("meeting_id") REFERENCES "meetings"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'meeting_staff_tasks_owner_user_id_fkey') THEN
    ALTER TABLE "meeting_staff_tasks"
      ADD CONSTRAINT "meeting_staff_tasks_owner_user_id_fkey"
      FOREIGN KEY ("owner_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'meeting_staff_tasks_student_id_fkey') THEN
    ALTER TABLE "meeting_staff_tasks"
      ADD CONSTRAINT "meeting_staff_tasks_student_id_fkey"
      FOREIGN KEY ("student_id") REFERENCES "student_profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
