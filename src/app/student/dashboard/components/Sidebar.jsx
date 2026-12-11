"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  LayoutDashboard,
  UserRound,
  ClipboardList,
  GraduationCap,
  CalendarClock,
  BookOpen,
  PlayCircle,
  BarChart3,
  MessageCircle,
  HelpCircle,
  Send,
  LogOut,
  X,
  ChevronRight,
} from "lucide-react";

import styles from "../Dashboard.module.css";
import { useLanguage } from "../../../../i18n/LanguageContext";
import { useAuth } from "../../../providers/AuthProvider";
import { getInitials } from "../../../../lib/formatters";

export default function Sidebar({ isOpen, onClose }) {
  const pathname = usePathname();
  const router = useRouter();
  const { t, tr } = useLanguage();
  const { user, logout } = useAuth();
  const [currentTab, setCurrentTab] = useState("");
  const displayName = user?.fullName || user?.email || t("common.student");
  const displayInitials = user?.initials || getInitials(displayName) || "ST";

  const navigation = [
    {
      title: t("nav.workspaceSection"),
      items: [
        { label: t("nav.dashboard"), href: "/student/dashboard", icon: LayoutDashboard },
        { label: t("nav.myProfile"), href: "/student", icon: UserRound },
        {
          label: t("nav.assignments"),
          href: "/student/assignments",
          icon: ClipboardList,
        },
        {
          label: t("nav.universities"),
          href: "/student/universities",
          icon: GraduationCap,
        },
        {
          label: t("nav.deadlines"),
          href: "/student/deadlines",
          icon: CalendarClock,
        },
        {
          label: tr("Meetings", "Встречи"),
          href: "/student/meetings",
          icon: CalendarClock,
        },
        {
          label: tr("Statistics", "Статистика"),
          href: "/student/statistics",
          icon: BarChart3,
        },
      ],
    },
    {
      title: t("nav.studyMaterials"),
      items: [
        { label: t("nav.resources"), href: "/student/resources", icon: BookOpen },
        { label: tr("Video Lessons", "Видеоуроки"), href: "/student/lessons", icon: PlayCircle },
      ],
    },
    {
      title: t("nav.communication"),
      items: [
        {
          label: t("nav.notifications"),
          href: "/student/notifications",
          icon: MessageCircle,
        },
        {
          label: tr("Requests to Curator", "Запросы куратору"),
          href: "/student/requests",
          icon: Send,
        },
        {
          label: t("nav.helpSupport", "Help & Curator"),
          href: "/student/help",
          icon: HelpCircle,
        },
      ],
    },
  ];

  useEffect(() => {
    const updateTab = () => {
      setCurrentTab(
        new URLSearchParams(window.location.search).get("tab") || "",
      );
    };

    updateTab();
    window.addEventListener("popstate", updateTab);
    return () => window.removeEventListener("popstate", updateTab);
  }, [pathname]);

  const isActive = (href) => {
    const [path, query] = href.split("?");
    const tab = query ? new URLSearchParams(query).get("tab") : null;

    if (pathname !== path) {
      if (path === "/student/dashboard" || path === "/student") return false;
      return pathname.startsWith(`${path}/`);
    }

    if (tab) return currentTab === tab;
    if (path === "/student/profile") return currentTab === "";
    return true;
  };

  async function handleLogout() {
    await logout();
    router.replace("/login");
  }

  return (
    <>
      <div
        className={`${styles.sidebarOverlay} ${
          isOpen ? styles.sidebarOverlayVisible : ""
        }`}
        onClick={onClose}
        aria-hidden="true"
      />

      <aside
        className={`${styles.sidebar} ${isOpen ? styles.sidebarOpen : ""}`}
      >
        <div className={styles.sidebarTop}>
          <Link href="/" className={styles.sidebarLogo} onClick={onClose}>
            <img src="/assets/logo2.png" alt="WISE" />
          </Link>

          <button
            type="button"
            className={styles.sidebarClose}
            onClick={onClose}
            aria-label="Close navigation"
          >
            <X size={21} />
          </button>
        </div>

        <nav className={styles.sidebarNavigation}>
          {navigation.map((group) => (
            <div className={styles.navGroup} key={group.title}>
              <p className={styles.navGroupTitle}>{group.title}</p>

              <div className={styles.navItems}>
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = isActive(item.href);

                  return (
                    <Link
                      href={item.href}
                      key={item.href}
                      onClick={onClose}
                      className={`${styles.navItem} ${
                        active ? styles.navItemActive : ""
                      }`}
                      aria-current={active ? "page" : undefined}
                    >
                      <Icon size={19} strokeWidth={active ? 2.2 : 1.8} />

                      <span>{item.label}</span>

                      {item.badge && (
                        <span className={styles.navBadge}>{item.badge}</span>
                      )}

                      {active && (
                        <ChevronRight size={15} className={styles.navArrow} />
                      )}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className={styles.sidebarBottom}>
          <div className={styles.sidebarDivider} />

          <div className={styles.sidebarUser}>
            <div className={styles.userAvatar}>{displayInitials}</div>

            <div className={styles.userInfo}>
              <span className={styles.userName}>{displayName}</span>
              <span className={styles.userRole}>{t("nav.studentAccount")}</span>
            </div>

            <button
              type="button"
              className={styles.logoutButton}
              onClick={handleLogout}
              aria-label={t("common.logout")}
              title={t("common.logout")}
            >
              <LogOut size={18} />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
