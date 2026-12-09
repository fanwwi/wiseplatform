"use client";

import {
  CheckCircle2,
  Download,
  ExternalLink,
  Paperclip,
  RotateCcw,
  Send,
} from "lucide-react";

import adminStyles from "../../app/admin/Admin.module.css";
import { Modal, StatusBadge } from "../../app/admin/components/AdminUI";
import { formatDateTime } from "../../lib/formatters";
import { documentsApi } from "../../lib/services/documentsApi";
import { toSafeDownloadUrl, toSafeExternalUrl } from "../../lib/urlSafety";
import styles from "./AssignmentModals.module.css";

/**
 * Shared modal for inspecting assignment submissions, review history, and comments,
 * plus submitting review decisions when `canReview` is true.
 */
export default function AssignmentReviewModal({
  target,
  subtitle,
  onClose,
  canReview = false,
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
  if (!target) return null;

  const isAlreadyApproved =
    target.rawStatus === "APPROVED" || target.status === "APPROVED";

  return (
    <Modal
      title={target.title}
      subtitle={
        subtitle ||
        `${target.studentName || ""} · ${tr("Due", "Срок")}: ${target.deadline || "—"}`
      }
      onClose={onClose}
      maxWidth={680}
    >
      <div className={adminStyles.formStack}>
        {bannerNode}
        {modalError && <div className={styles.modalError}>{modalError}</div>}

        {(target.goalTitle || target.milestoneTitle || (Array.isArray(target.checklistItems) && target.checklistItems.length > 0)) && (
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
                      <strong>{rev.reviewerName}</strong>
                      <StatusBadge value={rev.decision} />
                      <span className={styles.metaTimestamp}>
                        {rev.reviewedAt ? formatDateTime(rev.reviewedAt, locale) : ""}
                      </span>
                    </div>
                    {rev.feedback && <p className={styles.reviewFeedbackText}>{rev.feedback}</p>}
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
                "This assignment is already approved and locked from repeat approval.",
                "Задание уже утверждено; повторная проверка заблокирована.",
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

            <div className={`${adminStyles.rowActions} ${styles.reviewActions}`}>
              <button
                type="button"
                className={adminStyles.secondaryButton}
                disabled={busy}
                onClick={() => onReviewDecision("UNDER_REVIEW")}
              >
                {underReviewLabel || tr("Under Review", "На проверке")}
              </button>
              <button
                type="button"
                className={`${adminStyles.primaryButton} ${styles.btnDangerDecision}`}
                disabled={busy}
                onClick={() => onReviewDecision("REVISION_REQUIRED")}
              >
                <RotateCcw size={14} /> {tr("Request Revision", "На доработку")}
              </button>
              <button
                type="button"
                className={`${adminStyles.primaryButton} ${styles.btnSuccessDecision}`}
                disabled={busy}
                onClick={() => onReviewDecision("APPROVED")}
              >
                <CheckCircle2 size={14} /> {tr("Approve", "Одобрить")}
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
