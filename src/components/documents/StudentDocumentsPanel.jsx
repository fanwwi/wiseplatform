"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Archive,
  CheckCircle2,
  Download,
  FileText,
  Plus,
  Upload,
  XCircle,
} from "lucide-react";

import styles from "../../app/admin/Admin.module.css";
import { Modal, StatusBadge } from "../../app/admin/components/AdminUI";
import WiseSelect from "../common/WiseSelect";
import { useLanguage } from "../../i18n/LanguageContext";
import { documentsApi } from "../../lib/services/documentsApi";
import { toSafeDownloadUrl } from "../../lib/urlSafety";

const DOC_TYPES = [
  { value: "TRANSCRIPT", label: "Transcript", labelRu: "Транскрипт" },
  { value: "TEST_SCORE", label: "Test Score", labelRu: "Сертификат теста" },
  { value: "ESSAY", label: "Essay", labelRu: "Эссе" },
  { value: "RECOMMENDATION", label: "Recommendation", labelRu: "Рекомендация" },
  { value: "FINANCIAL", label: "Financial", labelRu: "Финансовые документы" },
  { value: "PORTFOLIO", label: "Portfolio", labelRu: "Портфолио" },
  { value: "OTHER", label: "Other", labelRu: "Другое" },
];

export default function StudentDocumentsPanel({
  studentId,
  readOnly = false,
  canVerify = false,
  onMutated,
}) {
  const { tr, lang } = useLanguage();
  const [docs, setDocs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);

  const [showAdd, setShowAdd] = useState(false);
  const [title, setTitle] = useState("");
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

  const handleUploadOrRegister = async (e) => {
    e.preventDefault();
    if (!title.trim() && !pickedFile) return;
    setBusy(true);
    setError("");
    try {
      if (pickedFile) {
        await documentsApi.uploadFile({
          file: pickedFile,
          studentId,
          title: title.trim() || pickedFile.name,
          documentType,
          folder: "documents",
        });
      } else {
        await documentsApi.create({
          studentId,
          title: title.trim(),
          documentType,
          originalFileName: `${title.trim().replace(/\s+/g, "_")}.pdf`,
          mimeType: "application/pdf",
          fileSizeBytes: 1024,
        });
      }

      setShowAdd(false);
      setTitle("");
      setDocumentType("TRANSCRIPT");
      setPickedFile(null);
      load();
      onMutated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed.");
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

  const handleArchive = async (doc) => {
    setBusy(true);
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

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <div>
          <h3 style={{ margin: 0, fontSize: 16.5, color: "var(--wise-navy)" }}>
            {tr("Documents & Files", "Документы и файлы")}
          </h3>
          <p style={{ margin: "3px 0 0", fontSize: 12.5, color: "var(--wise-muted)" }}>
            {tr(
              "Upload real PDF, DOCX, or image files privately; curators, mentors, and admins can download and verify them.",
              "Загружайте реальные PDF, DOCX и изображения; кураторы, менторы и администраторы могут их скачивать и проверять.",
            )}
          </p>
        </div>
        {!readOnly && (
          <button type="button" className={styles.primaryButton} onClick={() => setShowAdd(true)}>
            <Plus size={14} />
            {tr("Upload Document", "Загрузить документ")}
          </button>
        )}
      </div>

      {error && (
        <div style={{ padding: "10px 14px", borderRadius: 10, background: "var(--wise-danger-bg)", border: "1px solid var(--wise-danger-border)", color: "var(--wise-danger-text)", fontSize: 13 }}>
          {error}
        </div>
      )}

      {loading ? (
        <p style={{ color: "var(--wise-muted)", fontSize: 13 }}>{tr("Loading documents...", "Загрузка документов...")}</p>
      ) : docs.length === 0 ? (
        <div className={styles.emptyState}>
          <FileText size={28} />
          <h3>{tr("No documents uploaded yet", "Документов пока нет")}</h3>
        </div>
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>{tr("Document", "Документ")}</th>
                <th>{tr("Type", "Тип")}</th>
                <th>{tr("Size", "Размер")}</th>
                <th>{tr("Verification", "Статус")}</th>
                <th style={{ textAlign: "right" }}>{tr("Actions", "Действия")}</th>
              </tr>
            </thead>
            <tbody>
              {docs.map((doc) => (
                <tr key={doc.id}>
                  <td>
                    <div style={{ fontWeight: 650, color: "var(--wise-navy)" }}>{doc.title}</div>
                    <div style={{ fontSize: 11.5, color: "var(--wise-muted)" }}>
                      {doc.originalFileName} · {doc.uploadedDate}
                    </div>
                  </td>
                  <td>{doc.documentType}</td>
                  <td style={{ fontSize: 12.5, color: "var(--wise-text-secondary)" }}>{doc.fileSizeLabel}</td>
                  <td>
                    <StatusBadge value={doc.verificationStatus} />
                  </td>
                  <td style={{ textAlign: "right" }}>
                    <div style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
                      {doc.hasBinaryObject && toSafeDownloadUrl(documentsApi.getDirectDownloadUrl(doc.id)) && (
                        <a
                          href={toSafeDownloadUrl(documentsApi.getDirectDownloadUrl(doc.id))}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={styles.smallButton}
                          title={tr("Download file", "Скачать файл")}
                        >
                          <Download size={13} />
                          {tr("Download", "Скачать")}
                        </a>
                      )}
                      {canVerify && !readOnly && doc.rawVerificationStatus !== "VERIFIED" && (
                        <button
                          type="button"
                          className={styles.smallButton}
                          disabled={busy}
                          onClick={() => handleVerify(doc, "VERIFIED")}
                          title={tr("Verify document", "Подтвердить")}
                        >
                          <CheckCircle2 size={13} color="var(--wise-success-text)" />
                        </button>
                      )}
                      {canVerify &&
                        !readOnly &&
                        doc.rawVerificationStatus !== "REJECTED" &&
                        doc.rawVerificationStatus !== "VERIFIED" && (
                        <button
                          type="button"
                          className={styles.smallButton}
                          disabled={busy}
                          onClick={() => handleVerify(doc, "REJECTED")}
                          title={tr("Reject document", "Отклонить")}
                        >
                          <XCircle size={13} color="var(--wise-danger-text)" />
                        </button>
                      )}
                      {!readOnly && (
                        <button
                          type="button"
                          className={styles.iconBtn}
                          disabled={busy}
                          onClick={() => handleArchive(doc)}
                          title={tr("Archive", "В архив")}
                        >
                          <Archive size={13} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {showAdd && (
        <Modal
          title={tr("Upload Document", "Загрузить документ")}
          onClose={() => setShowAdd(false)}
          maxWidth={490}
        >
          <form onSubmit={handleUploadOrRegister} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div className={styles.formGroup}>
              <label>{tr("Document Title *", "Название документа *")}</label>
              <input
                type="text"
                required={!pickedFile}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={tr("e.g., Official Grade 11 Transcript", "Напр., Транскрипт 11 класс")}
              />
            </div>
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
              <label>{tr("Attach File (PDF, DOCX, PNG, JPG, max 25MB)", "Прикрепить файл (PDF, DOCX, PNG, JPG, до 25 МБ)")}</label>
              <input
                type="file"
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
            <div className={styles.modalActions}>
              <button type="button" className={styles.secondaryButton} onClick={() => setShowAdd(false)}>
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={styles.primaryButton} disabled={busy}>
                <Upload size={14} />
                {busy ? tr("Uploading...", "Загрузка...") : tr("Upload Document", "Загрузить")}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
