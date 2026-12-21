# WISE Codebase Architecture

## Overview

WISE is a monorepo-style full-stack application consisting of:
- **Frontend (`src/`)**: Next.js 16 App Router (React 19, CSS Modules, bilingual EN/RU i18n).
- **Backend (`server/`)**: NestJS 11 REST API + Prisma ORM + PostgreSQL 16.

---

## Frontend Architecture (`src/`)

### Route Groups (`src/app/`)
- `/` and `/login`: Public landing and authentication.
- `/admin/*`: Admin workspace wrapped in `AdminShell`.
- `/curator/*` and `/profile/curator`: Curator workspace wrapped in `CuratorShell`.
- `/mentor/*` and `/profile/mentor`: Mentor workspace wrapped in `MentorShell`.
- `/student/*`: Student workspace wrapped in Student `Sidebar` + `Header`.

### Domain Components (`src/components/`)
Components are organized strictly by domain responsibility rather than numbered development phases:
- `academic-profile/`: `AcademicProfilePanel`, `AcademicHeadlinesSection` (flexible predefined & custom exams).
- `applications/`: `StudentApplicationsPanel`.
- `archive/`: `ArchiveCenterWorkspace`.
- `assignments/`: `StudentAssignmentsPanel`, `AssignmentDistributionWizard`, `AssignmentReviewModal`, `AssignmentHistoryModal`, `AssignmentTemplateGrid`, `TaskBankPicker`, `GoalMilestoneLinkFields`.
- `common/`: Shared reusable primitives (`CreatorRoleBadge`, `StudentSupportTeamCard`, `StudentAssignmentOverviewCard`, `WiseSelect`, `PresenceBadge`, `RoadmapBadge`, `FeedbackBanner`, `ThemeToggle`, `LanguageSwitcher`, `NotificationBellLink`).
- `deadlines/`: `DeadlinesWorkspace` (list + combined meetings/deadlines calendar + audit history), `StudentDeadlinesPanel`.
- `documents/`: `StudentDocumentsPanel`.
- `goals/`: `GoalsWorkspace`, `StudentGoalsPanel`, `GoalModals`, `MilestoneDetailModal`, `MilestoneEditorModal`, `MilestoneAttachmentsBar`.
- `layout/`: Public `Header` and `Footer`.
- `learning/`: Video Lessons LMS (`LessonsWorkspace`, `SecureVideoPlayer`, `VideoLessonView`, `CurriculumGroupsPanel`, `StudentLearningAccessPanel`, `LearningReports`, `AuthoringModals`).
- `meetings/`: `MeetingsWorkspace`, `MeetingsCalendar`, `MeetingDetailsModal`, `GoogleCalendarConnectCard`.
- `notifications/`: `NotificationCenterWorkspace`.
- `requests/`: `StudentRequestsPanel`, `RequestCategoriesManager`.
- `resources/`: `ResourcesWorkspace`.
- `statistics/`: `StatisticsWorkspace`, `StatisticsOverview`, `StatisticsCharts`, `StatisticsExport`, `CuratorSelector`, `MentorSelector`, `StudentSelector`.
- `students/`: `StudentDisciplineBar`, `StudentGroupsManager`, `StudentNotesIssuesPanel`.

### Data & State Layer (`src/lib/`, `src/hooks/`, `src/i18n/`)
- `src/lib/apiClient.js`: Centralized fetch wrapper with credentials, token refresh handling, and normalized error messages.
- `src/lib/services/*Api.js`: Thin domain API modules (`studentsApi`, `curatorsApi`, `mentorsApi`, `assignmentsApi`, `goalsApi`, `deadlinesApi`, `meetingsApi`, `requestsApi`, `academicProfileApi`, `applicationsApi`, `learningApi`, `resourcesApi`, `documentsApi`, `notesApi`, `notificationsApi`, `reportsApi`, `statisticsApi`, `archiveApi`, `settingsApi`, `googleCalendarApi`).
- `src/lib/apiMappers.js`: Pure API-to-UI response normalization and derived helpers (including `buildExamHeadlineItems`).
- `src/i18n/`: Bilingual EN/RU dictionary and `useLanguage()` (`t()` / `tr()`).

### Styling
- Shared design tokens (light & dark mode CSS custom properties) live in `src/app/globals.css`.
- Page and component styles use CSS Modules (`*.module.css`).

---

## Backend Architecture (`server/src/`)

### Security & Authorization Pipeline
1. **Global `JwtAuthGuard`**: Authenticates every route unless marked `@Public()`.
2. **Global `RolesGuard`**: Enforces `@Roles(...)` metadata per controller/handler.
3. **`OwnershipService` & `overdue.util.ts`**: Enforces student assignment access (`PRIMARY` vs `SECONDARY` Curator, active Mentor assignment, Student self-scope) and independent Curator vs Mentor ownership on assignments, goals, milestones, deadlines, meetings, and requests.
4. **Validation**: Global `ValidationPipe` (`whitelist: true`, `forbidNonWhitelisted: true`, `transform: true`).

### Independent Curator & Mentor Model
- Students link independently to Curators (`CuratorStudentAssignment`) and Mentors (`MentorStudentAssignment`). Assigning, replacing, or removing either role never mutates the other.
- Assignments, Goals, Milestones, Meetings, and Requests store explicit ownership/attribution (`creatorRole`, `curatorId`, `mentorId`, `responsibleReviewerId`, `targetRole`).
- Cross-role mutation or review attempts (e.g., Curator reviewing a Mentor's assignment or Mentor editing a Curator's goal) are rejected server-side with `403 Forbidden`.
- Admin overrides remain permitted and are recorded explicitly in audit logs and review history.
