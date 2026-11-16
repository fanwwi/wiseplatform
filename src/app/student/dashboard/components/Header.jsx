"use client";

import Link from "next/link";
import { Menu, Search, Bell, ChevronDown } from "lucide-react";

import styles from "../Dashboard.module.css";

export default function Header({ onMenuClick }) {
  return (
    <header className={styles.header}>
      <div className={styles.headerLeft}>
        <button
          type="button"
          className={styles.menuButton}
          onClick={onMenuClick}
          aria-label="Open navigation"
        >
          <Menu size={22} />
        </button>

        <div className={styles.breadcrumb}>
          <span>Workspace</span>
          <span className={styles.breadcrumbDivider}>/</span>
          <strong>Dashboard</strong>
        </div>
      </div>

      <div className={styles.headerRight}>
        <Link
          href="/student/messages"
          className={styles.headerIconButton}
          aria-label="Notifications"
        >
          <Bell size={20} />
          <span className={styles.notificationDot} />
        </Link>

        <div className={styles.headerDivider} />

        <Link href="/student/profile" className={styles.headerProfile}>
          <div className={styles.headerAvatar}>S</div>

          <div className={styles.headerProfileInfo}>
            <span>Student Name</span>
            <small>Student</small>
          </div>
        </Link>
      </div>
    </header>
  );
}
