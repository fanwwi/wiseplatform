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
import { mentorsApi } from "../../../lib/services/mentorsApi";
import LanguageSwitcher from "../../../components/common/LanguageSwitcher";
import ThemeToggle from "../../../components/common/ThemeToggle";
import NotificationBellLink from "../../../components/common/NotificationBellLink";
import LogoutConfirmModal from "../../../components/common/LogoutConfirmModal";
import { useUnreadNotifications } from "../../../hooks/useUnreadNotifications";
import { useLanguage } from "../../../i18n/LanguageContext";

const routeTitleKeys = {
  "/mentor/dashboard": "nav.dashboard",
  "/mentor/students": "nav.myStudents",
  "/mentor/assignments": "nav.assignmentsReviews",
  "/mentor/goals": "nav.goalsPlans",
  "/mentor/resources": "nav.resources",
  "/mentor/lessons": "nav.lessons",
  "/mentor/deadlines": "nav.deadlines",
  "/mentor/meetings": "nav.meetings",
  "/mentor/requests": "nav.studentRequests",
  "/mentor/notifications": "nav.notifications",
  "/mentor/statistics": "nav.statistics",
  "/mentor/archive": "nav.archive",
  "/profile/mentor": "nav.myProfileSettings",
};

export default function MentorShell({ children }) {
  return (
    <Suspense fallback={null}>
      <MentorShellContent>{children}</MentorShellContent>
    </Suspense>
  );
}

function MentorShellContent({ children }) {
  const pathname = usePathname();
  const router = useRouter();
  const { toast, showToast } = useToast();
  const { user, isAuthenticated, isLoading, logout, getCurrentUser } = useAuth();
  const { t, tr } = useLanguage();

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const [activating, setActivating] = useState(false);
  const [activationError, setActivationError] = useState("");

  const isPendingMentor =
    Boolean(user) &&
    user.role === ROLES.MENTOR &&
    (user.mentorStatus === "PENDING" || user.mentorProfile?.status === "PENDING");

  const unreadCount = useUnreadNotifications({
    enabled: Boolean(isAuthenticated && user?.role === ROLES.MENTOR && !isPendingMentor),
    resetKey: pathname,
  });

  useEffect(() => {
    if (isLoading) return;
    if (!isAuthenticated || !user) {
      router.replace("/login");
      return;
    }
    if (user.role !== ROLES.MENTOR) {
      router.replace(getHomeDashboardForRole(user.role));
    }
  }, [isLoading, isAuthenticated, user, router]);

  if (isLoading || !isAuthenticated || !user || user.role !== ROLES.MENTOR) {
    return null;
  }

  async function handleConfirmActivation() {
    setActivating(true);
    setActivationError("");
    try {
      await mentorsApi.activateSelf();
      await getCurrentUser({ skipAuthRefresh: true });
      showToast(
        tr(
          "Your mentor profile is now active!",
          "Ваш профиль ментора успешно активирован!",
        ),
      );
    } catch (err) {
      setActivationError(
        err instanceof Error
          ? err.message
          : tr(
              "Failed to activate mentor profile.",
              "Не удалось активировать профиль ментора.",
            ),
      );
    } finally {
      setActivating(false);
    }
  }

  if (isPendingMentor) {
    return (
      <div
        className={styles.modalOverlay}
        role="dialog"
        aria-modal="true"
        aria-labelledby="mentor-activation-title"
        style={{ zIndex: 1200 }}
      >
        <div className={styles.modal} style={{ maxWidth: 500 }}>
          <div className={styles.modalHeader}>
            <div>
              <h2 id="mentor-activation-title">
                {tr("Activate Your Mentor Profile", "Активируйте профиль ментора")}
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
                `Hello, ${user.fullName || user.email}. Your mentor account is currently PENDING activation. Confirm below to activate your Mentor Workspace.`,
                `Здравствуйте, ${user.fullName || user.email}. Ваш аккаунт ментора ожидает активации (PENDING). Подтвердите ниже, чтобы войти в кабинет ментора.`,
              )}
            </div>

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
      title: tr("MENTOR WORKSPACE", "КАБИНЕТ МЕНТОРА"),
      items: [
        { label: t("nav.dashboard"), href: "/mentor/dashboard", icon: LayoutDashboard },
        { label: t("nav.myStudents"), href: "/mentor/students", icon: Users },
        { label: t("nav.assignmentsReviews"), href: "/mentor/assignments", icon: ClipboardList },
        { label: t("nav.goalsPlans"), href: "/mentor/goals", icon: Target },
        { label: t("nav.resources"), href: "/mentor/resources", icon: BookOpen },
        { label: tr("Video Lessons", "Видеоуроки"), href: "/mentor/lessons", icon: PlayCircle },
        { label: t("nav.deadlines"), href: "/mentor/deadlines", icon: CalendarClock },
        { label: tr("Meetings", "Встречи"), href: "/mentor/meetings", icon: CalendarClock },
        { label: tr("Student Requests", "Запросы студентов"), href: "/mentor/requests", icon: Send },
      ],
    },
    {
      title: t("nav.account"),
      items: [
        { label: t("nav.notifications"), href: "/mentor/notifications", icon: Bell },
        { label: tr("Statistics", "Статистика"), href: "/mentor/statistics", icon: BarChart3 },
        { label: t("nav.archive") === "nav.archive" ? "Archive" : t("nav.archive"), href: "/mentor/archive", icon: Archive },
        { label: t("nav.myProfileSettings"), href: "/profile/mentor", icon: UserRound },
      ],
    },
  ];

  const currentTitle =
    routeTitleKeys[pathname] === "nav.studentRequests"
      ? tr("Student Requests", "Запросы студентов")
      : routeTitleKeys[pathname]
        ? t(routeTitleKeys[pathname])
        : pathname.startsWith("/mentor/students/")
          ? t("nav.assignedStudentProfile")
          : t("nav.dashboard");

  const mentorName = user.fullName || user.email || tr("Mentor", "Ментор");
  const mentorSub = user.email || tr("Mentor", "Ментор");
  const initials = user.initials || getInitials(mentorName) || "MN";

  async function handleConfirmLogout() {
    setShowLogoutModal(false);
    await logout();
    showToast(tr("Signed out of Mentor workspace", "Вы вышли из кабинета ментора"));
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
            href="/mentor/dashboard"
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
            <span className={styles.adminTag}>MENTOR</span>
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

        <nav className={styles.sidebarNavigation} aria-label="Mentor navigation">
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
                      {active && <ChevronRight size={15} className={styles.navArrow} />}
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
              <span className={styles.userName}>{mentorName}</span>
              <span className={styles.userRole}>{mentorSub}</span>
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
              <span>{tr("Mentor Workspace", "Кабинет ментора")}</span>
              <span className={styles.breadcrumbDivider}>/</span>
              <strong>{currentTitle}</strong>
            </div>
          </div>

          <div className={styles.headerRight}>
            <ThemeToggle compact />
            <LanguageSwitcher compact />

            <NotificationBellLink
              href="/mentor/notifications"
              label={t("nav.notifications")}
              unreadCount={unreadCount}
              className={styles.headerIconButton}
            />

            <div className={styles.headerDivider} />

            <Link href="/profile/mentor" className={styles.headerProfile}>
              <div className={styles.headerAvatar}>{initials}</div>
              <div className={styles.headerProfileInfo}>
                <span>{mentorName}</span>
                <small>{tr("Mentor", "Ментор")}</small>
              </div>
            </Link>
          </div>
        </header>

        <div className={styles.pageContent}>
          <div className={styles.pageInner}>{children}</div>

          <footer className={styles.adminFooter}>
            <span>{tr("WISE Admissions Platform — Mentor Workspace", "WISE — Кабинет ментора")}</span>
            <span>{t("common.allRightsReserved")}</span>
          </footer>
        </div>
      </main>

      {showLogoutModal && (
        <LogoutConfirmModal
          title={tr("Sign Out of Mentor Workspace?", "Выйти из кабинета ментора?")}
          subtitle={tr("You will need to sign in again to access your assigned students.", "Для повторного доступа потребуется снова войти в систему.")}
          signedInLabel={tr("Signed in as", "Вы вошли как")}
          email={mentorSub}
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
