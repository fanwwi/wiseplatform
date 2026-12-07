-- Additive migration: add category column to curator_notes (Missed Meeting, Late, Broken Agreement, Academic Progress, Reminder, General)
ALTER TABLE "curator_notes"
  ADD COLUMN IF NOT EXISTS "category" TEXT NOT NULL DEFAULT 'General';
