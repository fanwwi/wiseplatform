"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import {
  LayoutDashboard,
  Users,
  ClipboardList,
  Target,
  BookOpen,
  CalendarClock,
  Bell,
  Send,
  Archive,
  UserRound,
  LogOut,
  X,
  ChevronRight,
  Menu,
  CheckCircle2,
  ShieldCheck,
} from "lucide-react";

import styles from "../../admin/Admin.module.css";
import { getInitials } from "../../../lib/formatters";
import { useToast } from "../../providers/ToastProvider";
import { notificationsApi } from "../../../lib/services/notificationsApi";
import { getHomeDashboardForRole, ROLES } from "../../admin/context/permissions";
import { useAuth } from "../../providers/AuthProvider";
import LanguageSwitcher from "../../../components/common/LanguageSwitcher";
import ThemeToggle from "../../../components/common/ThemeToggle";
import { useLanguage } from "../../../i18n/LanguageContext";

const routeTitleKeys = {
  "/curator/dashboard": "nav.dashboard",
  "/curator/students": "nav.myStudents",
  "/curator/assignments": "nav.assignmentsReviews",
  "/curator/goals": "nav.goalsPlans",
  "/curator/resources": "nav.resources",
  "/curator/deadlines": "nav.deadlines",
  "/curator/requests": "nav.studentRequests",
  "/curator/notifications": "nav.notifications",
  "/curator/archive": "nav.archive",
  "/profile/curator": "nav.myProfileSettings",
};

export default function CuratorShell({ children }) {
  return (
    <Suspense fallback={null}>
      <CuratorShellContent>{children}</CuratorShellContent>
    </Suspense>
  );
}

function CuratorShellContent({ children }) {
  const pathname = usePathname();
  const router = useRouter();
  const { toast, showToast } = useToast();
  const { user, isAuthenticated, isLoading, logout } = useAuth();
  const { t, tr } = useLanguage();

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    if (!isAuthenticated || user?.role !== ROLES.CURATOR) return;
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
  }, [isAuthenticated, user?.role, pathname]);

  useEffect(() => {
    if (isLoading) return;
    if (!isAuthenticated || !user) {
      router.replace("/login");
      return;
    }
    if (user.role !== ROLES.CURATOR) {
      router.replace(getHomeDashboardForRole(user.role));
    }
  }, [isLoading, isAuthenticated, user, router]);

  if (
    isLoading ||
    !isAuthenticated ||
    !user ||
    user.role !== ROLES.CURATOR
  ) {
    return null;
  }

  const navGroups = [
    {
      title: t("nav.mentorshipWorkspace"),
      items: [
        {
          label: t("nav.dashboard"),
          href: "/curator/dashboard",
          icon: LayoutDashboard,
        },
        {
          label: t("nav.myStudents"),
          href: "/curator/students",
          icon: Users,
        },
        {
          label: t("nav.assignmentsReviews"),
          href: "/curator/assignments",
          icon: ClipboardList,
        },
        {
          label: t("nav.goalsPlans"),
          href: "/curator/goals",
          icon: Target,
        },
        {
          label: t("nav.resources"),
          href: "/curator/resources",
          icon: BookOpen,
        },
        {
          label: t("nav.deadlines"),
          href: "/curator/deadlines",
          icon: CalendarClock,
        },
        {
          label: tr("Student Requests", "Запросы студентов"),
          href: "/curator/requests",
          icon: Send,
        },
      ],
    },
    {
      title: t("nav.account"),
      items: [
        {
          label: t("nav.notifications"),
          href: "/curator/notifications",
          icon: Bell,
        },
        {
          label: t("nav.archive") === "nav.archive" ? "Archive / Архив" : t("nav.archive"),
          href: "/curator/archive",
          icon: Archive,
        },
        {
          label: t("nav.myProfileSettings"),
          href: "/profile/curator",
          icon: UserRound,
        },
      ],
    },
  ];

  const currentTitle =
    routeTitleKeys[pathname] === "nav.studentRequests"
      ? tr("Student Requests", "Запросы студентов")
      : routeTitleKeys[pathname]
        ? t(routeTitleKeys[pathname])
        : pathname.startsWith("/curator/students/")
          ? t("nav.assignedStudentProfile")
          : t("nav.dashboard");

  const curatorName = user.fullName || user.email || t("common.curator");
  const curatorSub = user.email || t("common.curator");
  const initials = user.initials || getInitials(curatorName) || "CR";

  async function handleConfirmLogout() {
    setShowLogoutModal(false);
    await logout();
    showToast("Signed out of Curator workspace");
    router.replace("/login");
  }

  return (
    <div className={styles.adminLayout}>
      <div
        className={`${styles.sidebarOverlay} ${
          sidebarOpen ? styles.sidebarOverlayVisible : ""
        }`}
        onClick={() => setSidebarOpen(false)}
        aria-hidden="true"
      />

      <aside
        className={`${styles.sidebar} ${sidebarOpen ? styles.sidebarOpen : ""}`}
      >
        <div className={styles.sidebarTop}>
          <Link
            href="/curator/dashboard"
            className={styles.sidebarLogo}
            onClick={() => setSidebarOpen(false)}
          >
            <Image
              src="/assets/logo2.png"
              alt="WISE"
              width={70}
              height={24}
              style={{ width: 70, height: "auto" }}
              priority
            />
            <span className={styles.adminTag}>CURATOR</span>
          </Link>

          <button
            type="button"
            className={styles.sidebarClose}
            onClick={() => setSidebarOpen(false)}
            aria-label="Close navigation"
          >
            <X size={21} />
          </button>
        </div>

        <nav className={styles.sidebarNavigation} aria-label="Curator navigation">
          {navGroups.map((group) => (
            <div className={styles.navGroup} key={group.title}>
              <p className={styles.navGroupTitle}>{group.title}</p>

              <div className={styles.navItems}>
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active =
                    pathname === item.href ||
                    pathname.startsWith(`${item.href}/`);

                  return (
                    <Link
                      href={item.href}
                      key={item.href}
                      onClick={() => setSidebarOpen(false)}
                      className={`${styles.navItem} ${
                        active ? styles.navItemActive : ""
                      }`}
                      aria-current={active ? "page" : undefined}
                    >
                      <Icon size={18} strokeWidth={active ? 2.2 : 1.8} />

                      <span>{item.label}</span>

                      {item.badge ? (
                        <span
                          className={`${styles.navBadge} ${
                            item.urgent ? styles.navBadgeUrgent : ""
                          }`}
                        >
                          {item.badge}
                        </span>
                      ) : (
                        active && (
                          <ChevronRight size={15} className={styles.navArrow} />
                        )
                      )}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className={styles.sidebarBottom}>
          <div className={styles.sidebarUser}>
            <div className={styles.userAvatar}>{initials}</div>

            <div className={styles.userInfo}>
              <span className={styles.userName}>{curatorName}</span>
              <span className={styles.userRole}>{curatorSub}</span>
            </div>

            <button
              type="button"
              className={styles.logoutButton}
              onClick={() => setShowLogoutModal(true)}
              aria-label="Log out"
              title="Log out"
            >
              <LogOut size={18} />
            </button>
          </div>
        </div>
      </aside>

      <main className={styles.adminMain}>
        <header className={styles.header}>
          <div className={styles.headerLeft}>
            <button
              type="button"
              className={styles.menuButton}
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation"
            >
              <Menu size={22} />
            </button>

            <div className={styles.breadcrumb}>
              <span>{t("nav.curatorWorkspace")}</span>
              <span className={styles.breadcrumbDivider}>/</span>
              <strong>{currentTitle}</strong>
            </div>
          </div>

          <div className={styles.headerRight}>
            <ThemeToggle compact />
            <LanguageSwitcher compact />

            <Link
              href="/curator/notifications"
              className={styles.headerIconButton}
              aria-label={t("nav.notifications")}
              title={t("nav.notifications")}
              style={{ position: "relative" }}
            >
              <Bell size={19} />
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

            <Link href="/profile/curator" className={styles.headerProfile}>
              <div className={styles.headerAvatar}>{initials}</div>

              <div className={styles.headerProfileInfo}>
                <span>{curatorName}</span>
                <small>{t("common.curator")}</small>
              </div>
            </Link>
          </div>
        </header>

        <div className={styles.pageContent}>
          <div className={styles.pageInner}>{children}</div>

          <footer className={styles.adminFooter}>
            <span>{t("curatorShell.footerLeft")}</span>
            <span>{t("curatorShell.footerRight")}</span>
          </footer>
        </div>
      </main>

      {showLogoutModal && (
        <div
          className={styles.modalOverlay}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setShowLogoutModal(false);
          }}
        >
          <div className={styles.modal} style={{ maxWidth: 420 }}>
            <div className={styles.modalHeader}>
              <div>
                <h2>{t("curatorShell.logoutTitle")}</h2>
                <p>{t("curatorShell.logoutSub")}</p>
              </div>
              <button
                type="button"
                className={styles.modalClose}
                onClick={() => setShowLogoutModal(false)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                padding: "12px 14px",
                borderRadius: 10,
                background: "#f5f8fd",
                fontSize: 13,
                color: "#43536a",
              }}
            >
              <ShieldCheck size={18} color="#1769ea" />
              <span>
                {t("curatorShell.signedInAs")} {curatorSub}
              </span>
            </div>

            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setShowLogoutModal(false)}
              >
                {t("common.staySignedIn")}
              </button>
              <button
                type="button"
                className={styles.primaryButton}
                style={{ background: "#dc5252" }}
                onClick={handleConfirmLogout}
              >
                <LogOut size={16} />
                {t("common.logout")}
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className={styles.toast} role="status" aria-live="polite">
          <CheckCircle2 size={17} color="#4ade80" />
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
}
