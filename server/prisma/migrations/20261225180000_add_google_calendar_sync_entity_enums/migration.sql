-- Non-destructive enum extensions for full WISE automatic Google Calendar synchronization
ALTER TYPE "CalendarSyncEntityType" ADD VALUE IF NOT EXISTS 'STAFF_TASK';
ALTER TYPE "CalendarSyncEntityType" ADD VALUE IF NOT EXISTS 'MEETING_FOLLOW_UP';
ALTER TYPE "CalendarSyncEntityType" ADD VALUE IF NOT EXISTS 'STUDENT_REQUEST';
ALTER TYPE "CalendarSyncEntityType" ADD VALUE IF NOT EXISTS 'EXAM';
ALTER TYPE "CalendarSyncEntityType" ADD VALUE IF NOT EXISTS 'APPLICATION';
ALTER TYPE "CalendarSyncEntityType" ADD VALUE IF NOT EXISTS 'DOCUMENT_DEADLINE';
ALTER TYPE "CalendarSyncEntityType" ADD VALUE IF NOT EXISTS 'GOAL';
ALTER TYPE "CalendarSyncEntityType" ADD VALUE IF NOT EXISTS 'MILESTONE';
