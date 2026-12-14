"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu } from "lucide-react";

import styles from "../Dashboard.module.css";
import LanguageSwitcher from "../../../../components/common/LanguageSwitcher";
import ThemeToggle from "../../../../components/common/ThemeToggle";
import NotificationBellLink from "../../../../components/common/NotificationBellLink";
import { useUnreadNotifications } from "../../../../hooks/useUnreadNotifications";
import { useLanguage } from "../../../../i18n/LanguageContext";
import { useAuth } from "../../../providers/AuthProvider";
import { getInitials } from "../../../../lib/formatters";

const pathTitleKeys = {
  "/student": "nav.myProfile",
  "/student/dashboard": "nav.dashboard",
  "/student/profile": "nav.myProfile",
  "/student/assignments": "nav.assignments",
  "/student/universities": "nav.universities",
  "/student/deadlines": "nav.deadlines",
  "/student/meetings": "nav.meetings",
  "/student/resources": "nav.resources",
  "/student/lessons": "nav.lessons",
  "/student/statistics": "nav.statistics",
  "/student/messages": "nav.notifications",
  "/student/notifications": "nav.notifications",
  "/student/requests": "nav.requests",
  "/student/help": "nav.helpSupport",
};

export default function Header({ onMenuClick }) {
  const pathname = usePathname();
  const { t, tr } = useLanguage();
  const { user, isAuthenticated } = useAuth();
  const unreadCount = useUnreadNotifications({
    enabled: Boolean(isAuthenticated),
    resetKey: pathname,
  });

  const titleKey = pathTitleKeys[pathname] || "nav.dashboard";
  const currentTitle =
    titleKey === "nav.helpSupport"
      ? tr("Help & Support", "Помощь и поддержка")
      : titleKey === "nav.requests"
        ? tr("Requests to Curator", "Запросы куратору")
        : t(titleKey);
  const displayName = user?.fullName || user?.email || t("common.student");
  const displayInitials = user?.initials || getInitials(displayName) || "ST";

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
          <span>{t("common.workspace")}</span>
          <span className={styles.breadcrumbDivider}>/</span>
          <strong>{currentTitle}</strong>
        </div>
      </div>

      <div className={styles.headerRight}>
        <ThemeToggle compact />
        <LanguageSwitcher compact />

        <NotificationBellLink
          href="/student/notifications"
          label={t("nav.notifications")}
          unreadCount={unreadCount}
          iconSize={20}
          className={styles.headerIconButton}
        />

        <div className={styles.headerDivider} />

        <Link href="/student" className={styles.headerProfile}>
          <div className={styles.headerAvatar}>{displayInitials}</div>

          <div className={styles.headerProfileInfo}>
            <span>{displayName}</span>
            <small>{t("common.student")}</small>
          </div>
        </Link>
      </div>
    </header>
  );
}
