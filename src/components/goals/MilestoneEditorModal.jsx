"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BookOpen,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Info,
  Link2,
  Lock,
  Paperclip,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";

import adminStyles from "../../app/admin/Admin.module.css";
import { Modal, StatusBadge } from "../../app/admin/components/AdminUI";
import WiseSelect from "../common/WiseSelect";
import TaskBankPicker from "../assignments/TaskBankPicker";
import { ASSIGNMENT_STATUS_TO_UI, PRIORITY_OPTIONS } from "../../lib/apiMappers";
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

function addDaysIsoDate(days = 7) {
  const d = new Date(Date.now() + Number(days || 7) * 86400000);
  return d.toISOString().slice(0, 10);
}

function mapExistingTaskToItem(a, defaultDue = "") {
  const checklistText = Array.isArray(a.checklistItems)
    ? a.checklistItems.map((c) => c.title).filter(Boolean).join("\n")
    : "";
  return {
    localKey: `existing-${a.id}`,
    kind: "existing",
    id: a.id,
    templateId: a.templateId || null,
    title: a.title || "",
    description: a.description || "",
    instructions: a.instructions || "",
    personalInstruction: a.personalInstruction || "",
    submissionRequirements: a.submissionRequirements || "",
    categoryId: a.categoryId || "",
    priority: a.rawPriority || "MEDIUM",
    deadlineAt: a.deadline || (a.deadlineAt ? String(a.deadlineAt).slice(0, 10) : defaultDue),
    checklistText,
    rawStatus: a.rawStatus || "ASSIGNED",
    status: a.status || ASSIGNMENT_STATUS_TO_UI[a.rawStatus] || "Assigned",
    isLockedApproved: a.rawStatus === "APPROVED",
    dirty: false,
    expanded: false,
  };
}

function mapTemplateToDraftItem(tpl, defaultDue = "") {
  const checklistText = Array.isArray(tpl.checklist)
    ? tpl.checklist.filter(Boolean).join("\n")
    : "";
  return {
    localKey: `tpl-${tpl.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    kind: "template",
    templateId: tpl.id,
    sourceTemplateTitle: tpl.title,
    title: tpl.title || "",
    description: tpl.description || "",
    instructions: tpl.instructions || "",
    personalInstruction: "",
    submissionRequirements: tpl.submissionFormat || "",
    categoryId: tpl.categoryId || "",
    priority: tpl.rawPriority || "MEDIUM",
    deadlineAt: defaultDue || addDaysIsoDate(tpl.defaultDays ?? 7),
    checklistText,
    rawStatus: "ASSIGNED",
    status: "Assigned",
    isLockedApproved: false,
    dirty: true,
    expanded: true,
  };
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
  const [showTaskBankModal, setShowTaskBankModal] = useState(false);

  // Unified ordered task list for this milestone (existing tasks + template snapshots + new custom tasks)
  const [taskItems, setTaskItems] = useState(() =>
    Array.isArray(milestone?.assignments)
      ? [...milestone.assignments]
          .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
          .map((a) => mapExistingTaskToItem(a, milestone?.dueDate || ""))
      : [],
  );
  const [initialExistingIds] = useState(() =>
    Array.isArray(milestone?.assignments)
      ? milestone.assignments.map((a) => a.id)
      : [],
  );

  const [showResourcesDrawer, setShowResourcesDrawer] = useState(() =>
    Boolean(
      !canEditMeta ||
        (milestone?.links && milestone.links.length > 0) ||
        (milestone?.attachments && milestone.attachments.length > 0),
    ),
  );

  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState("");

  useEffect(() => {
    let active = true;
    const resolvedStudentId = studentId || goal?.studentId;
    if (!resolvedStudentId) return undefined;
    const reqs = [
      documentsApi.listByStudent(resolvedStudentId).catch(() => []),
    ];
    if (canEditMeta) {
      reqs.push(
        assignmentsApi
          .list({ studentId: resolvedStudentId, limit: 100 })
          .then((r) => r?.data || [])
          .catch(() => []),
      );
    }
    Promise.all(reqs).then(([docs, availAssigns]) => {
      if (!active) return;
      setStudentDocs(Array.isArray(docs) ? docs : []);
      if (Array.isArray(availAssigns)) setExistingAssignments(availAssigns);
    });
    return () => {
      active = false;
    };
  }, [studentId, goal?.studentId, canEditMeta]);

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

  function moveTask(idx, delta) {
    const nextIdx = idx + delta;
    if (nextIdx < 0 || nextIdx >= taskItems.length) return;
    setTaskItems((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(idx, 1);
      copy.splice(nextIdx, 0, moved);
      return copy;
    });
  }

  function removeTask(idx) {
    setTaskItems((prev) => prev.filter((_, i) => i !== idx));
  }

  function updateTaskField(idx, patch) {
    setTaskItems((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, ...patch, dirty: true } : item)),
    );
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (canEditMeta && !title.trim()) return;
    if (canEditMeta && taskItems.length === 0) {
      setModalError(
        tr(
          "A milestone must contain one or more tasks. Add a task from a template, pick an existing task, or create one.",
          "Этап должен содержать минимум одно задание. Добавьте задание из шаблона, существующее или создайте новое.",
        ),
      );
      return;
    }

    for (const item of taskItems) {
      if (!String(item.title || "").trim()) {
        setModalError(
          tr("Every task inside the milestone must have a title.", "У каждого задания внутри этапа должно быть название."),
        );
        return;
      }
    }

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

      const newTaskPayloads = taskItems
        .map((item, idx) => ({ item, idx }))
        .filter(({ item }) => item.kind === "new" || item.kind === "template")
        .map(({ item, idx }) => ({
          ...(item.templateId ? { templateId: item.templateId } : {}),
          title: String(item.title).trim(),
          description: item.description?.trim() || undefined,
          instructions: item.instructions?.trim() || undefined,
          personalInstruction: item.personalInstruction?.trim() || undefined,
          submissionRequirements: item.submissionRequirements?.trim() || undefined,
          ...(item.categoryId ? { categoryId: item.categoryId } : {}),
          priority: item.priority || "MEDIUM",
          deadlineAt: item.deadlineAt || dueAt || undefined,
          sortOrder: idx,
          ...(item.checklistText?.trim()
            ? {
                checklist: item.checklistText
                  .split("\n")
                  .map((l) => l.trim())
                  .filter(Boolean),
              }
            : {}),
        }));

      const newlyPickedExistingIds = taskItems
        .filter((item) => item.kind === "existing" && !initialExistingIds.includes(item.id))
        .map((item) => item.id);

      const currentExistingIds = new Set(
        taskItems.filter((item) => item.kind === "existing").map((item) => item.id),
      );
      const detachAssignmentIds = initialExistingIds.filter(
        (id) => !currentExistingIds.has(id),
      );

      const assignmentEdits = taskItems
        .filter(
          (item) =>
            item.kind === "existing" &&
            !item.isLockedApproved &&
            item.dirty,
        )
        .map((item) => ({
          id: item.id,
          title: String(item.title).trim(),
          description: item.description?.trim() || "",
          instructions: item.instructions?.trim() || "",
          personalInstruction: item.personalInstruction?.trim() || "",
          submissionRequirements: item.submissionRequirements?.trim() || "",
          priority: item.priority || "MEDIUM",
          ...(item.deadlineAt ? { deadlineAt: item.deadlineAt } : {}),
          checklist: item.checklistText
            ? item.checklistText
                .split("\n")
                .map((l) => l.trim())
                .filter(Boolean)
            : [],
        }));

      const orderedAssignmentIds = taskItems
        .filter((item) => item.kind === "existing")
        .map((item) => item.id);

      let saved;
      if (isEditing) {
        saved = await goalsApi.updateMilestone(goal.id, milestone.id, {
          ...(canEditMeta
            ? {
                title: title.trim(),
                description: description.trim(),
                dueAt: dueAt || undefined,
                ...(newlyPickedExistingIds.length > 0
                  ? { existingAssignmentIds: newlyPickedExistingIds }
                  : {}),
                ...(newTaskPayloads.length > 0
                  ? { newAssignments: newTaskPayloads }
                  : {}),
                ...(detachAssignmentIds.length > 0
                  ? { detachAssignmentIds }
                  : {}),
                ...(assignmentEdits.length > 0 ? { assignmentEdits } : {}),
                ...(orderedAssignmentIds.length > 0
                  ? { orderedAssignmentIds }
                  : {}),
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
          links: finalLinks,
          documentIds,
          ...(newlyPickedExistingIds.length > 0
            ? { existingAssignmentIds: newlyPickedExistingIds }
            : {}),
          ...(newTaskPayloads.length > 0 ? { newAssignments: newTaskPayloads } : {}),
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
  const selectedExistingIdSet = new Set(
    taskItems.filter((i) => i.kind === "existing").map((i) => i.id),
  );
  const availableExistingTasks = existingAssignments.filter(
    (a) => !selectedExistingIdSet.has(a.id),
  );
  const approvedTaskCount = taskItems.filter((i) => i.isLockedApproved).length;
  const progressPct =
    taskItems.length > 0 ? Math.round((approvedTaskCount / taskItems.length) * 100) : 0;
  const resourcesCount = links.length + attachedDocs.length;

  return (
    <form className={adminStyles.formStack} onSubmit={handleSubmit}>
      {modalError && <div className={styles.modalError}>{modalError}</div>}

      {/* Core Fields */}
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
          <label>{tr("Milestone Description / Goal", "Описание этапа")}</label>
          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={tr(
              "Describe what the student accomplishes in this milestone...",
              "Опишите ожидаемый результат этого этапа...",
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

      {/* Required Task-Based Workflow Builder */}
      {canEditMeta && (
        <div className={styles.editorSectionCard} style={{ gap: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <ClipboardList size={16} color="var(--wise-accent-text)" />
              <strong style={{ fontSize: 13.5, color: "var(--wise-navy)" }}>
                {tr("Milestone Tasks *", "Задания этапа *")} ({taskItems.length})
              </strong>
            </div>
            {taskItems.length > 0 && (
              <span style={{ fontSize: 12, color: "var(--wise-muted)", fontWeight: 600 }}>
                {approvedTaskCount}/{taskItems.length} {tr("approved", "одобрено")} ({progressPct}%)
              </span>
            )}
          </div>

          {taskItems.length === 0 && (
            <div
              style={{
                padding: "10px 12px",
                borderRadius: 10,
                background: "var(--wise-warning-bg)",
                border: "1px solid var(--wise-warning-border)",
                color: "var(--wise-warning-text)",
                fontSize: 12.5,
                display: "flex",
                alignItems: "center",
                gap: 8,
              }}
            >
              <AlertTriangle size={15} style={{ flexShrink: 0 }} />
              <span>
                {isEditing
                  ? tr(
                      "Legacy title-only milestone detected. Add at least 1 task below before saving.",
                      "Обнаружен устаревший этап без заданий. Добавьте хотя бы 1 задание перед сохранением.",
                    )
                  : tr(
                      "A milestone requires at least 1 task. Add from a template, pick an existing task, or create a custom task.",
                      "Этап должен содержать минимум 1 задание. Добавьте из шаблона, выберите существующее или создайте новое.",
                    )}
              </span>
            </div>
          )}

          {/* Task Add Controls: Unified Task Bank vs Existing vs Custom */}
          <div className={adminStyles.formGrid}>
            <div className={adminStyles.formField}>
              <label>{tr("Unified Task Bank (independent copy)", "Единый банк заданий (копия)")}</label>
              <button
                type="button"
                className={adminStyles.secondaryButton}
                style={{ justifyContent: "center", width: "100%" }}
                onClick={() => setShowTaskBankModal(true)}
              >
                <BookOpen size={14} /> {tr("Choose from Task Bank", "Выбрать из банка заданий")}
              </button>
            </div>

            <div className={adminStyles.formField}>
              <label>{tr("Pick Existing Student Task (updates in-place)", "Выбрать существующее задание")}</label>
              <WiseSelect
                value=""
                onChange={(id) => {
                  const existing = availableExistingTasks.find((a) => a.id === id);
                  if (existing) {
                    setModalError("");
                    setTaskItems((prev) => [
                      ...prev,
                      { ...mapExistingTaskToItem(existing, dueAt), expanded: true },
                    ]);
                  }
                }}
                options={[
                  { value: "", label: tr("Pick existing task...", "Выбрать существующее задание...") },
                  ...availableExistingTasks.map((a) => ({
                    value: a.id,
                    label: `${a.title} (${a.status})`,
                  })),
                ]}
              />
            </div>
          </div>

          {showTaskBankModal && (
            <TaskBankPicker
              open={showTaskBankModal}
              asModal
              onSelect={(tpl) => {
                setModalError("");
                setTaskItems((prev) => [...prev, mapTemplateToDraftItem(tpl, dueAt)]);
                setShowTaskBankModal(false);
              }}
              onClose={() => setShowTaskBankModal(false)}
            />
          )}

          <div>
            <button
              type="button"
              className={adminStyles.smallButton}
              onClick={() =>
                setTaskItems((prev) => [
                  ...prev,
                  {
                    localKey: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                    kind: "new",
                    templateId: null,
                    title: "",
                    description: "",
                    instructions: "",
                    personalInstruction: "",
                    submissionRequirements: "",
                    priority: "MEDIUM",
                    deadlineAt: dueAt || addDaysIsoDate(7),
                    checklistText: "",
                    rawStatus: "ASSIGNED",
                    status: "Assigned",
                    isLockedApproved: false,
                    dirty: true,
                    expanded: true,
                  },
                ])
              }
            >
              <Plus size={12} /> {tr("Create Custom Task", "Создать новое задание")}
            </button>
          </div>

          {/* Active Tasks List with Reorder, Inline Edit & Remove */}
          {taskItems.map((item, idx) => (
            <div key={item.localKey} className={styles.subCard}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0, flexWrap: "wrap" }}>
                  <span style={{ fontSize: 12, fontWeight: 700, color: "var(--wise-muted)" }}>
                    #{idx + 1}
                  </span>
                  <strong style={{ fontSize: 13, color: "var(--wise-navy)" }}>
                    {item.title || tr("Untitled Task", "Новое задание")}
                  </strong>
                  {item.kind === "template" && (
                    <span className={`${adminStyles.badge} ${adminStyles.badgePurple}`} style={{ fontSize: 10.5 }}>
                      <Sparkles size={10} /> {tr("Template copy", "Копия шаблона")}
                    </span>
                  )}
                  {item.kind === "existing" && (
                    <StatusBadge value={item.status} />
                  )}
                  {item.isLockedApproved && (
                    <span className={`${adminStyles.badge} ${adminStyles.badgeGray}`} style={{ fontSize: 10.5 }}>
                      <Lock size={10} /> {tr("Completed · Locked", "Одобрено")}
                    </span>
                  )}
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                  <button
                    type="button"
                    className={adminStyles.iconActionBtn}
                    disabled={idx === 0}
                    onClick={() => moveTask(idx, -1)}
                    title={tr("Move up", "Выше")}
                  >
                    <ArrowUp size={12} />
                  </button>
                  <button
                    type="button"
                    className={adminStyles.iconActionBtn}
                    disabled={idx === taskItems.length - 1}
                    onClick={() => moveTask(idx, 1)}
                    title={tr("Move down", "Ниже")}
                  >
                    <ArrowDown size={12} />
                  </button>
                  <button
                    type="button"
                    className={adminStyles.smallButton}
                    onClick={() =>
                      updateTaskField(idx, { expanded: !item.expanded })
                    }
                  >
                    {item.expanded ? tr("Collapse", "Свернуть") : tr("Edit Details", "Детали")}
                  </button>
                  <button
                    type="button"
                    className={`${adminStyles.iconActionBtn} ${adminStyles.iconActionDanger}`}
                    disabled={taskItems.length <= 1}
                    onClick={() => removeTask(idx)}
                    title={
                      taskItems.length <= 1
                        ? tr("Milestone must keep at least 1 task", "Этап должен содержать минимум 1 задание")
                        : tr("Remove task from milestone", "Убрать задание из этапа")
                    }
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>

              {item.expanded && (
                <div style={{ display: "flex", flexDirection: "column", gap: 8, paddingTop: 6, borderTop: "1px dashed var(--wise-border)" }}>
                  {item.kind === "template" && item.sourceTemplateTitle && (
                    <div style={{ fontSize: 11.5, color: "var(--wise-muted)" }}>
                      {tr(
                        `Customized snapshot from "${item.sourceTemplateTitle}" — source template stays unchanged.`,
                        `Независимая копия шаблона «${item.sourceTemplateTitle}» — исходный шаблон не изменится.`,
                      )}
                    </div>
                  )}
                  <div className={adminStyles.formGrid}>
                    <div className={adminStyles.formField}>
                      <label>{tr("Task Title *", "Название задания *")}</label>
                      <input
                        required
                        disabled={item.isLockedApproved}
                        value={item.title}
                        onChange={(e) => updateTaskField(idx, { title: e.target.value })}
                        placeholder={tr("e.g., Outline Personal Statement", "Напр., План эссе")}
                      />
                    </div>
                    <div className={adminStyles.formField}>
                      <label>{tr("Deadline", "Дедлайн")}</label>
                      <input
                        type="date"
                        disabled={item.isLockedApproved}
                        value={item.deadlineAt || ""}
                        onChange={(e) => updateTaskField(idx, { deadlineAt: e.target.value })}
                      />
                    </div>
                  </div>

                  <div className={adminStyles.formGrid}>
                    <div className={adminStyles.formField}>
                      <label>{tr("Priority", "Приоритет")}</label>
                      <WiseSelect
                        disabled={item.isLockedApproved}
                        value={item.priority}
                        onChange={(v) => updateTaskField(idx, { priority: v })}
                        options={PRIORITY_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
                      />
                    </div>
                    <div className={adminStyles.formField}>
                      <label>{tr("Description", "Описание")}</label>
                      <input
                        disabled={item.isLockedApproved}
                        value={item.description || ""}
                        onChange={(e) => updateTaskField(idx, { description: e.target.value })}
                        placeholder={tr("Short task goal...", "Краткое описание...")}
                      />
                    </div>
                  </div>

                  <div className={adminStyles.formField}>
                    <label>{tr("Instructions for Student", "Инструкция для студента")}</label>
                    <textarea
                      rows={2}
                      disabled={item.isLockedApproved}
                      value={item.instructions || ""}
                      onChange={(e) => updateTaskField(idx, { instructions: e.target.value })}
                      placeholder={tr("Step-by-step requirements...", "Требования к выполнению...")}
                    />
                  </div>

                  <div className={adminStyles.formField}>
                    <label>{tr("Checklist items (one per line, optional)", "Пункты чек-листа (по строке)")}</label>
                    <textarea
                      rows={2}
                      disabled={item.isLockedApproved}
                      value={item.checklistText || ""}
                      onChange={(e) => updateTaskField(idx, { checklistText: e.target.value })}
                      placeholder={tr("Outline main theme\nVerify word count", "Составить план\nПроверить объём")}
                    />
                  </div>
                </div>
              )}
            </div>
          ))}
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
                  placeholder={tr("e.g. Google Docs Draft", "Напр. Google Docs черновик")}
                />
              </div>
              <div className={adminStyles.formField}>
                <label>{tr("Resource / Submission Link", "Ссылка (Google Docs, Notion...)")}</label>
                <div style={{ display: "flex", gap: 8 }}>
                  <input
                    value={linkUrl}
                    onChange={(e) => setLinkUrl(e.target.value)}
                    placeholder="https://docs.google.com/document/d/..."
                  />
                  <button
                    type="button"
                    className={adminStyles.secondaryButton}
                    onClick={handleAddLink}
                  >
                    <Plus size={14} /> {tr("Add", "Добавить")}
                  </button>
                </div>
              </div>
            </div>

            {links.length > 0 && (
              <div className={styles.chipWrap} style={{ marginTop: 0 }}>
                {links.map((l) => (
                  <span key={l.url} className={`${adminStyles.badge} ${adminStyles.badgeBlue} ${styles.chipItem}`}>
                    <Link2 size={11} />
                    <span>{l.title || l.url}</span>
                    <button
                      type="button"
                      className={styles.chipRemoveBtn}
                      onClick={() =>
                        setLinks((prev) => prev.filter((item) => item.url !== l.url))
                      }
                      title={tr("Remove link", "Удалить ссылку")}
                    >
                      <X size={11} />
                    </button>
                  </span>
                ))}
              </div>
            )}

            <div className={styles.resourceToolsRow}>
              <label className={adminStyles.secondaryButton} style={{ cursor: "pointer" }}>
                <Upload size={14} />
                {uploading ? tr("Uploading...", "Загрузка...") : tr("Upload File", "Загрузить файл")}
                <input
                  type="file"
                  multiple
                  disabled={uploading}
                  accept=".pdf,.doc,.docx,.txt,.png,.jpg,.jpeg"
                  style={{ display: "none" }}
                  onChange={handleFileUpload}
                />
              </label>

              {availableExistingDocs.length > 0 && (
                <div style={{ minWidth: 230, flex: 1 }}>
                  <WiseSelect
                    value=""
                    onChange={(docId) => {
                      const doc = availableExistingDocs.find((d) => d.id === docId);
                      if (doc) {
                        setAttachedDocs((prev) => [
                          ...prev,
                          { id: doc.id, title: doc.title || doc.originalFileName || doc.name },
                        ]);
                      }
                    }}
                    options={[
                      { value: "", label: tr("Attach existing student document...", "Прикрепить файл студента...") },
                      ...availableExistingDocs.map((d) => ({
                        value: d.id,
                        label: d.title || d.originalFileName || d.name,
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
                  "Tip: We recommend sharing work via Google Docs or Drive links when possible.",
                  "Совет: по возможности рекомендуем делиться работами через ссылки Google Docs или Drive.",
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
          disabled={saving || uploading || (canEditMeta && taskItems.length === 0)}
        >
          {saving
            ? tr("Saving...", "Сохранение...")
            : isEditing
              ? tr("Save Milestone & Tasks", "Сохранить этап и задания")
              : tr("Create Milestone & Tasks", "Создать этап с заданиями")}
        </button>
      </div>
    </form>
  );
}

/**
 * Task-based Milestone editor modal supporting both creation and editing,
 * template-snapshot customization, in-place existing task editing, and task reordering.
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
          ? tr("Edit Milestone & Tasks", "Редактировать этап и задания")
          : tr("New Task-Based Milestone", "Новый этап с заданиями")
      }
      subtitle={goal.title}
      onClose={onClose}
      maxWidth={720}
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
