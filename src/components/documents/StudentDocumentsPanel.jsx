"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Archive,
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  FileImage,
  FileText,
  Link2,
  Pencil,
  Plus,
  Upload,
  XCircle,
} from "lucide-react";

import styles from "../../app/admin/Admin.module.css";
import localStyles from "./StudentDocumentsPanel.module.css";
import { Modal, StatusBadge } from "../../app/admin/components/AdminUI";
import { useAuth } from "../../app/providers/AuthProvider";
import WiseSelect from "../common/WiseSelect";
import { useLanguage } from "../../i18n/LanguageContext";
import { formatApiErrorMessage, getFriendlyErrorMessage } from "../../lib/errorMessages";
import {
  documentsApi,
  isDocumentPreviewable,
  resolvePreviewMimeType,
} from "../../lib/services/documentsApi";
import { toSafeDownloadUrl, toSafeHttpsUrl } from "../../lib/urlSafety";

const DOC_TYPES = [
  { value: "TRANSCRIPT", label: "Transcript", labelRu: "Транскрипт" },
  { value: "TEST_SCORE", label: "Test Score", labelRu: "Сертификат теста" },
  { value: "ESSAY", label: "Essay", labelRu: "Эссе" },
  { value: "RECOMMENDATION", label: "Recommendation", labelRu: "Рекомендация" },
  { value: "FINANCIAL", label: "Financial", labelRu: "Финансовые документы" },
  { value: "PORTFOLIO", label: "Portfolio", labelRu: "Портфолио" },
  { value: "OTHER", label: "Other", labelRu: "Другое" },
];

function isValidHttpsLink(raw) {
  return Boolean(toSafeHttpsUrl(raw));
}

function getDocumentTypeLabel(rawType, lang) {
  const match = DOC_TYPES.find((item) => item.value === rawType);
  if (!match) return rawType || "Other";
  return lang === "ru" ? match.labelRu : match.label;
}

function getFileVisualMeta(doc) {
  if (doc.isExternalLink) {
    return { kind: "link", ext: "" };
  }
  const mime = String(doc.mimeType || "").toLowerCase();
  const name = String(doc.originalFileName || "").toLowerCase();
  const ext = name.includes(".") ? name.split(".").pop().slice(0, 4) : "";
  if (mime === "application/pdf" || ext === "pdf") {
    return { kind: "pdf", ext: "PDF" };
  }
  if (mime.startsWith("image/") || ["png", "jpg", "jpeg", "webp"].includes(ext)) {
    return { kind: "image", ext: ext ? ext.toUpperCase() : "IMG" };
  }
  return { kind: "file", ext: ext ? ext.toUpperCase() : "" };
}

export default function StudentDocumentsPanel({
  studentId,
  readOnly = false,
  canVerify = false,
  onMutated,
}) {
  const { tr, lang } = useLanguage();
  const { user } = useAuth();
  const isStaff =
    user?.role === "ADMIN" || user?.role === "CURATOR" || user?.role === "MENTOR";
  const canAddLinks = isStaff && !readOnly;

  const [docs, setDocs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [modalError, setModalError] = useState("");
  const [busy, setBusy] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);

  // Add / Edit modal state
  const [showModal, setShowModal] = useState(false);
  const [editingDoc, setEditingDoc] = useState(null);
  const [addMode, setAddMode] = useState("FILE"); // "FILE" | "LINK"
  const [title, setTitle] = useState("");
  const [externalUrl, setExternalUrl] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("");
  const [documentType, setDocumentType] = useState("TRANSCRIPT");
  const [pickedFile, setPickedFile] = useState(null);

  const load = useCallback(() => {
    setLoading(true);
    setReloadTick((t) => t + 1);
  }, []);

  useEffect(() => {
    if (!studentId) return;
    let active = true;
    documentsApi
      .listByStudent(studentId)
      .then((list) => {
        if (!active) return;
        setDocs(list);
        setError("");
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : tr("Failed to load documents.", "Не удалось загрузить документы."),
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [studentId, reloadTick, tr]);

  const resetForm = () => {
    setEditingDoc(null);
    setAddMode("FILE");
    setTitle("");
    setExternalUrl("");
    setDescription("");
    setCategory("");
    setDocumentType("TRANSCRIPT");
    setPickedFile(null);
  };

  const openAddModal = (initialMode = "FILE") => {
    resetForm();
    setAddMode(initialMode === "LINK" && canAddLinks ? "LINK" : "FILE");
    setError("");
    setModalError("");
    setShowModal(true);
  };

  const openEditModal = (doc) => {
    setEditingDoc(doc);
    setAddMode(doc.isExternalLink ? "LINK" : "FILE");
    setTitle(doc.title || "");
    setExternalUrl(doc.externalUrl || "");
    setDescription(doc.description || "");
    setCategory(doc.category || "");
    setDocumentType(doc.rawDocumentType || "OTHER");
    setPickedFile(null);
    setError("");
    setModalError("");
    setShowModal(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setModalError("");

    if (editingDoc) {
      if (!title.trim()) {
        setModalError(tr("Document title is required.", "Укажите название документа."));
        return;
      }
      if (editingDoc.isExternalLink && !isValidHttpsLink(externalUrl)) {
        setModalError(
          tr(
            "Please enter a valid public HTTPS URL (e.g., https://docs.google.com/...).",
            "Введите корректную публичную HTTPS-ссылку (например, https://docs.google.com/...).",
          ),
        );
        return;
      }
      setBusy(true);
      try {
        await documentsApi.update(editingDoc.id, {
          title: title.trim(),
          description: description.trim(),
          category: category.trim(),
          documentType,
          ...(editingDoc.isExternalLink ? { externalUrl: externalUrl.trim() } : {}),
        });
        setShowModal(false);
        resetForm();
        load();
        onMutated?.();
      } catch (err) {
        setModalError(err instanceof Error ? err.message : "Failed.");
      } finally {
        setBusy(false);
      }
      return;
    }

    if (addMode === "LINK") {
      if (!title.trim()) {
        setModalError(tr("Document title is required.", "Укажите название документа."));
        return;
      }
      if (!isValidHttpsLink(externalUrl)) {
        setModalError(
          tr(
            "Please enter a valid public HTTPS link (e.g. Google Docs, Drive, Sheets, or Notion). Unsafe or local URLs are blocked.",
            "Введите корректную публичную HTTPS-ссылку (Google Docs, Drive, Sheets, Notion и др.). Небезопасные и локальные ссылки заблокированы.",
          ),
        );
        return;
      }
      setBusy(true);
      try {
        await documentsApi.createLink({
          studentId,
          title: title.trim(),
          externalUrl: externalUrl.trim(),
          description: description.trim() || undefined,
          category: category.trim() || undefined,
          documentType,
        });
        setShowModal(false);
        resetForm();
        load();
        onMutated?.();
      } catch (err) {
        setModalError(err instanceof Error ? err.message : "Failed.");
      } finally {
        setBusy(false);
      }
      return;
    }

    // FILE mode
    if (!pickedFile) {
      setModalError(
        tr(
          "Please attach a file to upload.",
          "Выберите файл для загрузки.",
        ),
      );
      return;
    }

    setBusy(true);
    try {
      await documentsApi.uploadFile({
        file: pickedFile,
        studentId,
        title: title.trim() || pickedFile.name,
        description: description.trim() || undefined,
        category: category.trim() || undefined,
        documentType,
        folder: "documents",
      });
      setShowModal(false);
      resetForm();
      load();
      onMutated?.();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleVerify = async (doc, status) => {
    if (doc.rawVerificationStatus === "VERIFIED") return;
    setBusy(true);
    setError("");
    try {
      await documentsApi.update(doc.id, { verificationStatus: status });
      load();
      onMutated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed.");
      load();
      onMutated?.();
    } finally {
      setBusy(false);
    }
  };

  const [downloadingId, setDownloadingId] = useState(null);
  const [viewingId, setViewingId] = useState(null);
  const [replacingId, setReplacingId] = useState(null);
  const previewBlobUrlsRef = useRef(new Set());

  useEffect(() => {
    const urls = previewBlobUrlsRef.current;
    return () => {
      urls.forEach((url) => window.URL.revokeObjectURL(url));
      urls.clear();
    };
  }, []);

  const handleReplaceFile = async (doc, file) => {
    if (!doc?.id || !file || replacingId) return;
    setReplacingId(doc.id);
    setError("");
    try {
      await documentsApi.replaceFile(doc.id, file);
      load();
      onMutated?.();
    } catch (err) {
      setError(
        getFriendlyErrorMessage(
          err,
          tr("Failed to re-upload file.", "Не удалось перезагрузить файл."),
          lang,
        ),
      );
    } finally {
      setReplacingId(null);
    }
  };

  const handleView = async (doc) => {
    if (!doc?.id || viewingId || downloadingId) return;
    setViewingId(doc.id);
    setError("");

    // Open tab synchronously within the user click gesture to avoid popup blockers
    const previewTab = window.open("", "_blank");
    if (previewTab) {
      try {
        previewTab.opener = null;
      } catch {
        // Ignore cross-origin opener restriction
      }
    }

    try {
      const info = await documentsApi.getViewUrl(doc.id);
      if (info?.provider === "local") {
        const directViewUrl = toSafeDownloadUrl(documentsApi.getDirectViewUrl(doc.id));
        if (!directViewUrl) {
          throw new Error(
            tr("Invalid preview URL.", "Некорректная ссылка для просмотра."),
          );
        }
        const res = await fetch(directViewUrl, { credentials: "include" });
        if (!res.ok) {
          const fallbackMessage = tr(
            "Unable to open document file. Please re-upload it.",
            "Не удалось открыть файл документа. Попробуйте загрузить его повторно.",
          );
          let payload = null;
          try {
            payload = await res.json();
          } catch {
            // Keep fallback error message
          }
          throw new Error(
            formatApiErrorMessage(payload, {
              status: res.status,
              fallback: fallbackMessage,
              lang,
            }),
          );
        }
        const buffer = await res.arrayBuffer();
        const resolvedMime = resolvePreviewMimeType(
          doc,
          info?.mimeType,
          res.headers.get("content-type"),
        );
        // Wrapping bytes in an explicitly typed Blob guarantees Chrome/Firefox/Safari
        // render PDFs and images inline in the new tab instead of triggering a download.
        const typedBlob = new Blob([buffer], { type: resolvedMime });
        const blobUrl = window.URL.createObjectURL(typedBlob);
        previewBlobUrlsRef.current.add(blobUrl);

        if (previewTab && !previewTab.closed) {
          previewTab.location.replace(blobUrl);
        } else {
          window.open(blobUrl, "_blank", "noopener,noreferrer");
        }
      } else if (info?.url) {
        const safeUrl = toSafeDownloadUrl(info.url);
        if (!safeUrl) {
          throw new Error(
            tr("Invalid preview URL.", "Некорректная ссылка для просмотра."),
          );
        }
        if (previewTab && !previewTab.closed) {
          previewTab.location.replace(safeUrl);
        } else {
          window.open(safeUrl, "_blank", "noopener,noreferrer");
        }
      } else {
        throw new Error(
          tr("Invalid preview URL.", "Некорректная ссылка для просмотра."),
        );
      }
    } catch (err) {
      if (previewTab && !previewTab.closed) {
        previewTab.close();
      }
      setError(
        getFriendlyErrorMessage(
          err,
          tr(
            "Failed to open document for viewing.",
            "Не удалось открыть документ для просмотра.",
          ),
          lang,
        ),
      );
    } finally {
      setViewingId(null);
    }
  };

  const handleDownload = async (doc) => {
    if (!doc?.id || downloadingId || viewingId) return;
    setDownloadingId(doc.id);
    setError("");
    try {
      const info = await documentsApi.getDownloadUrl(doc.id);
      if (info?.provider === "local") {
        const directUrl = toSafeDownloadUrl(documentsApi.getDirectDownloadUrl(doc.id));
        if (!directUrl) {
          throw new Error(tr("Invalid download URL.", "Некорректная ссылка для скачивания."));
        }
        const res = await fetch(directUrl, { credentials: "include" });
        if (!res.ok) {
          const fallbackMessage = tr(
            "Unable to download document file. Please re-upload it.",
            "Не удалось скачать файл документа. Попробуйте загрузить его повторно.",
          );
          let payload = null;
          try {
            payload = await res.json();
          } catch {
            // Keep fallback error message
          }
          throw new Error(
            formatApiErrorMessage(payload, {
              status: res.status,
              fallback: fallbackMessage,
              lang,
            }),
          );
        }
        const blob = await res.blob();
        const objectUrl = window.URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = objectUrl;
        link.download = info.fileName || doc.originalFileName || doc.title || "document";
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => window.URL.revokeObjectURL(objectUrl), 1000);
      } else if (info?.url) {
        const safeUrl = toSafeDownloadUrl(info.url);
        if (safeUrl) {
          window.open(safeUrl, "_blank", "noopener,noreferrer");
        }
      }
    } catch (err) {
      setError(
        getFriendlyErrorMessage(
          err,
          tr(
            "Failed to download document file.",
            "Не удалось скачать файл документа.",
          ),
          lang,
        ),
      );
    } finally {
      setDownloadingId(null);
    }
  };

  const handleArchive = async (doc) => {
    setBusy(true);
    setError("");
    try {
      await documentsApi.archive(doc.id);
      load();
      onMutated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed.");
    } finally {
      setBusy(false);
    }
  };

  const canModifyDoc = (doc) => {
    if (readOnly) return false;
    if (user?.role === "ADMIN") return true;
    if (user?.role === "CURATOR" || user?.role === "MENTOR") {
      const creatorRole = doc.uploadedByRole;
      if (
        doc.uploadedById !== user?.id &&
        creatorRole &&
        creatorRole !== "STUDENT" &&
        creatorRole !== user.role
      ) {
        return false;
      }
      return true;
    }
    // Students can only modify/delete their own unverified uploaded files — never staff-managed records or links
    return (
      !doc.isExternalLink &&
      doc.uploadedById === user?.id &&
      doc.rawVerificationStatus !== "VERIFIED"
    );
  };

  return (
    <div className={localStyles.root}>
      <div className={localStyles.header}>
        <div className={localStyles.headerText}>
          <div className={localStyles.titleRow}>
            <h3 className={localStyles.title}>
              {tr("Documents & External Links", "Документы и ссылки")}
            </h3>
            {!loading && docs.length > 0 && (
              <span className={localStyles.countPill}>{docs.length}</span>
            )}
          </div>
          <p className={localStyles.subtitle}>
            {tr(
              "Uploaded files and shared HTTPS links (Google Docs, Drive, Sheets, Notion).",
              "Загруженные файлы и внешние HTTPS-ссылки (Google Docs, Drive, Sheets, Notion).",
            )}
          </p>
        </div>
        {!readOnly && (
          <div className={localStyles.headerActions}>
            {canAddLinks && (
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => openAddModal("LINK")}
              >
                <Link2 size={14} />
                {tr("Add External Link", "Добавить ссылку")}
              </button>
            )}
            <button
              type="button"
              className={styles.primaryButton}
              onClick={() => openAddModal("FILE")}
            >
              <Plus size={14} />
              {tr("Upload File", "Загрузить файл")}
            </button>
          </div>
        )}
      </div>

      {error && <div className={localStyles.errorBanner}>{error}</div>}

      {loading ? (
        <p className={localStyles.loadingText}>
          {tr("Loading documents...", "Загрузка документов...")}
        </p>
      ) : docs.length === 0 ? (
        <div className={styles.emptyState}>
          <FileText size={28} />
          <h3>{tr("No documents or links added yet", "Документов и ссылок пока нет")}</h3>
        </div>
      ) : (
        <div className={localStyles.list}>
          {docs.map((doc) => {
            const safeLink = doc.isExternalLink
              ? toSafeHttpsUrl(doc.externalUrl)
              : null;
            let safeLinkHost = "";
            if (safeLink) {
              try {
                safeLinkHost = new URL(safeLink).hostname;
              } catch {
                safeLinkHost = "";
              }
            }
            const safeDownload =
              !doc.isExternalLink && doc.hasBinaryObject
                ? toSafeDownloadUrl(documentsApi.getDirectDownloadUrl(doc.id))
                : null;
            const canViewInline =
              Boolean(safeDownload) && isDocumentPreviewable(doc);
            const modifiable = canModifyDoc(doc);
            const visual = getFileVisualMeta(doc);

            const canShowVerify =
              canVerify && !readOnly && doc.rawVerificationStatus !== "VERIFIED";
            const canShowReject =
              canVerify &&
              !readOnly &&
              doc.rawVerificationStatus !== "REJECTED" &&
              doc.rawVerificationStatus !== "VERIFIED";
            const canShowEdit = modifiable && isStaff;
            const hasManageActions =
              canShowVerify || canShowReject || canShowEdit || modifiable;
            const hasPrimaryActions =
              Boolean(safeLink) ||
              canViewInline ||
              Boolean(safeDownload) ||
              (doc.fileMissing && !doc.isExternalLink && !readOnly);

            const tileToneClass =
              visual.kind === "pdf"
                ? localStyles.fileIconPdf
                : visual.kind === "image"
                  ? localStyles.fileIconImage
                  : visual.kind === "link"
                    ? localStyles.fileIconLink
                    : localStyles.fileIconFile;

            return (
              <article key={doc.id} className={localStyles.card}>
                <div className={localStyles.cardLeft}>
                  <div className={`${localStyles.fileIconTile} ${tileToneClass}`}>
                    {visual.kind === "link" ? (
                      <Link2 size={17} />
                    ) : visual.kind === "image" ? (
                      <FileImage size={16} />
                    ) : (
                      <FileText size={16} />
                    )}
                    {visual.ext && (
                      <span className={localStyles.extTag}>{visual.ext}</span>
                    )}
                  </div>

                  <div className={localStyles.docContent}>
                    <div className={localStyles.docTitleRow}>
                      <span className={localStyles.docTitle}>{doc.title}</span>
                      <span className={localStyles.typePill}>
                        {getDocumentTypeLabel(doc.rawDocumentType || doc.documentType, lang)}
                      </span>
                      {doc.category && (
                        <span className={localStyles.categoryPill}>{doc.category}</span>
                      )}
                      <StatusBadge value={doc.verificationStatus} />
                    </div>

                    {doc.description && (
                      <p className={localStyles.docDescription}>{doc.description}</p>
                    )}

                    <div className={localStyles.metaRow}>
                      <span
                        className={localStyles.metaFileName}
                        title={
                          doc.isExternalLink
                            ? safeLinkHost || doc.linkProvider || ""
                            : doc.originalFileName || ""
                        }
                      >
                        {doc.isExternalLink
                          ? doc.linkProvider ||
                            safeLinkHost ||
                            tr("External Link", "Внешняя ссылка")
                          : doc.originalFileName}
                      </span>
                      {!doc.isExternalLink && doc.fileSizeLabel && (
                        <>
                          <span className={localStyles.metaDot}>·</span>
                          <span>{doc.fileSizeLabel}</span>
                        </>
                      )}
                      {doc.uploadedByName && (
                        <>
                          <span className={localStyles.metaDot}>·</span>
                          <span>{doc.uploadedByName}</span>
                        </>
                      )}
                      {doc.uploadedDate && (
                        <>
                          <span className={localStyles.metaDot}>·</span>
                          <span>{doc.uploadedDate}</span>
                        </>
                      )}
                    </div>

                    {doc.fileMissing && !doc.isExternalLink && (
                      <div className={localStyles.missingNotice}>
                        {tr(
                          "File binary lost on server — please re-upload once to store permanently.",
                          "Файл был утерян при перезапуске сервера — загрузите его повторно для постоянного хранения.",
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {(hasPrimaryActions || hasManageActions) && (
                  <div className={localStyles.cardRight}>
                    {hasPrimaryActions && (
                      <div className={localStyles.primaryActions}>
                        {safeLink && (
                          <a
                            href={safeLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={localStyles.viewButton}
                            title={
                              safeLinkHost
                                ? `${tr("Open external link", "Открыть внешнюю ссылку")} (${safeLinkHost})`
                                : tr("Open external document link", "Открыть внешнюю ссылку")
                            }
                          >
                            <ExternalLink size={13} />
                            {tr("Open Link", "Открыть")}
                          </a>
                        )}
                        {canViewInline && (
                          <button
                            type="button"
                            className={localStyles.viewButton}
                            disabled={viewingId === doc.id || downloadingId === doc.id}
                            onClick={() => void handleView(doc)}
                            title={tr("Open in new tab", "Открыть в новой вкладке")}
                          >
                            <Eye size={13} />
                            {viewingId === doc.id
                              ? tr("Opening...", "Открытие...")
                              : tr("View", "Посмотреть")}
                          </button>
                        )}
                        {safeDownload && (
                          <button
                            type="button"
                            className={localStyles.downloadButton}
                            disabled={downloadingId === doc.id || viewingId === doc.id}
                            onClick={() => void handleDownload(doc)}
                            title={tr("Download file", "Скачать файл")}
                          >
                            <Download size={13} />
                            {downloadingId === doc.id
                              ? tr("Downloading...", "Скачивание...")
                              : tr("Download", "Скачать")}
                          </button>
                        )}
                        {doc.fileMissing && !doc.isExternalLink && !readOnly && (
                          <label
                            className={localStyles.downloadButton}
                            style={{ cursor: replacingId === doc.id ? "wait" : "pointer" }}
                            title={tr("Re-upload file", "Загрузить файл заново")}
                          >
                            <Upload size={13} />
                            {replacingId === doc.id
                              ? tr("Uploading...", "Загрузка...")
                              : tr("Re-upload", "Загрузить заново")}
                            <input
                              type="file"
                              style={{ display: "none" }}
                              disabled={replacingId === doc.id}
                              onChange={(e) => {
                                const picked = e.target.files?.[0];
                                e.target.value = "";
                                if (picked) void handleReplaceFile(doc, picked);
                              }}
                            />
                          </label>
                        )}
                      </div>
                    )}

                    {hasPrimaryActions && hasManageActions && (
                      <span className={localStyles.actionsDivider} aria-hidden="true" />
                    )}

                    {hasManageActions && (
                      <div className={localStyles.manageActions}>
                        {canShowVerify && (
                          <button
                            type="button"
                            className={`${localStyles.manageBtn} ${localStyles.manageBtnVerify}`}
                            disabled={busy}
                            onClick={() => handleVerify(doc, "VERIFIED")}
                            title={tr("Verify document", "Подтвердить")}
                          >
                            <CheckCircle2 size={15} />
                          </button>
                        )}
                        {canShowReject && (
                          <button
                            type="button"
                            className={`${localStyles.manageBtn} ${localStyles.manageBtnReject}`}
                            disabled={busy}
                            onClick={() => handleVerify(doc, "REJECTED")}
                            title={tr("Reject document", "Отклонить")}
                          >
                            <XCircle size={15} />
                          </button>
                        )}
                        {canShowEdit && (
                          <button
                            type="button"
                            className={localStyles.manageBtn}
                            disabled={busy}
                            onClick={() => openEditModal(doc)}
                            title={tr("Edit document", "Редактировать")}
                          >
                            <Pencil size={14} />
                          </button>
                        )}
                        {modifiable && (
                          <button
                            type="button"
                            className={`${localStyles.manageBtn} ${localStyles.manageBtnDanger}`}
                            disabled={busy}
                            onClick={() => handleArchive(doc)}
                            title={tr("Delete / Archive", "Удалить / В архив")}
                          >
                            <Archive size={14} />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {showModal && (
        <Modal
          title={
            editingDoc
              ? tr("Edit Document", "Редактировать документ")
              : addMode === "LINK"
                ? tr("Add External Document Link", "Добавить внешнюю ссылку")
                : tr("Upload Document File", "Загрузить файл документа")
          }
          onClose={() => {
            setShowModal(false);
            setModalError("");
            resetForm();
          }}
          maxWidth={520}
        >
          <form
            onSubmit={handleSubmit}
            style={{ display: "flex", flexDirection: "column", gap: 12 }}
          >
            {modalError && (
              <div
                role="alert"
                style={{
                  padding: "10px 14px",
                  borderRadius: 10,
                  background: "var(--wise-danger-bg)",
                  border: "1px solid var(--wise-danger-border)",
                  color: "var(--wise-danger-text)",
                  fontSize: 13,
                }}
              >
                {modalError}
              </div>
            )}
            {!editingDoc && canAddLinks && (
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  type="button"
                  className={`${styles.filterPill} ${
                    addMode === "FILE" ? styles.filterPillActive : ""
                  }`}
                  onClick={() => {
                    setModalError("");
                    setAddMode("FILE");
                  }}
                >
                  <Upload size={13} /> {tr("Upload File", "Загрузить файл")}
                </button>
                <button
                  type="button"
                  className={`${styles.filterPill} ${
                    addMode === "LINK" ? styles.filterPillActive : ""
                  }`}
                  onClick={() => {
                    setModalError("");
                    setAddMode("LINK");
                  }}
                >
                  <Link2 size={13} /> {tr("Add External Link", "Добавить ссылку")}
                </button>
              </div>
            )}

            <div className={styles.formGroup}>
              <label>{tr("Document Title *", "Название документа *")}</label>
              <input
                type="text"
                required={addMode === "LINK" || Boolean(editingDoc) || !pickedFile}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={
                  addMode === "LINK"
                    ? tr("e.g., Personal Statement — Google Doc", "Напр., Personal Statement — Google Doc")
                    : tr("e.g., Official Grade 11 Transcript", "Напр., Транскрипт 11 класс")
                }
              />
            </div>

            {addMode === "LINK" && (
              <div className={styles.formGroup}>
                <label>{tr("Document URL (HTTPS) *", "Ссылка на документ (HTTPS) *")}</label>
                <input
                  type="url"
                  required
                  value={externalUrl}
                  onChange={(e) => setExternalUrl(e.target.value)}
                  placeholder="https://docs.google.com/document/d/..."
                />
                <small style={{ color: "var(--wise-muted)", fontSize: 11.5 }}>
                  {tr(
                    "Supports Google Docs, Google Drive, Google Sheets, Notion, and other valid HTTPS links.",
                    "Поддерживаются Google Docs, Google Drive, Google Sheets, Notion и другие HTTPS-ссылки.",
                  )}
                </small>
              </div>
            )}

            {!editingDoc && addMode === "FILE" && (
              <div className={styles.formGroup}>
                <label>
                  {tr(
                    "Attach File (PDF, DOCX, PNG, JPG, max 25MB) *",
                    "Прикрепить файл (PDF, DOCX, PNG, JPG, до 25 МБ) *",
                  )}
                </label>
                <input
                  type="file"
                  required
                  accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.png,.jpg,.jpeg,.webp,.txt,.csv,.zip"
                  onChange={(e) => {
                    const file = e.target.files?.[0] || null;
                    setPickedFile(file);
                    if (file && !title.trim()) {
                      setTitle(file.name.replace(/\.[^.]+$/, ""));
                    }
                  }}
                />
              </div>
            )}

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                gap: 10,
              }}
            >
              <div className={styles.formGroup}>
                <label>{tr("Document Type", "Тип документа")}</label>
                <WiseSelect
                  value={documentType}
                  onChange={setDocumentType}
                  options={DOC_TYPES.map((t) => ({
                    value: t.value,
                    label: lang === "ru" ? t.labelRu : t.label,
                  }))}
                />
              </div>
              <div className={styles.formGroup}>
                <label>{tr("Category (optional)", "Категория (необязательно)")}</label>
                <input
                  type="text"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  placeholder={tr("e.g., Essays, Google Drive", "Напр., Эссе, Google Drive")}
                />
              </div>
            </div>

            <div className={styles.formGroup}>
              <label>{tr("Description (optional)", "Описание (необязательно)")}</label>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={tr(
                  "Optional notes about this document or link...",
                  "Необязательное описание документа или ссылки...",
                )}
              />
            </div>

            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => {
                  setShowModal(false);
                  resetForm();
                }}
              >
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={styles.primaryButton} disabled={busy}>
                {addMode === "LINK" ? <Link2 size={14} /> : <Upload size={14} />}
                {busy
                  ? tr("Saving...", "Сохранение...")
                  : editingDoc
                    ? tr("Save Changes", "Сохранить изменения")
                    : addMode === "LINK"
                      ? tr("Save External Link", "Сохранить ссылку")
                      : tr("Upload File", "Загрузить файл")}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
