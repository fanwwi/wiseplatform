# API Changes Report (prefix `/api/v1`)

## New endpoints
| Method & path | Roles | Purpose |
|---|---|---|
| `POST /curators/me/activate` | PENDING curator | Confirm activation (idempotent) |
| `GET/PUT /meetings/availability` | curator/admin (GET also student for own curator) | Availability windows / busy intervals |
| `GET/POST /meetings`, `PATCH /meetings/:id`, `POST /meetings/:id/cancel` | all (scoped) | Booking, edit, cancel |
| `GET /learning/modules`, `/learning/my-progress`, `/learning/reports`, `/learning/lessons/:id` | scoped | Curriculum, student progress, staff reports |
| `POST /learning/modules|stages|lessons`, `PATCH .../:id`, `PATCH .../reorder`, `PUT /learning/lessons/:id/quiz` | admin, active curator | Authoring (external URLs only) |
| `POST /learning/lessons/:id/progress`, `POST /learning/quizzes/:id/attempt` | student | Watch progress, quiz attempt (server-enforced locks) |
| `POST /learning/students/:sid/quizzes/:qid/reset-attempts` | staff w/ write access | Reset attempts |
| `GET /statistics`, `GET /statistics/export/pdf` | all (role-scoped) | Aggregated stats / PDF |
| `GET /integrations/google-calendar/status|connect|callback`, `PATCH .../settings`, `POST .../sync`, `DELETE .../disconnect` | all (callback is public, protected by signed state) | Google Calendar OAuth/sync |

## Modified endpoints (behaviour)
- Students: list filters `mainGroupId`, `subgroupId`, `subgroupColor`, `subgroupSearch`; DTOs accept `citizenships`, `parentPhone`, `programStartDate/EndDate`.
- Assignments list: `curatorId` filter; templates: `subcategory`; distribution: `subgroupId(s)`.
- Goals list: `curatorId` filter; create/add milestone requires >= 1 task; update supports `assignmentEdits`, `detachAssignmentIds`, `orderedAssignmentIds`.
- Submissions: first attempt -> `REQUIRES_CHECK`; resubmission -> `SUBMITTED`.
- Test scores: `reportUrl`, `documentId`.
- Groups: hierarchical create/update with palette colour.
- Notifications reminders runner now also returns `sent3Hour`, `sentMeetingReminders`.

## Required env
See `GOOGLE_CALENDAR_SETUP.md` and `server/.env.example`.
