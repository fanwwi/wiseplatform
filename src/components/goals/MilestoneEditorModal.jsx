"use client";

import { useEffect, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Info,
  Link2,
  Paperclip,
  Plus,
  Trash2,
  Upload,
  X,
} from "lucide-react";

import adminStyles from "../../app/admin/Admin.module.css";
import { Modal } from "../../app/admin/components/AdminUI";
import WiseSelect from "../common/WiseSelect";
import { PRIORITY_OPTIONS } from "../../lib/apiMappers";
import { assignmentsApi } from "../../lib/services/assignmentsApi";
import {
  documentsApi,
  validateAssignmentSubmissionFile,
} from "../../lib/services/documentsApi";
import { goalsApi } from "../../lib/services/goalsApi";
import { toSafeExternalUrl } from "../../lib/urlSafety";
import styles from "./GoalsWorkspace.module.css";

function normalizeLinkDraft(rawUrl, rawTitle, fallbackLabel) {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed) return { link: null, error: "" };
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  const safe = toSafeExternalUrl(candidate);
  if (!safe) {
    return { link: null, error: fallbackLabel };
  }
  const title =
    String(rawTitle || "").trim() ||
    (safe.includes("docs.google.com")
      ? "Google Docs"
      : safe.includes("drive.google.com")
        ? "Google Drive"
        : safe.includes("notion.")
          ? "Notion"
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
  const [existingAssignments, setExistingAssignments] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [selectedExistingIds, setSelectedExistingIds] = useState([]);
  const [selectedTemplateIds, setSelectedTemplateIds] = useState([]);
  const [newAssignmentsDraft, setNewAssignmentsDraft] = useState([]);

  // Keep optional drawers tidy so milestone creation feels effortless
  const [showResourcesDrawer, setShowResourcesDrawer] = useState(() =>
    Boolean(
      !canEditMeta ||
        (milestone?.links && milestone.links.length > 0) ||
        (milestone?.attachments && milestone.attachments.length > 0),
    ),
  );
  const [showAssignmentsDrawer, setShowAssignmentsDrawer] = useState(false);

  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState("");

  useEffect(() => {
    let active = true;
    const resolvedStudentId = studentId || goal?.studentId;
    if (!resolvedStudentId) return undefined;
    const tasks = [
      documentsApi.listByStudent(resolvedStudentId).catch(() => []),
    ];
    if (!isEditing && canEditMeta) {
      tasks.push(
        assignmentsApi
          .list({ studentId: resolvedStudentId, limit: 100 })
          .then((r) => r?.data || [])
          .catch(() => []),
        assignmentsApi
          .listTemplates({ limit: 100 })
          .then((r) => r?.data || [])
          .catch(() => []),
      );
    }
    Promise.all(tasks).then(([docs, availAssigns, tplList]) => {
      if (!active) return;
      setStudentDocs(Array.isArray(docs) ? docs : []);
      if (Array.isArray(availAssigns)) setExistingAssignments(availAssigns);
      if (Array.isArray(tplList)) setTemplates(tplList);
    });
    return () => {
      active = false;
    };
  }, [studentId, goal?.studentId, isEditing, canEditMeta]);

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

    for (const file of files) {
      const check = validateAssignmentSubmissionFile(file);
      if (!check.valid) {
        setModalError(
          check.code === "FILE_TOO_LARGE"
            ? tr(
                `File "${file.name}" exceeds the 5 MB limit.`,
                `Файл «${file.name}» превышает лимит 5 МБ.`,
              )
            : tr(
                `Unsupported file type for "${file.name}".`,
                `Неподдерживаемый тип файла «${file.name}».`,
              ),
        );
        e.target.value = "";
        return;
      }
    }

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
          folder: "submissions",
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
      const completionPatch =
        isEditing && canEditMeta && !isGoalApproved ? { isCompleted } : {};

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
        const newAssignments = newAssignmentsDraft
          .filter((a) => String(a.title || "").trim())
          .map((a) => ({
            title: String(a.title).trim(),
            description: a.description?.trim() || undefined,
            instructions: a.instructions?.trim() || undefined,
            priority: a.priority || "MEDIUM",
            deadlineAt: a.deadlineAt || dueAt || undefined,
            ...(a.checklistText?.trim()
              ? {
                  checklist: a.checklistText
                    .split("\n")
                    .map((l) => l.trim())
                    .filter(Boolean),
                }
              : {}),
          }));

        saved = await goalsApi.addMilestone(goal.id, {
          title: title.trim(),
          description: description.trim() || undefined,
          dueAt: dueAt || undefined,
          links: finalLinks,
          documentIds,
          ...(selectedExistingIds.length > 0
            ? { existingAssignmentIds: selectedExistingIds }
            : {}),
          ...(selectedTemplateIds.length > 0
            ? { templateIds: selectedTemplateIds }
            : {}),
          ...(newAssignments.length > 0 ? { newAssignments } : {}),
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
  const assignedItemsCount =
    selectedExistingIds.length +
    selectedTemplateIds.length +
    newAssignmentsDraft.length;
  const resourcesCount = links.length + attachedDocs.length;

  return (
    <form className={adminStyles.formStack} onSubmit={handleSubmit}>
      {modalError && <div className={styles.modalError}>{modalError}</div>}

      {/* Core Fields — clean 2-step feel */}
      <div className={adminStyles.formGrid}>
        <div className={adminStyles.formField} style={{ gridColumn: canEditMeta ? "span 1" : "1 / -1" }}>
          <label>{tr("Milestone Title *", "Название этапа *")}</label>
          <input
            required={canEditMeta}
            disabled={!canEditMeta}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={tr(
              "e.g., Personal Statement Draft 1",
              "Например: Первый черновик мотивационного письма",
            )}
          />
        </div>

        {canEditMeta && (
          <div className={adminStyles.formField}>
            <label>{tr("Deadline", "Срок (дедлайн)")}</label>
            <input
              type="date"
              value={dueAt}
              onChange={(e) => setDueAt(e.target.value)}
            />
          </div>
        )}
      </div>

      {canEditMeta && (
        <div className={adminStyles.formField}>
          <label>{tr("Instructions for Student", "Что нужно сделать (описание)")}</label>
          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={tr(
              "Briefly describe the expected result...",
              "Кратко опишите ожидаемый результат...",
            )}
          />
        </div>
      )}

      {isEditing && canEditMeta && (
        <label className={styles.checkboxFieldRow}>
          <input
            type="checkbox"
            checked={isCompleted}
            disabled={isGoalApproved}
            onChange={(e) => setIsCompleted(e.target.checked)}
          />
          <span>
            {tr("Curator approved milestone", "Этап утверждён куратором")}
            {isGoalApproved
              ? ` (${tr("locked — goal approved", "цель уже утверждена")})`
              : ""}
          </span>
        </label>
      )}

      {/* Optional Assignments Accordion (only in Add mode) */}
      {!isEditing && canEditMeta && (
        <div>
          <button
            type="button"
            className={styles.accordionToggleBtn}
            onClick={() => setShowAssignmentsDrawer((p) => !p)}
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
              <ClipboardList size={15} color="var(--wise-accent-text)" />
              {tr("Assignments for this milestone (optional)", "Задания для этого этапа (опционально)")}
              {assignedItemsCount > 0 && (
                <span className={`${adminStyles.badge} ${adminStyles.badgeBlue}`}>
                  {assignedItemsCount}
                </span>
              )}
            </span>
            {showAssignmentsDrawer ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
          </button>

          {showAssignmentsDrawer && (
            <div className={styles.editorSectionCard} style={{ marginTop: 8 }}>
              <div className={adminStyles.formGrid}>
                {existingAssignments.length > 0 && (
                  <div className={adminStyles.formField}>
                    <label>{tr("Pick Existing Task", "Выбрать существующее задание")}</label>
                    <WiseSelect
                      value=""
                      onChange={(id) => {
                        if (id) {
                          setSelectedExistingIds((prev) =>
                            prev.includes(id) ? prev : [...prev, id],
                          );
                        }
                      }}
                      options={[
                        { value: "", label: tr("Select task...", "Выбрать задание...") },
                        ...existingAssignments
                          .filter((a) => !selectedExistingIds.includes(a.id))
                          .map((a) => ({ value: a.id, label: a.title })),
                      ]}
                    />
                  </div>
                )}

                {templates.length > 0 && (
                  <div className={adminStyles.formField}>
                    <label>{tr("Or Pick from Template", "Или создать из шаблона")}</label>
                    <WiseSelect
                      value=""
                      onChange={(id) => {
                        if (id) {
                          setSelectedTemplateIds((prev) =>
                            prev.includes(id) ? prev : [...prev, id],
                          );
                        }
                      }}
                      options={[
                        { value: "", label: tr("Select template...", "Выбрать шаблон...") },
                        ...templates
                          .filter((t) => !selectedTemplateIds.includes(t.id))
                          .map((t) => ({ value: t.id, label: t.title })),
                      ]}
                    />
                  </div>
                )}
              </div>

              {(selectedExistingIds.length > 0 || selectedTemplateIds.length > 0) && (
                <div className={styles.chipWrap} style={{ marginTop: 0 }}>
                  {selectedExistingIds.map((id) => {
                    const a = existingAssignments.find((x) => x.id === id);
                    return (
                      <span key={`ex-${id}`} className={`${adminStyles.badge} ${adminStyles.badgeBlue} ${styles.chipItem}`}>
                        <span>{a?.title || id}</span>
                        <button
                          type="button"
                          className={styles.chipRemoveBtn}
                          onClick={() =>
                            setSelectedExistingIds((prev) => prev.filter((x) => x !== id))
                          }
                        >
                          <X size={11} />
                        </button>
                      </span>
                    );
                  })}
                  {selectedTemplateIds.map((id) => {
                    const t = templates.find((x) => x.id === id);
                    return (
                      <span key={`tp-${id}`} className={`${adminStyles.badge} ${adminStyles.badgeGray} ${styles.chipItem}`}>
                        <span>{t?.title || id}</span>
                        <button
                          type="button"
                          className={styles.chipRemoveBtn}
                          onClick={() =>
                            setSelectedTemplateIds((prev) => prev.filter((x) => x !== id))
                          }
                        >
                          <X size={11} />
                        </button>
                      </span>
                    );
                  })}
                </div>
              )}

              <div>
                <button
                  type="button"
                  className={adminStyles.smallButton}
                  onClick={() =>
                    setNewAssignmentsDraft((prev) => [
                      ...prev,
                      {
                        title: "",
                        instructions: "",
                        deadlineAt: dueAt || "",
                        priority: "MEDIUM",
                        checklistText: "",
                      },
                    ])
                  }
                >
                  <Plus size={12} /> {tr("Create New Assignment", "Создать новое задание")}
                </button>
              </div>

              {newAssignmentsDraft.map((item, idx) => (
                <div key={`new-ms-assign-${idx}`} className={styles.subCard}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <strong style={{ fontSize: 12.5 }}>
                      {tr("New Assignment", "Новое задание")} #{idx + 1}
                    </strong>
                    <button
                      type="button"
                      className={adminStyles.iconActionBtn}
                      onClick={() =>
                        setNewAssignmentsDraft((prev) => prev.filter((_, i) => i !== idx))
                      }
                      title={tr("Remove", "Удалить")}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>

                  <div className={adminStyles.formGrid}>
                    <div className={adminStyles.formField}>
                      <label>{tr("Title *", "Название *")}</label>
                      <input
                        required
                        value={item.title}
                        onChange={(e) =>
                          setNewAssignmentsDraft((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, title: e.target.value } : x)),
                          )
                        }
                        placeholder={tr("e.g., Outline Essay", "Например: План эссе")}
                      />
                    </div>
                    <div className={adminStyles.formField}>
                      <label>{tr("Deadline", "Дедлайн")}</label>
                      <input
                        type="date"
                        value={item.deadlineAt}
                        onChange={(e) =>
                          setNewAssignmentsDraft((prev) =>
                            prev.map((x, i) =>
                              i === idx ? { ...x, deadlineAt: e.target.value } : x,
                            ),
                          )
                        }
                      />
                    </div>
                  </div>

                  <div className={adminStyles.formGrid}>
                    <div className={adminStyles.formField}>
                      <label>{tr("Priority", "Приоритет")}</label>
                      <WiseSelect
                        value={item.priority}
                        onChange={(v) =>
                          setNewAssignmentsDraft((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, priority: v } : x)),
                          )
                        }
                        options={PRIORITY_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
                      />
                    </div>
                    <div className={adminStyles.formField}>
                      <label>{tr("Instructions (optional)", "Инструкция (опц.)")}</label>
                      <input
                        value={item.instructions}
                        onChange={(e) =>
                          setNewAssignmentsDraft((prev) =>
                            prev.map((x, i) =>
                              i === idx ? { ...x, instructions: e.target.value } : x,
                            ),
                          )
                        }
                        placeholder={tr("Short details...", "Краткие требования...")}
                      />
                    </div>
                  </div>

                  <div className={adminStyles.formField}>
                    <label>{tr("Checklist items (one per line, optional)", "Пункты чек-листа (по одному на строку)")}</label>
                    <textarea
                      rows={2}
                      value={item.checklistText}
                      onChange={(e) =>
                        setNewAssignmentsDraft((prev) =>
                          prev.map((x, i) =>
                            i === idx ? { ...x, checklistText: e.target.value } : x,
                          ),
                        )
                      }
                      placeholder={tr("Outline main story\nCheck word limit", "Составить план\nПроверить объём")}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Optional Resources & Files Accordion */}
      <div>
        <button
          type="button"
          className={styles.accordionToggleBtn}
          onClick={() => setShowResourcesDrawer((p) => !p)}
        >
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            <Link2 size={15} color="var(--wise-accent-text)" />
            {tr("Links & Documents (optional)", "Ссылки и файлы (опционально)")}
            {resourcesCount > 0 && (
              <span className={`${adminStyles.badge} ${adminStyles.badgeBlue}`}>
                {resourcesCount}
              </span>
            )}
          </span>
          {showResourcesDrawer ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
        </button>

        {showResourcesDrawer && (
          <div className={styles.editorSectionCard} style={{ marginTop: 8 }}>
            <div className={adminStyles.formGrid}>
              <div className={adminStyles.formField}>
                <label>{tr("Link Label (optional)", "Название ссылки")}</label>
                <input
                  value={linkTitle}
                  onChange={(e) => setLinkTitle(e.target.value)}
                  placeholder={tr("e.g., Google Doc", "Например: Google Doc")}
                />
              </div>
              <div className={adminStyles.formField}>
                <label>{tr("URL", "Ссылка (URL)")}</label>
                <div style={{ display: "flex", gap: 8 }}>
                  <input
                    value={linkUrl}
                    onChange={(e) => setLinkUrl(e.target.value)}
                    placeholder="https://docs.google.com/..."
                  />
                  <button
                    type="button"
                    className={adminStyles.secondaryButton}
                    onClick={handleAddLink}
                    style={{ whiteSpace: "nowrap" }}
                  >
                    <Plus size={14} /> {tr("Add", "Добавить")}
                  </button>
                </div>
              </div>
            </div>

            {links.length > 0 && (
              <div className={styles.chipWrap} style={{ marginTop: 0 }}>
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

            <div className={styles.inlineInputsRow}>
              <label className={`${adminStyles.secondaryButton} ${styles.uploadBtnLabel}`}>
                <Upload size={14} />
                <span>
                  {uploading
                    ? tr("Uploading...", "Загрузка...")
                    : tr("Upload File (max 5 MB)", "Загрузить файл (до 5 МБ)")}
                </span>
                <input
                  type="file"
                  multiple
                  accept=".pdf,.doc,.docx,.txt,.rtf,.png,.jpg,.jpeg,.webp"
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
                        label: tr("Attach existing file...", "Выбрать из загруженных..."),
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
              <div className={styles.chipWrap} style={{ marginTop: 0 }}>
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

            <div style={{ fontSize: 12, color: "var(--wise-muted)", display: "flex", alignItems: "flex-start", gap: 6 }}>
              <Info size={13} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>
                {tr(
                  "Tip: We recommend submitting files through a shareable link whenever possible. This makes it easier for your curator to access and review your work.",
                  "Совет: по возможности рекомендуем отправлять работы через общую ссылку. Это упрощает куратору доступ и проверку.",
                )}
              </span>
            </div>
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
 * Clean modal for creating or editing a goal milestone (core fields at top + optional accordions).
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
          : tr("Add Milestone", "Добавить этап")
      }
      subtitle={goal.title}
      onClose={onClose}
      maxWidth={620}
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
