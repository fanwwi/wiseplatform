-- Safe forward-only cleanup migration:
-- Drop the unused custom lesson_video_subtitles table introduced for custom subtitle management.
-- Preserves all video_lessons, lesson_videos, progress, quiz, and unrelated tables and data.

DROP TABLE IF EXISTS "lesson_video_subtitles";
