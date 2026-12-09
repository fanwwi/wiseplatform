"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Menu, Bell } from "lucide-react";

import styles from "../Dashboard.module.css";
import LanguageSwitcher from "../../../../components/common/LanguageSwitcher";
import ThemeToggle from "../../../../components/common/ThemeToggle";
import { useLanguage } from "../../../../i18n/LanguageContext";
import { useAuth } from "../../../providers/AuthProvider";
import { getInitials } from "../../../../lib/formatters";
import { notificationsApi } from "../../../../lib/services/notificationsApi";

const pathTitleKeys = {
  "/student": "nav.myProfile",
  "/student/dashboard": "nav.dashboard",
  "/student/profile": "nav.myProfile",
  "/student/assignments": "nav.assignments",
  "/student/universities": "nav.universities",
  "/student/deadlines": "nav.deadlines",
  "/student/resources": "nav.resources",
  "/student/messages": "nav.notifications",
  "/student/notifications": "nav.notifications",
  "/student/requests": "nav.requests",
  "/student/help": "nav.helpSupport",
};

export default function Header({ onMenuClick }) {
  const pathname = usePathname();
  const { t, tr } = useLanguage();
  const { user, isAuthenticated } = useAuth();
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    if (!isAuthenticated) return;
    let active = true;
    const fetchUnread = () => {
      notificationsApi
        .getUnreadCount()
        .then((count) => {
          if (active) setUnreadCount(count);
        })
        .catch(() => {});
    };
    fetchUnread();
    const handleUpdated = (event) => {
      if (typeof event?.detail?.unreadCount === "number") {
        setUnreadCount(event.detail.unreadCount);
      } else {
        fetchUnread();
      }
    };
    window.addEventListener("wise:notifications-updated", handleUpdated);
    return () => {
      active = false;
      window.removeEventListener("wise:notifications-updated", handleUpdated);
    };
  }, [isAuthenticated, pathname]);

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

        <Link
          href="/student/notifications"
          className={styles.headerIconButton}
          aria-label={t("nav.notifications")}
          style={{ position: "relative" }}
        >
          <Bell size={20} />
          {unreadCount > 0 && (
            <span
              style={{
                position: "absolute",
                top: 4,
                right: 4,
                minWidth: 16,
                height: 16,
                padding: "0 4px",
                borderRadius: 999,
                background: "#ef4444",
                color: "#fff",
                fontSize: 10,
                fontWeight: 700,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {unreadCount > 99 ? "99+" : unreadCount}
            </span>
          )}
        </Link>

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
