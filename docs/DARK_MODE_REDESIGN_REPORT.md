# WISE Platform — Complete Dark Mode Redesign Report

## 1. Executive Summary

Performed a comprehensive, platform-wide dark mode redesign and CSS token overhaul across the WISE Admissions Platform frontend (`src/`). Rather than relying on brittle global `[style*="..."] !important` selector hacks or color inversion filters, the theme system was centralized in [`src/app/globals.css`](file:///D:/мои%20файлы/frontend/other%20projs/wiseplatform/src/app/globals.css) using semantic `--wise-*` design tokens consumed consistently by CSS Modules and JSX components across **STUDENT**, **ADMIN**, **CURATOR**, and public routes.

The existing light theme (`:root`) values were preserved so light mode remains visually consistent, while `html[data-theme="dark"]` delivers a cohesive layered midnight slate-navy interface (`#0b1120` canvas, `#080e1b` sidebar, `#111c2e` surface cards, `#17243a` elevated/alt panels, `#0c1729` inputs, `#26364d` subtle borders, `#f1f5f9` / `#cbd5e1` / `#94a3b8` typography, `#3b82f6` restrained accent, and translucent dark semantic status badges). Existing theme state management (`src/i18n/ThemeContext.jsx`, `localStorage("wise_theme")`, and `ThemeToggle.jsx`) was reused without introducing any duplicate theme provider, and **zero backend or database changes** were made.

---

## 2. Centralized Design System (`src/app/globals.css`)

- **Core Surface & Border Tokens (Dark)**:
  - `--wise-bg`: `#0b1120` (with subtle top-right radial navy vignette on `body`)
  - `--wise-sidebar-bg`: `#080e1b`
  - `--wise-surface`: `#111c2e`
  - `--wise-surface-alt`: `#17243a`
  - `--wise-surface-hover`: `#1d2d47`
  - `--wise-input-bg`: `#0c1729`
  - `--wise-border` / `--wise-border-subtle` / `--wise-border-strong`: `#26364d` / `#1c2b42` / `#334766`
  - `--wise-backdrop`: `rgba(4, 8, 18, 0.72)`
- **Typography & Accent Tokens (Dark)**:
  - `--wise-navy` (headings): `#f1f5f9`
  - `--wise-text` / `--wise-text-secondary` / `--wise-muted` / `--wise-muted-2` / `--wise-disabled`: `#e2e8f0` / `#cbd5e1` / `#94a3b8` / `#64748b` / `#64748b`
  - `--wise-accent` / `--wise-accent-hover` / `--wise-accent-text` / `--wise-accent-light` / `--wise-accent-border`: `#3b82f6` / `#60a5fa` / `#93c5fd` / `rgba(59, 130, 246, 0.16)` / `rgba(96, 165, 250, 0.35)`
- **Semantic Status Triplets (`-bg`, `-border`, `-text`)**:
  - `success`, `warning`, `danger`, `info`, `purple`, `neutral` defined for both `:root` (light) and `html[data-theme="dark"]`.
- **Accessibility & Controls**:
  - Added global `:focus-visible` outline (`2px solid var(--wise-accent)`), input/select/textarea focus glow (`var(--wise-focus-ring)`), disabled input states, and dark date-picker indicator styling, while removing ~65 lines of brittle `[style*="..."] !important` override hacks from `globals.css`.

---

## 3. Shared UI & Component Fixes

- [`src/app/admin/Admin.module.css`](file:///D:/мои%20файлы/frontend/other%20projs/wiseplatform/src/app/admin/Admin.module.css): Converted 70+ hardcoded light colors (sidebar background `--sidebar-bg`, nav badges, stat icon tones, status badges, deadline date boxes, calendar grid hover & chips, bar/vertical chart tracks, toggle switch, urgent rows, checklist box & item hover, pagination controls, danger icon buttons, group category pills, and mobile drawer overlay). Added subtle table row hover (`--surface-alt`) and calendar cell hover.
- [`src/app/admin/components/AdminUI.jsx`](file:///D:/мои%20файлы/frontend/other%20projs/wiseplatform/src/app/admin/components/AdminUI.jsx): Updated `ConfirmDialog` banner to semantic danger/surface tokens and added `Pending Review`, `Resubmitted`, and `Revision Requested` mappings in `badgeToneMap`.
- [`src/components/common/CredentialsRevealModal.jsx`](file:///D:/мои%20файлы/frontend/other%20projs/wiseplatform/src/components/common/CredentialsRevealModal.jsx): Replaced `#fffbeb`, `#f4f8ff`, `#ffffff`, and `#172b4d` with `--wise-warning-*`, `--wise-info-*`, `--wise-surface`, and `--wise-navy`.
- [`src/components/common/WiseSelect.module.css`](file:///D:/мои%20файлы/frontend/other%20projs/wiseplatform/src/components/common/WiseSelect.module.css), [`src/components/common/LanguageSwitcher.module.css`](file:///D:/мои%20файлы/frontend/other%20projs/wiseplatform/src/components/common/LanguageSwitcher.module.css), [`src/components/layout/Header/Header.module.css`](file:///D:/мои%20файлы/frontend/other%20projs/wiseplatform/src/components/layout/Header/Header.module.css), [`src/components/layout/Footer/Footer.module.css`](file:///D:/мои%20файлы/frontend/other%20projs/wiseplatform/src/components/layout/Footer/Footer.module.css), [`src/app/providers/ToastProvider.jsx`](file:///D:/мои%20файлы/frontend/other%20projs/wiseplatform/src/app/providers/ToastProvider.jsx): Harmonized dropdown menus, scrollbar thumbs, header/footer typography, and toast borders/shadows.
- **Shared Feature Workspaces (`phase3`, `phase4`, `phase5`)**:
  - `AcademicProfilePanel.jsx`: GPA/Test/Scale headline tiles, feedback alerts, activity details, term history, and error messages.
  - `StudentApplicationsPanel.jsx`: Application cards, notes/staff notes boxes, requirement checklist rows (`#ffffff` -> `--wise-surface`), approval/revision buttons, and college-list modal copy.
  - `StudentGoalsPanel.jsx`: Goal cards, milestone step items, curator feedback/student note callouts, approve/revision actions, and history modal.
  - `StudentAssignmentsPanel.jsx`: Read-only banner, attempt history boxes, structured responses, comment composer input, and review decision buttons.
  - `DeadlinesWorkspace.jsx` & `StudentDeadlinesPanel.jsx`: Calendar/List/History segmented switchers, calendar grid cells & empty cells, color-coded deadline chips, and reschedule history cards.
  - `NotificationCenterWorkspace.jsx`: Event type badge palette (`EVENT_STYLES`), unread vs read notification cards (`--wise-info-bg` vs `--wise-surface`), announcement cards, and preferences switch rows.
  - `ResourcesWorkspace.jsx`: Resource cards (`--wise-surface-alt`), reader modal content container, category pills, bookmark state, and category management cards.
  - `StudentDisciplineBar.jsx`: On-time / Late / Overdue / Reschedules / Revisions KPI cards converted to semantic status triplets.
  - `StudentNotesIssuesPanel.jsx` & `StudentIssuesPanel.jsx`: `NOTE_CATEGORIES` pills, composer card, admin-only/curator-only note cards (`--wise-warning-*`, `--wise-purple-*`, `--wise-surface`), and internal issue cards.
  - `StudentGroupsManager.jsx` & `AssignmentDistributionWizard.jsx`: Audience mode selector cards, group list buttons (`--wise-surface` / `--wise-info-bg`), member rows, and student checkboxes.
  - `ArchiveCenterWorkspace.jsx`, `StudentDocumentsPanel.jsx`, `StudentRequestsPanel.jsx`: Archived item cards, document verification actions, and request feedback/validation styling.

---

## 4. Modified Files Inventory (57 files in `src/` + 2 reports in `docs/`)

- **Global & Shared Styling / UI**:
  - `src/app/globals.css`
  - `src/app/admin/Admin.module.css`
  - `src/app/admin/components/AdminUI.jsx`
  - `src/app/admin/components/AdminShell.jsx`
  - `src/app/curator/components/CuratorShell.jsx`
  - `src/app/providers/ToastProvider.jsx`
  - `src/components/common/CredentialsRevealModal.jsx`
  - `src/components/common/LanguageSwitcher.module.css`
  - `src/components/common/WiseSelect.module.css`
  - `src/components/layout/Header/Header.module.css`
  - `src/components/layout/Footer/Footer.module.css`
- **Public & Login**:
  - `src/app/page.jsx`, `src/app/page.module.css`
  - `src/app/login/Login.module.css`
- **Student Portal**:
  - `src/app/student/page.jsx`, `src/app/student/StudentProfile.module.css`
  - `src/app/student/dashboard/page.jsx`, `src/app/student/dashboard/Dashboard.module.css`
  - `src/app/student/profile/page.jsx`, `src/app/student/profile/Profile.module.css`
  - `src/app/student/assignments/page.jsx`, `src/app/student/assignments/Assignments.module.css`
  - `src/app/student/universities/page.jsx`, `src/app/student/universities/Universities.module.css`, `src/app/student/universities/AddUniversityModal/AddUniversityModal.module.css`
  - `src/app/student/resources/Resources.module.css`
  - `src/app/student/messages/Messages.module.css`
  - `src/app/student/help/page.jsx`
- **Admin & Curator Portals**:
  - `src/app/admin/dashboard/page.jsx`
  - `src/app/admin/students/page.jsx`
  - `src/app/admin/curators/page.jsx`
  - `src/app/admin/assignments/page.jsx`
  - `src/app/admin/goals/page.jsx`
  - `src/app/admin/reports/page.jsx`
  - `src/app/admin/settings/page.jsx`
  - `src/app/curator/dashboard/page.jsx`
  - `src/app/curator/students/page.jsx`
  - `src/app/curator/assignments/page.jsx`
  - `src/app/curator/goals/page.jsx`
  - `src/app/profile/curator/page.jsx`, `src/app/profile/curator/CuratorProfile.module.css`
- **Shared Feature Panels (`phase3` / `phase4` / `phase5`)**:
  - `src/components/phase3/AcademicProfilePanel.jsx`
  - `src/components/phase3/StudentApplicationsPanel.jsx`
  - `src/components/phase3/StudentGoalsPanel.jsx`
  - `src/components/phase4/StudentAssignmentsPanel.jsx`
  - `src/components/phase5/ArchiveCenterWorkspace.jsx`
  - `src/components/phase5/AssignmentDistributionWizard.jsx`
  - `src/components/phase5/DeadlinesWorkspace.jsx`
  - `src/components/phase5/NotificationCenterWorkspace.jsx`
  - `src/components/phase5/ResourcesWorkspace.jsx`
  - `src/components/phase5/StudentDeadlinesPanel.jsx`
  - `src/components/phase5/StudentDisciplineBar.jsx`
  - `src/components/phase5/StudentDocumentsPanel.jsx`
  - `src/components/phase5/StudentGroupsManager.jsx`
  - `src/components/phase5/StudentIssuesPanel.jsx`
  - `src/components/phase5/StudentNotesIssuesPanel.jsx`
  - `src/components/phase5/StudentRequestsPanel.jsx`
- **Documentation**:
  - `docs/DARK_MODE_PAGE_AUDIT.md`
  - `docs/DARK_MODE_REDESIGN_REPORT.md`

---

## 5. Verification Results (Run After Final Code Edit)

1. **Production Build (`npm run build`)**: **PASSED** (`Next.js 16.4.5 (Turbopack)`, TypeScript passed, all 38 App Router routes built in 22s).
2. **ESLint (`npm run lint`)**: **PASSED** (`0 errors`; 4 pre-existing `@next/next/no-img-element` warnings in `src/app/login/page.jsx`, `src/app/student/dashboard/components/Sidebar.jsx`, `src/components/layout/Footer/Footer.jsx`, and `src/components/layout/Header/Header.jsx`).
3. **Frontend Unit & Security Tests (`node --test src/lib/__tests__/*.test.mjs`)**: **PASSED** (`18/18` tests passing, `0` failed, `0` skipped — covering mappers, API contracts, RBAC field filtering, XSS safety, and CSRF header checks).
4. **Static Color Literal Audit (`Select-String` across `src/**/*.css` & `src/**/*.{jsx,js}`)**: **PASSED** — Confirmed zero unintended light-only backgrounds (`#fff`, `#ffffff`, `#f8fafc`, `#f1f5f9`, `#fbfdff`, etc.), fixed dark text (`#172b4d`, `#142c4c`, `#0f172a`, `#334155`, `#475569`), or pastel-only light badges remain in CSS Modules or JSX inline styles.

---

## 6. Remaining Items & Unverified Checks

- **Headless Browser Visual Verification**: Browser automation (`playwright`) is not installed in the workspace environment, so live visual screenshots of interactive dark/light states (dropdowns, modals, charts, mobile drawers, and focus rings) across running authenticated sessions were **not executed**. Manual click-through in both dark and light mode against the running local stack is recommended for final sign-off.
- **Pre-existing ESLint Image Warnings**: 4 `@next/next/no-img-element` warnings on `<img>` logo tags remain untouched as out-of-scope of dark-mode styling.
