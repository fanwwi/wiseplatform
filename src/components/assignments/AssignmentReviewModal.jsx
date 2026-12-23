"use client";

import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  Lock,
  Paperclip,
  RotateCcw,
  Send,
  ShieldAlert,
  XCircle,
} from "lucide-react";

import adminStyles from "../../app/admin/Admin.module.css";
import { Modal, StatusBadge } from "../../app/admin/components/AdminUI";
import CreatorRoleBadge from "../common/CreatorRoleBadge";
import { formatDateTime } from "../../lib/formatters";
import { documentsApi } from "../../lib/services/documentsApi";
import { toSafeDownloadUrl, toSafeExternalUrl } from "../../lib/urlSafety";
import styles from "./AssignmentModals.module.css";

const REJECTION_REASON_PRESETS = [
  {
    en: "Repeatedly missed deadlines",
    ru: "Повторные пропуски дедлайнов",
  },
  {
    en: "Assignment was not completed",
    ru: "Задание не выполнено",
  },
  {
    en: "Submitted work does not meet the requirements",
    ru: "Работа не соответствует требованиям",
  },
  {
    en: "Required materials were not provided",
    ru: "Не предоставлены необходимые материалы",
  },
];

/**
 * Shared modal for inspecting assignment submissions, review history, and comments,
 * plus submitting review decisions (UNDER_REVIEW, REVISION_REQUIRED, APPROVED, NOT_ACCEPTED)
 * when `canReview` is true. Enforces ownership messaging & explicit Admin override auditing.
 */
export default function AssignmentReviewModal({
  target,
  subtitle,
  onClose,
  canReview = false,
  readOnlyReason = "",
  reviewFeedback,
  setReviewFeedback,
  commentBody,
  setCommentBody,
  modalError = "",
  busy = false,
  refreshing = false,
  feedbackLabel,
  feedbackPlaceholder,
  underReviewLabel,
  commentPlaceholder,
  emptySubmissionsLabel,
  onReviewDecision,
  onPostComment,
  bannerNode = null,
  locale = "en",
  tr,
}) {
  const [showRejectBox, setShowRejectBox] = useState(false);
  const [rejectionReason, setRejectionReason] = useState("");
  const [overrideReason, setOverrideReason] = useState("");
  const [localError, setLocalError] = useState("");

  if (!target) return null;

  const isAlreadyApproved =
    target.rawStatus === "APPROVED" || target.status === "APPROVED";
  const isNotAccepted =
    target.rawStatus === "NOT_ACCEPTED" || target.status === "Not Accepted";
  const isAdminOverride = Boolean(target.isAdminOverrideEligible);
  const effectiveError = localError || modalError;

  function triggerDecision(decision) {
    setLocalError("");
    if (decision === "NOT_ACCEPTED") {
      if (!showRejectBox) {
        setShowRejectBox(true);
        return;
      }
      const trimmed = rejectionReason.trim() || String(reviewFeedback || "").trim();
      if (!trimmed) {
        setLocalError(
          tr(
            "Please provide a clear rejection reason before marking as Not Accepted.",
            "Укажите причину отклонения перед выставлением статуса «Не принято».",
          ),
        );
        return;
      }
      onReviewDecision("NOT_ACCEPTED", {
        rejectionReason: trimmed,
        overrideReason: overrideReason.trim() || undefined,
      });
      return;
    }
    onReviewDecision(decision, {
      overrideReason: overrideReason.trim() || undefined,
    });
  }

  return (
    <Modal
      title={target.title}
      subtitle={
        subtitle ||
        `${target.studentName || ""} · ${tr("Due", "Срок")}: ${target.deadline || "—"}`
      }
      onClose={onClose}
      maxWidth={700}
    >
      <div className={adminStyles.formStack}>
        {bannerNode}

        {/* Authoritative Creator & Responsible Reviewer Strip */}
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: 8,
            alignItems: "center",
            padding: "9px 12px",
            borderRadius: 10,
            background: "var(--wise-surface-alt)",
            border: "1px solid var(--wise-border)",
          }}
        >
          <CreatorRoleBadge
            role={target.creatorRole || target.assignedByRole}
            name={target.assignedByName || target.creatorName}
            prefix={tr("Created by:", "Автор:")}
          />
          {target.responsibleReviewerName &&
            target.responsibleReviewerId !== target.assignedById && (
              <CreatorRoleBadge
                role={target.responsibleReviewerRole}
                name={target.responsibleReviewerName}
                prefix={tr("Reviewer:", "Проверяющий:")}
              />
            )}
          <StatusBadge value={target.status} />
          {target.isOverdue && target.rawStatus !== "OVERDUE" && (
            <StatusBadge value="Overdue" />
          )}
          {(target.missedDeadlineCount > 0 || target.isOverdue) && (
            <span className={`${adminStyles.badge} ${adminStyles.badgeDanger}`}>
              <AlertTriangle size={11} />
              {tr("Missed deadlines:", "Пропущено сроков:")}{" "}
              {Math.max(target.missedDeadlineCount || 0, target.isOverdue ? 1 : 0)}
            </span>
          )}
        </div>

        {/* Rejection details banner if assignment is NOT_ACCEPTED */}
        {isNotAccepted && (
          <div
            role="note"
            style={{
              padding: "10px 13px",
              borderRadius: 10,
              background: "var(--wise-danger-bg)",
              border: "1px solid var(--wise-danger-border)",
              color: "var(--wise-danger-text)",
              fontSize: 13,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700 }}>
              <XCircle size={15} />
              {tr("Assignment Not Accepted (Rejected)", "Задание не принято (Отклонено)")}
            </div>
            {target.rejectionReason && (
              <div style={{ marginTop: 4 }}>
                <strong>{tr("Reason:", "Причина:")}</strong> {target.rejectionReason}
              </div>
            )}
            <div style={{ marginTop: 4, fontSize: 12, opacity: 0.9 }}>
              {[
                target.rejectedByName
                  ? `${tr("Reviewer", "Проверяющий")}: ${target.rejectedByName}${target.rejectedByRole ? ` (${target.rejectedByRole})` : ""}`
                  : null,
                target.rejectedAt ? formatDateTime(target.rejectedAt, locale) : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </div>
          </div>
        )}

        {/* Ownership restriction banner when non-owning staff views the assignment */}
        {!canReview && readOnlyReason && (
          <div
            role="note"
            style={{
              padding: "10px 13px",
              borderRadius: 10,
              background: "var(--wise-purple-bg)",
              border: "1px solid var(--wise-purple-border)",
              color: "var(--wise-purple-text)",
              fontSize: 12.5,
              display: "flex",
              alignItems: "center",
              gap: 8,
            }}
          >
            <Lock size={14} />
            <span>{readOnlyReason}</span>
          </div>
        )}

        {/* Explicit Admin Override banner */}
        {canReview && isAdminOverride && !isAlreadyApproved && (
          <div
            role="note"
            style={{
              padding: "10px 13px",
              borderRadius: 10,
              background: "var(--wise-warning-bg)",
              border: "1px solid var(--wise-warning-border)",
              color: "var(--wise-warning-text)",
              fontSize: 12.5,
              display: "flex",
              flexDirection: "column",
              gap: 6,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700 }}>
              <ShieldAlert size={14} />
              {tr(
                "Administrative Override: This assignment is owned by another staff member. Your decision will be logged as an Admin Override without changing original ownership.",
                "Административное вмешательство: это задание принадлежит другому сотруднику. Ваше решение будет зафиксировано в истории как Admin Override без смены автора.",
              )}
            </div>
            <input
              type="text"
              value={overrideReason}
              onChange={(e) => setOverrideReason(e.target.value)}
              placeholder={tr(
                "Optional administrative override reason...",
                "Причина административного вмешательства (опционально)...",
              )}
              style={{
                padding: "6px 10px",
                borderRadius: 8,
                border: "1px solid var(--wise-warning-border)",
                background: "var(--wise-surface)",
                fontSize: 12.5,
              }}
            />
          </div>
        )}

        {effectiveError && <div className={styles.modalError}>{effectiveError}</div>}

        {(target.description || target.personalInstruction) && (
          <div
            style={{
              padding: "10px 12px",
              borderRadius: 10,
              background: "var(--wise-surface-alt)",
              border: "1px solid var(--wise-border)",
              fontSize: 13,
              display: "flex",
              flexDirection: "column",
              gap: 6,
            }}
          >
            {target.description && (
              <div style={{ color: "var(--wise-text)", whiteSpace: "pre-wrap" }}>
                <strong>{tr("Description:", "Описание:")}</strong>{" "}
                {target.description}
              </div>
            )}
            {target.personalInstruction && (
              <div style={{ color: "var(--wise-accent-text)", whiteSpace: "pre-wrap" }}>
                <strong>{tr("Personal Instruction:", "Персональная инструкция:")}</strong>{" "}
                {target.personalInstruction}
              </div>
            )}
          </div>
        )}

        {(target.goalTitle ||
          target.milestoneTitle ||
          (Array.isArray(target.checklistItems) && target.checklistItems.length > 0)) && (
          <div
            style={{
              padding: "10px 12px",
              borderRadius: 10,
              background: "var(--wise-surface-alt)",
              border: "1px solid var(--wise-border)",
              fontSize: 12.5,
              display: "flex",
              flexDirection: "column",
              gap: 6,
            }}
          >
            {(target.goalTitle || target.milestoneTitle) && (
              <div style={{ color: "var(--wise-text-secondary)" }}>
                {target.goalTitle && (
                  <span>
                    <strong>{tr("Goal", "Цель")}:</strong> {target.goalTitle}
                  </span>
                )}
                {target.milestoneTitle && (
                  <span>
                    {target.goalTitle ? " · " : ""}
                    <strong>{tr("Milestone", "Этап")}:</strong> {target.milestoneTitle}
                  </span>
                )}
              </div>
            )}
            {Array.isArray(target.checklistItems) && target.checklistItems.length > 0 && (
              <div>
                <strong>
                  {tr("Checklist", "Чек-лист")} (
                  {target.checklistItems.filter((c) => c.isCompleted).length}/
                  {target.checklistItems.length}):
                </strong>{" "}
                {target.checklistItems
                  .map((c) => `${c.isCompleted ? "[x]" : "[ ]"} ${c.title}`)
                  .join(" · ")}
              </div>
            )}
          </div>
        )}

        {refreshing && (
          <p className={styles.mutedText}>
            {tr("Refreshing latest submissions...", "Загрузка последних попыток...")}
          </p>
        )}

        <div>
          <strong className={styles.sectionHeading}>
            {tr("Submission Attempts", "Попытки сдачи")} ({target.submissions.length})
          </strong>
          {target.submissions.length === 0 ? (
            <p className={styles.mutedTextTop}>
              {emptySubmissionsLabel ||
                tr("Student has not submitted work yet.", "Студент ещё не отправил работу.")}
            </p>
          ) : (
            <div className={`${adminStyles.listStack} ${styles.attemptsScroll}`}>
              {target.submissions.map((sub) => {
                const safeExternal = toSafeExternalUrl(sub.externalLink);
                return (
                  <div key={sub.id} className={adminStyles.listItem}>
                    <div className={styles.fullWidth}>
                      <div className={styles.attemptHeader}>
                        <strong>
                          {tr("Attempt", "Попытка")} #{sub.attemptNumber}
                        </strong>
                        <span
                          className={`${styles.attemptDate} ${
                            sub.isLate ? styles.attemptDateLate : ""
                          }`}
                        >
                          {sub.submittedAt ? formatDateTime(sub.submittedAt, locale) : ""}
                          {sub.isLate ? ` · ${sub.daysLate}d late` : ""}
                        </span>
                      </div>
                      {sub.textContent && <p className={styles.attemptText}>{sub.textContent}</p>}
                      {sub.structuredResponse && (
                        <div className={styles.structuredBox}>
                          {Object.entries(sub.structuredResponse).map(([k, v]) => (
                            <div key={k}>
                              <strong>{k}:</strong>{" "}
                              {typeof v === "object" ? JSON.stringify(v) : String(v)}
                            </div>
                          ))}
                        </div>
                      )}
                      {safeExternal && (
                        <a
                          href={safeExternal}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={styles.externalLink}
                        >
                          <ExternalLink size={12} /> {sub.externalLink}
                        </a>
                      )}
                      {sub.attachments.length > 0 && (
                        <div className={styles.attachmentsRow}>
                          {sub.attachments.map((att) => {
                            const safeDownload = att.documentId
                              ? toSafeDownloadUrl(documentsApi.getDirectDownloadUrl(att.documentId))
                              : null;
                            return safeDownload ? (
                              <a
                                key={att.id}
                                href={safeDownload}
                                target="_blank"
                                rel="noopener noreferrer"
                                className={`${adminStyles.badge} ${adminStyles.badgeBlue} ${styles.attachmentDownloadLink}`}
                                title={tr("Download attached file", "Скачать прикреплённый файл")}
                              >
                                <Download size={11} /> {att.fileName} ({att.size})
                              </a>
                            ) : (
                              <span
                                key={att.id}
                                className={`${adminStyles.badge} ${adminStyles.badgeBlue}`}
                              >
                                <Paperclip size={11} /> {att.fileName} ({att.size})
                              </span>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {target.reviews.length > 0 && (
          <div>
            <strong className={styles.sectionHeading}>
              {tr("Review History", "История проверок")} ({target.reviews.length})
            </strong>
            <div className={`${adminStyles.listStack} ${styles.commentsList}`}>
              {target.reviews.map((rev) => (
                <div key={rev.id} className={adminStyles.listItem}>
                  <div>
                    <div className={styles.reviewRowHeader}>
                      <CreatorRoleBadge
                        role={rev.reviewerRole}
                        name={rev.reviewerName}
                        compact
                      />
                      <StatusBadge value={rev.decision} />
                      {rev.isAdminOverride && (
                        <span className={`${adminStyles.badge} ${adminStyles.badgeWarning}`}>
                          {tr("Admin Override", "Admin Override")}
                        </span>
                      )}
                      <span className={styles.metaTimestamp}>
                        {rev.reviewedAt ? formatDateTime(rev.reviewedAt, locale) : ""}
                      </span>
                    </div>
                    {rev.rejectionReason && (
                      <p
                        className={styles.reviewFeedbackText}
                        style={{ color: "var(--wise-danger-text)", fontWeight: 500 }}
                      >
                        <strong>{tr("Rejection reason:", "Причина отклонения:")}</strong>{" "}
                        {rev.rejectionReason}
                      </p>
                    )}
                    {rev.feedback && rev.feedback !== rev.rejectionReason && (
                      <p className={styles.reviewFeedbackText}>{rev.feedback}</p>
                    )}
                    {rev.isAdminOverride && rev.overrideReason && (
                      <p className={styles.metaTimestamp} style={{ marginTop: 3 }}>
                        {tr("Override note:", "Причина вмешательства:")} {rev.overrideReason}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {canReview && isAlreadyApproved && (
          <div className={styles.approvedNotice}>
            <CheckCircle2 size={16} />
            <span>
              {tr(
                "This assignment is already accepted and locked from repeat approval.",
                "Задание уже принято; повторная проверка заблокирована.",
              )}
            </span>
          </div>
        )}

        {canReview && !isAlreadyApproved && (
          <>
            <div className={adminStyles.formField}>
              <label>{feedbackLabel || tr("Review Feedback", "Комментарий проверки")}</label>
              <textarea
                rows={3}
                value={reviewFeedback}
                onChange={(e) => setReviewFeedback(e.target.value)}
                placeholder={
                  feedbackPlaceholder ||
                  tr("Enter review feedback or revision notes...", "Введите комментарий или правки...")
                }
              />
            </div>

            {showRejectBox && (
              <div
                style={{
                  padding: "12px 14px",
                  borderRadius: 10,
                  background: "var(--wise-danger-bg)",
                  border: "1px solid var(--wise-danger-border)",
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
                }}
              >
                <div style={{ fontSize: 12.5, fontWeight: 700, color: "var(--wise-danger-text)" }}>
                  {tr(
                    "Rejection Reason (required for Not Accepted)",
                    "Причина отклонения (обязательно для «Не принято»)",
                  )}
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {REJECTION_REASON_PRESETS.map((preset) => {
                    const label = tr(preset.en, preset.ru);
                    return (
                      <button
                        key={preset.en}
                        type="button"
                        className={adminStyles.smallButton}
                        onClick={() => setRejectionReason(label)}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
                <textarea
                  rows={2}
                  value={rejectionReason}
                  onChange={(e) => {
                    setRejectionReason(e.target.value);
                    setLocalError("");
                  }}
                  placeholder={tr(
                    "Explain why the assignment is Not Accepted...",
                    "Объясните, почему задание не принято...",
                  )}
                />
                <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                  <button
                    type="button"
                    className={adminStyles.smallButton}
                    onClick={() => {
                      setShowRejectBox(false);
                      setLocalError("");
                    }}
                  >
                    {tr("Cancel", "Отмена")}
                  </button>
                  <button
                    type="button"
                    className={`${adminStyles.primaryButton} ${styles.btnDangerDecision}`}
                    disabled={busy}
                    onClick={() => triggerDecision("NOT_ACCEPTED")}
                  >
                    <XCircle size={14} />{" "}
                    {tr("Confirm Not Accepted", "Подтвердить «Не принято»")}
                  </button>
                </div>
              </div>
            )}

            <div className={`${adminStyles.rowActions} ${styles.reviewActions}`} style={{ flexWrap: "wrap" }}>
              <button
                type="button"
                className={adminStyles.secondaryButton}
                disabled={busy}
                onClick={() => triggerDecision("UNDER_REVIEW")}
              >
                {underReviewLabel || tr("Under Review", "На проверке")}
              </button>
              <button
                type="button"
                className={adminStyles.secondaryButton}
                style={{ color: "var(--wise-warning-text)", borderColor: "var(--wise-warning-border)" }}
                disabled={busy}
                onClick={() => triggerDecision("REVISION_REQUIRED")}
              >
                <RotateCcw size={14} /> {tr("Request Revision", "На доработку")}
              </button>
              <button
                type="button"
                className={`${adminStyles.primaryButton} ${styles.btnDangerDecision}`}
                disabled={busy}
                onClick={() => triggerDecision("NOT_ACCEPTED")}
              >
                <XCircle size={14} /> {tr("Not Accepted", "Не принято")}
              </button>
              <button
                type="button"
                className={`${adminStyles.primaryButton} ${styles.btnSuccessDecision}`}
                disabled={busy}
                onClick={() => triggerDecision("APPROVED")}
              >
                <CheckCircle2 size={14} /> {tr("Accept / Approve", "Принять")}
              </button>
            </div>
          </>
        )}

        <div className={styles.commentsSection}>
          <strong className={styles.sectionHeading}>
            {tr("Comments", "Комментарии")} ({target.comments.length})
          </strong>
          {target.comments.length > 0 && (
            <div className={`${adminStyles.listStack} ${styles.commentsList}`}>
              {target.comments.map((c) => (
                <div key={c.id} className={adminStyles.listItem}>
                  <div>
                    <strong className={styles.commentAuthor}>{c.authorName}</strong>{" "}
                    <span className={styles.metaTimestamp}>
                      {c.createdAt ? formatDateTime(c.createdAt, locale) : ""}
                    </span>
                    <p className={styles.commentBody}>{c.body}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
          {canReview && onPostComment && (
            <form onSubmit={onPostComment} className={styles.commentForm}>
              <input
                value={commentBody}
                onChange={(e) => setCommentBody(e.target.value)}
                placeholder={commentPlaceholder || tr("Write a comment...", "Добавить комментарий...")}
                className={styles.commentInput}
              />
              <button
                type="submit"
                className={adminStyles.secondaryButton}
                disabled={busy || !commentBody.trim()}
              >
                <Send size={13} /> {tr("Post", "Отправить")}
              </button>
            </form>
          )}
        </div>
      </div>
    </Modal>
  );
}
