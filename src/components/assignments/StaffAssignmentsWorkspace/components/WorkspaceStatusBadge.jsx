"use client";

import styles from "../StaffAssignmentsWorkspace.module.css";

const ASSIGNMENT_TONE_MAP = {
  ASSIGNED: "toneNeutral",
  NOT_STARTED: "toneNeutral",
  IN_PROGRESS: "toneBlue",
  REQUIRES_CHECK: "toneAmber",
  SUBMITTED: "toneAmber",
  UNDER_REVIEW: "toneAmber",
  APPROVED: "toneGreen",
  ACCEPTED: "toneGreen",
  COMPLETED: "toneGreen",
  REVISION_REQUIRED: "toneOrange",
  OVERDUE: "toneRed",
  NOT_ACCEPTED: "toneRed",
  PENDING: "toneNeutral",
};

/**
 * Clean, understated semantic status badge for Assignments & My Tasks.
 * Communicates status with both color token and explicit text label (never color alone).
 */
export default function WorkspaceStatusBadge({ rawStatus, label }) {
  const key = String(rawStatus || "").toUpperCase();
  const toneClass = ASSIGNMENT_TONE_MAP[key] || "toneNeutral";

  return (
    <span className={`${styles.statusBadge} ${styles[toneClass]}`}>
      <span className={styles.statusDot} aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}
