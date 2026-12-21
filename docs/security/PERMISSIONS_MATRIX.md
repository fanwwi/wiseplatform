# WISE Permissions Matrix

All authorization rules are enforced server-side (`JwtAuthGuard`, `RolesGuard`, `OwnershipService`, and per-service ownership checks). Frontend visibility controls are strictly UX convenience and are never relied upon for security.

## Role Rules

- **ADMIN**: Platform-wide oversight across Students, Curators, Mentors, Academic Cycles, Reports, Settings, and Archive. Administrative overrides on Curator- or Mentor-owned records are explicitly recorded in activity and review audit history.
- **CURATOR**: Independent professional assigned to students as **PRIMARY** (read/write on assigned students and own records) or **SECONDARY** (read-only). **PENDING** curators can only access routes marked `@AllowPendingCurator` (self-activation, own profile). Cannot approve, reject, or modify Mentor-owned assignments, goals, milestones, meetings, or Mentor-targeted requests.
- **MENTOR**: Independent professional with full functional parity with Curators for their actively assigned students. **PENDING** mentors can only access self-activation and own profile routes. Cannot approve, reject, or modify Curator-owned assignments, goals, milestones, meetings, or Curator-targeted requests.
- **STUDENT**: Scoped exclusively to their own profile, assignments, submissions, goals, milestones, meetings, requests, exams, learning modules, and notifications. Cannot access staff-only notes, internal fields, or other students' data.

## Capability Matrix

| Capability | Admin | Curator (Active) | Mentor (Active) | Student |
|---|---|---|---|---|
| Create / edit / activate / deactivate Curators & Mentors | Yes | Self profile only (non-protected) | Self profile only (non-protected) | No |
| Assign / reassign / remove Student's Curator & Mentor independently | Yes | No | No | Read both assigned professionals |
| Create / onboard Students | Yes | Yes (auto-assigned as Primary) | Yes (auto-assigned as Mentor) | No |
| Edit Student profile & Academic Profile | Yes | Assigned PRIMARY | Assigned | Permitted self-service fields & exams |
| Manage Flexible Examinations (IELTS, SAT, TOEFL, CSCA, Custom) | Yes (+ verify) | Assigned PRIMARY (+ verify) | Assigned (+ verify) | Own exams (no verify flag) |
| Create / distribute Assignments | Yes (explicit Curator/Mentor/Admin owner) | Assigned PRIMARY (Curator-owned) | Assigned (Mentor-owned) | No |
| Submit / resubmit Assignment work | No | No | No | Own assignments |
| Review / accept / request revision / reject (`NOT_ACCEPTED`) Assignment | Yes (audited override) | Own Curator assignments only | Own Mentor assignments only | Read feedback & history |
| Create / manage Goals & Milestones | Yes | Assigned PRIMARY (own Goals/Milestones) | Assigned (own Goals/Milestones) | Submit for review |
| Deadlines create / reschedule (mandatory reason) | Yes | Own/Curator deadlines on PRIMARY students | Own/Mentor deadlines on assigned students | Read-only |
| Meetings schedule / reschedule / cancel | All Curators & Mentors | Own Curator calendar | Own Mentor calendar | Book & manage with assigned Curator or Mentor |
| Availability windows configuration | Any Curator or Mentor | Own availability | Own availability | Read assigned Curator & Mentor windows |
| Requests review / approve / revision | All | Requests addressed to Curator/Both | Requests addressed to Mentor/Both | Create (choose Curator, Mentor, or Both) & resubmit |
| Learning Library & Video Lessons authoring | Yes | Yes | Yes | Take lessons & quizzes (server-enforced sequence) |
| Reports, Statistics & PDF export | Platform-wide (Curator & Mentor split) | Own roster | Own roster | Own summary |
| Archive / Restore / Permanent Delete | Archive, Restore & Permanent Delete | Archive own records | Archive own records | No |
| Google Calendar Connect | Own account | Own account | Own account | Own account |
