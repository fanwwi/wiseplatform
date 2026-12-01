"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, Bell } from "lucide-react";

import styles from "../Dashboard.module.css";
import LanguageSwitcher from "../../../../components/common/LanguageSwitcher";
import { useLanguage } from "../../../../i18n/LanguageContext";

const pathTitleKeys = {
  "/student": "nav.myProfile",
  "/student/dashboard": "nav.dashboard",
  "/student/profile": "nav.myProfile",
  "/student/assignments": "nav.assignments",
  "/student/universities": "nav.universities",
  "/student/resources": "nav.resources",
  "/student/messages": "nav.notifications",
};

export default function Header({ onMenuClick }) {
  const pathname = usePathname();
  const { t } = useLanguage();
  const currentTitle = t(pathTitleKeys[pathname] || "nav.dashboard");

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
        <LanguageSwitcher compact />

        <Link
          href="/student/messages"
          className={styles.headerIconButton}
          aria-label={t("nav.notifications")}
        >
          <Bell size={20} />
          <span className={styles.notificationDot} />
        </Link>

        <div className={styles.headerDivider} />

        <Link href="/student" className={styles.headerProfile}>
          <div className={styles.headerAvatar}>AM</div>

          <div className={styles.headerProfileInfo}>
            <span>Alex Morgan</span>
            <small>{t("common.student")}</small>
          </div>
        </Link>
      </div>
    </header>
  );
}
