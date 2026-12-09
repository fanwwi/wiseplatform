"use client";

import styles from "./PaginationBar.module.css";

export default function PaginationBar({
  page = 1,
  totalPages = 1,
  totalItems = 0,
  summaryText,
  onPrev,
  onNext,
  prevLabel = "Previous",
  nextLabel = "Next",
}) {
  if (totalPages <= 1 && !totalItems) return null;

  return (
    <div className={styles.bar}>
      <span className={styles.info}>
        {summaryText || `Page ${page} of ${Math.max(1, totalPages)} (${totalItems})`}
      </span>
      <div className={styles.controls}>
        <button
          type="button"
          className={styles.btn}
          disabled={page <= 1}
          onClick={onPrev}
        >
          {prevLabel}
        </button>
        <button
          type="button"
          className={styles.btn}
          disabled={page >= Math.max(1, totalPages)}
          onClick={onNext}
        >
          {nextLabel}
        </button>
      </div>
    </div>
  );
}
