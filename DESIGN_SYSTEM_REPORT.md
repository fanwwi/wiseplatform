# WISE Design System Report

## Design Direction
WISE adopts a restrained, high-clarity SaaS visual language inspired by Linear, Stripe, and Notion:
- Flat, low-noise surfaces separated by 1px borders (`--wise-border`, `--wise-border-subtle`) rather than stacked floating cards or decorative gradients.
- Compact header bars with clear title + subtitle + primary/secondary actions (redundant nested global shells and headers removed).
- Unified metric rails (`.kpiRail`) replacing repetitive multi-card stat boxes.
- Full light and dark theme parity (`:root` and `html[data-theme="dark"]` in `src/app/globals.css`), including shared token aliases so workspaces render identically inside Admin, Curator, and Student shells.

## Semantic Color System (`src/app/globals.css`, `src/lib/semanticColors.js`)
Every semantic group defines background, border, foreground text, indicator dot, and hover tokens in both light and dark themes, paired with readable labels (never color alone):

| Semantic Color | Meaning / Usage | Examples |
|---|---|---|
| **Green** (`--wise-success-*`) | Approved, completed, verified, on track | Approved, Completed, Passed, Verified, Online |
| **Teal** (`--wise-teal-*`) | Meetings, communication, collaboration | Scheduled, Meeting Booked/Updated/Reminder, New Feedback |
| **Blue** (`--wise-info-*`) | Informational, active workflow, in progress | Assigned, In Progress, Submitted, Under Review, New Assignment |
| **Purple** (`--wise-purple-*`) | Goals, milestones, learning library, plans | New Goal, Ready for Review, New Plan Version, Quiz tags |
| **Amber** (`--wise-warning-*`) | Pending check, due soon, requires review | Requires Check, Pending Review, Deadline Reminder, Rescheduled |
| **Orange** (`--wise-orange-*`) | Revision required, inactivity attention | Revision Required, Needs Revision, Inactivity Reminder, Falling Behind |
| **Red** (`--wise-danger-*`) | Overdue, rejected, critical, cancelled, failed | Overdue, Rejected, Failed, Meeting Cancelled, Urgent |
| **Gray** (`--wise-neutral-*`) | Archived, inactive, locked, neutral | Archived, Inactive, Not Started, Locked |

## Accessibility & Responsive Guarantees
- Every `StatusBadge` combines semantic tint, dot indicator, and localized text.
- Responsive breakpoints adapt KPI rails, sidebars, calendars, tables, and modals down to `280px` without horizontal page overflow.
