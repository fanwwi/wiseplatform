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
  AMBER: {
    key: "AMBER",
    badgeClass: "badgeWarning",
    bg: "var(--wise-warning-bg)",
    border: "var(--wise-warning-border)",
    text: "var(--wise-warning-text)",
    dot: "var(--wise-warning-dot)",
    hover: "var(--wise-warning-hover)",
  },
  ORANGE: {
    key: "ORANGE",
    badgeClass: "badgeOrange",
    bg: "var(--wise-orange-bg)",
    border: "var(--wise-orange-border)",
    text: "var(--wise-orange-text)",
    dot: "var(--wise-orange-dot)",
    hover: "var(--wise-orange-hover)",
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
  TEAL: {
    key: "TEAL",
    badgeClass: "badgeTeal",
    bg: "var(--wise-teal-bg)",
    border: "var(--wise-teal-border)",
    text: "var(--wise-teal-text)",
    dot: "var(--wise-teal-dot)",
    hover: "var(--wise-teal-hover)",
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
  // Green: approved, completed, successful, on track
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
  "On Track": "GREEN",

  // Teal: meetings, communication, collaboration
  Scheduled: "TEAL",
  "Upcoming Meeting": "TEAL",
  "Meeting Booked": "TEAL",
  "Meeting Updated": "TEAL",
  "Meeting Reminder": "TEAL",
  "New Feedback": "TEAL",

  // Blue: informational, active workflows, in progress
  Applying: "BLUE",
  Submitted: "BLUE",
  Resubmitted: "BLUE",
  "Under Review": "BLUE",
  "In Review": "BLUE",
  Assigned: "BLUE",
  "In Progress": "BLUE",
  InProgress: "BLUE",
  "New Assignment": "BLUE",
  "Ready to Submit": "BLUE",

  // Purple: goals, milestones, learning, special categories
  "New Goal": "PURPLE",
  "Ready for Review": "PURPLE",
  "New Plan Version": "PURPLE",
  Shortlisted: "PURPLE",
  "Learning Module": "PURPLE",

  // Amber: pending review, requires check, due soon
  "Requires Check": "AMBER",
  "Partially Read": "AMBER",
  "Pending Review": "AMBER",
  "Deadline Changed": "AMBER",
  "Deadline Reminder": "AMBER",
  Pending: "AMBER",
  "Pending Verification": "AMBER",
  "On Leave": "AMBER",
  "On Hold": "AMBER",
  Waitlisted: "AMBER",
  Deferred: "AMBER",
  Paused: "AMBER",
  Rescheduled: "AMBER",
  Medium: "AMBER",

  // Orange: revision required, inactivity attention
  "Revision Requested": "ORANGE",
  "Revision Required": "ORANGE",
  "Needs Revision": "ORANGE",
  "Inactivity Reminder": "ORANGE",
  "Falling Behind": "ORANGE",

  // Red: overdue, rejected, critical, cancelled, failed
  Open: "RED",
  Urgent: "RED",
  Overdue: "RED",
  "Not Accepted": "RED",
  NOT_ACCEPTED: "RED",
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
  "Not Assigned": "GRAY",
  "Not Submitted": "GRAY",
  "Not Ready": "GRAY",
  Waived: "GRAY",
  Withdrawn: "GRAY",
  Researching: "GRAY",
  Planned: "GRAY",
  Low: "GRAY",
  Locked: "GRAY",
  "No Access": "GRAY",
  "Has Access": "GREEN",
  "All Students": "GREEN",
  Restricted: "PURPLE",
  "Roadmap Available": "GREEN",
  "No Roadmap": "GRAY",
};

export function getSemanticColorForStatus(statusLabel) {
  const key = STATUS_SEMANTIC_GROUP[statusLabel] || "GRAY";
  return SEMANTIC_COLOR_TOKENS[key];
}
