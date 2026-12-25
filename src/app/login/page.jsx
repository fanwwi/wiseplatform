"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import styles from "./Login.module.css";
import { useAuth } from "../providers/AuthProvider";
import { getHomeDashboardForRole } from "../admin/context/permissions";
import LanguageSwitcher from "../../components/common/LanguageSwitcher";
import { useLanguage } from "../../i18n/LanguageContext";

function ArrowIcon() {
  return (
    <svg
      width="19"
      height="19"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M5 12h14M12 5l7 7-7 7"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function MailIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect
        x="3"
        y="5"
        width="18"
        height="14"
        rx="3"
        stroke="currentColor"
        strokeWidth="1.6"
      />
      <path
        d="m4 7 8 6 8-6"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function LockIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect
        x="4"
        y="10"
        width="16"
        height="11"
        rx="3"
        stroke="currentColor"
        strokeWidth="1.6"
      />
      <path
        d="M8 10V7a4 4 0 0 1 8 0v3"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <path
        d="M12 14v3"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

function EyeIcon({ visible }) {
  return visible ? (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M2.5 12s3.5-7 9.5-7 9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7Z"
        stroke="currentColor"
        strokeWidth="1.6"
      />
      <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  ) : (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M3 3 21 21M10.6 10.6a2 2 0 0 0 2.8 2.8"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <path
        d="M9.9 5.2A9.5 9.5 0 0 1 12 5c6 0 9.5 7 9.5 7a15 15 0 0 1-3.1 3.8M6.2 6.2C3.8 7.8 2.5 12 2.5 12s3.5 7 9.5 7c1.2 0 2.3-.3 3.3-.7"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="m5 12 4 4L19 6"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function LoginPage() {
  const router = useRouter();
  const { login, user, isAuthenticated, isLoading } = useAuth();
  const { t, tr, translateStatus } = useLanguage();
  const [showPassword, setShowPassword] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isLoading && isAuthenticated && user?.role) {
      const target = getHomeDashboardForRole(user.role);
      if (target && target !== "/login") {
        router.replace(target);
      }
    }
  }, [isLoading, isAuthenticated, user, router]);

  async function handleSubmit(e) {
    e.preventDefault();

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setError(t("login.errMissing"));
      return;
    }

    setError("");
    setIsSubmitting(true);

    try {
      const result = await login(trimmedEmail, password);
      if (!result.ok || !result.user) {
        setError(
          result.error ||
            tr("Invalid email or password.", "Неверный email или пароль."),
        );
        return;
      }

      const target = getHomeDashboardForRole(result.user.role);
      if (target && target !== "/login") {
        router.replace(target);
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className={styles.page}>
      <section className={styles.left}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            width: "100%",
          }}
        >
          <Link href="/" className={styles.logo}>
            <img src="/assets/logo2.png" alt="WISE" />
          </Link>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <LanguageSwitcher />
          </div>
        </div>

        <div className={styles.formWrapper}>
          <div className={styles.heading}>
            <span className={styles.eyebrow}>{t("login.eyebrow")}</span>

            <h1>
              {t("login.welcome1")}
              <br />
              <span>{t("login.welcome2")}</span>
            </h1>

            <p>{t("login.subtitle")}</p>
          </div>

          <form className={styles.form} onSubmit={handleSubmit}>
            <div className={styles.field}>
              <label htmlFor="email">{t("login.emailLabel")}</label>

              <div className={styles.inputWrapper}>
                <MailIcon />

                <input
                  id="email"
                  type="email"
                  placeholder={t("login.emailPlaceholder")}
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setError("");
                  }}
                  autoComplete="username"
                  required
                />
              </div>
            </div>

            <div className={styles.field}>
              <label htmlFor="password">{t("login.passwordLabel")}</label>

              <div className={styles.inputWrapper}>
                <LockIcon />

                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  placeholder={t("login.passwordPlaceholder")}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setError("");
                  }}
                  autoComplete="current-password"
                  required
                />

                <button
                  type="button"
                  className={styles.passwordToggle}
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={
                    showPassword
                      ? tr("Hide password", "Скрыть пароль")
                      : tr("Show password", "Показать пароль")
                  }
                  aria-pressed={showPassword}
                >
                  <EyeIcon visible={showPassword} />
                </button>
              </div>
            </div>

            {error && (
              <p className={styles.error} role="alert">
                {error}
              </p>
            )}

            <button
              type="submit"
              className={styles.submit}
              disabled={isSubmitting || isLoading}
            >
              <span>
                {isSubmitting ? `${t("login.submit")}...` : t("login.submit")}
              </span>
              <ArrowIcon />
            </button>
          </form>

          <div className={styles.accessNote}>
            <div className={styles.accessIcon}>
              <LockIcon />
            </div>

            <div>
              <p>{t("login.accessNote")}</p>
            </div>
          </div>
        </div>

        <div
          className={styles.copyright}
          style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}
        >
          <span>{t("common.allRightsReserved")}</span>
          <span aria-hidden="true" style={{ opacity: 0.4 }}>·</span>
          <Link href="/terms" style={{ color: "inherit", textDecoration: "underline" }}>
            {t("home.footerTerms")}
          </Link>
          <Link href="/privacy" style={{ color: "inherit", textDecoration: "underline" }}>
            {t("home.footerPrivacy")}
          </Link>
        </div>
      </section>

      <section className={styles.right}>
        <div className={styles.backgroundShape} />
        <div className={styles.backgroundShapeTwo} />

        <div className={styles.visualContent}>
          <div className={styles.visualLabel}>
            <span className={styles.labelDot} />
            {t("login.visualEyebrow")}
          </div>

          <h2>
            {t("login.visualTitle1")}
            <br />
            <span>{t("login.visualTitle2")}</span>
          </h2>

          <p className={styles.visualDescription}>{t("login.visualDesc")}</p>

          <div className={styles.preview}>
            <div className={styles.previewTop}>
              <div>
                <span className={styles.previewCaption}>
                  {t("login.previewCaption")}
                </span>
                <h3>{t("login.previewTitle")}</h3>
              </div>

              <div className={styles.previewIcon}>
                <ArrowIcon />
              </div>
            </div>

            <div className={styles.progressInfo}>
              <span>{t("login.appProgress")}</span>
              <strong>68%</strong>
            </div>

            <div className={styles.progressTrack}>
              <div className={styles.progressValue} />
            </div>

            <div className={styles.previewTasks}>
              <div className={styles.task}>
                <div className={styles.taskIcon}>
                  <CheckIcon />
                </div>
                <div>
                  <strong>{t("login.task1")}</strong>
                  <span>{translateStatus("Completed")}</span>
                </div>
                <span className={styles.completed}>{t("login.done")}</span>
              </div>

              <div className={styles.task}>
                <div className={styles.taskIcon}>
                  <CheckIcon />
                </div>
                <div>
                  <strong>{t("login.task2")}</strong>
                  <span>{translateStatus("In progress")}</span>
                </div>
                <span className={styles.inProgress}>
                  {translateStatus("Active")}
                </span>
              </div>

              <div className={styles.task}>
                <div className={styles.taskIcon}>
                  <ArrowIcon />
                </div>
                <div>
                  <strong>{t("login.task3")}</strong>
                  <span>{t("login.nextStep")}</span>
                </div>
              </div>
            </div>
          </div>

          <div className={styles.bottomNote}>
            <div className={styles.bottomIcon}>
              <CheckIcon />
            </div>

            <span>{t("login.bottomNote")}</span>
          </div>
        </div>

        <div className={styles.rightFooter}>
          <span>{t("login.rightFooter1")}</span>
          <span>{t("login.rightFooter2")}</span>
        </div>
      </section>
    </main>
  );
}
