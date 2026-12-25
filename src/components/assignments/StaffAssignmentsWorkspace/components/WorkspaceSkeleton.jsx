"use client";

import styles from "../StaffAssignmentsWorkspace.module.css";

export default function WorkspaceSkeleton({ rows = 5 }) {
  return (
    <div className={styles.skeletonList} aria-busy="true" aria-live="polite">
      {Array.from({ length: rows }).map((_, idx) => (
        <div key={idx} className={styles.skeletonRow}>
          <div className={styles.skeletonCol}>
            <div
              className={styles.skeletonBar}
              style={{ width: `${55 + ((idx * 13) % 28)}%` }}
            />
            <div
              className={styles.skeletonBar}
              style={{ width: `${30 + ((idx * 11) % 20)}%`, height: 10 }}
            />
          </div>
          <div
            className={styles.skeletonBar}
            style={{ width: 84, height: 12, flexShrink: 0 }}
          />
          <div
            className={styles.skeletonBar}
            style={{ width: 76, height: 20, borderRadius: 999, flexShrink: 0 }}
          />
        </div>
      ))}
    </div>
  );
}
