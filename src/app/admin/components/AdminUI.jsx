"use client";

import { useEffect } from "react";
import { AlertTriangle, X } from "lucide-react";
import styles from "../Admin.module.css";
import { useLanguage } from "../../../i18n/LanguageContext";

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
        style={{
          display: "flex",
          alignItems: "flex-start",
          gap: 12,
          padding: "12px 14px",
          borderRadius: 10,
          background: danger ? "#fff5f5" : "#f5f8fd",
          border: `1px solid ${danger ? "#ffd9d9" : "#e8edf5"}`,
          color: "#27364b",
          fontSize: 13,
          lineHeight: 1.5,
        }}
      >
        <AlertTriangle
          size={18}
          color={danger ? "#d94a4a" : "#1769ea"}
          style={{ flexShrink: 0, marginTop: 2 }}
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
          className={styles.primaryButton}
          style={danger ? { background: "#dc5252" } : undefined}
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
  Applying: "badgeBlue",
  Submitted: "badgeBlue",
  "Under Review": "badgeBlue",
  "Ready for Review": "badgePurple",
  Assigned: "badgeBlue",
  "New Assignment": "badgeBlue",
  "New Goal": "badgeBlue",
  "New Plan Version": "badgePurple",
  "In Progress": "badgePurple",
  Shortlisted: "badgePurple",
  "Partially Read": "badgeWarning",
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
  Rejected: "badgeDanger",
  Unread: "badgeDanger",
  Inactive: "badgeMuted",
  Archived: "badgeMuted",
  Closed: "badgeMuted",
  Draft: "badgeMuted",
  "Not Started": "badgeMuted",
  Researching: "badgeMuted",
  High: "badgeDanger",
  Medium: "badgeWarning",
  Low: "badgeMuted",
};

export function StatusBadge({ value }) {
  const { translateStatus } = useLanguage();
  const tone = badgeToneMap[value] || "badgeMuted";
  return (
    <span className={`${styles.badge} ${styles[tone]}`}>
      {translateStatus(value)}
    </span>
  );
}
