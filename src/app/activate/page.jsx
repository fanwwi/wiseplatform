"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import styles from "./Activate.module.css";
import LanguageSwitcher from "../../components/common/LanguageSwitcher";
import { useLanguage } from "../../i18n/LanguageContext";
import { invitationsApi } from "../../lib/services/invitationsApi";

function ArrowIcon() {
  return (
    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden="true">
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

function ShieldIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12 3 5 6v6c0 4.5 3 8 7 9 4-1 7-4.5 7-9V6l-7-3Z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="m9.2 12.2 2 2 3.8-4"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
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
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function AlertIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.7" />
      <path
        d="M12 8v5"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <circle cx="12" cy="16.2" r="0.9" fill="currentColor" />
    </svg>
  );
}

function deriveInitials(name, email) {
  const source = (name || email || "ST").trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export default function ActivateAccountPage() {
  return (
    <Suspense fallback={null}>
      <ActivateAccountContent />
    </Suspense>
  );
}

function ActivateAccountContent() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token") || "";
  const { t, tr, lang } = useLanguage();

  const [verifying, setVerifying] = useState(true);
  const [inviteInfo, setInviteInfo] = useState(null);
  const [verifyError, setVerifyError] = useState("");

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [activated, setActivated] = useState(false);

  useEffect(() => {
    let active = true;
    async function verify() {
      if (!token) {
        if (active) {
          setVerifyError(
            tr(
              "No invitation token was provided in the link.",
              "В ссылке отсутствует токен приглашения.",
            ),
          );
          setVerifying(false);
        }
        return;
      }

      setVerifying(true);
      setVerifyError("");
      try {
        const result = await invitationsApi.verifyToken(token);
        if (active) {
          setInviteInfo(result);
        }
      } catch (err) {
        if (active) {
          setVerifyError(
            err instanceof Error
              ? err.message
              : tr(
                  "This invitation link is invalid, revoked, or expired.",
                  "Ссылка приглашения недействительна, отозвана или истекла.",
                ),
          );
        }
      } finally {
        if (active) {
          setVerifying(false);
        }
      }
    }
    void verify();
    return () => {
      active = false;
    };
  }, [token, tr]);

  const passwordChecks = useMemo(
    () => ({
      length: password.length >= 10,
      upper: /[A-Z]/.test(password),
      lower: /[a-z]/.test(password),
      digit: /\d/.test(password),
    }),
    [password],
  );

  const passwordsEntered = confirmPassword.length > 0;
  const passwordsMatch = password === confirmPassword;

  const formattedExpiry = useMemo(() => {
    const expiresAt = inviteInfo?.expiresAt;
    if (!expiresAt) return null;
    try {
      const date = new Date(expiresAt);
      if (Number.isNaN(date.getTime())) return null;
      return new Intl.DateTimeFormat(lang === "ru" ? "ru-RU" : "en-US", {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }).format(date);
    } catch {
      return null;
    }
  }, [inviteInfo, lang]);

  const onboardingProgress = verifying
    ? 25
    : verifyError
      ? 25
      : activated
        ? 100
        : 65;

  async function handleSubmit(e) {
    e.preventDefault();
    setSubmitError("");

    if (!passwordChecks.length) {
      setSubmitError(
        tr(
          "Password must be at least 10 characters long.",
          "Пароль должен содержать минимум 10 символов.",
        ),
      );
      return;
    }

    if (!passwordChecks.upper || !passwordChecks.lower || !passwordChecks.digit) {
      setSubmitError(
        tr(
          "Password must contain at least one uppercase letter, one lowercase letter, and one number.",
          "Пароль должен содержать минимум одну заглавную букву, одну строчную букву и одну цифру.",
        ),
      );
      return;
    }

    if (!passwordsMatch) {
      setSubmitError(tr("Passwords do not match.", "Пароли не совпадают."));
      return;
    }

    setSubmitting(true);
    try {
      await invitationsApi.activateAccount(token, password);
      setActivated(true);
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : tr("Could not activate account.", "Не удалось активировать аккаунт."),
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className={styles.page}>
      <section className={styles.left}>
        <div className={styles.topBar}>
          <Link href="/" className={styles.logo}>
            <img src="/assets/logo2.png" alt="WISE" />
          </Link>
          <LanguageSwitcher />
        </div>

        <div className={styles.formWrapper}>
          <div className={styles.heading}>
            <span className={styles.eyebrow}>
              <span className={styles.eyebrowDot} />
              {tr("Student Invitation", "Приглашение студента")}
            </span>

            <h1>
              {tr("Activate your", "Активируйте")}
              <br />
              <span>{tr("WISE account.", "аккаунт WISE.")}</span>
            </h1>

            {!verifying && !verifyError && !activated && (
              <p className={styles.subtitle}>
                {tr(
                  "Set a secure password below to unlock your personal admissions workspace.",
                  "Задайте надёжный пароль ниже, чтобы открыть ваш личный кабинет поступления.",
                )}
              </p>
            )}
          </div>

          {verifying ? (
            <div className={styles.statusCard}>
              <div className={styles.statusIconWrap}>
                <div className={styles.spinner} aria-hidden="true" />
              </div>
              <div>
                <h2>
                  {tr("Verifying your invitation", "Проверяем приглашение")}
                </h2>
                <p style={{ marginTop: 6 }}>
                  {tr(
                    "Please wait a moment while we validate your single-use activation link.",
                    "Подождите секунду — мы проверяем вашу одноразовую ссылку активации.",
                  )}
                </p>
              </div>
            </div>
          ) : activated ? (
            <div className={`${styles.statusCard} ${styles.statusCardSuccess}`}>
              <div className={`${styles.statusIconWrap} ${styles.statusIconSuccess}`}>
                <CheckIcon />
              </div>
              <div>
                <h2>
                  {tr("Account activated!", "Аккаунт активирован!")}
                </h2>
                <p style={{ marginTop: 8 }}>
                  {tr(
                    `Welcome to WISE${inviteInfo?.fullName ? `, ${inviteInfo.fullName}` : ""}. Your password is set and your student account is ready. Sign in using ${inviteInfo?.email || "your email"} and your new password.`,
                    `Добро пожаловать в WISE${inviteInfo?.fullName ? `, ${inviteInfo.fullName}` : ""}. Пароль установлен, и ваш аккаунт студента готов к работе. Войдите с помощью ${inviteInfo?.email || "вашего email"} и нового пароля.`,
                  )}
                </p>
              </div>
              <Link href="/login" className={styles.submit}>
                <span>{tr("Proceed to Sign In", "Перейти ко входу")}</span>
                <ArrowIcon />
              </Link>
            </div>
          ) : verifyError ? (
            <div className={`${styles.statusCard} ${styles.statusCardError}`}>
              <div className={`${styles.statusIconWrap} ${styles.statusIconError}`}>
                <AlertIcon />
              </div>
              <div>
                <h2>
                  {tr("Invitation link unavailable", "Ссылка приглашения недоступна")}
                </h2>
                <p style={{ marginTop: 8 }}>{verifyError}</p>
                <p style={{ marginTop: 10 }}>
                  {tr(
                    "Invitation links are single-use and expire automatically for your security. Contact your WISE administrator if you need a fresh invitation.",
                    "Ссылки приглашения одноразовые и автоматически истекают для вашей безопасности. Обратитесь к администратору WISE, если вам нужно новое приглашение.",
                  )}
                </p>
              </div>
              <Link href="/login" className={styles.submit}>
                <span>{tr("Back to Sign In", "Вернуться ко входу")}</span>
                <ArrowIcon />
              </Link>
            </div>
          ) : (
            <>
              <div className={styles.identityCard}>
                <div className={styles.identityAvatar}>
                  {deriveInitials(inviteInfo?.fullName, inviteInfo?.email)}
                </div>
                <div className={styles.identityMeta}>
                  <span className={styles.identityName}>
                    {inviteInfo?.fullName || tr("WISE Student", "Студент WISE")}
                  </span>
                  <span className={styles.identityEmail}>
                    {inviteInfo?.email || ""}
                  </span>
                </div>
                <span className={styles.identityBadge}>
                  <CheckIcon />
                  {tr("Verified", "Подтверждено")}
                </span>
              </div>

              <form className={styles.form} onSubmit={handleSubmit} noValidate>
                {submitError && (
                  <div className={styles.errorBanner} role="alert">
                    <AlertIcon />
                    <span>{submitError}</span>
                  </div>
                )}

                <div className={styles.field}>
                  <label htmlFor="activate-password">
                    {tr("New Password", "Новый пароль")}
                  </label>
                  <div className={styles.inputWrapper}>
                    <LockIcon />
                    <input
                      id="activate-password"
                      type={showPassword ? "text" : "password"}
                      required
                      minLength={10}
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (submitError) setSubmitError("");
                      }}
                      placeholder={tr(
                        "Create a strong password",
                        "Придумайте надёжный пароль",
                      )}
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

                <div className={styles.rulesBox} aria-label={tr("Password requirements", "Требования к паролю")}>
                  <div
                    className={`${styles.ruleItem} ${
                      passwordChecks.length ? styles.ruleItemMet : ""
                    }`}
                  >
                    <span className={styles.ruleDot}>
                      <CheckIcon />
                    </span>
                    <span>{tr("10+ characters", "От 10 символов")}</span>
                  </div>
                  <div
                    className={`${styles.ruleItem} ${
                      passwordChecks.upper ? styles.ruleItemMet : ""
                    }`}
                  >
                    <span className={styles.ruleDot}>
                      <CheckIcon />
                    </span>
                    <span>{tr("Uppercase (A–Z)", "Заглавная (A–Z)")}</span>
                  </div>
                  <div
                    className={`${styles.ruleItem} ${
                      passwordChecks.lower ? styles.ruleItemMet : ""
                    }`}
                  >
                    <span className={styles.ruleDot}>
                      <CheckIcon />
                    </span>
                    <span>{tr("Lowercase (a–z)", "Строчная (a–z)")}</span>
                  </div>
                  <div
                    className={`${styles.ruleItem} ${
                      passwordChecks.digit ? styles.ruleItemMet : ""
                    }`}
                  >
                    <span className={styles.ruleDot}>
                      <CheckIcon />
                    </span>
                    <span>{tr("Number (0–9)", "Цифра (0–9)")}</span>
                  </div>
                </div>

                <div className={styles.field}>
                  <div className={styles.fieldHeader}>
                    <label htmlFor="activate-password-confirm">
                      {tr("Confirm Password", "Подтвердите пароль")}
                    </label>
                    {passwordsEntered && (
                      <span
                        className={
                          passwordsMatch
                            ? styles.matchBadgeOk
                            : styles.matchBadgeError
                        }
                      >
                        {passwordsMatch
                          ? tr("Passwords match", "Пароли совпадают")
                          : tr("Passwords do not match", "Пароли не совпадают")}
                      </span>
                    )}
                  </div>
                  <div
                    className={`${styles.inputWrapper} ${
                      passwordsEntered && !passwordsMatch
                        ? styles.inputWrapperError
                        : ""
                    }`}
                  >
                    <LockIcon />
                    <input
                      id="activate-password-confirm"
                      type={showPassword ? "text" : "password"}
                      required
                      minLength={10}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => {
                        setConfirmPassword(e.target.value);
                        if (submitError) setSubmitError("");
                      }}
                      placeholder={tr("Repeat your password", "Повторите пароль")}
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  className={styles.submit}
                  disabled={submitting}
                >
                  <span>
                    {submitting
                      ? tr("Activating account...", "Активация аккаунта...")
                      : tr("Activate Account", "Активировать аккаунт")}
                  </span>
                  <ArrowIcon />
                </button>
              </form>

              <div className={styles.accessNote}>
                <div className={styles.accessIcon}>
                  <ShieldIcon />
                </div>
                <p>
                  {formattedExpiry
                    ? tr(
                        `This private invitation link is single-use and valid until ${formattedExpiry}. After activation, you will sign in using your email and new password.`,
                        `Эта персональная ссылка одноразовая и действует до ${formattedExpiry}. После активации вы сможете входить по email и новому паролю.`,
                      )
                    : tr(
                        "This private invitation link can only be used once. After activation, you will sign in with your email and new password.",
                        "Эта персональная ссылка может быть использована только один раз. После активации вы сможете входить по email и новому паролю.",
                      )}
                </p>
              </div>
            </>
          )}
        </div>

        <div className={styles.copyright}>{t("common.allRightsReserved")}</div>
      </section>

      <section className={styles.right}>
        <div className={styles.backgroundShape} />
        <div className={styles.backgroundShapeTwo} />

        <div className={styles.visualContent}>
          <div className={styles.visualLabel}>
            <span className={styles.labelDot} />
            {tr("Secure Onboarding", "Безопасная активация")}
          </div>

          <h2>
            {tr("Start your", "Начните свой")}
            <br />
            <span>{tr("admissions journey.", "путь поступления.")}</span>
          </h2>

          <p className={styles.visualDescription}>
            {tr(
              "Once activated, your WISE workspace brings together your curator, goals, deadlines, university shortlist, and application milestones.",
              "После активации в вашем кабинете WISE будут доступны куратор, индивидуальные цели, дедлайны, список университетов и этапы поступления.",
            )}
          </p>

          <div className={styles.preview}>
            <div className={styles.previewTop}>
              <div>
                <span className={styles.previewCaption}>
                  {tr("Account Setup", "Настройка аккаунта")}
                </span>
                <h3>{tr("Activation Checklist", "Этапы активации")}</h3>
              </div>

              <div className={styles.previewIcon}>
                <ShieldIcon />
              </div>
            </div>

            <div className={styles.progressInfo}>
              <span>{tr("Onboarding Progress", "Прогресс настройки")}</span>
              <strong>{onboardingProgress}%</strong>
            </div>

            <div className={styles.progressTrack}>
              <div
                className={styles.progressValue}
                style={{ width: `${onboardingProgress}%` }}
              />
            </div>

            <div className={styles.previewTasks}>
              <div className={styles.task}>
                <div
                  className={`${styles.taskIcon} ${
                    !verifying && !verifyError ? styles.taskIconDone : ""
                  }`}
                >
                  {verifyError ? <AlertIcon /> : <CheckIcon />}
                </div>
                <div className={styles.taskBody}>
                  <strong>
                    {tr("Verify invitation link", "Проверка приглашения")}
                  </strong>
                  <span>
                    {verifying
                      ? tr("Checking secure token...", "Проверяем токен...")
                      : verifyError
                        ? tr("Link invalid or expired", "Ссылка недействительна")
                        : tr("Invitation confirmed", "Приглашение подтверждено")}
                  </span>
                </div>
                <span
                  className={
                    verifying
                      ? styles.badgeActive
                      : verifyError
                        ? styles.badgeError
                        : styles.badgeDone
                  }
                >
                  {verifying
                    ? tr("Checking", "Проверка")
                    : verifyError
                      ? tr("Expired", "Ошибка")
                      : tr("Done", "Готово")}
                </span>
              </div>

              <div className={styles.task}>
                <div
                  className={`${styles.taskIcon} ${
                    activated
                      ? styles.taskIconDone
                      : verifying || verifyError
                        ? styles.taskIconPending
                        : ""
                  }`}
                >
                  {activated ? <CheckIcon /> : <LockIcon />}
                </div>
                <div className={styles.taskBody}>
                  <strong>
                    {tr("Create a strong password", "Установка надёжного пароля")}
                  </strong>
                  <span>
                    {activated
                      ? tr("Credentials encrypted & saved", "Пароль сохранён и защищён")
                      : tr("Minimum 10 characters", "Минимум 10 символов")}
                  </span>
                </div>
                <span
                  className={
                    activated
                      ? styles.badgeDone
                      : verifying || verifyError
                        ? styles.badgePending
                        : styles.badgeActive
                  }
                >
                  {activated
                    ? tr("Done", "Готово")
                    : verifying || verifyError
                      ? tr("Pending", "Ожидает")
                      : tr("Current", "Текущий")}
                </span>
              </div>

              <div className={styles.task}>
                <div
                  className={`${styles.taskIcon} ${
                    activated ? "" : styles.taskIconPending
                  }`}
                >
                  <ArrowIcon />
                </div>
                <div className={styles.taskBody}>
                  <strong>
                    {tr("Sign in to Student Workspace", "Вход в личный кабинет")}
                  </strong>
                  <span>
                    {activated
                      ? tr("Ready to launch", "Готово к входу")
                      : tr("Available right after activation", "Доступно сразу после активации")}
                  </span>
                </div>
                <span
                  className={
                    activated ? styles.badgeActive : styles.badgePending
                  }
                >
                  {activated ? tr("Ready", "Готово") : tr("Next", "Далее")}
                </span>
              </div>
            </div>
          </div>

          <div className={styles.bottomNote}>
            <div className={styles.bottomIcon}>
              <CheckIcon />
            </div>
            <span>
              {tr(
                "Your account is protected with Argon2 password hashing and secure HttpOnly sessions.",
                "Ваш аккаунт защищён шифрованием паролей Argon2 и безопасными HttpOnly-сессиями.",
              )}
            </span>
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
