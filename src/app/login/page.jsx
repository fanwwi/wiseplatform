"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import styles from "./Login.module.css";
import { useAdmin } from "../admin/context/AdminContext";
import { getHomeDashboardForRole, ROLES } from "../admin/context/permissions";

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
  const { loginWithEmail, loginWithRole } = useAdmin();
  const [showPassword, setShowPassword] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  function handleSubmit(e) {
    e.preventDefault();

    if (!email.trim() || !password) {
      setError("Please enter your email and password.");
      return;
    }

    const result = loginWithEmail(email);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    router.push(getHomeDashboardForRole(result.session.role));
  }

  function handleDemoSignIn(role, id = "") {
    const session = loginWithRole(role, id);
    if (session) {
      router.push(getHomeDashboardForRole(session.role));
    }
  }

  return (
    <main className={styles.page}>
      <section className={styles.left}>
        <Link href="/" className={styles.logo}>
          <img src="/assets/logo2.png" alt="WISE" />
        </Link>

        <div className={styles.formWrapper}>
          <div className={styles.heading}>
            <span className={styles.eyebrow}>STUDENT PORTAL</span>

            <h1>
              Welcome
              <br />
              <span>back.</span>
            </h1>

            <p>Sign in to continue your journey towards global education.</p>
          </div>

          <form className={styles.form} onSubmit={handleSubmit}>
            <div className={styles.field}>
              <label htmlFor="email">Email address</label>

              <div className={styles.inputWrapper}>
                <MailIcon />

                <input
                  id="email"
                  type="email"
                  placeholder="Enter your email address"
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
              <label htmlFor="password">Password</label>

              <div className={styles.inputWrapper}>
                <LockIcon />

                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  placeholder="Enter your password"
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
                  aria-label={showPassword ? "Hide password" : "Show password"}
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

            <button type="submit" className={styles.submit}>
              <span>Log in to your account</span>
              <ArrowIcon />
            </button>
          </form>

          <div className={styles.accessNote}>
            <div className={styles.accessIcon}>
              <LockIcon />
            </div>

            <div>
              <p>
                Your account is provided by your WISE administrator. Contact your
                curator if you need assistance accessing your account.
              </p>
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  gap: 6,
                  marginTop: 10,
                }}
              >
                <button
                  type="button"
                  onClick={() => handleDemoSignIn(ROLES.ADMIN)}
                  style={{
                    padding: "5px 9px",
                    borderRadius: 6,
                    border: "1px solid #d7e3f7",
                    background: "#ffffff",
                    color: "#172b4d",
                    fontSize: 11.5,
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  Admin (admin@wise.edu)
                </button>
                <button
                  type="button"
                  onClick={() => handleDemoSignIn(ROLES.CURATOR, "cur-1")}
                  style={{
                    padding: "5px 9px",
                    borderRadius: 6,
                    border: "1px solid #d7e3f7",
                    background: "#ffffff",
                    color: "#1769ea",
                    fontSize: 11.5,
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  Curator: Sarah Johnson
                </button>
                <button
                  type="button"
                  onClick={() => handleDemoSignIn(ROLES.CURATOR, "cur-2")}
                  style={{
                    padding: "5px 9px",
                    borderRadius: 6,
                    border: "1px solid #d7e3f7",
                    background: "#ffffff",
                    color: "#1769ea",
                    fontSize: 11.5,
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  Curator: Michael Brown
                </button>
                <button
                  type="button"
                  onClick={() => handleDemoSignIn(ROLES.STUDENT, "stu-1")}
                  style={{
                    padding: "5px 9px",
                    borderRadius: 6,
                    border: "1px solid #d7e3f7",
                    background: "#ffffff",
                    color: "#199565",
                    fontSize: 11.5,
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  Student: Alex Morgan
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className={styles.copyright}>
          © 2026 WISE. All rights reserved.
        </div>
      </section>

      <section className={styles.right}>
        <div className={styles.backgroundShape} />
        <div className={styles.backgroundShapeTwo} />

        <div className={styles.visualContent}>
          <div className={styles.visualLabel}>
            <span className={styles.labelDot} />
            YOUR FUTURE STARTS HERE
          </div>

          <h2>
            Think bigger.
            <br />
            <span>Go further.</span>
          </h2>

          <p className={styles.visualDescription}>
            Everything you need to navigate your university admission journey —
            all in one place.
          </p>

          <div className={styles.preview}>
            <div className={styles.previewTop}>
              <div>
                <span className={styles.previewCaption}>
                  YOUR ADMISSION JOURNEY
                </span>
                <h3>Stay on track.</h3>
              </div>

              <div className={styles.previewIcon}>
                <ArrowIcon />
              </div>
            </div>

            <div className={styles.progressInfo}>
              <span>Application progress</span>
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
                  <strong>Build your profile</strong>
                  <span>Completed</span>
                </div>
                <span className={styles.completed}>Done</span>
              </div>

              <div className={styles.task}>
                <div className={styles.taskIcon}>
                  <CheckIcon />
                </div>
                <div>
                  <strong>University shortlist</strong>
                  <span>In progress</span>
                </div>
                <span className={styles.inProgress}>Active</span>
              </div>

              <div className={styles.task}>
                <div className={styles.taskIcon}>
                  <ArrowIcon />
                </div>
                <div>
                  <strong>Personal statement</strong>
                  <span>Next step</span>
                </div>
              </div>
            </div>
          </div>

          <div className={styles.bottomNote}>
            <div className={styles.bottomIcon}>
              <CheckIcon />
            </div>

            <span>
              One platform. A personalized path. A world of opportunities.
            </span>
          </div>
        </div>

        <div className={styles.rightFooter}>
          <span>WISE — World-class opportunities.</span>
          <span>Built for your future.</span>
        </div>
      </section>
    </main>
  );
}
