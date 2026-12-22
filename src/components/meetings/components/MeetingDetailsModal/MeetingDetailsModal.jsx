"use client";

import { CheckCircle2, ExternalLink, Pencil, Video, XCircle } from "lucide-react";
import adminStyles from "../../../../app/admin/Admin.module.css";
import { Modal, StatusBadge } from "../../../../app/admin/components/AdminUI";
import { useLanguage } from "../../../../i18n/LanguageContext";
import { formatDateTime } from "../../../../lib/formatters";
import { toSafeExternalUrl } from "../../../../lib/urlSafety";
import styles from "./MeetingDetailsModal.module.css";

export default function MeetingDetailsModal({
  meeting,
  userTz,
  isStudent,
  isMentor = false,
  busy,
  onClose,
  onEdit,
  onCancel,
  onMarkCompleted,
}) {
  const { tr, locale } = useLanguage();
  if (!meeting) return null;

  const isActive =
    meeting.rawStatus === "SCHEDULED" || meeting.rawStatus === "RESCHEDULED";
  const safeUrl = meeting.meetingUrl ? toSafeExternalUrl(meeting.meetingUrl) : null;

  return (
    <Modal title={meeting.title} onClose={onClose} maxWidth={560}>
      <div className={styles.body}>
        <div className={styles.statusRow}>
          <StatusBadge value={meeting.status} />
          {meeting.createdAt && (
            <span className={styles.createdMeta}>
              {tr("Created:", "Создано:")} {formatDateTime(meeting.createdAt, locale, userTz)}
            </span>
          )}
        </div>

        <div className={styles.infoGrid}>
          <div className={styles.infoItem}>
            <span className={styles.infoLabel}>{tr("Student", "Студент")}</span>
            <span className={styles.infoValue}>{meeting.studentName || "—"}</span>
          </div>
          <div className={styles.infoItem}>
            <span className={styles.infoLabel}>
              {isMentor || meeting.hostRole === "MENTOR"
                ? tr("Mentor", "Ментор")
                : tr("Curator", "Куратор")}
            </span>
            <span className={styles.infoValue}>
              {meeting.hostRole === "MENTOR" || isMentor
                ? meeting.mentorName || meeting.hostName || meeting.curatorName || "—"
                : meeting.curatorName || meeting.hostName || "—"}
            </span>
          </div>
          <div className={styles.infoItem}>
            <span className={styles.infoLabel}>{tr("Date & Time", "Дата и время")}</span>
            <span className={styles.infoValue}>
              {formatDateTime(meeting.scheduledStartAt, locale, userTz)}
              {userTz ? ` (${userTz})` : ""}
            </span>
          </div>
          <div className={styles.infoItem}>
            <span className={styles.infoLabel}>{tr("Duration", "Длительность")}</span>
            <span className={styles.infoValue}>
              {meeting.durationMinutes} {tr("min", "мин")}
            </span>
          </div>
        </div>

        {meeting.topic && (
          <div className={styles.block}>
            <span className={styles.infoLabel}>{tr("Discussion Topic", "Тема обсуждения")}</span>
            <p className={styles.blockText}>{meeting.topic}</p>
          </div>
        )}

        {meeting.notes && (
          <div className={styles.block}>
            <span className={styles.infoLabel}>{tr("Notes", "Заметки")}</span>
            <p className={styles.blockText}>{meeting.notes}</p>
          </div>
        )}

        {safeUrl && (
          <a
            href={safeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={styles.meetingLink}
          >
            <Video size={14} /> {tr("Join Meeting Link", "Открыть ссылку на встречу")}{" "}
            <ExternalLink size={12} />
          </a>
        )}

        {isActive && (
          <div className={styles.actions}>
            {!isStudent && (
              <button
                type="button"
                className={adminStyles.secondaryButton}
                disabled={busy}
                onClick={() => onMarkCompleted(meeting)}
              >
                <CheckCircle2 size={14} /> {tr("Mark Completed", "Проведена")}
              </button>
            )}
            <button
              type="button"
              className={adminStyles.secondaryButton}
              disabled={busy}
              onClick={() => onEdit(meeting)}
            >
              <Pencil size={14} /> {tr("Edit", "Изменить")}
            </button>
            <button
              type="button"
              className={adminStyles.dangerButton}
              disabled={busy}
              onClick={() => onCancel(meeting)}
            >
              <XCircle size={14} /> {tr("Cancel Meeting", "Отменить")}
            </button>
          </div>
        )}
      </div>
    </Modal>
  );
}
