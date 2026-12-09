-- AlterTable: add external links JSON array and document attachments table to goal_milestones
ALTER TABLE "goal_milestones" ADD COLUMN IF NOT EXISTS "links" JSONB NOT NULL DEFAULT '[]';

-- CreateTable
CREATE TABLE IF NOT EXISTS "goal_milestone_attachments" (
    "id" UUID NOT NULL,
    "milestone_id" UUID NOT NULL,
    "document_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "goal_milestone_attachments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "goal_milestone_attachments_milestone_id_idx" ON "goal_milestone_attachments"("milestone_id");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "goal_milestone_attachments_milestone_id_document_id_key" ON "goal_milestone_attachments"("milestone_id", "document_id");

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'goal_milestone_attachments_milestone_id_fkey'
  ) THEN
    ALTER TABLE "goal_milestone_attachments" ADD CONSTRAINT "goal_milestone_attachments_milestone_id_fkey"
      FOREIGN KEY ("milestone_id") REFERENCES "goal_milestones"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'goal_milestone_attachments_document_id_fkey'
  ) THEN
    ALTER TABLE "goal_milestone_attachments" ADD CONSTRAINT "goal_milestone_attachments_document_id_fkey"
      FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
