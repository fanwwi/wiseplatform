-- CreateEnum
CREATE TYPE "CalendarSyncEntityType" AS ENUM ('MEETING', 'DEADLINE', 'ASSIGNMENT');

-- CreateEnum
CREATE TYPE "CalendarSyncStatus" AS ENUM ('SYNCED', 'CANCELLED', 'FAILED');

-- CreateTable
CREATE TABLE "google_calendar_connections" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "google_email" TEXT NOT NULL,
    "encrypted_access_token" TEXT NOT NULL,
    "encrypted_refresh_token" TEXT,
    "token_expires_at" TIMESTAMPTZ(3),
    "scope" TEXT,
    "sync_enabled" BOOLEAN NOT NULL DEFAULT true,
    "last_sync_at" TIMESTAMPTZ(3),
    "last_sync_error" TEXT,
    "revoked_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "google_calendar_connections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "calendar_event_syncs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "connection_id" UUID NOT NULL,
    "entity_type" "CalendarSyncEntityType" NOT NULL,
    "entity_id" UUID NOT NULL,
    "google_calendar_id" TEXT NOT NULL DEFAULT 'primary',
    "google_event_id" TEXT NOT NULL,
    "last_synced_hash" TEXT,
    "status" "CalendarSyncStatus" NOT NULL DEFAULT 'SYNCED',
    "last_error" TEXT,
    "last_synced_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "calendar_event_syncs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "google_calendar_connections_user_id_key" ON "google_calendar_connections"("user_id");

-- CreateIndex
CREATE INDEX "calendar_event_syncs_entity_type_entity_id_idx" ON "calendar_event_syncs"("entity_type", "entity_id");

-- CreateIndex
CREATE UNIQUE INDEX "calendar_event_syncs_connection_id_entity_type_entity_id_key" ON "calendar_event_syncs"("connection_id", "entity_type", "entity_id");

-- AddForeignKey
ALTER TABLE "google_calendar_connections" ADD CONSTRAINT "google_calendar_connections_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "calendar_event_syncs" ADD CONSTRAINT "calendar_event_syncs_connection_id_fkey" FOREIGN KEY ("connection_id") REFERENCES "google_calendar_connections"("id") ON DELETE CASCADE ON UPDATE CASCADE;
