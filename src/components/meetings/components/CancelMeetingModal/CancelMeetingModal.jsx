"use client";

import { useState } from "react";
import { AlertTriangle, ShieldAlert } from "lucide-react";

import styles from "../../../../app/admin/Admin.module.css";
import { Modal } from "../../../../app/admin/components/AdminUI";
import { useLanguage } from "../../../../i18n/LanguageContext";
import { formatDateTime } from "../../../../lib/formatters";

const SIX_HOURS_MS = 6 * 60 * 60 * 1000;

export default function CancelMeetingModal({
  meeting,
  role = "STUDENT",
  userTz,
  busy = false,
  error = "",
  onKeep,
  onConfirm,
}) {
  const { tr, locale } = useLanguage();
  const [reason, setReason] = useState("");
  const [localError, setLocalError] = useState("");
  const [nowMs] = useState(() => Date.now());

  if (!meeting) return null;

  const isStudent = role === "STUDENT";
  const isAdmin = role === "ADMIN";
  const startMs = meeting.scheduledStartAt
    ? new Date(meeting.scheduledStartAt).getTime()
    : 0;
  const withinSixHours = startMs > 0 && startMs - nowMs < SIX_HOURS_MS;

  function handleSubmit(e) {
    e.preventDefault();
    const trimmed = reason.trim();
    if (!trimmed) {
      setLocalError(
        tr(
          "Please enter a cancellation reason before cancelling.",
          "Пожалуйста, укажите причину отмены.",
        ),
      );
      return;
    }
    setLocalError("");
    onConfirm(trimmed);
  }

  return (
    <Modal
      title={tr("Cancel Meeting", "Отменить встречу")}
      subtitle={tr(
        "The slot will become available again if it is still in the future.",
        "Слот снова станет доступным, если время встречи ещё не наступило.",
      )}
      onClose={onKeep}
      maxWidth={500}
    >
      <form className={styles.formStack} onSubmit={handleSubmit}>
        {(error || localError) && (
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
            {error || localError}
          </div>
        )}

        <div
          style={{
            padding: "11px 13px",
            borderRadius: 10,
            border: "1px solid var(--wise-border)",
            background: "var(--wise-surface-alt)",
            display: "flex",
            flexDirection: "column",
            gap: 3,
            fontSize: 13,
          }}
        >
          <strong style={{ color: "var(--wise-navy)", fontSize: 14 }}>
            {meeting.title}
          </strong>
          <span style={{ color: "var(--wise-text-secondary)" }}>
            {formatDateTime(meeting.scheduledStartAt, locale, userTz)}
            {userTz ? ` (${userTz})` : ""}
          </span>
        </div>

        {isStudent && withinSixHours ? (
          <div
            role="alert"
            style={{
              display: "flex",
              alignItems: "flex-start",
              gap: 10,
              padding: "12px 13px",
              borderRadius: 10,
              background: "var(--wise-danger-bg)",
              border: "1px solid var(--wise-danger-border)",
              color: "var(--wise-danger-text)",
              fontSize: 13,
            }}
          >
            <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>
              {tr(
                "Cancellation is no longer permitted through the student interface because less than 6 hours remain before the meeting starts. Please contact your Curator, Mentor, or Administrator.",
                "Отмена встречи через кабинет студента больше недоступна, так как до начала осталось менее 6 часов. Пожалуйста, свяжитесь с куратором, ментором или администратором.",
              )}
            </span>
          </div>
        ) : (
          <>
            {isAdmin && withinSixHours && (
              <div
                style={{
                  display: "flex",
                  alignItems: "flex-start",
                  gap: 9,
                  padding: "10px 12px",
                  borderRadius: 10,
                  background: "var(--wise-warning-bg)",
                  border: "1px solid var(--wise-warning-border)",
                  color: "var(--wise-warning-text)",
                  fontSize: 12.5,
                }}
              >
                <ShieldAlert size={16} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>
                  {tr(
                    "Admin override: Less than 6 hours remain before this meeting. This cancellation will be recorded in the audit log.",
                    "Права администратора: до встречи осталось менее 6 часов. Отмена будет записана в журнал аудита.",
                  )}
                </span>
              </div>
            )}

            <div className={styles.formField}>
              <label>
                {tr("Cancellation Reason *", "Причина отмены *")}
              </label>
              <textarea
                required
                rows={3}
                autoFocus
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value);
                  if (localError) setLocalError("");
                }}
                placeholder={tr(
                  "Please explain why you need to cancel this meeting...",
                  "Укажите причину отмены встречи...",
                )}
              />
            </div>
          </>
        )}

        <div className={styles.modalActions}>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={onKeep}
            disabled={busy}
          >
            {tr("Keep Meeting", "Оставить встречу")}
          </button>
          {!(isStudent && withinSixHours) && (
            <button
              type="submit"
              className={styles.dangerButton}
              disabled={busy || !reason.trim()}
            >
              {busy
                ? tr("Cancelling...", "Отмена...")
                : tr("Confirm Cancellation", "Подтвердить отмену")}
            </button>
          )}
        </div>
      </form>
    </Modal>
  );
}
