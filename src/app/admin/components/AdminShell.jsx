"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import {
  LayoutDashboard,
  Users,
  UserCheck,
  UserCog,
  ClipboardList,
  Target,
  BookOpen,
  CalendarClock,
  PlayCircle,
  Bell,
  BarChart3,
  Settings,
  Archive,
  LogOut,
  X,
  ChevronRight,
  Menu,
  CheckCircle2,
  Send,
} from "lucide-react";

import styles from "../Admin.module.css";
import { getInitials } from "../../../lib/formatters";
import { useToast } from "../../providers/ToastProvider";
import { getHomeDashboardForRole, ROLES } from "../context/permissions";
import { useAuth } from "../../providers/AuthProvider";
import LanguageSwitcher from "../../../components/common/LanguageSwitcher";
import ThemeToggle from "../../../components/common/ThemeToggle";
import NotificationBellLink from "../../../components/common/NotificationBellLink";
import LogoutConfirmModal from "../../../components/common/LogoutConfirmModal";
import { useUnreadNotifications } from "../../../hooks/useUnreadNotifications";
import { useLanguage } from "../../../i18n/LanguageContext";

const routeTitleKeys = {
  "/admin/dashboard": "nav.dashboard",
  "/admin/students": "nav.students",
  "/admin/curators": "nav.curators",
  "/admin/mentors": "nav.mentors",
  "/admin/assignments": "nav.assignments",
  "/admin/goals": "nav.goalsPlans",
  "/admin/requests": "nav.requests",
  "/admin/resources": "nav.resources",
  "/admin/lessons": "nav.lessons",
  "/admin/deadlines": "nav.deadlines",
  "/admin/meetings": "nav.meetings",
  "/admin/notifications": "nav.notifications",
  "/admin/reports": "nav.reports",
  "/admin/statistics": "nav.statistics",
  "/admin/archive": "nav.archive",
  "/admin/settings": "nav.settings",
};

export default function AdminShell({ children }) {
  return (
    <Suspense fallback={null}>
      <AdminShellContent>{children}</AdminShellContent>
    </Suspense>
  );
}

function AdminShellContent({ children }) {
  const pathname = usePathname();
  const router = useRouter();
  const { toast, showToast } = useToast();
  const { user, isAuthenticated, isLoading, logout } = useAuth();
  const { t, tr } = useLanguage();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const unreadCount = useUnreadNotifications({
    enabled: Boolean(isAuthenticated && user?.role === ROLES.ADMIN),
    resetKey: pathname,
  });

  useEffect(() => {
    if (isLoading) return;
    if (!isAuthenticated || !user) {
      router.replace("/login");
      return;
    }
    if (user.role !== ROLES.ADMIN) {
      router.replace(getHomeDashboardForRole(user.role));
    }
  }, [isLoading, isAuthenticated, user, router]);

  if (isLoading || !isAuthenticated || !user || user.role !== ROLES.ADMIN) {
    return null;
  }

  const navGroups = [
    {
      title: t("nav.overview"),
      items: [
        {
          label: t("nav.dashboard"),
          href: "/admin/dashboard",
          icon: LayoutDashboard,
        },
        {
          label: t("nav.students"),
          href: "/admin/students",
          icon: Users,
        },
        {
          label: t("nav.curators"),
          href: "/admin/curators",
          icon: UserCheck,
        },
        {
          label: tr("Mentors", "Менторы"),
          href: "/admin/mentors",
          icon: UserCog,
        },
      ],
    },
    {
      title: t("nav.academicOps"),
      items: [
        {
          label: t("nav.assignments"),
          href: "/admin/assignments",
          icon: ClipboardList,
        },
        {
          label: t("nav.goalsPlans"),
          href: "/admin/goals",
          icon: Target,
        },
        {
          label: t("nav.requests") === "nav.requests" ? "Student Requests" : t("nav.requests"),
          href: "/admin/requests",
          icon: Send,
        },
        {
          label: t("nav.resources"),
          href: "/admin/resources",
          icon: BookOpen,
        },
        {
          label: tr("Video Lessons", "Видеоуроки"),
          href: "/admin/lessons",
          icon: PlayCircle,
        },
        {
          label: t("nav.deadlines"),
          href: "/admin/deadlines",
          icon: CalendarClock,
        },
        {
          label: tr("Meetings", "Встречи"),
          href: "/admin/meetings",
          icon: CalendarClock,
        },
      ],
    },
    {
      title: t("nav.systemInsights"),
      items: [
        {
          label: t("nav.notifications"),
          href: "/admin/notifications",
          icon: Bell,
        },
        {
          label: t("nav.reports"),
          href: "/admin/reports",
          icon: BarChart3,
        },
        {
          label: tr("Statistics", "Статистика"),
          href: "/admin/statistics",
          icon: BarChart3,
        },
        {
          label: t("nav.archive") === "nav.archive" ? "Archive / Архив" : t("nav.archive"),
          href: "/admin/archive",
          icon: Archive,
        },
        {
          label: t("nav.settings"),
          href: "/admin/settings",
          icon: Settings,
        },
      ],
    },
  ];

  const currentTitle = routeTitleKeys[pathname]
    ? t(routeTitleKeys[pathname])
    : pathname.startsWith("/admin/students/")
      ? t("nav.studentProfile")
      : t("nav.dashboard");
  const adminName = user.fullName || "Platform Administrator";
  const adminEmail = user.email || "";
  const adminInitials = user.initials || getInitials(adminName) || "AD";

  async function handleConfirmLogout() {
    setShowLogoutModal(false);
    await logout();
    showToast("Signed out of Admin workspace");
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
            href="/admin/dashboard"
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
            <span className={styles.adminTag}>ADMIN</span>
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

        <nav className={styles.sidebarNavigation} aria-label="Admin navigation">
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
            <div className={styles.userAvatar}>{adminInitials}</div>

            <div className={styles.userInfo}>
              <span className={styles.userName}>{adminName}</span>
              <span className={styles.userRole}>{t("common.admin")}</span>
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
              <span>{t("nav.adminPanel")}</span>
              <span className={styles.breadcrumbDivider}>/</span>
              <strong>{currentTitle}</strong>
            </div>
          </div>

          <div className={styles.headerRight}>
            <ThemeToggle compact />
            <LanguageSwitcher compact />

            <NotificationBellLink
              href="/admin/notifications"
              label={t("nav.notifications")}
              unreadCount={unreadCount}
              className={styles.headerIconButton}
            />

            <div className={styles.headerDivider} />

            <Link href="/admin/settings" className={styles.headerProfile}>
              <div className={styles.headerAvatar}>{adminInitials}</div>

              <div className={styles.headerProfileInfo}>
                <span>{adminName}</span>
                <small>{t("common.admin")}</small>
              </div>
            </Link>
          </div>
        </header>

        <div className={styles.pageContent}>
          <div className={styles.pageInner}>{children}</div>

          <footer className={styles.adminFooter}>
            <span>{t("adminShell.footerLeft")}</span>
            <span>{t("adminShell.footerRight")}</span>
          </footer>
        </div>
      </main>

      {showLogoutModal && (
        <LogoutConfirmModal
          title={t("adminShell.logoutTitle")}
          subtitle={t("adminShell.logoutSub")}
          signedInLabel={t("adminShell.signedInAs")}
          email={adminEmail}
          onCancel={() => setShowLogoutModal(false)}
          onConfirm={handleConfirmLogout}
        />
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
