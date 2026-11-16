"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  LayoutDashboard,
  UserRound,
  Target,
  ClipboardList,
  CalendarDays,
  GraduationCap,
  BookOpen,
  MessageCircle,
  Bell,
  LogOut,
  X,
  ChevronRight,
} from "lucide-react";

import styles from "../Dashboard.module.css";

const navigation = [
  {
    title: "WORKSPACE",
    items: [
      { label: "Dashboard", href: "/student/dashboard", icon: LayoutDashboard },
      { label: "My Profile", href: "/student/profile", icon: UserRound },
      {
        label: "Assignments",
        href: "/student/assignments",
        icon: ClipboardList,
        badge: 3,
      },
      {
        label: "Universities",
        href: "/student/universities",
        icon: GraduationCap,
      },
    ],
  },
  {
    title: "STUDY MATERIALS",
    items: [{ label: "Resources", href: "/student/resources", icon: BookOpen }],
  },
  {
    title: "COMMUNICATION",
    items: [
      {
        label: "Messages & notifications",
        href: "/student/messages",
        icon: MessageCircle,
        badge: 2,
      },
    ],
  },
];

export default function Sidebar({ isOpen, onClose }) {
  const pathname = usePathname();
  const [currentTab, setCurrentTab] = useState("");

  useEffect(() => {
    const updateTab = () => {
      setCurrentTab(
        new URLSearchParams(window.location.search).get("tab") || "",
      );
    };

    updateTab();

    window.addEventListener("popstate", updateTab);

    return () => {
      window.removeEventListener("popstate", updateTab);
    };
  }, [pathname]);

  const isActive = (href) => {
    const [path, query] = href.split("?");
    const tab = query ? new URLSearchParams(query).get("tab") : null;

    if (pathname !== path) {
      if (path === "/student/dashboard") return false;
      return pathname.startsWith(`${path}/`);
    }

    if (tab) return currentTab === tab;

    if (path === "/student/profile") {
      return currentTab === "";
    }

    return true;
  };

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
                      key={item.label}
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
            <div className={styles.userAvatar}>S</div>

            <div className={styles.userInfo}>
              <span className={styles.userName}>Student Name</span>
              <span className={styles.userRole}>Student account</span>
            </div>

            <button
              type="button"
              className={styles.logoutButton}
              aria-label="Log out"
              title="Log out"
            >
              <LogOut size={18} />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
