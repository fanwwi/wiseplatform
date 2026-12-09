"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CalendarClock,
  CheckCircle2,
  ExternalLink,
  FileUp,
  Link2,
  MessageSquare,
  Paperclip,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  Trash2,
  X,
} from "lucide-react";

import styles from "../../app/admin/Admin.module.css";
import { Modal, StatusBadge } from "../../app/admin/components/AdminUI";
import WiseSelect from "../common/WiseSelect";
import { useLanguage } from "../../i18n/LanguageContext";
import { requestsApi } from "../../lib/services/requestsApi";
import { documentsApi } from "../../lib/services/documentsApi";
import { toSafeDownloadUrl, toSafeExternalUrl } from "../../lib/urlSafety";

const REQUEST_TYPE_OPTIONS = [
  { value: "ESSAY_REVIEW", en: "Essay Review", ru: "Проверка эссе" },
  { value: "DOCUMENT_CHECK", en: "Document Check", ru: "Проверка документов" },
  { value: "COLLEGE_LIST_REVIEW", en: "College List Review", ru: "Проверка списка вузов" },
  { value: "DEADLINE_EXTENSION", en: "Deadline Extension", ru: "Перенос дедлайна" },
  { value: "GENERAL", en: "General Request", ru: "Общий запрос" },
];

/**
 * Student Requests to Curator panel.
 * Supports:
 * - "student": submit requests with files/deadline, view feedback, resubmit revisions
 * - "primary-curator" | "admin": review incoming student requests, Approve or Request Revision with feedback
 * - "secondary-curator": read-only
 */
export default function StudentRequestsPanel({
  studentId = null,
  mode = "student",
  readOnly = false,
  onUpdated,
}) {
  const { tr } = useLanguage();
  const isReadOnly = readOnly || mode === "secondary-curator";
  const isStudent = !isReadOnly && mode === "student";
  const canReview =
    !isReadOnly && (mode === "admin" || mode === "primary-curator");

  const [requests, setRequests] = useState([]);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState(null);
  const [reloadTick, setReloadTick] = useState(0);

  // Create request modal (Student)
  const [createModal, setCreateModal] = useState(false);
  const [createForm, setCreateForm] = useState({
    title: "",
    requestType: "ESSAY_REVIEW",
    description: "",
    deadlineAt: "",
  });
  const [attachedDocs, setAttachedDocs] = useState([]);
  const [attachedLinks, setAttachedLinks] = useState([]);
  const [newLinkTitle, setNewLinkTitle] = useState("");
  const [newLinkUrl, setNewLinkUrl] = useState("");
  const [existingDocs, setExistingDocs] = useState([]);

  // Resubmit request modal (Student)
  const [resubmitTarget, setResubmitTarget] = useState(null);
  const [resubmitForm, setResubmitForm] = useState({
    description: "",
    deadlineAt: "",
  });

  // Review modal (Curator / Admin)
  const [reviewModal, setReviewModal] = useState(null); // { item, decision }
  const [reviewFeedback, setReviewFeedback] = useState("");

  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [modalError, setModalError] = useState("");

  useEffect(() => {
    if (!feedback) return;
    const t = setTimeout(() => setFeedback(null), 5500);
    return () => clearTimeout(t);
  }, [feedback]);

  const reload = useCallback(() => {
    setLoading(true);
    setReloadTick((n) => n + 1);
  }, []);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    async function load() {
      try {
        const res = await requestsApi.list(
          {
            page: 1,
            limit: 50,
            studentId: studentId || undefined,
            status: statusFilter === "ALL" ? undefined : statusFilter,
          },
          { signal: controller.signal },
        );
        if (!active || controller.signal.aborted) return;
        setRequests(res.data || []);
        setError("");
      } catch (err) {
        if (!active || controller.signal.aborted) return;
        setError(
          err instanceof Error
            ? err.message
            : tr("Failed to load requests.", "Не удалось загрузить запросы."),
        );
      } finally {
        if (active && !controller.signal.aborted) setLoading(false);
      }
    }

    void load();
    return () => {
      active = false;
      controller.abort();
    };
  }, [studentId, statusFilter, reloadTick, tr]);

  async function openCreateModal() {
    setModalError("");
    setCreateForm({
      title: "",
      requestType: "ESSAY_REVIEW",
      description: "",
      deadlineAt: "",
    });
    setAttachedDocs([]);
    setAttachedLinks([]);
    setNewLinkTitle("");
    setNewLinkUrl("");
    setCreateModal(true);
    if (studentId) {
      try {
        const docs = await documentsApi.listByStudent(studentId);
        setExistingDocs(docs || []);
      } catch {
        setExistingDocs([]);
      }
    }
  }

  function resolveLinkEntry(rawUrlInput, rawTitleInput) {
    const raw = (rawUrlInput || "").trim();
    if (!raw) return { link: null, error: "" };
    const candidate = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    const safe = toSafeExternalUrl(candidate);
    if (!safe) {
      return {
        link: null,
        error: tr(
          "Please enter a valid http(s) link (e.g., https://docs.google.com/...).",
          "Введите корректную ссылку https:// (например, https://docs.google.com/...).",
        ),
      };
    }
    const title =
      (rawTitleInput || "").trim() ||
      (safe.includes("docs.google.com")
        ? "Google Docs"
        : safe.includes("drive.google.com")
          ? "Google Drive"
          : tr("External Link", "Ссылка"));
    return { link: { title, url: safe }, error: "" };
  }

  function handleAddExternalLink() {
    const { link, error: linkErr } = resolveLinkEntry(newLinkUrl, newLinkTitle);
    if (linkErr) {
      setModalError(linkErr);
      return;
    }
    if (!link) return;
    setModalError("");
    setAttachedLinks((prev) =>
      prev.some((l) => l.url === link.url) ? prev : [...prev, link],
    );
    setNewLinkTitle("");
    setNewLinkUrl("");
  }

  async function handleFileUpload(e) {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setUploading(true);
    setModalError("");
    try {
      const uploaded = [];
      for (const file of files) {
        const doc = await documentsApi.uploadFile({
          file,
          studentId: studentId || undefined,
          title: file.name,
          documentType:
            createForm.requestType === "ESSAY_REVIEW" ? "ESSAY" : "OTHER",
          folder: "documents",
        });
        if (doc?.id) {
          uploaded.push({
            id: doc.id,
            title: doc.name || doc.originalFilename || file.name,
          });
        }
      }
      setAttachedDocs((prev) => {
        const existingIds = new Set(prev.map((d) => d.id));
        return [...prev, ...uploaded.filter((u) => !existingIds.has(u.id))];
      });
    } catch (err) {
      setModalError(
        err instanceof Error
          ? err.message
          : tr("File upload failed.", "Не удалось загрузить файл."),
      );
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  }

  function collectFinalLinks() {
    if (!newLinkUrl.trim()) return { links: attachedLinks, error: "" };
    const { link, error: linkErr } = resolveLinkEntry(newLinkUrl, newLinkTitle);
    if (linkErr) return { links: attachedLinks, error: linkErr };
    if (!link) return { links: attachedLinks, error: "" };
    const merged = attachedLinks.some((l) => l.url === link.url)
      ? attachedLinks
      : [...attachedLinks, link];
    return { links: merged, error: "" };
  }

  async function handleCreateSubmit(e) {
    e.preventDefault();
    if (!createForm.title.trim()) return;
    const { links: finalLinks, error: linkErr } = collectFinalLinks();
    if (linkErr) {
      setModalError(linkErr);
      return;
    }
    setBusy(true);
    setModalError("");
    try {
      await requestsApi.create({
        studentId: studentId || undefined,
        title: createForm.title,
        requestType: createForm.requestType,
        description: createForm.description,
        deadlineAt: createForm.deadlineAt || undefined,
        documentIds: attachedDocs.map((d) => d.id),
        links: finalLinks,
      });
      setCreateModal(false);
      setFeedback({
        type: "success",
        text: tr(
          "Request sent to your curator with deadline notification.",
          "Запрос отправлен куратору. Уведомление доставлено.",
        ),
      });
      reload();
      onUpdated?.();
    } catch (err) {
      setModalError(
        err instanceof Error
          ? err.message
          : tr("Could not submit request.", "Не удалось отправить запрос."),
      );
    } finally {
      setBusy(false);
    }
  }

  function openResubmitModal(item) {
    setModalError("");
    setResubmitForm({
      description: item.description || "",
      deadlineAt: item.deadline || "",
    });
    setAttachedDocs(
      (item.attachments || []).map((a) => ({
        id: a.documentId,
        title: a.title || a.originalFilename || "File",
      })),
    );
    setAttachedLinks(
      Array.isArray(item.links)
        ? item.links.map((l) => ({ title: l.title || l.url, url: l.url }))
        : [],
    );
    setNewLinkTitle("");
    setNewLinkUrl("");
    setResubmitTarget(item);
    if (studentId) {
      documentsApi
        .listByStudent(studentId)
        .then((docs) => setExistingDocs(docs || []))
        .catch(() => {});
    }
  }

  async function handleResubmit(e) {
    e.preventDefault();
    if (!resubmitTarget) return;
    const { links: finalLinks, error: linkErr } = collectFinalLinks();
    if (linkErr) {
      setModalError(linkErr);
      return;
    }
    setBusy(true);
    setModalError("");
    try {
      await requestsApi.resubmit(resubmitTarget.id, {
        description: resubmitForm.description,
        deadlineAt: resubmitForm.deadlineAt || undefined,
        documentIds: attachedDocs.map((d) => d.id),
        links: finalLinks,
      });
      setResubmitTarget(null);
      setFeedback({
        type: "success",
        text: tr(
          "Updated request resubmitted to curator.",
          "Обновлённый запрос повторно отправлен куратору.",
        ),
      });
      reload();
      onUpdated?.();
    } catch (err) {
      setModalError(
        err instanceof Error
          ? err.message
          : tr("Resubmit failed.", "Не удалось пересдать запрос."),
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleReviewSubmit(e) {
    e.preventDefault();
    if (!reviewModal || reviewModal.item.rawStatus === "APPROVED") return;
    setBusy(true);
    setModalError("");
    try {
      await requestsApi.review(reviewModal.item.id, {
        decision: reviewModal.decision,
        feedback: reviewFeedback,
      });
      setReviewModal(null);
      setReviewFeedback("");
      setFeedback({
        type: "success",
        text:
          reviewModal.decision === "APPROVED"
            ? tr("Request approved.", "Запрос утверждён.")
            : tr(
                "Revision requested with curator feedback.",
                "Запрос отправлен на пересдачу с комментарием.",
              ),
      });
      reload();
      onUpdated?.();
    } catch (err) {
      setModalError(
        err instanceof Error
          ? err.message
          : tr("Review failed.", "Не удалось сохранить решение."),
      );
      reload();
      onUpdated?.();
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(item) {
    try {
      await requestsApi.archive(item.id);
      setFeedback({
        type: "success",
        text: tr("Request removed.", "Запрос удалён."),
      });
      reload();
      onUpdated?.();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : tr("Failed.", "Ошибка."),
      });
    }
  }

  function formatRequestType(raw) {
    const found = REQUEST_TYPE_OPTIONS.find((o) => o.value === raw);
    return found ? tr(found.en, found.ru) : raw;
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {feedback && (
        <div
          role="status"
          style={{
            padding: "11px 16px",
            borderRadius: 12,
            fontSize: 13.5,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            background: feedback.type === "error" ? "var(--wise-danger-bg)" : "var(--wise-success-bg)",
            color: feedback.type === "error" ? "var(--wise-danger-text)" : "var(--wise-success-text)",
            border:
              feedback.type === "error"
                ? "1px solid var(--wise-danger-border)"
                : "1px solid var(--wise-success-border)",
          }}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            style={{
              background: "none",
              border: 0,
              cursor: "pointer",
              color: "inherit",
            }}
          >
            <X size={14} />
          </button>
        </div>
      )}

      <div className={styles.panel}>
        <div className={styles.panelHeader}>
          <div>
            <h2>{tr("Curator Review Requests", "Запросы куратору")}</h2>
            <p>
              {isStudent
                ? tr(
                    "Send essays, documents, or questions with deadlines for curator feedback and approval.",
                    "Отправляйте эссе, документы или вопросы куратору с дедлайном на проверку и утверждение.",
                  )
                : tr(
                    "Review incoming student requests, inspect attached files, and approve or request revisions.",
                    "Проверяйте входящие запросы студентов, прикреплённые файлы и отправляйте фидбек.",
                  )}
            </p>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className={styles.secondaryButton}
              onClick={reload}
            >
              <RefreshCw size={14} /> {tr("Refresh", "Обновить")}
            </button>
            {isStudent && (
              <button
                type="button"
                className={styles.primaryButton}
                onClick={openCreateModal}
              >
                <Plus size={14} />{" "}
                {tr("New Request to Curator", "Новый запрос куратору")}
              </button>
            )}
          </div>
        </div>

        {/* Status Filter Pills */}
        <div className={styles.filterGroup} style={{ marginBottom: 14, flexWrap: "wrap" }}>
          {[
            { value: "ALL", en: "All", ru: "Все" },
            { value: "PENDING_REVIEW", en: "Pending Review", ru: "Ожидают ответа" },
            { value: "RESUBMITTED", en: "Resubmitted", ru: "Пересданы" },
            { value: "REVISION_REQUIRED", en: "Revision Required", ru: "На пересдачу" },
            { value: "APPROVED", en: "Approved", ru: "Утверждено" },
          ].map((opt) => (
            <button
              key={opt.value}
              type="button"
              className={`${styles.filterPill} ${
                statusFilter === opt.value ? styles.filterPillActive : ""
              }`}
              onClick={() => setStatusFilter(opt.value)}
            >
              {tr(opt.en, opt.ru)}
            </button>
          ))}
        </div>

        {loading && requests.length === 0 ? (
          <div className={styles.emptyState}>
            <p>{tr("Loading requests...", "Загрузка запросов...")}</p>
          </div>
        ) : error ? (
          <div className={styles.emptyState}>
            <p>{error}</p>
            <button type="button" className={styles.secondaryButton} onClick={reload}>
              <RefreshCw size={14} /> {tr("Retry", "Повторить")}
            </button>
          </div>
        ) : requests.length === 0 ? (
          <div className={styles.emptyState}>
            <Send size={26} />
            <h3>{tr("No requests yet", "Запросов пока нет")}</h3>
            <p>
              {isStudent
                ? tr(
                    "Need your essay checked or a document reviewed? Send a request with your files and target deadline.",
                    "Нужно проверить эссе или документ? Создайте запрос, прикрепите файлы и укажите дедлайн.",
                  )
                : tr(
                    "No requests match the current filter.",
                    "По выбранному фильтру запросов нет.",
                  )}
            </p>
          </div>
        ) : (
          <div className={styles.listStack}>
            {requests.map((item) => (
              <div
                key={item.id}
                style={{
                  padding: 16,
                  borderRadius: 14,
                  border: "1px solid var(--wise-border, #e2e8f0)",
                  background: "var(--wise-surface-alt, #f8fafc)",
                  display: "flex",
                  flexDirection: "column",
                  gap: 10,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    justifyContent: "space-between",
                    gap: 12,
                    flexWrap: "wrap",
                  }}
                >
                  <div>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        flexWrap: "wrap",
                      }}
                    >
                      <strong
                        style={{
                          fontSize: 15.5,
                          color: "var(--wise-text, #111c33)",
                        }}
                      >
                        {item.title}
                      </strong>
                      <StatusBadge value={item.status} />
                      <span className={`${styles.badge} ${styles.badgeBlue}`}>
                        {formatRequestType(item.rawRequestType)}
                      </span>
                      {item.revisionCount > 0 && (
                        <span className={`${styles.badge} ${styles.badgeMuted}`}>
                          {tr("Resubmitted", "Пересдач")}: {item.revisionCount}
                        </span>
                      )}
                    </div>
                    <div
                      style={{
                        fontSize: 12.5,
                        color: "var(--wise-muted, #64748b)",
                        marginTop: 5,
                        display: "flex",
                        gap: 12,
                        flexWrap: "wrap",
                      }}
                    >
                      {!studentId && item.studentName && (
                        <span>
                          <strong>{tr("Student:", "Студент:")}</strong>{" "}
                          {item.studentName}
                        </span>
                      )}
                      {item.curatorName && (
                        <span>
                          {tr("Curator:", "Куратор:")} {item.curatorName}
                        </span>
                      )}
                      {item.deadline && (
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                          <CalendarClock size={12} /> {tr("Deadline:", "Дедлайн:")}{" "}
                          {item.deadline}
                        </span>
                      )}
                      {item.submittedDate && (
                        <span>
                          {tr("Sent:", "Отправлено:")} {item.submittedDate}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className={styles.rowActions} style={{ flexWrap: "wrap" }}>
                    {isStudent &&
                      (item.rawStatus === "REVISION_REQUIRED" ||
                        item.rawStatus === "PENDING_REVIEW" ||
                        item.rawStatus === "RESUBMITTED") && (
                        <button
                          type="button"
                          className={styles.smallButton}
                          onClick={() => openResubmitModal(item)}
                        >
                          <RotateCcw size={13} />{" "}
                          {item.rawStatus === "REVISION_REQUIRED"
                            ? tr("Resubmit", "Пересдать")
                            : tr("Update Request", "Обновить")}
                        </button>
                      )}
                    {isStudent &&
                      (item.rawStatus === "PENDING_REVIEW" ||
                        item.rawStatus === "PENDING") && (
                      <button
                        type="button"
                        className={`${styles.iconActionBtn} ${styles.iconActionDanger}`}
                        onClick={() => handleDelete(item)}
                        title={tr("Cancel request", "Удалить запрос")}
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                    {canReview &&
                      item.rawStatus !== "APPROVED" &&
                      item.rawStatus !== "ARCHIVED" && (
                      <>
                        <button
                          type="button"
                          className={styles.smallButton}
                          style={{
                            borderColor: "var(--wise-success-border)",
                            color: "var(--wise-success-text)",
                          }}
                          onClick={() => {
                            setModalError("");
                            setReviewFeedback(item.curatorFeedback || "");
                            setReviewModal({ item, decision: "APPROVED" });
                          }}
                        >
                          <CheckCircle2 size={13} /> {tr("Approve", "Утвердить")}
                        </button>
                        <button
                          type="button"
                          className={styles.smallButton}
                          style={{
                            borderColor: "var(--wise-warning-border)",
                            color: "var(--wise-warning-text)",
                          }}
                          onClick={() => {
                            setModalError("");
                            setReviewFeedback(item.curatorFeedback || "");
                            setReviewModal({ item, decision: "REVISION_REQUIRED" });
                          }}
                        >
                          <RotateCcw size={13} />{" "}
                          {tr("Revision / Resubmit", "На пересдачу")}
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {item.description && (
                  <p
                    style={{
                      margin: 0,
                      fontSize: 13.5,
                      color: "var(--wise-text, #1e293b)",
                      lineHeight: 1.5,
                    }}
                  >
                    {item.description}
                  </p>
                )}

                {(item.attachments.length > 0 || (item.links && item.links.length > 0)) && (
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    {item.attachments.map((att) => {
                      const safeDownload = toSafeDownloadUrl(documentsApi.getDirectDownloadUrl(att.documentId));
                      if (!safeDownload) return null;
                      return (
                        <a
                          key={att.id || att.documentId}
                          href={safeDownload}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={styles.smallButton}
                          style={{ textDecoration: "none" }}
                        >
                          <Paperclip size={12} /> {att.title}{" "}
                          <ExternalLink size={11} />
                        </a>
                      );
                    })}
                    {(item.links || []).map((lnk, idx) => {
                      const safeUrl = toSafeExternalUrl(lnk.url);
                      if (!safeUrl) return null;
                      return (
                        <a
                          key={`lnk-${idx}-${safeUrl}`}
                          href={safeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={styles.smallButton}
                          style={{ textDecoration: "none" }}
                        >
                          <Link2 size={12} /> {lnk.title || safeUrl}{" "}
                          <ExternalLink size={11} />
                        </a>
                      );
                    })}
                  </div>
                )}

                {item.curatorFeedback && (
                  <div
                    style={{
                      padding: "9px 12px",
                      borderRadius: 10,
                      background:
                        item.rawStatus === "APPROVED"
                          ? "rgba(22, 163, 74, 0.08)"
                          : "rgba(217, 119, 6, 0.09)",
                      border: "1px solid var(--wise-border, #dce5f2)",
                      fontSize: 13,
                      color: "var(--wise-text, #1e293b)",
                      display: "flex",
                      alignItems: "flex-start",
                      gap: 8,
                    }}
                  >
                    <MessageSquare size={15} style={{ marginTop: 2, flexShrink: 0 }} />
                    <div>
                      <strong>
                        {tr("Curator Feedback:", "Комментарий куратора:")}
                      </strong>{" "}
                      {item.curatorFeedback}
                      {item.reviewedByName && (
                        <span
                          style={{
                            display: "block",
                            fontSize: 11.5,
                            color: "var(--wise-muted, #64748b)",
                            marginTop: 2,
                          }}
                        >
                          — {item.reviewedByName}
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Create Request Modal (Student) */}
      {createModal && (
        <Modal
          title={tr("New Request to Curator", "Новый запрос куратору")}
          onClose={() => setCreateModal(false)}
          maxWidth={620}
        >
          <form className={styles.formStack} onSubmit={handleCreateSubmit}>
            {modalError && (
              <div style={{ color: "var(--wise-danger-text)", fontSize: 13 }}>{modalError}</div>
            )}
            <div className={styles.formField}>
              <label>{tr("Request Title *", "Тема запроса *")}</label>
              <input
                required
                value={createForm.title}
                onChange={(e) =>
                  setCreateForm((p) => ({ ...p, title: e.target.value }))
                }
                placeholder={tr(
                  "e.g., Check Common App Personal Statement Draft",
                  "Напр., Проверить черновик мотивационного письма",
                )}
              />
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Request Type", "Тип запроса")}</label>
                <WiseSelect
                  value={createForm.requestType}
                  onChange={(val) =>
                    setCreateForm((p) => ({ ...p, requestType: val }))
                  }
                  options={REQUEST_TYPE_OPTIONS.map((o) => ({
                    value: o.value,
                    label: tr(o.en, o.ru),
                  }))}
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Target Deadline", "Желаемый дедлайн")}</label>
                <input
                  type="date"
                  value={createForm.deadlineAt}
                  onChange={(e) =>
                    setCreateForm((p) => ({ ...p, deadlineAt: e.target.value }))
                  }
                />
              </div>
            </div>

            <div className={styles.formField}>
              <label>{tr("Message / Details", "Описание и детали")}</label>
              <textarea
                rows={4}
                value={createForm.description}
                onChange={(e) =>
                  setCreateForm((p) => ({ ...p, description: e.target.value }))
                }
                placeholder={tr(
                  "Describe what you would like your curator to review...",
                  "Опишите, на что обратить внимание при проверке...",
                )}
              />
            </div>

            <div className={styles.formField}>
              <label>{tr("Attach Files (Essays, PDF, DOCX)", "Прикрепить файлы (Эссе, PDF, DOCX)")}</label>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                <label
                  className={styles.secondaryButton}
                  style={{ cursor: uploading ? "wait" : "pointer", display: "inline-flex", alignItems: "center", gap: 6 }}
                >
                  <FileUp size={14} />
                  {uploading
                    ? tr("Uploading...", "Загрузка...")
                    : tr("Upload PDF / Document", "Загрузить PDF / документ")}
                  <input
                    type="file"
                    accept=".pdf,.doc,.docx,.txt,.png,.jpg,.jpeg,.webp"
                    multiple
                    disabled={uploading}
                    onChange={handleFileUpload}
                    style={{ display: "none" }}
                  />
                </label>

                {existingDocs.length > 0 && (
                  <WiseSelect
                    value=""
                    onChange={(docId) => {
                      const doc = existingDocs.find((d) => d.id === docId);
                      if (!doc) return;
                      setAttachedDocs((prev) =>
                        prev.some((p) => p.id === doc.id)
                          ? prev
                          : [...prev, { id: doc.id, title: doc.name || doc.originalFilename || "Document" }],
                      );
                    }}
                    options={[
                      { value: "", label: tr("Or pick existing file...", "Или выбрать загруженный...") },
                      ...existingDocs.map((d) => ({
                        value: d.id,
                        label: d.name || d.originalFilename || d.id,
                      })),
                    ]}
                  />
                )}
              </div>

              {attachedDocs.length > 0 && (
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
                  {attachedDocs.map((doc) => (
                    <span
                      key={doc.id}
                      className={`${styles.badge} ${styles.badgeBlue}`}
                      style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
                    >
                      <Paperclip size={11} />
                      {doc.title}
                      <button
                        type="button"
                        onClick={() =>
                          setAttachedDocs((prev) => prev.filter((p) => p.id !== doc.id))
                        }
                        style={{
                          background: "none",
                          border: 0,
                          cursor: "pointer",
                          color: "inherit",
                          padding: 0,
                          lineHeight: 1,
                        }}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className={styles.formField}>
              <label>
                {tr(
                  "Google Docs / Drive or Document Links",
                  "Ссылки на Google Docs / Drive / документы",
                )}
              </label>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1.6fr auto", gap: 8 }}>
                <input
                  value={newLinkTitle}
                  onChange={(e) => setNewLinkTitle(e.target.value)}
                  placeholder={tr("Label (e.g. Essay Draft)", "Название (напр. Эссе)")}
                />
                <input
                  value={newLinkUrl}
                  onChange={(e) => setNewLinkUrl(e.target.value)}
                  placeholder="https://docs.google.com/document/d/..."
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddExternalLink();
                    }
                  }}
                />
                <button
                  type="button"
                  className={styles.secondaryButton}
                  onClick={handleAddExternalLink}
                >
                  <Plus size={14} /> {tr("Add Link", "Добавить")}
                </button>
              </div>
              {attachedLinks.length > 0 && (
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
                  {attachedLinks.map((lnk, idx) => (
                    <span
                      key={`cr-lnk-${idx}`}
                      className={`${styles.badge} ${styles.badgeBlue}`}
                      style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
                    >
                      <Link2 size={11} />
                      {lnk.title}
                      <button
                        type="button"
                        onClick={() =>
                          setAttachedLinks((prev) => prev.filter((_, i) => i !== idx))
                        }
                        style={{ background: "none", border: 0, cursor: "pointer", color: "inherit", padding: 0, lineHeight: 1 }}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setCreateModal(false)}
              >
                {tr("Cancel", "Отмена")}
              </button>
              <button
                type="submit"
                className={styles.primaryButton}
                disabled={busy || uploading}
              >
                <Send size={14} />{" "}
                {busy
                  ? tr("Sending...", "Отправка...")
                  : tr("Send Request", "Отправить запрос")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Resubmit Request Modal (Student) */}
      {resubmitTarget && (
        <Modal
          title={`${tr("Resubmit Request", "Пересдать запрос")}: ${resubmitTarget.title}`}
          onClose={() => setResubmitTarget(null)}
          maxWidth={600}
        >
          <form className={styles.formStack} onSubmit={handleResubmit}>
            {modalError && (
              <div style={{ color: "var(--wise-danger-text)", fontSize: 13 }}>{modalError}</div>
            )}
            <div className={styles.formField}>
              <label>{tr("Updated Message / Changes Made", "Что было исправлено")}</label>
              <textarea
                rows={4}
                value={resubmitForm.description}
                onChange={(e) =>
                  setResubmitForm((p) => ({ ...p, description: e.target.value }))
                }
              />
            </div>
            <div className={styles.formField}>
              <label>{tr("Target Deadline", "Дедлайн")}</label>
              <input
                type="date"
                value={resubmitForm.deadlineAt}
                onChange={(e) =>
                  setResubmitForm((p) => ({ ...p, deadlineAt: e.target.value }))
                }
              />
            </div>
            <div className={styles.formField}>
              <label>{tr("Attached Files", "Прикреплённые файлы")}</label>
              <label
                className={styles.secondaryButton}
                style={{ cursor: uploading ? "wait" : "pointer", display: "inline-flex", alignItems: "center", gap: 6, width: "fit-content" }}
              >
                <FileUp size={14} />
                  {uploading
                    ? tr("Uploading...", "Загрузка...")
                    : tr("Upload PDF / Updated File", "Загрузить PDF / файл")}
                <input
                  type="file"
                  accept=".pdf,.doc,.docx,.txt,.png,.jpg,.jpeg,.webp"
                  multiple
                  disabled={uploading}
                  onChange={handleFileUpload}
                  style={{ display: "none" }}
                />
              </label>
              {attachedDocs.length > 0 && (
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
                  {attachedDocs.map((doc) => (
                    <span
                      key={doc.id}
                      className={`${styles.badge} ${styles.badgeBlue}`}
                      style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
                    >
                      <Paperclip size={11} />
                      {doc.title}
                      <button
                        type="button"
                        onClick={() =>
                          setAttachedDocs((prev) => prev.filter((p) => p.id !== doc.id))
                        }
                        style={{ background: "none", border: 0, cursor: "pointer", color: "inherit", padding: 0 }}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
            <div className={styles.formField}>
              <label>{tr("Google Docs / External Links", "Ссылки на Google Docs / документы")}</label>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1.6fr auto", gap: 8 }}>
                <input
                  value={newLinkTitle}
                  onChange={(e) => setNewLinkTitle(e.target.value)}
                  placeholder={tr("Label", "Название")}
                />
                <input
                  value={newLinkUrl}
                  onChange={(e) => setNewLinkUrl(e.target.value)}
                  placeholder="https://docs.google.com/..."
                />
                <button
                  type="button"
                  className={styles.secondaryButton}
                  onClick={handleAddExternalLink}
                >
                  <Plus size={14} /> {tr("Add", "Добавить")}
                </button>
              </div>
              {attachedLinks.length > 0 && (
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
                  {attachedLinks.map((lnk, idx) => (
                    <span
                      key={`rs-lnk-${idx}`}
                      className={`${styles.badge} ${styles.badgeBlue}`}
                      style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
                    >
                      <Link2 size={11} />
                      {lnk.title}
                      <button
                        type="button"
                        onClick={() =>
                          setAttachedLinks((prev) => prev.filter((_, i) => i !== idx))
                        }
                        style={{ background: "none", border: 0, cursor: "pointer", color: "inherit", padding: 0, lineHeight: 1 }}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setResubmitTarget(null)}
              >
                {tr("Cancel", "Отмена")}
              </button>
              <button
                type="submit"
                className={styles.primaryButton}
                disabled={busy || uploading}
              >
                <RotateCcw size={14} />{" "}
                {busy
                  ? tr("Submitting...", "Отправка...")
                  : tr("Submit Revision", "Отправить на проверку")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Curator / Admin Review Modal */}
      {reviewModal && (
        <Modal
          title={
            reviewModal.decision === "APPROVED"
              ? tr("Approve Request", "Утвердить запрос")
              : tr("Request Revision / Resubmit", "Отправить на пересдачу")
          }
          subtitle={reviewModal.item.title}
          onClose={() => setReviewModal(null)}
        >
          <form className={styles.formStack} onSubmit={handleReviewSubmit}>
            {modalError && (
              <div style={{ color: "var(--wise-danger-text)", fontSize: 13 }}>{modalError}</div>
            )}
            <div className={styles.formField}>
              <label>{tr("Feedback for Student", "Комментарий для студента")}</label>
              <textarea
                rows={4}
                required={reviewModal.decision === "REVISION_REQUIRED"}
                value={reviewFeedback}
                onChange={(e) => setReviewFeedback(e.target.value)}
                placeholder={tr(
                  "Write review comments, edits, or instructions...",
                  "Напишите фидбек, замечания или инструкции для пересдачи...",
                )}
              />
            </div>
            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setReviewModal(null)}
              >
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={styles.primaryButton} disabled={busy}>
                {busy
                  ? tr("Saving...", "Сохранение...")
                  : reviewModal.decision === "APPROVED"
                    ? tr("Approve Request", "Утвердить")
                    : tr("Send for Resubmission", "Отправить на пересдачу")}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
