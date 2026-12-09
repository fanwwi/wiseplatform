"use client";

import { X } from "lucide-react";
import styles from "./FeedbackBanner.module.css";

export default function FeedbackBanner({
  tone = "info",
  message,
  icon = null,
  onDismiss,
}) {
  if (!message) return null;
  const toneClass = styles[tone] || styles.info;

  return (
    <div className={`${styles.banner} ${toneClass}`} role={tone === "danger" ? "alert" : "status"}>
      <div className={styles.content}>
        {icon}
        <span>{message}</span>
      </div>
      {onDismiss && (
        <button
          type="button"
          className={styles.closeBtn}
          onClick={onDismiss}
          aria-label="Dismiss"
        >
          <X size={15} />
        </button>
      )}
    </div>
  );
}
