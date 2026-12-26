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
  PlayCircle,
  Bell,
  Send,
  Archive,
  BarChart3,
  UserRound,
  LogOut,
  X,
  ChevronRight,
  Menu,
  CheckCircle2,
} from "lucide-react";

import styles from "../../admin/Admin.module.css";
import { getInitials } from "../../../lib/formatters";
import { useToast } from "../../providers/ToastProvider";
import { getHomeDashboardForRole, ROLES } from "../../admin/context/permissions";
import { useAuth } from "../../providers/AuthProvider";
import { curatorsApi } from "../../../lib/services/curatorsApi";
import LanguageSwitcher from "../../../components/common/LanguageSwitcher";
import ThemeToggle from "../../../components/common/ThemeToggle";
import NotificationBellLink from "../../../components/common/NotificationBellLink";
import LogoutConfirmModal from "../../../components/common/LogoutConfirmModal";
import { useUnreadNotifications } from "../../../hooks/useUnreadNotifications";
import { useLanguage } from "../../../i18n/LanguageContext";

const routeTitleKeys = {
  "/curator/dashboard": "nav.dashboard",
  "/curator/students": "nav.myStudents",
  "/curator/assignments": "nav.assignmentsReviews",
  "/curator/goals": "nav.goalsPlans",
  "/curator/resources": "nav.resources",
  "/curator/lessons": "nav.lessons",
  "/curator/deadlines": "nav.deadlines",
  "/curator/meetings": "nav.meetings",
  "/curator/requests": "nav.studentRequests",
  "/curator/notifications": "nav.notifications",
  "/curator/statistics": "nav.statistics",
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
  const { user, isAuthenticated, isLoading, logout, getCurrentUser } = useAuth();
  const { t, tr } = useLanguage();

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const [activating, setActivating] = useState(false);
  const [activationError, setActivationError] = useState("");
  const isPendingCurator =
    Boolean(user) &&
    user.role === ROLES.CURATOR &&
    (user.curatorStatus === "PENDING" || user.curatorProfile?.status === "PENDING");
  const unreadCount = useUnreadNotifications({
    enabled: Boolean(isAuthenticated && user?.role === ROLES.CURATOR && !isPendingCurator),
    resetKey: pathname,
  });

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

  async function handleConfirmActivation() {
    setActivating(true);
    setActivationError("");
    try {
      await curatorsApi.activateSelf();
      await getCurrentUser({ skipAuthRefresh: true });
      showToast(
        tr(
          "Your curator profile is now active!",
          "Ваш профиль куратора успешно активирован!",
        ),
      );
    } catch (err) {
      setActivationError(
        err instanceof Error
          ? err.message
          : tr(
              "Failed to activate curator profile.",
              "Не удалось активировать профиль куратора.",
            ),
      );
    } finally {
      setActivating(false);
    }
  }

  if (isPendingCurator) {
    return (
      <div
        className={styles.modalOverlay}
        style={{ zIndex: 1200 }}
      >
        <div
          className={styles.modal}
          role="dialog"
          aria-modal="true"
          aria-labelledby="curator-activation-title"
          style={{ maxWidth: 500 }}
        >
          <div className={styles.modalHeader}>
            <div>
              <h2 id="curator-activation-title">
                {tr("Activate Your Curator Profile", "Активируйте профиль куратора")}
              </h2>
              <p>
                {tr(
                  "Profile confirmation is required before accessing student records.",
                  "Требуется подтверждение профиля перед началом работы со студентами.",
                )}
              </p>
            </div>
          </div>

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 12,
              fontSize: 13.5,
              lineHeight: 1.55,
              color: "var(--wise-text-secondary)",
            }}
          >
            <div
              style={{
                padding: "12px 14px",
                borderRadius: 12,
                background: "var(--wise-warning-bg)",
                border: "1px solid var(--wise-warning-border)",
                color: "var(--wise-warning-text)",
                fontWeight: 500,
              }}
            >
              {tr(
                `Hello, ${user.fullName || user.email}. Your account status is currently PENDING. Until you confirm activation, you cannot access student rosters or receive student assignments.`,
                `Здравствуйте, ${user.fullName || user.email}. Ваш профиль сейчас находится в статусе ОЖИДАЕТ АКТИВАЦИИ (PENDING). До подтверждения активации доступ к студентам и назначениям закрыт.`,
              )}
            </div>

            <p style={{ margin: 0 }}>
              {tr(
                "By confirming activation, your curator profile will transition to ACTIVE so administrators can assign students to you and you can enter the Curator Workspace.",
                "Нажав кнопку подтверждения, вы переведёте профиль куратора в статус ACTIVE и получите доступ к рабочему пространству куратора.",
              )}
            </p>

            {activationError && (
              <div
                role="alert"
                style={{
                  padding: "10px 12px",
                  borderRadius: 10,
                  background: "var(--wise-danger-bg)",
                  border: "1px solid var(--wise-danger-border)",
                  color: "var(--wise-danger-text)",
                  fontSize: 13,
                }}
              >
                {activationError}
              </div>
            )}
          </div>

          <div className={styles.modalActions} style={{ marginTop: 18 }}>
            <button
              type="button"
              className={styles.secondaryButton}
              disabled={activating}
              onClick={async () => {
                await logout();
                router.replace("/login");
              }}
            >
              {tr("Sign Out", "Выйти")}
            </button>
            <button
              type="button"
              className={styles.primaryButton}
              disabled={activating}
              onClick={handleConfirmActivation}
            >
              <CheckCircle2 size={15} />
              {activating
                ? tr("Activating...", "Активация...")
                : tr("Confirm & Activate Profile", "Подтвердить и активировать")}
            </button>
          </div>
        </div>
      </div>
    );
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
          label: tr("Video Lessons", "Видеоуроки"),
          href: "/curator/lessons",
          icon: PlayCircle,
        },
        {
          label: t("nav.deadlines"),
          href: "/curator/deadlines",
          icon: CalendarClock,
        },
        {
          label: tr("Meetings", "Встречи"),
          href: "/curator/meetings",
          icon: CalendarClock,
        },
        {
          label: tr("Requests", "Запросы"),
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
          label: tr("Statistics", "Статистика"),
          href: "/curator/statistics",
          icon: BarChart3,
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

            <NotificationBellLink
              href="/curator/notifications"
              label={t("nav.notifications")}
              unreadCount={unreadCount}
              className={styles.headerIconButton}
            />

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
        <LogoutConfirmModal
          title={t("curatorShell.logoutTitle")}
          subtitle={t("curatorShell.logoutSub")}
          signedInLabel={t("curatorShell.signedInAs")}
          email={curatorSub}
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
