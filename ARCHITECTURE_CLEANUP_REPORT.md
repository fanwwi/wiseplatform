# WISE Architecture Cleanup Report

## Modularization & CSS Modules
Major oversized monolithic components were decomposed into feature-based folders with dedicated CSS Modules:
- **Statistics (`src/components/statistics/`)**: split into `StatisticsWorkspace`, `EntitySelector`, `StudentSelector`, `CuratorSelector`, `StatisticsOverview`, `StatisticsCharts`, and `StatisticsExport`, each with its own `.module.css`.
- **Learning Library (`src/components/learning/`)**: refactored from a 2,149-line single file into `LessonsWorkspace` (~400 lines) + `ModuleSidebar`, `VideoLessonView`, `LearningReports`, and `AuthoringModals`, each with its own `.module.css`.
- **Meetings (`src/components/meetings/`)**: refactored from a 1,167-line inline-styled file into `MeetingsWorkspace`, `GoogleCalendarConnectCard`, `MeetingsCalendar`, and `MeetingDetailsModal`, each with its own `.module.css`.
- **Notifications (`src/components/phase5/`)**: replaced inline-styled rows with `NotificationCenterWorkspace.module.css` and centralized semantic category resolution.

## Bug & Dead-Code Cleanup
- Removed nonexistent `settingsApi.listAdmissionCycles()` call that crashed Admin Statistics.
- Fixed `{ params }` -> `{ query }` serialization mismatches in `statisticsApi.js` and `learningApi.js`.
- Added missing `.js` ESM extensions on relative `apiClient.js` imports in `statisticsApi.js`, `learningApi.js`, and `googleCalendarApi.js`.
- Fixed 4 double-wrapped shell pages (`admin/statistics`, `admin/lessons`, `curator/statistics`, `curator/lessons`).
- Fixed `REQUIRES_CHECK` omissions in `overdue.util.ts`, `deadlines.service.ts`, `reports.service.ts`, `curators.service.ts`, and `student/assignments/page.jsx`.
- Fixed missing milestone `assignments` selects in `students.service.ts`, `curators.service.ts`, and `archive.service.ts` so task-based milestone progress calculates consistently everywhere.
- Removed remaining technical phase labels (`LIVE PHASE 3/4.1/5`) from student detail pages.
- Cleared stale Next.js 16 Turbopack `.next` cache that caused stale `FileUp` chunk reference errors.
