# WISE Admissions Platform — Browser-Based Manual Acceptance Checklist

Use this checklist in a real browser (Chrome / Safari / Mobile viewport `360px` & `290px`) with **test accounts** (never mutate real student/curator production profiles). Verify **0 console errors** and **0 unexpected 4xx/5xx network responses** in DevTools on every step.

---

## 0. Public Site, Auth, CORS, Cookies & Language Sync
- [ ] Open `/` — verify WISE logo, hero, stages, FAQ accordion, WhatsApp contact, Login button, and zero student/internal data.
- [ ] Switch EN ↔ RU on `/` and `/login` — verify all labels, FAQ, buttons, and login error messages translate cleanly.
- [ ] Open `/login` — confirm **no** "Forgot password?" link exists and `/reset-password` returns 404.
- [ ] Sign in as Admin / Curator / Student — confirm DevTools Application → Cookies shows `wise_access_token` and `wise_refresh_token` (`HttpOnly`, `Path=/`, `Secure` on HTTPS), and reload preserves session without flashing `/login`.
- [ ] Switch language EN ↔ RU while logged in → verify `PATCH /api/v1/auth/me/preferences` returns `200`, then clear `localStorage` and reload → confirm chosen language restores automatically from backend profile.
- [ ] Click Sign Out → verify `POST /api/v1/auth/logout` returns `200`, cookies clear, and navigating back to `/admin/dashboard` redirects to `/login`.

---

## 1. ADMIN Acceptance Checks (`/admin/*`)
- [ ] **Dashboard (`/admin/dashboard`)**: KPIs match live PostgreSQL counts; no Activity History block; card links navigate correctly.
- [ ] **Students (`/admin/students`)**: Search, filter by status/cycle/group category, sort, and paginate. Create a test student (separate First/Last Name) → verify `CredentialsRevealModal` shows generated `<=8`-char password; click **View Credentials** on that student (Admin-only) → confirm password displays and `ActivityLog` records `CREDENTIALS_VIEWED`.
- [ ] **Student Groups**: Open Groups modal → create a group with category (`Honors` / `General` / `Summer Programs` / custom), add/remove a test student, filter Students table by category.
- [ ] **Student 360 (`/admin/students/[id]`)**:
  - [ ] Overview displays **Discipline & Timeliness Analytics** card (`On-Time Rate`, `On-Time / Late`, `Current Overdue`, `Reschedules`, `Revisions / Avg Tries`).
  - [ ] Goals tab: edit a goal with `changeReason`, approve a goal → confirm weighted progress updates cleanly (never `NaN`).
  - [ ] Universities tab: add custom university (admission cycles show ONLY `2026-2027`, `2027-2028`, `2028-2029`).
  - [ ] Notes tab: create a normal categorized note (Student notified) AND a **Curator-only** note (Curator notified, hidden from Student).
- [ ] **Curators (`/admin/curators`)**: Create/edit/archive/restore/delete test curator, view Admin-only credentials, verify capacity `50`.
- [ ] **Assignments (`/admin/assignments`)**: Verify styled tab buttons (`Assigned Tasks` / `Distribution History`); distribute an assignment to Selected Students / By Group / Everyone; open a submitted task and Approve / Request Revision → verify modal **auto-closes** on success.
- [ ] **Deadlines (`/admin/deadlines`)**: Verify List (`All` / `Upcoming` / `Today` / `Overdue` / `Completed`) + localized Calendar view (horizontally scrollable on mobile); reschedule a deadline with mandatory reason; verify no `+1d` quick-bump button exists.
- [ ] **Notifications (`/admin/notifications`)**: Send an Announcement (`Send Announcement`) → confirm it appears in target student's inbox; click `Mark as read` / `Mark all read` → confirm bell badge count disappears immediately.
- [ ] **Reports (`/admin/reports`)**: Verify translated assignment status labels, responsive 2-column grid, CSV export, and PDF download.
- [ ] **Settings (`/admin/settings`)**: Verify all 5 toggle switches render with visible round white `.switchThumb` knobs and persist on Save.
- [ ] **Archive Center (`/admin/archive`)**: Verify archived items grouped by category, Restore works, Permanent Delete works ONLY on archived items.

---

## 2. CURATOR Acceptance Checks (`/curator/*`, `/profile/curator`)
- [ ] **Dashboard (`/curator/dashboard`)**: Shows only assigned students' KPIs; no Activity History block.
- [ ] **My Students (`/curator/students`)**:
  - [ ] Shows ONLY assigned students.
  - [ ] For `PRIMARY` students: Archive & Delete buttons visible and functional; can add a new student (auto-assigned as `PRIMARY` + credentials modal).
  - [ ] For `SECONDARY` students (if assigned): Archive & Delete buttons are **hidden**, and opening profile displays Read-Only Advisory banner with all mutation actions disabled (`403` on backend).
- [ ] **Student 360 (`/curator/students/[id]`)**:
  - [ ] Overview displays **Discipline & Timeliness Analytics**.
  - [ ] Notes tab: create a normal categorized note (Student & Admin notified) AND an **Admin-only** note (Admin notified, hidden from Student); verify Admin's **Curator-only** note is visible here.
- [ ] **Assignments (`/curator/assignments`)**: Single clean queue (no redundant "My Student Assignments" tab), distribute assignment, review submission (Approve / Request Revision / Under Review — modal auto-closes), post comment (Student receives notification).
- [ ] **Goals, Deadlines, Resources, Notifications, Archive (`/curator/*`)**: Verify all actions scoped strictly to assigned `PRIMARY` students; bell badge updates immediately on mark-read.

---

## 3. STUDENT Acceptance Checks (`/student/*`)
- [ ] **Dashboard (`/student/dashboard`)**: Shows own progress, goals, applications, assignments; no Activity History block.
- [ ] **Profile (`/student`)**:
  - [ ] Displays **Discipline & Timeliness Analytics** card.
  - [ ] Academic tab: edit a `VERIFIED` test score → confirm its verified status resets to unverified/pending.
  - [ ] Universities tab: add custom university (no catalog clutter, buttons properly styled).
  - [ ] Documents tab: upload a real PDF/PNG (verify 201 + direct download works) and verify attempting `.html` upload fails with 400.
  - [ ] Notes tab: strictly **read-only** (no create-note form), displays normal notes from Curator/Admin, and **NEVER** shows `Admin-only` or `Curator-only` notes.
- [ ] **Assignments (`/student/assignments`)**:
  - [ ] Verify status filter pills (`All`, `Assigned`, `In Progress`, `Submitted`, `Under Review`, `Revision Required`, `Approved`, `Overdue`) filter accurately.
  - [ ] Verify past-due unsubmitted assignments display a **red card border & Overdue badge**.
  - [ ] Type a draft → close & reopen modal → draft restores; clear all text → close & reopen → cleared draft does NOT reappear.
  - [ ] Submit text + link + uploaded file → modal **auto-closes** on success; previous attempts preserved on resubmission.
- [ ] **Deadlines (`/student/deadlines`)**: Strictly read-only (no create/reschedule/delete buttons); localized calendar works on mobile.
- [ ] **Resources (`/student/resources`)**: Filter by category & RU/EN language; open Reader Modal → click Save/Remove Bookmark → button label toggles immediately inside modal; click Mark as Completed.
- [ ] **Notifications (`/student/notifications`)**: Verify Admin Announcement, Curator Note (clicking opens `/student?tab=notes`), and Assignment Comment notifications all arrived; mark read → bell badge updates immediately.
- [ ] **Help & Curator (`/student/help`)**: Verify translated sidebar label (`Помощь и куратор` in RU), responsive layout on mobile, FAQ accordion, and Primary Curator phone/email contact.

---

## 4. Responsive & Accessibility Quick Pass
- [ ] Test at Desktop (`1440px`), Tablet (`768px`), Mobile (`375px`), and Narrow Mobile (`290px`) — confirm zero horizontal page overflow on `/login`, `/admin/settings`, `/admin/reports`, `/student/help`, Student Groups modal, and Deadlines calendar.
- [ ] Press `Escape` key inside any open modal — confirm modal closes cleanly.
