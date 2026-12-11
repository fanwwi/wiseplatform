-- Phase 1: Curator activation timestamp, User presence lastSeenAt, RefreshToken sessionStartedAt, AdmissionCycle dates

-- AlterTable
ALTER TABLE "curator_profiles"
ADD COLUMN IF NOT EXISTS "activated_at" TIMESTAMPTZ(3),
ALTER COLUMN "status" SET DEFAULT 'PENDING';

-- Backfill activated_at for already-active historical curators without modifying their status
UPDATE "curator_profiles"
SET "activated_at" = COALESCE("joined_at", "created_at")
WHERE "status" IN ('ACTIVE', 'ON_LEAVE') AND "activated_at" IS NULL;

-- AlterTable
ALTER TABLE "users"
ADD COLUMN IF NOT EXISTS "last_seen_at" TIMESTAMPTZ(3);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "users_last_seen_at_idx" ON "users"("last_seen_at");

-- AlterTable
ALTER TABLE "refresh_tokens"
ADD COLUMN IF NOT EXISTS "session_started_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

UPDATE "refresh_tokens"
SET "session_started_at" = "created_at"
WHERE "session_started_at" > "created_at";

-- AlterTable
ALTER TABLE "admission_cycles"
ADD COLUMN IF NOT EXISTS "start_date" TIMESTAMPTZ(3),
ADD COLUMN IF NOT EXISTS "end_date" TIMESTAMPTZ(3),
ADD COLUMN IF NOT EXISTS "description" TEXT;
