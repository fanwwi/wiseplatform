# WISE Statistics Implementation Report

## Role-Based Individual Reporting Model
Statistics no longer dumps every user's data at once. All metrics are computed live from PostgreSQL aggregate queries (`groupBy`, `count`, `aggregate`):

- **ADMIN (`GET /api/v1/statistics?studentId=...` or `?curatorId=...`)**:
  - Dedicated top selection bar with two clearly separated searchable single-entity selectors (`StudentSelector` and `CuratorSelector`), backed by paginated search (`studentsApi.list` / `curatorsApi.list`).
  - **Individual Student Report**: profile summary, assigned primary curator, admission cycle, program start/end dates, tasks breakdown, goals & milestones, meetings (completed/upcoming/cancelled), deadlines, applications, video lessons & quiz averages, and recorded test scores.
  - **Individual Curator Report**: curator profile/status/capacity, assigned/active/inactive/online students, tasks assigned, awaiting review (`REQUIRES_CHECK`), approved, revision required, overdue, meetings, and clickable per-student progress table.
- **CURATOR (`GET /api/v1/statistics` or `?studentId=...`)**:
  - Switch between **My Workload Summary** and **Individual Student Report** (scoped strictly to the curator's assigned students).
  - Server enforces `OwnershipService.assertCanReadStudent` (returns `403 Forbidden` for any unassigned student).
- **STUDENT (`GET /api/v1/statistics`)**:
  - Personal progress statistics only. Attempting to query another `studentId` or `curatorId` is rejected with `403 Forbidden`.

## Executive PDF Export (`GET /api/v1/statistics/export/pdf`)
- Supports `?studentId=...`, `?curatorId=...`, `?from=...`, `?to=...`.
- Generates a structured WISE-branded PDF (`WisePdfBuilder`) with subject name, assigned curator/cycle/program dates (for students) or status/capacity (for curators), KPI grid, color bar chart, academic/deadlines/learning tables, and test scores table.
- Frontend `statisticsApi.downloadPdf` automatically handles single-flight 401 token refresh before failing.

## Modular Frontend Structure (`src/components/statistics/`)
- `StatisticsWorkspace.jsx` + `.module.css`
- `components/EntitySelector/` (reusable searchable backend selector + `.module.css`)
- `components/StudentSelector/`
- `components/CuratorSelector/`
- `components/StatisticsOverview/` + `.module.css`
- `components/StatisticsCharts/` + `.module.css`
- `components/StatisticsExport/` + `.module.css`
