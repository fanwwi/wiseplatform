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
  LogOut,
  X,
  ChevronRight,
  Menu,
  CheckCircle2,
  ShieldCheck,
} from "lucide-react";

import styles from "../Admin.module.css";
import { getInitials, useAdmin } from "../context/AdminContext";
import { getHomeDashboardForRole, ROLES } from "../context/permissions";

const routeTitles = {
  "/admin/dashboard": "Dashboard",
  "/admin/students": "Students",
  "/admin/curators": "Curators",
  "/admin/assignments": "Assignments",
  "/admin/goals": "Goals & Plans",
  "/admin/resources": "Resources",
  "/admin/deadlines": "Deadlines",
  "/admin/notifications": "Notifications",
  "/admin/reports": "Reports",
  "/admin/settings": "Settings",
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
  const {
    metrics,
    settings,
    toast,
    showToast,
    authSession,
    authReady,
    ensureWorkspaceSession,
    logout,
  } = useAdmin();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [showLogoutModal, setShowLogoutModal] = useState(false);

  useEffect(() => {
    if (!authReady) return;
    const session = authSession || ensureWorkspaceSession(ROLES.ADMIN);
    if (session && session.role !== ROLES.ADMIN) {
      router.replace(getHomeDashboardForRole(session.role));
    }
  }, [authReady, authSession, ensureWorkspaceSession, router]);

  if (!authReady || (authSession && authSession.role !== ROLES.ADMIN)) {
    return null;
  }

  const navGroups = [
    {
      title: "OVERVIEW",
      items: [
        {
          label: "Dashboard",
          href: "/admin/dashboard",
          icon: LayoutDashboard,
        },
        {
          label: "Students",
          href: "/admin/students",
          icon: Users,
          badge:
            metrics.studentsWithoutCuratorCount > 0
              ? metrics.studentsWithoutCuratorCount
              : null,
          urgent: metrics.studentsWithoutCuratorCount > 0,
        },
        {
          label: "Curators",
          href: "/admin/curators",
          icon: UserCheck,
        },
      ],
    },
    {
      title: "ACADEMIC OPERATIONS",
      items: [
        {
          label: "Assignments",
          href: "/admin/assignments",
          icon: ClipboardList,
          badge:
            metrics.pendingAssignmentsCount + metrics.overdueAssignmentsCount ||
            null,
          urgent: metrics.overdueAssignmentsCount > 0,
        },
        {
          label: "Goals & Plans",
          href: "/admin/goals",
          icon: Target,
        },
        {
          label: "Resources",
          href: "/admin/resources",
          icon: BookOpen,
        },
        {
          label: "Deadlines",
          href: "/admin/deadlines",
          icon: CalendarClock,
          badge: metrics.upcomingDeadlinesCount || null,
        },
      ],
    },
    {
      title: "SYSTEM & INSIGHTS",
      items: [
        {
          label: "Notifications",
          href: "/admin/notifications",
          icon: Bell,
          badge: metrics.unreadNotificationsCount || null,
          urgent: metrics.unreadNotificationsCount > 0,
        },
        {
          label: "Reports",
          href: "/admin/reports",
          icon: BarChart3,
        },
        {
          label: "Settings",
          href: "/admin/settings",
          icon: Settings,
        },
      ],
    },
  ];

  const currentTitle =
    routeTitles[pathname] ||
    (pathname.startsWith("/admin/students/") ? "Student Profile" : "Dashboard");
  const adminInitials = getInitials(settings.adminName) || "AD";

  function handleConfirmLogout() {
    setShowLogoutModal(false);
    logout();
    showToast("Signed out of Admin workspace");
    router.push("/login");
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
              <span className={styles.userName}>{settings.adminName}</span>
              <span className={styles.userRole}>{settings.adminRole}</span>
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
              <span>Admin Panel</span>
              <span className={styles.breadcrumbDivider}>/</span>
              <strong>{currentTitle}</strong>
            </div>
          </div>

          <div className={styles.headerRight}>
            <Link
              href="/admin/notifications"
              className={styles.headerIconButton}
              aria-label="Notifications"
              title="Notifications"
            >
              <Bell size={19} />
              {metrics.unreadNotificationsCount > 0 && (
                <span className={styles.notificationDot} />
              )}
            </Link>

            <div className={styles.headerDivider} />

            <Link href="/admin/settings" className={styles.headerProfile}>
              <div className={styles.headerAvatar}>{adminInitials}</div>

              <div className={styles.headerProfileInfo}>
                <span>{settings.adminName}</span>
                <small>{settings.adminRole}</small>
              </div>
            </Link>
          </div>
        </header>

        <div className={styles.pageContent}>
          <div className={styles.pageInner}>{children}</div>

          <footer className={styles.adminFooter}>
            <span>© 2026 WISE Admin Panel. All rights reserved.</span>
            <span>Operations &amp; Admissions Control Center</span>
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
                <h2>Log out of Admin Panel?</h2>
                <p>You will be redirected to the WISE login page.</p>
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
              <span>Signed in as {settings.adminEmail}</span>
            </div>

            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setShowLogoutModal(false)}
              >
                Stay signed in
              </button>
              <button
                type="button"
                className={styles.primaryButton}
                style={{ background: "#dc5252" }}
                onClick={handleConfirmLogout}
              >
                <LogOut size={16} />
                Log out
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
