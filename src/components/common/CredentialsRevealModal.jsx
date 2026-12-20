"use client";

import { useState } from "react";
import { Check, Copy, KeyRound, ShieldAlert } from "lucide-react";

import styles from "../../app/admin/Admin.module.css";
import { Modal } from "../../app/admin/components/AdminUI";
import { useLanguage } from "../../i18n/LanguageContext";

/**
 * Displays auto-generated login credentials once after creating a Student or Curator,
 * with one-click copy and a clear screenshot/save reminder.
 */
export default function CredentialsRevealModal({ credentials, onClose }) {
  const { tr } = useLanguage();
  const [copiedKey, setCopiedKey] = useState("");

  if (!credentials) return null;

  const loginUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/login`
      : "/login";

  const roleDisplayEn =
    credentials.role === "CURATOR"
      ? "Curator"
      : credentials.role === "MENTOR"
        ? "Mentor"
        : "Student";

  const fullText = [
    `WISE Admissions Platform (${roleDisplayEn})`,
    `${tr("Name", "Имя")}: ${credentials.fullName}`,
    `Email: ${credentials.email}`,
    `${tr("Password", "Пароль")}: ${credentials.password}`,
    `${tr("Login URL", "Ссылка для входа")}: ${loginUrl}`,
  ].join("\n");

  const copyValue = async (key, text) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(""), 2200);
    } catch {
      // Fallback ignored
    }
  };

  return (
    <Modal
      onClose={onClose}
      title={tr("Account Created — Login Credentials", "Аккаунт создан — данные для входа")}
      subtitle={tr(
        "Share these login details with the user so they can sign in immediately.",
        "Передайте эти данные пользователю, чтобы он мог сразу войти в систему.",
      )}
      maxWidth={500}
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <div
          style={{
            padding: "12px 14px",
            borderRadius: 11,
            background: "var(--wise-warning-bg)",
            border: "1px solid var(--wise-warning-border)",
            color: "var(--wise-warning-text)",
            fontSize: 13,
            display: "flex",
            gap: 10,
            alignItems: "flex-start",
            lineHeight: 1.5,
          }}
        >
          <ShieldAlert size={18} style={{ flexShrink: 0, marginTop: 2 }} />
          <span>
            {tr(
              "Copy or take a screenshot of this password now. For security, it will not be displayed again after closing this window.",
              "Скопируйте или сделайте скриншот пароля сейчас. Из соображений безопасности он больше не будет показан после закрытия окна.",
            )}
          </span>
        </div>

        <div
          style={{
            padding: 16,
            borderRadius: 14,
            background: "var(--wise-info-bg)",
            border: "1px solid var(--wise-info-border)",
            display: "flex",
            flexDirection: "column",
            gap: 12,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: "var(--wise-muted)", textTransform: "uppercase" }}>
              {credentials.fullName}
            </span>
            <span className={`${styles.badge} ${styles.badgeBlue}`}>
              {credentials.role === "CURATOR"
                ? tr("Curator", "Куратор")
                : credentials.role === "MENTOR"
                  ? tr("Mentor", "Ментор")
                  : tr("Student", "Студент")}
            </span>
          </div>

          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              padding: "10px 12px",
              borderRadius: 10,
              background: "var(--wise-surface)",
              border: "1px solid var(--wise-border)",
            }}
          >
            <div>
              <div style={{ fontSize: 11, color: "var(--wise-muted)", fontWeight: 600 }}>Email</div>
              <div style={{ fontSize: 14, fontWeight: 700, color: "var(--wise-navy)", fontFamily: "monospace" }}>
                {credentials.email}
              </div>
            </div>
            <button
              type="button"
              className={styles.smallButton}
              onClick={() => copyValue("email", credentials.email)}
            >
              {copiedKey === "email" ? <Check size={13} color="var(--wise-success-text)" /> : <Copy size={13} />}
              {copiedKey === "email" ? tr("Copied", "Скопировано") : tr("Copy", "Копировать")}
            </button>
          </div>

          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              padding: "10px 12px",
              borderRadius: 10,
              background: "var(--wise-surface)",
              border: "1px solid var(--wise-border)",
            }}
          >
            <div>
              <div style={{ fontSize: 11, color: "var(--wise-muted)", fontWeight: 600, display: "flex", alignItems: "center", gap: 4 }}>
                <KeyRound size={11} />
                {tr("Generated Password", "Сгенерированный пароль")}
              </div>
              <div
                style={{
                  fontSize: 18,
                  fontWeight: 800,
                  color: "var(--wise-accent-text)",
                  fontFamily: "monospace",
                  letterSpacing: 1.2,
                  marginTop: 2,
                }}
              >
                {credentials.password}
              </div>
            </div>
            <button
              type="button"
              className={styles.smallButton}
              onClick={() => copyValue("pass", credentials.password)}
            >
              {copiedKey === "pass" ? <Check size={13} color="var(--wise-success-text)" /> : <Copy size={13} />}
              {copiedKey === "pass" ? tr("Copied", "Скопировано") : tr("Copy", "Копировать")}
            </button>
          </div>
        </div>

        <div className={styles.modalActions} style={{ marginTop: 4 }}>
          <button
            type="button"
            className={styles.primaryButton}
            onClick={() => copyValue("all", fullText)}
          >
            {copiedKey === "all" ? <Check size={15} /> : <Copy size={15} />}
            {copiedKey === "all"
              ? tr("All Credentials Copied!", "Данные скопированы!")
              : tr("Copy Full Access Details", "Скопировать все данные")}
          </button>
          <button type="button" className={styles.secondaryButton} onClick={onClose}>
            {tr("Done", "Готово")}
          </button>
        </div>
      </div>
    </Modal>
  );
}
