/**
 * Centralized semantic status color palette for WISE Platform.
 * Every status indicator combines color tokens + readable text/icon (never color alone).
 */
export const SEMANTIC_COLOR_TOKENS = {
  RED: {
    key: "RED",
    badgeClass: "badgeDanger",
    bg: "var(--wise-danger-bg)",
    border: "var(--wise-danger-border)",
    text: "var(--wise-danger-text)",
    dot: "var(--wise-danger-dot)",
    hover: "var(--wise-danger-hover)",
  },
  ORANGE: {
    key: "ORANGE",
    badgeClass: "badgeWarning",
    bg: "var(--wise-warning-bg)",
    border: "var(--wise-warning-border)",
    text: "var(--wise-warning-text)",
    dot: "var(--wise-warning-dot)",
    hover: "var(--wise-warning-hover)",
  },
  GREEN: {
    key: "GREEN",
    badgeClass: "badgeSuccess",
    bg: "var(--wise-success-bg)",
    border: "var(--wise-success-border)",
    text: "var(--wise-success-text)",
    dot: "var(--wise-success-dot)",
    hover: "var(--wise-success-hover)",
  },
  BLUE: {
    key: "BLUE",
    badgeClass: "badgeBlue",
    bg: "var(--wise-info-bg)",
    border: "var(--wise-info-border)",
    text: "var(--wise-info-text)",
    dot: "var(--wise-info-dot)",
    hover: "var(--wise-info-hover)",
  },
  PURPLE: {
    key: "PURPLE",
    badgeClass: "badgePurple",
    bg: "var(--wise-purple-bg)",
    border: "var(--wise-purple-border)",
    text: "var(--wise-purple-text)",
    dot: "var(--wise-purple-dot)",
    hover: "var(--wise-purple-hover)",
  },
  GRAY: {
    key: "GRAY",
    badgeClass: "badgeMuted",
    bg: "var(--wise-neutral-bg)",
    border: "var(--wise-neutral-border)",
    text: "var(--wise-neutral-text)",
    dot: "var(--wise-neutral-dot)",
    hover: "var(--wise-neutral-hover)",
  },
};

export const STATUS_SEMANTIC_GROUP = {
  // Green: approved, completed, successful
  Active: "GREEN",
  Completed: "GREEN",
  Approved: "GREEN",
  Passed: "GREEN",
  "Submission Approved": "GREEN",
  Accepted: "GREEN",
  Verified: "GREEN",
  Published: "GREEN",
  Resolved: "GREEN",
  Read: "GREEN",
  Online: "GREEN",

  // Blue: informational, scheduled, active workflows
  Applying: "BLUE",
  Submitted: "BLUE",
  Resubmitted: "BLUE",
  "Under Review": "BLUE",
  "In Review": "BLUE",
  Assigned: "BLUE",
  Scheduled: "BLUE",
  "Meeting Booked": "BLUE",
  "Meeting Updated": "BLUE",
  "New Assignment": "BLUE",
  "New Goal": "BLUE",
  "New Feedback": "BLUE",
  "Ready to Submit": "BLUE",

  // Purple: goals, milestones, special categories
  "In Progress": "PURPLE",
  InProgress: "PURPLE",
  "Ready for Review": "PURPLE",
  "New Plan Version": "PURPLE",
  Shortlisted: "PURPLE",

  // Orange: due soon, needs attention, pending review
  "Requires Check": "ORANGE",
  "Partially Read": "ORANGE",
  "Pending Review": "ORANGE",
  "Revision Requested": "ORANGE",
  "Revision Required": "ORANGE",
  "Needs Revision": "ORANGE",
  "Deadline Changed": "ORANGE",
  "Deadline Reminder": "ORANGE",
  "Meeting Reminder": "ORANGE",
  "Inactivity Reminder": "ORANGE",
  Pending: "ORANGE",
  "Pending Verification": "ORANGE",
  "On Leave": "ORANGE",
  "On Hold": "ORANGE",
  Waitlisted: "ORANGE",
  Deferred: "ORANGE",
  Paused: "ORANGE",
  Rescheduled: "ORANGE",
  Medium: "ORANGE",

  // Red: overdue, rejected, critical, cancelled
  Open: "RED",
  Urgent: "RED",
  Overdue: "RED",
  Rejected: "RED",
  Failed: "RED",
  Cancelled: "RED",
  "Meeting Cancelled": "RED",
  Unread: "RED",
  Blocked: "RED",
  Denied: "RED",
  Critical: "RED",
  High: "RED",

  // Gray: archived, inactive, neutral
  Inactive: "GRAY",
  Archived: "GRAY",
  Closed: "GRAY",
  Draft: "GRAY",
  "Not Started": "GRAY",
  "Not Submitted": "GRAY",
  "Not Ready": "GRAY",
  Waived: "GRAY",
  Withdrawn: "GRAY",
  Researching: "GRAY",
  Planned: "GRAY",
  Low: "GRAY",
  Locked: "GRAY",
};

export function getSemanticColorForStatus(statusLabel) {
  const key = STATUS_SEMANTIC_GROUP[statusLabel] || "GRAY";
  return SEMANTIC_COLOR_TOKENS[key];
}
