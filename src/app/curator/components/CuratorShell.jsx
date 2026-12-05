"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import {
  LayoutDashboard,
  Users,
  ClipboardList,
  Target,
  CalendarClock,
  Bell,
  UserRound,
  LogOut,
  X,
  ChevronRight,
  Menu,
  CheckCircle2,
  ShieldCheck,
} from "lucide-react";

import styles from "../../admin/Admin.module.css";
import { getInitials, useAdmin } from "../../admin/context/AdminContext";
import { getHomeDashboardForRole, ROLES } from "../../admin/context/permissions";
import { useAuth } from "../../providers/AuthProvider";
import LanguageSwitcher from "../../../components/common/LanguageSwitcher";
import { useLanguage } from "../../../i18n/LanguageContext";

const routeTitleKeys = {
  "/curator/dashboard": "nav.dashboard",
  "/curator/students": "nav.myStudents",
  "/curator/assignments": "nav.assignmentsReviews",
  "/curator/goals": "nav.goalsPlans",
  "/curator/deadlines": "nav.deadlines",
  "/curator/notifications": "nav.notifications",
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
  const {
    students,
    assignments,
    deadlines,
    notifications,
    toast,
    showToast,
    currentCurator,
  } = useAdmin();
  const { user, isAuthenticated, isLoading, logout } = useAuth();
  const { t } = useLanguage();

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [showLogoutModal, setShowLogoutModal] = useState(false);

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

  const myStudents = useMemo(() => {
    if (!currentCurator) return [];
    return students.filter((s) => s.curatorId === currentCurator.id);
  }, [students, currentCurator]);

  const myStudentIds = useMemo(
    () => new Set(myStudents.map((s) => s.id)),
    [myStudents],
  );

  const myPendingReviewsCount = useMemo(
    () =>
      assignments.filter(
        (a) =>
          !a.archived &&
          (a.curatorId === currentCurator?.id ||
            myStudentIds.has(a.studentId)) &&
          ["Submitted", "Under Review", "Revision Required"].includes(a.status),
      ).length,
    [assignments, currentCurator, myStudentIds],
  );

  const myOverdueCount = useMemo(
    () =>
      assignments.filter(
        (a) =>
          !a.archived &&
          a.status === "Overdue" &&
          (a.curatorId === currentCurator?.id ||
            myStudentIds.has(a.studentId)),
      ).length,
    [assignments, currentCurator, myStudentIds],
  );

  const myUpcomingDeadlinesCount = useMemo(
    () =>
      deadlines.filter((d) => !d.completed && myStudentIds.has(d.studentId))
        .length,
    [deadlines, myStudentIds],
  );

  const myUnreadNotificationsCount = useMemo(
    () =>
      notifications.filter(
        (n) =>
          !n.read &&
          (n.targetRole === "Curator" ||
            n.curatorId === currentCurator?.id ||
            (n.studentId && myStudentIds.has(n.studentId))),
      ).length,
    [notifications, currentCurator, myStudentIds],
  );

  if (
    isLoading ||
    !isAuthenticated ||
    !user ||
    user.role !== ROLES.CURATOR ||
    !currentCurator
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
          badge: myStudents.filter((s) => s.status === "Active").length || null,
        },
        {
          label: t("nav.assignmentsReviews"),
          href: "/curator/assignments",
          icon: ClipboardList,
          badge: myPendingReviewsCount + myOverdueCount || null,
          urgent: myOverdueCount > 0,
        },
        {
          label: t("nav.goalsPlans"),
          href: "/curator/goals",
          icon: Target,
        },
        {
          label: t("nav.deadlines"),
          href: "/curator/deadlines",
          icon: CalendarClock,
          badge: myUpcomingDeadlinesCount || null,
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
          badge: myUnreadNotificationsCount || null,
          urgent: myUnreadNotificationsCount > 0,
        },
        {
          label: t("nav.myProfileSettings"),
          href: "/profile/curator",
          icon: UserRound,
        },
      ],
    },
  ];

  const currentTitle = routeTitleKeys[pathname]
    ? t(routeTitleKeys[pathname])
    : pathname.startsWith("/curator/students/")
      ? t("nav.assignedStudentProfile")
      : t("nav.dashboard");

  const initials = currentCurator.initials || getInitials(currentCurator.name);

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
              <span className={styles.userName}>{currentCurator.name}</span>
              <span className={styles.userRole}>
                {currentCurator.specialization}
              </span>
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
            <LanguageSwitcher compact />

            <Link
              href="/curator/notifications"
              className={styles.headerIconButton}
              aria-label={t("nav.notifications")}
              title={t("nav.notifications")}
            >
              <Bell size={19} />
              {myUnreadNotificationsCount > 0 && (
                <span className={styles.notificationDot} />
              )}
            </Link>

            <div className={styles.headerDivider} />

            <Link href="/profile/curator" className={styles.headerProfile}>
              <div className={styles.headerAvatar}>{initials}</div>

              <div className={styles.headerProfileInfo}>
                <span>{currentCurator.name}</span>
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
                {t("curatorShell.signedInAs")} {currentCurator.email}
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
