"use client";

import { useEffect, useState } from "react";
import { Link2, Paperclip, Plus, Upload, X } from "lucide-react";

import adminStyles from "../../app/admin/Admin.module.css";
import { Modal } from "../../app/admin/components/AdminUI";
import WiseSelect from "../common/WiseSelect";
import { documentsApi } from "../../lib/services/documentsApi";
import { goalsApi } from "../../lib/services/goalsApi";
import { toSafeExternalUrl } from "../../lib/urlSafety";
import styles from "./GoalsWorkspace.module.css";

function normalizeLinkDraft(rawUrl, rawTitle, fallbackLabel) {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed) return { link: null, error: "" };
  const safe = toSafeExternalUrl(trimmed);
  if (!safe) {
    return { link: null, error: fallbackLabel };
  }
  const title =
    String(rawTitle || "").trim() ||
    (safe.includes("docs.google.com")
      ? "Google Docs"
      : safe.includes("drive.google.com")
        ? "Google Drive"
        : safe);
  return { link: { title, url: safe }, error: "" };
}

function MilestoneEditorForm({
  goal,
  milestone,
  studentId,
  canEditMeta,
  onSaved,
  onClose,
  tr,
}) {
  const isEditing = Boolean(milestone);
  const isGoalApproved = goal?.rawStatus === "COMPLETED";

  const [title, setTitle] = useState(() => milestone?.title || "");
  const [description, setDescription] = useState(() => milestone?.description || "");
  const [dueAt, setDueAt] = useState(() => milestone?.dueDate || "");
  const [isCompleted, setIsCompleted] = useState(() =>
    Boolean(milestone?.isCompleted ?? milestone?.completed),
  );
  const [links, setLinks] = useState(() =>
    Array.isArray(milestone?.links)
      ? milestone.links.map((l) => ({ title: l.title || l.url, url: l.url }))
      : [],
  );
  const [linkTitle, setLinkTitle] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const [attachedDocs, setAttachedDocs] = useState(() =>
    Array.isArray(milestone?.attachments)
      ? milestone.attachments.map((a) => ({
          id: a.documentId,
          title: a.title || a.originalFileName || "Document",
        }))
      : [],
  );
  const [studentDocs, setStudentDocs] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState("");

  useEffect(() => {
    let active = true;
    const resolvedStudentId = studentId || goal?.studentId;
    if (!resolvedStudentId) return undefined;
    documentsApi
      .listByStudent(resolvedStudentId)
      .then((docs) => {
        if (active) setStudentDocs(Array.isArray(docs) ? docs : []);
      })
      .catch(() => {
        if (active) setStudentDocs([]);
      });
    return () => {
      active = false;
    };
  }, [studentId, goal?.studentId]);

  const invalidLinkMsg = tr(
    "Please enter a valid http(s) link (e.g., https://docs.google.com/...).",
    "Введите корректную ссылку https:// (например, https://docs.google.com/...).",
  );

  function handleAddLink() {
    const { link, error } = normalizeLinkDraft(linkUrl, linkTitle, invalidLinkMsg);
    if (error) {
      setModalError(error);
      return;
    }
    if (!link) return;
    setModalError("");
    setLinks((prev) => (prev.some((l) => l.url === link.url) ? prev : [...prev, link]));
    setLinkTitle("");
    setLinkUrl("");
  }

  async function handleFileUpload(e) {
    const files = Array.from(e.target.files || []);
    const targetStudentId = studentId || goal.studentId;
    if (files.length === 0 || !targetStudentId) return;

    setUploading(true);
    setModalError("");
    try {
      const uploaded = [];
      for (const file of files) {
        const doc = await documentsApi.uploadFile({
          file,
          studentId: targetStudentId,
          title: file.name,
          documentType: "OTHER",
        });
        if (doc?.id) {
          uploaded.push({
            id: doc.id,
            title: doc.title || doc.originalFileName || file.name,
          });
        }
      }
      setAttachedDocs((prev) => {
        const seen = new Set(prev.map((d) => d.id));
        return [...prev, ...uploaded.filter((u) => !seen.has(u.id))];
      });
    } catch (err) {
      setModalError(
        err instanceof Error
          ? err.message
          : tr("Could not upload document.", "Не удалось загрузить документ."),
      );
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (canEditMeta && !title.trim()) return;

    let finalLinks = links;
    if (linkUrl.trim()) {
      const { link, error } = normalizeLinkDraft(linkUrl, linkTitle, invalidLinkMsg);
      if (error) {
        setModalError(error);
        return;
      }
      if (link && !finalLinks.some((l) => l.url === link.url)) {
        finalLinks = [...finalLinks, link];
      }
    }

    setSaving(true);
    setModalError("");
    try {
      const documentIds = attachedDocs.map((d) => d.id);
      const completionPatch = isGoalApproved ? {} : { isCompleted };

      let saved;
      if (isEditing) {
        saved = await goalsApi.updateMilestone(goal.id, milestone.id, {
          ...(canEditMeta
            ? {
                title: title.trim(),
                description: description.trim(),
                dueAt: dueAt || undefined,
              }
            : {}),
          ...completionPatch,
          links: finalLinks,
          documentIds,
        });
      } else {
        saved = await goalsApi.addMilestone(goal.id, {
          title: title.trim(),
          description: description.trim() || undefined,
          dueAt: dueAt || undefined,
          ...completionPatch,
          links: finalLinks,
          documentIds,
        });
      }
      await onSaved?.(saved);
      onClose();
    } catch (err) {
      setModalError(
        err instanceof Error
          ? err.message
          : tr("Failed to save milestone.", "Не удалось сохранить этап."),
      );
    } finally {
      setSaving(false);
    }
  }

  const availableExistingDocs = studentDocs.filter(
    (d) => !attachedDocs.some((att) => att.id === d.id),
  );

  return (
    <form className={adminStyles.formStack} onSubmit={handleSubmit}>
      {modalError && <div className={styles.modalError}>{modalError}</div>}

      <div className={adminStyles.formField}>
        <label>{tr("Milestone Title *", "Название этапа *")}</label>
        <input
          required={canEditMeta}
          disabled={!canEditMeta}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={tr(
            "e.g., Complete first draft of Personal Statement",
            "Например: Написать первый черновик эссе",
          )}
        />
      </div>

      <label className={styles.checkboxFieldRow}>
        <input
          type="checkbox"
          checked={isCompleted}
          disabled={isGoalApproved}
          onChange={(e) => setIsCompleted(e.target.checked)}
        />
        <span>
          {tr("Mark this milestone as completed", "Отметить этап как выполненный")}
          {isGoalApproved
            ? ` (${tr("locked — goal approved", "цель уже утверждена")})`
            : ""}
        </span>
      </label>

      {canEditMeta && (
        <>
          <div className={adminStyles.formField}>
            <label>{tr("Step Description", "Описание шага")}</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={tr(
                "What should be done in this milestone...",
                "Что нужно выполнить на этом этапе...",
              )}
            />
          </div>
          <div className={adminStyles.formField}>
            <label>{tr("Due Date", "Срок")}</label>
            <input
              type="date"
              value={dueAt}
              onChange={(e) => setDueAt(e.target.value)}
            />
          </div>
        </>
      )}

      <div className={adminStyles.formField}>
        <label>{tr("Links (Google Docs, Drive, URLs)", "Ссылки (Google Docs, Drive, URL)")}</label>
        <div className={styles.inlineInputsRow}>
          <input
            value={linkTitle}
            onChange={(e) => setLinkTitle(e.target.value)}
            placeholder={tr("Label (optional)", "Название (опц.)")}
          />
          <input
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            placeholder="https://docs.google.com/..."
          />
          <button
            type="button"
            className={adminStyles.secondaryButton}
            onClick={handleAddLink}
          >
            <Plus size={14} /> {tr("Add", "Добавить")}
          </button>
        </div>
        {links.length > 0 && (
          <div className={styles.chipWrap}>
            {links.map((lnk, idx) => (
              <span key={`ed-lnk-${idx}`} className={`${adminStyles.badge} ${adminStyles.badgeBlue} ${styles.chipItem}`}>
                <Link2 size={11} />
                <span>{lnk.title}</span>
                <button
                  type="button"
                  className={styles.chipRemoveBtn}
                  onClick={() =>
                    setLinks((prev) => prev.filter((_, i) => i !== idx))
                  }
                  title={tr("Remove link", "Удалить ссылку")}
                >
                  <X size={11} />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      <div className={adminStyles.formField}>
        <label>{tr("Documents & Files", "Документы и файлы")}</label>
        <div className={styles.inlineInputsRow}>
          <label className={`${adminStyles.secondaryButton} ${styles.uploadBtnLabel}`}>
            <Upload size={14} />
            <span>
              {uploading
                ? tr("Uploading...", "Загрузка...")
                : tr("Upload File", "Загрузить файл")}
            </span>
            <input
              type="file"
              multiple
              accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.png,.jpg,.jpeg,.webp,.txt,.csv,.zip"
              onChange={handleFileUpload}
              className={styles.hiddenFileInput}
              disabled={uploading}
            />
          </label>
          {availableExistingDocs.length > 0 && (
            <div className={styles.docPickerWrap}>
              <WiseSelect
                value=""
                onChange={(docId) => {
                  const picked = studentDocs.find((d) => d.id === docId);
                  if (picked) {
                    setAttachedDocs((prev) =>
                      prev.some((a) => a.id === picked.id)
                        ? prev
                        : [
                            ...prev,
                            {
                              id: picked.id,
                              title:
                                picked.title || picked.originalFileName || "Document",
                            },
                          ],
                    );
                  }
                }}
                options={[
                  {
                    value: "",
                    label: tr("Attach existing document...", "Выбрать из загруженных..."),
                  },
                  ...availableExistingDocs.map((d) => ({
                    value: d.id,
                    label: d.title || d.originalFileName || d.id,
                  })),
                ]}
              />
            </div>
          )}
        </div>
        {attachedDocs.length > 0 && (
          <div className={styles.chipWrap}>
            {attachedDocs.map((doc) => (
              <span key={doc.id} className={`${adminStyles.badge} ${adminStyles.badgeGray} ${styles.chipItem}`}>
                <Paperclip size={11} />
                <span>{doc.title}</span>
                <button
                  type="button"
                  className={styles.chipRemoveBtn}
                  onClick={() =>
                    setAttachedDocs((prev) => prev.filter((d) => d.id !== doc.id))
                  }
                  title={tr("Detach document", "Открепить документ")}
                >
                  <X size={11} />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      <div className={adminStyles.modalActions}>
        <button
          type="button"
          className={adminStyles.secondaryButton}
          onClick={onClose}
        >
          {tr("Cancel", "Отмена")}
        </button>
        <button
          type="submit"
          className={adminStyles.primaryButton}
          disabled={saving || uploading}
        >
          {saving
            ? tr("Saving...", "Сохранение...")
            : isEditing
              ? tr("Save Changes", "Сохранить изменения")
              : tr("Add Milestone", "Добавить этап")}
        </button>
      </div>
    </form>
  );
}

/**
 * Unified modal for creating or editing a goal milestone (title, checkbox, description, due date,
 * external links, and student document attachments).
 */
export default function MilestoneEditorModal({
  open,
  studentId,
  canEditMeta = true,
  onSaved,
  onClose,
  tr,
}) {
  const goal = open?.goal || null;
  const milestone = open?.milestone || null;

  if (!open || !goal) return null;

  return (
    <Modal
      title={
        milestone
          ? tr("Edit Milestone", "Редактировать этап")
          : tr("Add Milestone Step", "Добавить этап к цели")
      }
      subtitle={goal.title}
      onClose={onClose}
      maxWidth={600}
    >
      <MilestoneEditorForm
        key={`${goal.id}-${milestone?.id || "new"}`}
        goal={goal}
        milestone={milestone}
        studentId={studentId}
        canEditMeta={canEditMeta}
        onSaved={onSaved}
        onClose={onClose}
        tr={tr}
      />
    </Modal>
  );
}
