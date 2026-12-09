"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import {
  LayoutDashboard,
  Users,
  UserCheck,
  ClipboardList,
  Target,
  BookOpen,
  CalendarClock,
  Bell,
  BarChart3,
  Settings,
  Archive,
  LogOut,
  X,
  ChevronRight,
  Menu,
  CheckCircle2,
  ShieldCheck,
} from "lucide-react";

import styles from "../Admin.module.css";
import { getInitials } from "../../../lib/formatters";
import { useToast } from "../../providers/ToastProvider";
import { notificationsApi } from "../../../lib/services/notificationsApi";
import { getHomeDashboardForRole, ROLES } from "../context/permissions";
import { useAuth } from "../../providers/AuthProvider";
import LanguageSwitcher from "../../../components/common/LanguageSwitcher";
import ThemeToggle from "../../../components/common/ThemeToggle";
import { useLanguage } from "../../../i18n/LanguageContext";

const routeTitleKeys = {
  "/admin/dashboard": "nav.dashboard",
  "/admin/students": "nav.students",
  "/admin/curators": "nav.curators",
  "/admin/assignments": "nav.assignments",
  "/admin/goals": "nav.goalsPlans",
  "/admin/resources": "nav.resources",
  "/admin/deadlines": "nav.deadlines",
  "/admin/notifications": "nav.notifications",
  "/admin/reports": "nav.reports",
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
  const { t } = useLanguage();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    if (!isAuthenticated || user?.role !== ROLES.ADMIN) return;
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
          label: t("nav.resources"),
          href: "/admin/resources",
          icon: BookOpen,
        },
        {
          label: t("nav.deadlines"),
          href: "/admin/deadlines",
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

            <Link
              href="/admin/notifications"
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
        <div
          className={styles.modalOverlay}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setShowLogoutModal(false);
          }}
        >
          <div className={styles.modal} style={{ maxWidth: 420 }}>
            <div className={styles.modalHeader}>
              <div>
                <h2>{t("adminShell.logoutTitle")}</h2>
                <p>{t("adminShell.logoutSub")}</p>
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
                {t("adminShell.signedInAs")} {adminEmail}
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
