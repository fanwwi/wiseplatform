"use client";

import { useEffect } from "react";
import { AlertTriangle, X } from "lucide-react";
import styles from "../Admin.module.css";
import uiStyles from "./AdminUI.module.css";
import { useLanguage } from "../../../i18n/LanguageContext";
import { getSemanticColorForStatus } from "../../../lib/semanticColors";

export function Modal({ title, subtitle, onClose, maxWidth = 540, children }) {
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div
      className={styles.modalOverlay}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={styles.modal}
        role="dialog"
        aria-modal="true"
        aria-label={typeof title === "string" ? title : "Modal dialog"}
        style={{ maxWidth }}
      >
        <div className={styles.modalHeader}>
          <div>
            <h2>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button
            type="button"
            className={styles.modalClose}
            onClick={onClose}
            aria-label="Close modal"
          >
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function ConfirmDialog({
  title,
  message,
  confirmLabel = "Confirm",
  danger = false,
  onConfirm,
  onCancel,
}) {
  const { t } = useLanguage();
  return (
    <Modal title={title} onClose={onCancel} maxWidth={420}>
      <div
        className={`${uiStyles.confirmCallout} ${
          danger ? uiStyles.confirmCalloutDanger : ""
        }`}
      >
        <AlertTriangle
          size={18}
          color={danger ? "var(--wise-danger-text)" : "var(--wise-accent-text)"}
          className={uiStyles.confirmIcon}
        />
        <span>{message}</span>
      </div>

      <div className={styles.modalActions}>
        <button
          type="button"
          className={styles.secondaryButton}
          onClick={onCancel}
        >
          {t("common.cancel")}
        </button>
        <button
          type="button"
          className={`${styles.primaryButton} ${danger ? uiStyles.dangerButton : ""}`}
          onClick={onConfirm}
        >
          {confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

const badgeToneMap = {
  Active: "badgeSuccess",
  Completed: "badgeSuccess",
  Approved: "badgeSuccess",
  "Submission Approved": "badgeSuccess",
  Accepted: "badgeSuccess",
  Verified: "badgeSuccess",
  Published: "badgeSuccess",
  Resolved: "badgeSuccess",
  Read: "badgeSuccess",
  "Roadmap Available": "badgeSuccess",
  "No Roadmap": "badgeMuted",
  Applying: "badgeBlue",
  Submitted: "badgeBlue",
  Resubmitted: "badgeBlue",
  "Under Review": "badgeBlue",
  "Ready for Review": "badgePurple",
  Assigned: "badgeBlue",
  "New Assignment": "badgeBlue",
  "New Goal": "badgeBlue",
  "New Plan Version": "badgePurple",
  "In Progress": "badgePurple",
  Shortlisted: "badgePurple",
  "Requires Check": "badgeWarning",
  "Partially Read": "badgeWarning",
  "Pending Review": "badgeWarning",
  "Revision Requested": "badgeWarning",
  "Revision Required": "badgeWarning",
  "Deadline Changed": "badgeWarning",
  "Deadline Reminder": "badgeWarning",
  "New Feedback": "badgeBlue",
  Pending: "badgeWarning",
  "On Leave": "badgeWarning",
  "On Hold": "badgeWarning",
  Open: "badgeDanger",
  Waitlisted: "badgeWarning",
  Urgent: "badgeDanger",
  Overdue: "badgeDanger",
  "Not Accepted": "badgeDanger",
  NOT_ACCEPTED: "badgeDanger",
  Rejected: "badgeDanger",
  Unread: "badgeDanger",
  Inactive: "badgeMuted",
  Archived: "badgeMuted",
  Closed: "badgeMuted",
  Draft: "badgeMuted",
  "Not Started": "badgeMuted",
  "Not Submitted": "badgeMuted",
  "Not Ready": "badgeMuted",
  "Pending Verification": "badgeWarning",
  "Ready to Submit": "badgeBlue",
  Waived: "badgeMuted",
  InProgress: "badgePurple",
  "In Review": "badgeBlue",
  Deferred: "badgeWarning",
  Planned: "badgeMuted",
  Paused: "badgeWarning",
  Blocked: "badgeDanger",
  Denied: "badgeDanger",
  Withdrawn: "badgeMuted",
  Researching: "badgeMuted",
  Critical: "badgeDanger",
  High: "badgeDanger",
  Medium: "badgeWarning",
  Low: "badgeMuted",
};

export function StatusBadge({ value }) {
  const { translateStatus } = useLanguage();
  const semantic = getSemanticColorForStatus(value);
  const tone = semantic.badgeClass || badgeToneMap[value] || "badgeMuted";
  return (
    <span className={`${styles.badge} ${styles[tone]}`}>
      <span
        aria-hidden="true"
        style={{
          width: 6,
          height: 6,
          borderRadius: "50%",
          background: semantic.dot || "currentColor",
          flexShrink: 0,
        }}
      />
      {translateStatus(value)}
    </span>
  );
}
