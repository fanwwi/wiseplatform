# Database Changes Report

All changes are additive Prisma migrations applied with `prisma migrate deploy`. No reset, truncate or data deletion was performed; the `admin@wise.edu` account was not touched. `prisma migrate status` reports: *Database schema is up to date* (25 migrations).

PostgreSQL requires `ALTER TYPE ... ADD VALUE` in its own migration before the value is used, hence the split enum migrations.

| Migration | Purpose |
|-----------|---------|
| `20261212000000_add_curator_pending_enum` | `CuratorStatus.PENDING` |
| `20261212000100_phase1_account_cycles_sessions_presence` | Admission cycle model/columns, session & presence columns |
| `20261212010000_add_inactivity_notification_enum` | `STUDENT_INACTIVITY_REMINDER` |
| `20261212010100_phase2_student_fields_inactivity_test_links` | citizenships, parent phone, program start/end dates, `last_curator_activity_at`, test score `reportUrl`/`documentId` |
| `20261212020000_add_requires_check_enum` | `AssignmentStatus.REQUIRES_CHECK` |
| `20261212020100_phase3_milestones_subgroups_taskbank` | `student_groups.parent_group_id/color`, `subcategory` on templates/versions, `student_assignments.sort_order`, `assignment_submissions.is_first_submission` (backfilled) |
| `20261212030000_add_meeting_notification_enums` | `MEETING_BOOKED/UPDATED/CANCELLED/REMINDER` |
| `20261212030100_phase4_meetings_availability` | `MeetingStatus`, `curator_availabilities`, `meetings` |
| `20261212040000_phase5_video_lessons_lms` | `learning_modules`, `learning_stages`, `video_lessons`, `lesson_quizzes`, `quiz_questions`, `video_lesson_progress`, `quiz_attempts` (legacy `lesson_progress` for Resources untouched) |
| `20261212050000_phase6_google_calendar_sync` | `google_calendar_connections` (encrypted tokens), `calendar_event_syncs` (unique per connection/entity), enums |

## Compatibility notes
- Existing curators created before the change keep their stored status; new curators default to `PENDING`. Test fixtures that insert curators directly must set `status: ACTIVE`.
- Legacy title-only milestones are preserved; progress logic treats 0-task milestones by their stored status.
- Tests were run against the local Docker PostgreSQL database; **apply to production only after taking a backup** and running `prisma migrate deploy` (never `migrate dev/reset`).
