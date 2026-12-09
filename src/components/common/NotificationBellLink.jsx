"use client";

import Link from "next/link";
import { Bell } from "lucide-react";
import styles from "./NotificationBellLink.module.css";

export default function NotificationBellLink({
  href,
  label,
  unreadCount = 0,
  iconSize = 19,
  className = "",
}) {
  return (
    <Link
      href={href}
      className={`${className} ${styles.bellLink}`.trim()}
      aria-label={label}
      title={label}
    >
      <Bell size={iconSize} />
      {unreadCount > 0 && (
        <span className={styles.badge}>
          {unreadCount > 99 ? "99+" : unreadCount}
        </span>
      )}
    </Link>
  );
}
