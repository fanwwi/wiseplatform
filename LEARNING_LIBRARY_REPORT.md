# WISE Learning Library Report

## Hierarchy & Authoring
Structured four-level hierarchy enforced across Prisma, NestJS (`LearningModule`), and Next.js:
`Learning Library -> Module -> Stage -> Video Lesson (external URL only) -> Quiz`

- **ADMIN & active CURATOR**: create, edit, reorder, activate/deactivate, and archive modules, stages, and video lessons; author multiple-choice quizzes with configurable passing score, max attempts, retry cooldown, and required-to-unlock toggle.
- **External URLs only**: video file uploads are disabled; external URLs are validated (`http`/`https`), and `next.config.mjs` CSP `frame-src` explicitly allows `youtube-nocookie.com`, `youtube.com`, `player.vimeo.com`, and `loom.com` embeds.

## Sequential Unlocking (Server-Enforced)
- Students cannot open Lesson N+1 until passing the required quiz for Lesson N.
- Enforced server-side in `LearningService` (`GET /learning/lessons/:id`, `POST /learning/lessons/:id/progress`, `POST /learning/quizzes/:id/attempt`) — direct API bypasses return `403 Forbidden`.
- Failed attempts display score vs threshold, keep subsequent lessons locked, and honor configured retry limits/cooldowns; staff can reset attempts when needed.

## Enhanced Learning Reports (`GET /api/v1/learning/reports`)
- Added `stageId`, `lessonId`, and `studentId` backend filters alongside `moduleId`, `curatorId` (Admin), and `status` (`COMPLETED`, `IN_PROGRESS`, `FALLING_BEHIND`, `NOT_STARTED`).
- Curators are strictly scoped to their assigned students; students cannot access cohort reports.

## Modular Frontend Architecture (`src/components/learning/`)
Refactored from a 2,149-line monolith into clean, CSS-Module-backed components:
- `LessonsWorkspace.jsx` + `.module.css`
- `components/ModuleSidebar/` + `.module.css`
- `components/VideoLessonView/` + `.module.css`
- `components/LearningReports/` + `.module.css`
- `components/AuthoringModals/` + `.module.css`
