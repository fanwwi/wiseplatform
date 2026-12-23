# WISE Admissions Platform — Application Sitemap

This sitemap reflects every live route in `src/app/` organized by role. Access to every portal is enforced by both client route guards and server-side NestJS RBAC (`JwtAuthGuard`, `RolesGuard`, `OwnershipService`).

---

## 1. Public & Authentication

| Route | Type | Description |
| --- | --- | --- |
| `/` | Public Page | WISE landing page with platform overview, EN/RU switcher, theme toggle, and login entry. |
| `/login` | Public Page | Email/password authentication (`POST /api/v1/auth/login`) with automatic role-based redirect to the user's workspace. |

---

## 2. Admin Portal (`/admin/*`)

**Access:** `ADMIN` role only (wrapped in `AdminShell`).

### Navigation Pages

| Section | Route | Description |
| --- | --- | --- |
| Overview | `/admin` | Redirects to `/admin/dashboard`. |
| Overview | `/admin/dashboard` | Platform KPI overview, active student/staff metrics, pending reviews, and upcoming deadlines. |
| Overview | `/admin/students` | Student directory with search, status/cycle/group/curator/mentor filters, student creation modal, group management (`StudentGroupsManager`), and independent Curator/Mentor assignment actions. |
| Overview | `/admin/curators` | Curator directory, account creation, activation status, workload summary, and profile management. |
| Overview | `/admin/mentors` | Mentor directory, account creation, activation/deactivation, capacity/workload tracking, and profile management. |
| Academic Operations | `/admin/assignments` | Platform-wide assignments queue (with `All`, `Curator`, `Mentor` filters), Task Bank templates, and 3-mode Assignment Distribution Wizard (`ALL`, `GROUPS`, `INDIVIDUAL`). |
| Academic Operations | `/admin/goals` | Platform-wide Goals & Milestones workspace with student/staff filters and progress tracking. |
| Academic Operations | `/admin/requests` | All **Requests** addressed to Curators and Mentors + **Request Categories** manager tab. |
| Academic Operations | `/admin/resources` | Study Resources library management (guides, categories, audience targeting). |
| Academic Operations | `/admin/lessons` | Learning Library & Video Lessons authoring, multi-language `.srt`/`.vtt` video subtitle management, modules, quizzes, curriculum groups, multi-module **Staff Access** management for Curators & Mentors, and learning reports. |
| Academic Operations | `/admin/deadlines` | Platform-wide Deadlines (List view with Curator/Mentor source filters, combined Calendar view, and Reschedule Audit History). |
| Academic Operations | `/admin/meetings` | Curator & Mentor Meetings calendar/list, host role filters (`All`, `Curator Meetings`, `Mentor Meetings`), 4-tab Meeting Details workspace (Information, Meeting Notes + private internal notes, Follow-up Tasks, Homework), Monthly Availability scheduler, booking modal, and Google Calendar sync card. |
| System & Insights | `/admin/notifications` | Notification Center (Inbox with `From Curator` / `From Mentor` filters, Broadcast Announcements, Preferences, and Reminder Sweep trigger). |
| System & Insights | `/admin/reports` | Live PostgreSQL cohort reports, Curator vs Mentor workload breakdown, and CSV/PDF export. |
| System & Insights | `/admin/statistics` | Interactive Statistics workspace with Student, Curator, and Mentor selectors, charts, and PDF export. |
| System & Insights | `/admin/archive` | Archive Center by category with restore and permanent delete controls. |
| System & Insights | `/admin/settings` | Platform settings (cycles, notification toggles, timezone, safe runtime status). |

### Nested Detail Pages

| Route | Description |
| --- | --- |
| `/admin/students/[id]` | **Student 360° Profile**: Header & Support Team (`Assigned Curator & Mentor` card), Discipline Bar, Roadmap, and tabs for **Overview** (including dynamic Academic Snapshot), **Learning Access**, **Academic Profile** (Academic Headlines & flexible exams, schools, records, activities), **Goals & Milestones**, **Assignments** (`All` / `Curator Assignments` / `Mentor Assignments` + explicit owner selector), **Deadlines**, **Documents**, **Universities**, **Notes & Issues**, and **Requests**. |
| `/admin/mentors/[id]` | **Mentor Profile & Management**: Profile edit, activate/deactivate, credential reveal, KPI cards, and tabs for **Students & Activity** (assign/reassign/remove students independently of Curator), **Mentor Assignments**, **Mentor Meetings**, and **Mentor Deadlines**. |

---

## 3. Curator Portal (`/curator/*`, `/profile/curator`)

**Access:** `CURATOR` role only (wrapped in `CuratorShell`; `PENDING` curators see the self-activation gate first).

### Navigation Pages

| Section | Route | Description |
| --- | --- | --- |
| Workspace | `/curator` | Redirects to `/curator/dashboard`. |
| Workspace | `/curator/dashboard` | Curator dashboard: assigned students, **My Learning Library Access** card (authorized modules with deep-links), Curator review queue, overdue/rejected counts, and upcoming activity. |
| Workspace | `/curator/students` | Assigned student roster (showing each student's assigned Mentor alongside Curator role), student onboarding modal, and Student Groups manager. |
| Workspace | `/curator/assignments` | Curator-owned assignments & review queue, Task Bank, Distribution Wizard, acceptance/revision/rejection (`Not Accepted`) modals. |
| Workspace | `/curator/goals` | Goals & Milestones workspace for assigned students (independent Curator ownership). |
| Workspace | `/curator/resources` | Study Resources library authoring and distribution. |
| Workspace | `/curator/lessons` | Authorized Learning Library modules & Video Lessons (supports `?moduleId=` / `?lessonId=` deep-links), subtitle management on accessible lessons, and student access management. |
| Workspace | `/curator/deadlines` | Curator Deadlines & Calendar (Curator meetings + Curator deadlines separated from Mentor events). |
| Workspace | `/curator/meetings` | Curator Meetings calendar/list, Monthly Availability scheduler & individual slots manager, 4-tab Meeting Details (notes, private internal notes, follow-up tasks, homework), booking modal, and Google Calendar sync. |
| Workspace | `/curator/requests` | Incoming **Requests** addressed to the Curator (review, approve, or request revisions). |
| Account | `/curator/notifications` | Notification Center (Inbox, Broadcasts to assigned students, Preferences). |
| Account | `/curator/statistics` | Statistics & analytics for the Curator's assigned students. |
| Account | `/curator/archive` | Archive Center for Curator-scoped archived records. |
| Account | `/profile/curator` | Curator personal profile, timezone/locale settings, and resources shortcut. |

### Nested Detail Pages

| Route | Description |
| --- | --- |
| `/curator/students/[id]` | Assigned Student 360° Profile (`PRIMARY` = read/write on Curator-owned records; `SECONDARY` = read-only). Displays both Curator and Mentor independently and blocks modifying Mentor-owned assignments, goals, or requests. |

---

## 4. Mentor Portal (`/mentor/*`, `/profile/mentor`)

**Access:** `MENTOR` role only (wrapped in `MentorShell`; `PENDING` mentors see the self-activation gate first).

### Navigation Pages

| Section | Route | Description |
| --- | --- | --- |
| Workspace | `/mentor` | Redirects to `/mentor/dashboard`. |
| Workspace | `/mentor/dashboard` | Mentor dashboard: assigned students, **My Learning Library Access** card (authorized modules with deep-links), Mentor-created assignments, review queue, overdue & rejected stats. |
| Workspace | `/mentor/students` | Assigned student roster (showing each student's Primary Curator alongside Mentor assignment), **Onboard New Student** modal, and Student Groups manager. |
| Workspace | `/mentor/assignments` | Mentor-owned assignments & review queue, Task Bank, Distribution Wizard, review/revision/rejection modals. |
| Workspace | `/mentor/goals` | Goals & Milestones workspace for assigned students (independent Mentor ownership). |
| Workspace | `/mentor/resources` | Study Resources library authoring and assignment. |
| Workspace | `/mentor/lessons` | Authorized Learning Library modules & Video Lessons (supports `?moduleId=` / `?lessonId=` deep-links), subtitle management on accessible lessons, and student access management. |
| Workspace | `/mentor/deadlines` | Mentor Deadlines & Calendar (Mentor meetings + Mentor deadlines, isolated from Curator-only events). |
| Workspace | `/mentor/meetings` | Mentor Meetings calendar/list, Mentor Monthly Availability scheduler & individual slots manager, 4-tab Meeting Details (notes, private internal notes, follow-up tasks, homework), booking modal, and Google Calendar sync. |
| Workspace | `/mentor/requests` | Incoming **Requests** addressed to the Mentor (review, approve, or request revisions). |
| Account | `/mentor/notifications` | Notification Center (Inbox, Broadcasts to assigned students, Preferences). |
| Account | `/mentor/statistics` | Statistics & analytics for the Mentor's assigned students. |
| Account | `/mentor/archive` | Archive Center for Mentor-scoped archived records. |
| Account | `/profile/mentor` | Mentor personal profile and timezone/locale settings. |

### Nested Detail Pages

| Route | Description |
| --- | --- |
| `/mentor/students/[id]` | Assigned Student 360° Profile with full functional parity with Curator (Academic Profile & flexible exams, Goals & Milestones, Assignments, Deadlines, Documents, Universities, Notes & Issues, Requests, Learning Access) while keeping Curator-owned work isolated. |

---

## 5. Student Portal (`/student/*`)

**Access:** `STUDENT` role only (wrapped in Student `Sidebar` + `Header`).

### Navigation Pages

| Section | Route | Description |
| --- | --- | --- |
| Workspace | `/student/dashboard` | Student dashboard: weighted goal progress, KPI summary, **My Curator** and **My Mentor** cards (with direct Book Meeting / Send Request actions and clear empty state if Mentor is unassigned), **Upcoming Meetings** (Curator vs Mentor), active goals, applications, and assignments. |
| Workspace | `/student` | **My Profile** (primary student profile): personal info edit modal, **Assigned Curator & Mentor** support team card with quick actions, Roadmap, Discipline Bar, and section tabs for **Academic Profile** (**Academic Headlines** with dynamic predefined + custom exams, schools, records, activities), **Homework & Assignments** (`All` / `Curator Assignments` / `Mentor Assignments`), **Goals & Plan**, **University Applications**, **Documents**, and **Notes & Feedback**. |
| Workspace | `/student/profile` | Deep-link alias for student profile sections (supports `?tab=goals`, `?tab=academic`, `?tab=assignments`, etc.). |
| Workspace | `/student/assignments` | Full Homework & Assignments workspace with **All**, **Curator Assignments**, and **Mentor Assignments** tabs, creator role badges, submission/resubmission modal, checklist tracking, and review/rejection history. |
| Workspace | `/student/universities` | University catalog browser and personal University Applications checklist tracker. |
| Workspace | `/student/deadlines` | Read-only Deadlines List (with Curator/Mentor source filters) and **Student Calendar** combining Curator Meetings, Mentor Meetings, Curator Deadlines, Mentor Deadlines, and academic deadlines. |
| Workspace | `/student/meetings` | **Meetings**: Displays both Assigned Curator and Assigned Mentor, lets the student book/reschedule/cancel 1:1 sessions against real monthly/manual availability, open published **Meeting Notes**, check off published **Follow-up Tasks**, view linked **Homework** (supports `?meetingId=&tab=notes\|tasks\|homework` deep-links from notifications), filter by host role, and sync Google Calendar. |
| Workspace | `/student/statistics` | Personal academic, assignment, and goal progress statistics with Curator/Mentor breakdown. |
| Study Materials | `/student/resources` | Audience-targeted study resources with bookmarks and reading progress. |
| Study Materials | `/student/lessons` | Video Lessons player (sequential progress enforcement, protected video playback, in-player CC subtitle language switcher, and module quizzes). |
| Communication | `/student/notifications` | Notification Center with **From Curator** / **From Mentor** filters, sender role badges, read/archive actions, and notification preferences. |
| Communication | `/student/messages` | Alias route rendering the Student Notification Center. |
| Communication | `/student/requests` | **Requests**: Submit essay/document/general review requests and explicitly select the recipient (**Curator**, **Mentor**, or **Both**), view responses, and resubmit revisions. |
| Communication | `/student/help` | Help & Support FAQ plus separate **My Curator** and **My Mentor** contact cards. |
